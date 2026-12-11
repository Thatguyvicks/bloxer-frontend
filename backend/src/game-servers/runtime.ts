import { randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Server as SocketServer } from 'socket.io';
import { z } from 'zod';
import type { SceneData } from '@bloxer/shared';
import { SOCKET_EVENTS } from '@bloxer/shared';
import { getEnv, isDev } from '../config/env.js';
import { GameServer } from '../models/Server.js';
import { verifyInstanceToken, type InstanceClaims } from '../utils/jwt.js';
import { sceneSchema } from '../validators/schemas.js';
import { GameInstance } from './instance.js';

export const createInstanceSchema = z.object({
  gameId: z.string().regex(/^[a-f0-9]{24}$/i),
  gameTitle: z.string().min(1).max(80),
  maxPlayers: z.number().int().min(1).max(100),
  isPrivate: z.boolean().optional().default(false),
  inviteCode: z.string().max(20).nullable().optional(),
  region: z.string().max(40).optional().default('local'),
  scene: sceneSchema,
  createdBy: z.string().optional(),
});

export type CreateInstanceInput = z.input<typeof createInstanceSchema>;

export interface InstanceSummary {
  instanceId: string;
  gameId: string;
  serverUrl: string;
  maxPlayers: number;
  currentPlayers: number;
  inviteCode?: string | null;
  startedAt?: string;
}

const instances = new Map<string, GameInstance>();
let io: SocketServer | null = null;
let publicUrl = '';
let heartbeat: NodeJS.Timeout | null = null;

function isTransientStartupError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: string; code?: number; errorLabels?: string[] };
  if (candidate.errorLabels?.some((label) => label === 'RetryableWriteError' || label === 'TransientTransactionError')) return true;
  if (['MongooseServerSelectionError', 'MongoNetworkError', 'MongoNetworkTimeoutError'].includes(candidate.name ?? '')) return true;
  return [6, 7, 89, 91, 11600, 11602, 13435, 13436].includes(candidate.code ?? -1);
}

