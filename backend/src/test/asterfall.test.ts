import { describe, expect, it, vi } from 'vitest';
import { KENNEY_ASSETS, normalizeKenneyScene } from '@bloxer/shared';
import { asterfallScene } from '../games/asterfall.js';
import { GameInstance } from '../game-servers/instance.js';
import { ScriptSandbox } from '../game-servers/logic-sandbox.js';
import { sceneSchema } from '../validators/schemas.js';
import { resolveEmbeddedGameServer } from '../config/env.js';

describe('game-server deployment mode', () => {
  it('embeds on production deployments whose only server target is localhost', () => {
    expect(resolveEmbeddedGameServer('false', { nodeEnv: 'production', pool: 'http://localhost:5001' })).toBe(true);
    expect(resolveEmbeddedGameServer(undefined, { nodeEnv: 'production', serverUrl: 'http://127.0.0.1:5001' })).toBe(true);
  });

  it('keeps local development and public game-server pools on their configured paths', () => {
    expect(resolveEmbeddedGameServer('false', { nodeEnv: 'development', pool: 'http://localhost:5001' })).toBe(false);
    expect(resolveEmbeddedGameServer(undefined, { nodeEnv: 'production', pool: 'https://games.example.test' })).toBe(false);
    expect(resolveEmbeddedGameServer('true', { nodeEnv: 'production', pool: 'https://games.example.test' })).toBe(true);
  });
});

describe('Asterfall playable scene', () => {
  it('uses registered Kenney assets and includes a spawn, river, and collectible objective', () => {
    const scene = asterfallScene();
    const assets = new Set(KENNEY_ASSETS.map((asset) => asset.id));
    expect(scene.world.gameMode).toBe('3d');
    expect(scene.objects.some((object) => object.kind === 'spawn' || object.tag === 'spawn')).toBe(true);
    expect(scene.objects.filter((object) => object.tag === 'quest')).toHaveLength(18);
    expect(scene.objects.filter((object) => object.kind === 'water')).toHaveLength(2);
    expect(scene.objects.filter((object) => object.visible).every((object) => object.assetId && assets.has(object.assetId))).toBe(true);
    expect(sceneSchema.safeParse(scene).success).toBe(true);
  });

  it('accepts scenes whose optional fields were persisted as null by MongoDB', () => {
    const scene = asterfallScene();
    // MongoDB stores undefined fields as null, which used to make the runtime
    // reject a saved game when someone tried to join it.
    const first = scene.objects[0] as unknown as Record<string, unknown>;
    first.motion3d = null;
    first.interact = null;
    const normalized = normalizeKenneyScene(scene);
    expect(Object.values(normalized.objects[0] as unknown as Record<string, unknown>)).not.toContain(null);
    expect(sceneSchema.safeParse(normalized).success).toBe(true);
  });

  it('persists quest shards per player and opens nearby doors', async () => {
    const scene = asterfallScene();
    scene.rules = [];
    const nearbyShard = scene.objects.find((object) => object.tag === 'quest')!;
    const door = scene.objects.find((object) => object.interact?.type === 'door')!;
    const roomEmit = vi.fn();
    const socketEmit = vi.fn();
    const io = {
      to: vi.fn(() => ({ emit: roomEmit })),
      sockets: { sockets: new Map([['player-socket', { emit: socketEmit }]]) },
    };
    const instance = new GameInstance(io as never, {
      instanceId: 'asterfall-test', gameId: 'game-test', gameTitle: 'Asterfall', maxPlayers: 20,
      isPrivate: false, region: 'test', serverUrl: 'http://localhost', scene,
    }, () => undefined);
    const player = {
      socketId: 'player-socket', userId: 'player-test', username: 'tester', displayName: 'Tester',
      avatar: '', avatarConfig: {} as never, blockedUserIds: [], equippedEmotes: [], lastEmoteAt: 0,
      position: { ...nearbyShard.position }, checkpoint: { ...nearbyShard.position }, rotationY: 0,
      animation: 'idle' as const, score: 0, coins: 0, items: [], lastMoveAt: Date.now(), joinedAt: Date.now(),
    };
    (instance as unknown as { players: Map<string, typeof player> }).players.set(player.socketId, player);

    await instance.handleCollect(player.socketId, nearbyShard.id);
    expect(player.items).toContain(`asterfall:shard:${nearbyShard.id}`);
    expect(player.score).toBe(nearbyShard.points);
    expect(socketEmit).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ type: 'collected', persistent: true, objectId: nearbyShard.id }));
    expect(roomEmit).not.toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ type: 'collected', persistent: true }));
    await instance.handleCollect(player.socketId, nearbyShard.id);
    expect(player.score).toBe(nearbyShard.points);

    player.position = { ...door.position };
    instance.handleInteraction(player.socketId, door.id);
    expect(roomEmit).toHaveBeenCalledWith(expect.any(String), { type: 'door_opened', objectId: door.id });
  });

  it('runs the creator script context with player, instance, and emit support', async () => {
    const sandbox = new ScriptSandbox();
    try {
      const result = await sandbox.run([{
        id: 'public-api', name: 'Public API', enabled: true,
        code: 'ctx.emit("mission.started", { players: ctx.instance.playerCount }); ctx.addScore(ctx.player.score);',
      }], { type: 'collect' }, { score: 7 }, { instance: { playerCount: 2 } });
      expect(result.errors).toEqual([]);
      expect(result.actions).toEqual([
        { type: 'emit', name: 'mission.started', payload: '{"players":2}' },
        { type: 'add_score', value: 7 },
      ]);
    } finally {
      await sandbox.close();
    }
  });
});
