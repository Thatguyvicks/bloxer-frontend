import { Worker } from 'node:worker_threads';
import type { LogicActionType, ScriptModule, Vec3 } from '@bloxer/shared';

export interface ScriptAction {
  type: LogicActionType;
  objectId?: string;
  value?: number | string;
  position?: Vec3;
  name?: string;
  payload?: string;
}

export interface ScriptEvent {
  type: string;
  objectId?: string;
  playerId?: string;
  username?: string;
  value?: number | string;
}

interface SandboxResult {
  id: number;
  actions: ScriptAction[];
  errors: string[];
}

/**
 * Creator scripts run in a dedicated worker thread with:
 *  - an empty environment (no secrets),
 *  - no access to require/process/fs/network from inside the vm context,
 *  - disabled string code generation (no Function constructor),
 *  - a hard 50ms execution timeout and 32MB heap cap.
 * The worker never touches the database or the API process. This is defense in
 * depth; production deployments should run each game instance in its own
 * container with a read-only filesystem and network egress disabled.
 */
const WORKER_SOURCE = `
import { parentPort } from 'node:worker_threads';
import vm from 'node:vm';
const MAX_ACTIONS = 24;

parentPort.on('message', (msg) => {
  if (!msg || msg.type !== 'run') return;
  const { id, scripts, event, player, state } = msg;
  const actions = [];
  const errors = [];
  for (const script of scripts) {
    if (!script.enabled) continue;
    try {
      const context = Object.create(null);
      context.__event = JSON.parse(JSON.stringify(event || {}));
      context.__player = JSON.parse(JSON.stringify(player || {}));
      context.__state = JSON.parse(JSON.stringify(state || {}));
      context.__instance = JSON.parse(JSON.stringify((state && state.instance) || {}));
      context.__actions = actions;
      const prelude = [
        '"use strict";',
        'const console = { log: function(){}, warn: function(){}, error: function(){} };',
        'const ctx = {',
        '  event: __event, player: __player, state: __state, instance: __instance,',
        '  addScore: function(n){ __actions.push({ type: "add_score", value: Number(n) || 0 }); },',
        '  giveCoins: function(n){ __actions.push({ type: "give_coins", value: Number(n) || 0 }); },',
        '  openDoor: function(id){ __actions.push({ type: "open_door", objectId: String(id) }); },',
        '  teleport: function(pos){ __actions.push({ type: "teleport", position: { x: Number(pos.x)||0, y: Number(pos.y)||0, z: Number(pos.z)||0 } }); },',
        '  playSound: function(name){ __actions.push({ type: "play_sound", value: String(name) }); },',
        '  showMessage: function(text){ __actions.push({ type: "show_message", value: String(text).slice(0, 200) }); },',
        '  setVisible: function(id, visible){ __actions.push({ type: "set_visible", objectId: String(id), value: visible ? 1 : 0 }); },',
        '  emit: function(name, payload){ var n=String(name||"").slice(0,48); if(!/^[a-zA-Z0-9_.:-]+$/.test(n)) return; var p; try { p=JSON.stringify(payload == null ? null : payload); } catch (_) { return; } if(p.length>1200) return; __actions.push({ type: "emit", name:n, payload:p }); },',
        '  endRound: function(){ __actions.push({ type: "end_round" }); }',
        '};',
        script.code,
      ].join('\\n');
      vm.runInNewContext(prelude, context, {
        timeout: 50,
        codeGeneration: { strings: false, wasm: false },
      });
    } catch (err) {
      errors.push(String(err && err.message || err).slice(0, 300));
    }
  }
  const sanitized = actions.slice(0, MAX_ACTIONS).filter((a) => a && typeof a.type === 'string');
  parentPort.postMessage({ id, actions: sanitized, errors });
});
`;

export class ScriptSandbox {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<
    number,
    { resolve: (r: SandboxResult) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }
  >();
  private disabled = false;

  private ensureWorker(): Worker | null {
    if (this.disabled) return null;
    if (this.worker) return this.worker;
    try {
      const worker = new Worker(WORKER_SOURCE, {
        eval: true,
        env: {},
        resourceLimits: { maxOldGenerationSizeMb: 32, maxYoungGenerationSizeMb: 8, stackSizeMb: 2 },
        stdout: true,
        stderr: true,
      });
      worker.unref();
      worker.on('message', (msg: SandboxResult) => {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        clearTimeout(entry.timer);
        this.pending.delete(msg.id);
        entry.resolve({ id: msg.id, actions: msg.actions ?? [], errors: msg.errors ?? [] });
      });
      worker.on('error', (err) => {
        console.warn('[game-server] Script sandbox crashed:', err.message);
        this.failAll(err);
        this.worker = null;
      });
      worker.on('exit', () => {
        this.worker = null;
        this.failAll(new Error('Script sandbox exited'));
      });
      this.worker = worker;
      return worker;
    } catch (err) {
      console.warn('[game-server] Could not start script sandbox:', (err as Error).message);
      this.disabled = true;
      return null;
    }
  }

  private failAll(err: Error) {
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(err);
    }
    this.pending.clear();
  }

  async run(
    scripts: ScriptModule[],
    event: ScriptEvent,
    player: Record<string, unknown>,
    state: Record<string, unknown>,
  ): Promise<{ actions: ScriptAction[]; errors: string[] }> {
    if (!scripts.some((s) => s.enabled)) return { actions: [], errors: [] };
    if (typeof Worker === 'undefined') return { actions: [], errors: [] };
    const worker = this.ensureWorker();
    if (!worker) return { actions: [], errors: ['Script runtime unavailable'] };
    const id = ++this.seq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.worker?.terminate().catch(() => undefined);
        this.worker = null;
        resolve({ actions: [], errors: ['Script execution timed out'] });
      }, 1500);
      this.pending.set(id, {
        resolve: (r) => resolve(r),
        reject: () => resolve({ actions: [], errors: ['Sandbox error'] }),
        timer,
      });
      try {
        worker.postMessage({ type: 'run', id, scripts, event, player, state });
      } catch {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve({ actions: [], errors: ['Could not dispatch script'] });
      }
    });
  }

  async close(): Promise<void> {
    await this.worker?.terminate().catch(() => undefined);
    this.worker = null;
  }
}
