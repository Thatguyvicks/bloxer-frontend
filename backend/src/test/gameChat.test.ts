import { describe, expect, it, vi } from 'vitest';
import type { Server as SocketServer } from 'socket.io';
import { GameInstance, sanitizeGameChatMessage } from '../game-servers/instance.js';
import type { SceneData } from '@bloxer/shared';

describe('in-game chat moderation', () => {
  it('normalizes text, strips markup and control characters, and caps message length', () => {
    expect(sanitizeGameChatMessage('  hello\u0000 <script>alert(1)</script>\u200b world  ')).toBe('hello world');
    expect(sanitizeGameChatMessage('x'.repeat(240))).toHaveLength(200);
    expect(sanitizeGameChatMessage('\u0000 \u200b ')).toBe('');
  });

  it('honors either player’s block list and drops rapid repeat messages', () => {
    const deliveries: Array<{ room: string; event: string; payload: unknown }> = [];
    const io = { to: (room: string) => ({ emit: (event: string, payload: unknown) => deliveries.push({ room, event, payload }) }) } as unknown as SocketServer;
    const instance = new GameInstance(io, {
      instanceId: 'chat_test', gameId: '111111111111111111111111', gameTitle: 'Chat test', maxPlayers: 8,
      isPrivate: false, region: 'test', serverUrl: 'http://localhost', scene: { objects: [], world: {} } as SceneData,
    }, vi.fn());
    const runtime = instance as unknown as { players: Map<string, { socketId: string; userId: string; username: string; blockedUserIds: string[] }> };
    runtime.players.set('sender', { socketId: 'sender', userId: 'user_a', username: 'A', blockedUserIds: ['user_c'] });
    runtime.players.set('receiver', { socketId: 'receiver', userId: 'user_b', username: 'B', blockedUserIds: ['user_a'] });
    runtime.players.set('blocked', { socketId: 'blocked', userId: 'user_c', username: 'C', blockedUserIds: [] });

    instance.handleChat('sender', 'hello');
    expect(deliveries.map((item) => item.room)).toEqual(['sender']);
    instance.handleChat('sender', 'spam');
    expect(deliveries).toHaveLength(1);
  });
});