async function initializeInstance(instance: GameInstance, instanceId: string): Promise<void> {
  const retryDelays = [200, 600];
  for (let attempt = 0; ; attempt += 1) {
    try {
      await instance.init();
      return;
    } catch (error) {
      const delay = retryDelays[attempt];
      if (delay === undefined || !isTransientStartupError(error)) throw error;
      console.warn(`[game-server] transient startup error for ${instanceId}; retry ${attempt + 1}/${retryDelays.length} in ${delay}ms: ${(error as Error).message}`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

function originAllowed(origin: string | undefined, allowed: string[]): boolean {
  if (!origin) return true;
  if (allowed.some((entry) => entry && origin.startsWith(entry))) return true;
  return isDev() && origin.startsWith('http://localhost');
}

function instanceSummary(instance: GameInstance): InstanceSummary {
  return {
    ...instance.summary,
    serverUrl: publicUrl,
  };
}

/**
 * Attaches the game server runtime to an existing HTTP server. Both the
 * standalone game-server process and the API (embedded single-service mode)
 * use this so behaviour stays identical.
 *
 * The game Socket.IO server sits on the default `/socket.io` path. The API's
 * notification socket uses `/realtime/notifications`, so the two do not clash.
 */
export function attachGameServer(
  server: HttpServer,
  options: { publicUrl: string; allowedOrigins: string[] },
): SocketServer {
  if (io) return io;

  publicUrl = options.publicUrl.replace(/\/$/, '');
  const runtime = new SocketServer(server, {
    path: '/socket.io',
    cors: {
      origin: (origin, cb) => {
        if (originAllowed(origin, options.allowedOrigins)) cb(null, true);
        else cb(new Error('Origin not allowed'));
      },
      credentials: true,
    },
    pingInterval: 10_000,
    pingTimeout: 15_000,
    maxHttpBufferSize: 100_000,
  });
  io = runtime;

  runtime.use((socket, next) => {
    try {
      const token = String(socket.handshake.auth?.token ?? '');
      const claims = verifyInstanceToken(token);
      const instance = instances.get(claims.instanceId);
      if (!instance) return next(new Error('instance_not_found'));
      const requested = String(socket.handshake.auth?.instanceId ?? '');
      if (requested && requested !== claims.instanceId) return next(new Error('instance_mismatch'));
      socket.data.claims = claims;
      socket.data.instance = instance;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  runtime.on('connection', async (socket) => {
    const claims = socket.data.claims as InstanceClaims;
    const instance = socket.data.instance as GameInstance;
    try {
      await instance.addPlayer(socket, claims);
    } catch (err) {
      console.warn('[game-server] join failed:', (err as Error).message);
      socket.emit(SOCKET_EVENTS.ERROR, { code: 'join_failed', message: 'Could not join instance' });
      socket.disconnect(true);
      return;
    }
    socket.on(SOCKET_EVENTS.MOVE, (payload) => {
      instance.updateMovement(socket.id, payload ?? {});
    });
    socket.on(SOCKET_EVENTS.EMOTE, (payload) => {
      instance.handleEmote(socket.id, payload?.emoteId);
    });
    socket.on(SOCKET_EVENTS.CHAT, (payload) => {
      instance.handleChat(socket.id, typeof payload === 'string' ? payload : payload?.message);
    });
    socket.on(SOCKET_EVENTS.EVENT, (payload) => {
      if (payload?.type === 'collect' && typeof payload.objectId === 'string') {
        void instance.handleCollect(socket.id, payload.objectId);
      } else if (payload?.type === 'interact' && typeof payload.objectId === 'string') {
        instance.handleInteraction(socket.id, payload.objectId);
      } else if (payload?.type === 'combat') {
        instance.handleCombat(socket.id, typeof payload.kind === 'string' ? payload.kind : 'hit');
      }
    });
    socket.on('disconnect', () => {
      void instance.removePlayer(socket.id);
    });
  });

  heartbeat = setInterval(async () => {
    try {
      await GameServer.updateMany(
        { instanceId: { $in: Array.from(instances.keys()) }, status: 'online' },
        { $set: { lastHeartbeat: new Date(), serverUrl: publicUrl } },
      );
    } catch (err) {
      console.warn('[game-server] heartbeat failed:', (err as Error).message);
    }
  }, 15_000);
  heartbeat.unref();

  return runtime;
}

export async function createInstance(input: CreateInstanceInput): Promise<InstanceSummary> {
  const runtime = io;
  if (!runtime) throw new Error('Game server runtime is not attached');
  const data = createInstanceSchema.parse(input);
  const instanceId = `inst_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const instance = new GameInstance(
    runtime,
    {
      instanceId,
      gameId: data.gameId,
      gameTitle: data.gameTitle,
      maxPlayers: data.maxPlayers,
      isPrivate: data.isPrivate,
      inviteCode: data.isPrivate ? data.inviteCode ?? null : null,
      region: data.region || getEnv().GAME_SERVER_REGION,
      serverUrl: publicUrl,
      scene: data.scene as unknown as SceneData,
      createdBy: data.createdBy,
    },
    (id) => instances.delete(id),
  );
  instances.set(instanceId, instance);
  try {
    await initializeInstance(instance, instanceId);
  } catch (error) {
    // Do not leave a half-created instance in the in-memory registry. A later
    // join may retry the same game, and stale entries can otherwise appear
    // healthy even though their database record was never initialized.
    instances.delete(instanceId);
    await instance.shutdown('startup_failed').catch(() => undefined);
    throw error;
  }
  return {
    instanceId,
    gameId: data.gameId,
    serverUrl: publicUrl,
    maxPlayers: data.maxPlayers,
    currentPlayers: 0,
    inviteCode: data.isPrivate ? data.inviteCode ?? null : null,
  };
}

export function listInstances(gameId?: string): InstanceSummary[] {
  return Array.from(instances.values())
    .map(instanceSummary)
    .filter((instance) => !gameId || instance.gameId === gameId);
}

export function hasInstance(instanceId: string): boolean {
  return instances.has(instanceId);
}

export async function shutdownInstance(instanceId: string): Promise<boolean> {
  const instance = instances.get(instanceId);
  if (!instance) return false;
  await instance.shutdown('admin');
  return true;
}

export async function removePlayer(instanceId: string, userId: string): Promise<boolean> {
  const instance = instances.get(instanceId);
  if (!instance) return false;
  await instance.removePlayerByUserId(userId);
  return true;
}

export function gameServerStats(): { instances: number; players: number } {
  let players = 0;
  for (const instance of instances.values()) players += instance.playerCount;
  return { instances: instances.size, players };
}

export async function shutdownGameServer(): Promise<void> {
  if (heartbeat) {
    clearInterval(heartbeat);
    heartbeat = null;
  }
  await Promise.all(Array.from(instances.values()).map((instance) => instance.shutdown('shutdown')));
  instances.clear();
  if (io) {
    // Do not close the HTTP server here: it may be shared with the API.
    io.disconnectSockets(true);
    io.engine.close();
    io = null;
  }
}
