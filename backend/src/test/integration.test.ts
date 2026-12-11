import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { Express } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { DEFAULT_GAME_SETTINGS, INITIAL_SCENE } from '@bloxer/shared';
import { createApp } from '../app.js';
import { backendRootDir } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { Game } from '../models/Game.js';
import { GameProject } from '../models/Project.js';
import { GameServer, GameSession } from '../models/Server.js';
import { User, type UserDocument } from '../models/User.js';
import { DirectMessage } from '../models/Social.js';
import { CreatorEarning, MarketplaceListing, MarketplacePurchase, Payment, WalletTransaction } from '../models/Economy.js';
import { Asset } from '../models/Asset.js';
import { issueAuthSession } from '../services/auth.service.js';
import { creditWallet } from '../services/wallet.service.js';
import { signAccessToken } from '../utils/jwt.js';
import { processNextAIJob } from '../services/aiGeneration.service.js';

let mongo: MongoMemoryServer;
let app: Express;
let counter = 0;

function bearer(user: UserDocument): string {
  return `Bearer ${signAccessToken({ sub: String(user._id), role: user.role, username: user.username })}`;
}

async function makeUser(overrides: Partial<Record<string, unknown>> = {}): Promise<UserDocument> {
  counter += 1;
  return User.create({
    googleId: `google_${counter}`,
    username: `tester_${counter}`,
    usernameLower: `tester_${counter}`,
    displayName: `Tester ${counter}`,
    email: `tester_${counter}@example.com`,
    emailLower: `tester_${counter}@example.com`,
    role: 'creator',
    onboarded: true,
    ...overrides,
  });
}

function publishBody(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Sky Islands',
    description: 'A multiplayer adventure across floating islands.',
    thumbnail: 'https://example.com/thumb.png',
    category: 'Adventure',
    maxPlayers: 20,
    visibility: 'public',
    ageRating: 'all',
    contentDeclarations: [],
    allowPrivateServers: true,
    region: 'auto',
    confirmedRights: true,
    ...overrides,
  };
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDb(mongo.getUri('bloxer-test'));
  await mongoose.syncIndexes();
  app = createApp();
});

afterAll(async () => {
  await disconnectDb();
  await mongo?.stop();
});

beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
});

describe('auth', () => {
  it('returns the signed-in profile for a valid access token', async () => {
    const user = await makeUser();

    const res = await request(app).get('/api/auth/me').set('Authorization', bearer(user));

    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(String(user._id));
    expect(res.body.user.username).toBe(user.username);
    expect(res.body.user).not.toHaveProperty('refreshSessions');
  });

  it('rejects requests without a token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('unauthorized');
  });

  it('rotates refresh tokens and revokes the session when an old token is reused', async () => {
    const user = await makeUser();
    const session = await issueAuthSession(user);

    const first = await request(app)
      .post('/api/auth/refresh')
      .set('X-Client-Native', 'true')
      .send({ refreshToken: session.refreshToken });
    expect(first.status).toBe(200);
    expect(first.body.accessToken).toBeTruthy();
    expect(first.body.refreshToken).toBeTruthy();
    expect(first.body.refreshToken).not.toBe(session.refreshToken);
    expect(first.headers['set-cookie']?.[0]).toContain('bloxer_rt=');

    // Reusing the already-rotated token must be treated as theft.
    const reuse = await request(app).post('/api/auth/refresh').send({ refreshToken: session.refreshToken });
    expect(reuse.status).toBe(401);

    const stored = await User.findById(user._id).lean();
    expect(stored?.refreshSessions ?? []).toHaveLength(0);
  });

  it('does not accept an access token as a refresh token', async () => {
    const user = await makeUser();
    const res = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: bearer(user).slice(7) });
    expect(res.status).toBe(401);
  });
});

describe('direct messages', () => {
  it('stores friend messages, lists them and marks received messages read', async () => {
    const sender = await makeUser();
    const recipient = await makeUser();
    await User.updateOne({ _id: sender._id }, { $addToSet: { friends: recipient._id } });
    await User.updateOne({ _id: recipient._id }, { $addToSet: { friends: sender._id } });

    const sent = await request(app).post(`/api/social/messages/${recipient._id}`).set('Authorization', bearer(sender)).send({ body: 'Hello from Bloxer' });
    expect(sent.status).toBe(201);
    expect(sent.body.body).toBe('Hello from Bloxer');

    const conversations = await request(app).get('/api/social/messages').set('Authorization', bearer(recipient));
    expect(conversations.status).toBe(200);
    expect(conversations.body.items[0].latest.body).toBe('Hello from Bloxer');
    expect(conversations.body.items[0].latest.mine).toBe(false);

    const thread = await request(app).get(`/api/social/messages/${sender._id}`).set('Authorization', bearer(recipient));
    expect(thread.status).toBe(200);
    expect(thread.body.items[0].body).toBe('Hello from Bloxer');
    expect(await DirectMessage.countDocuments({ recipientId: recipient._id, readAt: { $exists: true } })).toBe(1);
  });

  it('does not allow direct messages from non-friends or blocked players', async () => {
    const sender = await makeUser();
    const stranger = await makeUser();
    const notFriends = await request(app).post(`/api/social/messages/${stranger._id}`).set('Authorization', bearer(sender)).send({ body: 'Hello' });
    expect(notFriends.status).toBe(403);

    await User.updateOne({ _id: sender._id }, { $addToSet: { friends: stranger._id, blockedUsers: stranger._id } });
    const blocked = await request(app).post(`/api/social/messages/${stranger._id}`).set('Authorization', bearer(sender)).send({ body: 'Hello again' });
    expect(blocked.status).toBe(403);
  });
});

describe('friend activity', () => {
  it('returns a join target only for a friend in an available public game server', async () => {
    const viewer = await makeUser();
    const friend = await makeUser({ lastSeenAt: new Date() });
    const game = await Game.create({ title: 'Friends Arena', slug: 'friends-arena', creatorId: friend._id, creatorUsername: friend.username, category: 'Adventure', status: 'published', visibility: 'public', scene: INITIAL_SCENE, settings: DEFAULT_GAME_SETTINGS });
    const server = await GameServer.create({ gameId: game._id, instanceId: 'inst_friend_activity', gameTitle: game.title, serverUrl: 'http://127.0.0.1:1', region: 'local', maxPlayers: 10, currentPlayers: 1, status: 'online', isPrivate: false, lastHeartbeat: new Date() });
    await GameSession.create({ userId: friend._id, username: friend.username, gameId: game._id, serverId: server._id, instanceId: server.instanceId, status: 'active' });
    await User.updateOne({ _id: viewer._id }, { $addToSet: { friends: friend._id } });

    const res = await request(app).get('/api/social/friends').set('Authorization', bearer(viewer));
    expect(res.status).toBe(200);
    expect(res.body.items[0]).toMatchObject({ gameTitle: game.title, gameSlug: game.slug, instanceId: server.instanceId });
  });
});

describe('universal emotes', () => {
  it('persists only supported equipped emotes for the authenticated user', async () => {
    const user = await makeUser();
    const saved = await request(app).put('/api/users/me/emotes').set('Authorization', bearer(user)).send({ equippedEmotes: ['wave', 'victory', 'wave'] });
    expect(saved.status).toBe(200);
    expect(saved.body.equippedEmotes).toEqual(['wave', 'victory']);

    const loaded = await request(app).get('/api/users/me/emotes').set('Authorization', bearer(user));
    expect(loaded.status).toBe(200);
    expect(loaded.body.equippedEmotes).toEqual(['wave', 'victory']);

    const rejected = await request(app).put('/api/users/me/emotes').set('Authorization', bearer(user)).send({ equippedEmotes: ['unknown-emote'] });
    expect(rejected.status).toBe(400);
  });
});

describe('studio projects and publishing', () => {
  it('creates, saves and publishes a project, then serves the public game', async () => {
    const creator = await makeUser({ role: 'creator' });

    const created = await request(app)
      .post('/api/projects')
      .set('Authorization', bearer(creator))
      .send({ title: 'Sky Islands', description: 'Floating adventure' });
    expect(created.status).toBe(201);
    const projectId = created.body.id as string;
    expect(projectId).toMatch(/^[a-f0-9]{24}$/);

    const saved = await request(app)
      .patch(`/api/projects/${projectId}`)
      .set('Authorization', bearer(creator))
      .send({ sceneData: INITIAL_SCENE, settings: { ...DEFAULT_GAME_SETTINGS, category: 'Adventure' } });
    expect(saved.status).toBe(200);
    expect(saved.body.version).toBe(2);

    const published = await request(app)
      .post(`/api/projects/${projectId}/publish`)
      .set('Authorization', bearer(creator))
      .send(publishBody());
    expect(published.status).toBe(200);
    expect(published.body.slug).toBe('sky-islands');

    const project = await GameProject.findById(projectId).lean();
    expect(String(project?.publishedGameId)).toBe(published.body.gameId);

    const publicGame = await request(app).get(`/api/games/${published.body.slug}`);
    expect(publicGame.status).toBe(200);
    expect(publicGame.body.title).toBe('Sky Islands');
    expect(publicGame.body.scene.objects.length).toBeGreaterThan(0);
  });

  it('rejects an invalid publish payload', async () => {
    const creator = await makeUser({ role: 'creator' });
    const created = await request(app)
      .post('/api/projects')
      .set('Authorization', bearer(creator))
      .send({ title: 'Validation Test' });

    const res = await request(app)
      .post(`/api/projects/${created.body.id}/publish`)
      .set('Authorization', bearer(creator))
      .send(publishBody({ description: 'short' }));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('validation_error');
  });

  it('rejects a stale Studio save without overwriting the newer project version', async () => {
    const creator = await makeUser({ role: 'creator' });
    const created = await request(app).post('/api/projects').set('Authorization', bearer(creator)).send({ title: 'Versioned Project' });
    const projectId = created.body.id as string;
    const first = await request(app).patch(`/api/projects/${projectId}`).set('Authorization', bearer(creator))
      .send({ title: 'Latest Local Save', expectedVersion: 1 });
    expect(first.status).toBe(200);
    expect(first.body.version).toBe(2);

    const stale = await request(app).patch(`/api/projects/${projectId}`).set('Authorization', bearer(creator))
      .send({ title: 'Stale Copy', expectedVersion: 1 });
    expect(stale.status).toBe(409);
    const project = await GameProject.findById(projectId).lean();
    expect(project?.title).toBe('Latest Local Save');
    expect(project?.version).toBe(2);
  });

  it('does not let another creator publish or edit a project', async () => {
    const owner = await makeUser({ role: 'creator' });
    const other = await makeUser({ role: 'creator' });
    const created = await request(app)
      .post('/api/projects')
      .set('Authorization', bearer(owner))
      .send({ title: 'Owned Project' });

    const edit = await request(app)
      .patch(`/api/projects/${created.body.id}`)
      .set('Authorization', bearer(other))
      .send({ title: 'Stolen' });
    expect(edit.status).toBe(404);

    const publish = await request(app)
      .post(`/api/projects/${created.body.id}/publish`)
      .set('Authorization', bearer(other))
      .send(publishBody());
    expect(publish.status).toBe(404);
  });
});

describe('Gemini AI game builder', () => {
  it('generates and persists a validated Bloxer project version for its owner', async () => {
    const user = await makeUser();
    const created = await request(app).post('/api/projects').set('Authorization', bearer(user)).send({ title: 'AI starter' });
    const sceneData = structuredClone(INITIAL_SCENE);
    sceneData.objects.push({
      id: 'ai_finish', name: 'Finish', kind: 'box', position: { x: 0, y: 1, z: -8 }, rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 4, y: 1, z: 1 }, color: '#22cc88', material: 'neon', transparency: 0, visible: true, physics: 'static', collidable: true, tag: 'finish',
    });
    const definition = {
      title: 'AI Obby', description: 'A generated obstacle course.', assistantMessage: 'Ready to play.',
      developmentPlan: ['Lay out the course', 'Add a finish area'], settings: DEFAULT_GAME_SETTINGS, sceneData,
    };
    const mockFetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(definition) }] } }],
      usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 800, totalTokenCount: 920 },
    }), { status: 200, headers: { 'content-type': 'application/json' } })));
    vi.stubGlobal('fetch', mockFetch);
    try {
      const requestId = '10111111-1111-4111-8111-111111111111';
      const result = await request(app).post(`/api/projects/${created.body.id}/ai`)
        .set('Authorization', bearer(user)).send({ prompt: 'Create a small obby with a finish platform', operation: 'generate', confirmed: true, requestId });
      expect(result.status).toBe(202);
      expect(result.body.status).toBe('queued');
      expect(result.body.tokenCost).toBe(30);
      expect(result.body.tokenBalance).toBe(20);
      const duplicate = await request(app).post(`/api/projects/${created.body.id}/ai`)
        .set('Authorization', bearer(user)).send({ prompt: 'Create a small obby with a finish platform', operation: 'generate', confirmed: true, requestId });
      expect(duplicate.status).toBe(202);
      expect(duplicate.body.jobId).toBe(result.body.jobId);
      expect(await (await import('../models/AIGeneration.js')).AIGeneration.countDocuments({ projectId: created.body.id })).toBe(1);
      await processNextAIJob();
      const completed = await request(app).get(`/api/projects/${created.body.id}/ai/jobs/${result.body.jobId}`).set('Authorization', bearer(user));
      expect(completed.status).toBe(200);
      expect(completed.body.status).toBe('succeeded');
      expect(completed.body.progress).toBe(100);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const saved = await GameProject.findOne({ _id: created.body.id, ownerId: user._id });
      expect(saved?.title).toBe('AI Obby');
      expect(saved?.aiMemory?.currentPlan).toEqual(['Lay out the course', 'Add a finish area']);
      expect(saved?.aiMemory?.architectureSummary).toContain(`${sceneData.objects.length} objects`);
      expect(saved?.aiMemory?.lastPrompt).toBe('Create a small obby with a finish platform');
      expect(saved?.version).toBe(2);
      expect(await (await import('../models/Project.js')).GameVersion.countDocuments({ projectId: created.body.id })).toBe(2);

      const edit = await request(app).post(`/api/projects/${created.body.id}/ai`)
        .set('Authorization', bearer(user)).send({ prompt: 'Make the world brighter', operation: 'edit', confirmed: true, requestId: '20222222-2222-4222-8222-222222222222' });
      expect(edit.status, JSON.stringify(edit.body)).toBe(202);
      await processNextAIJob();
      const editCompleted = await request(app).get(`/api/projects/${created.body.id}/ai/jobs/${edit.body.jobId}`).set('Authorization', bearer(user));
      expect(editCompleted.body.status).toBe('succeeded');
      const editRequest = JSON.parse(String(mockFetch.mock.calls[1]?.[1]?.body));
      const editPrompt = editRequest.contents.at(-1).parts[0].text as string;
      expect(editPrompt).toContain('Persistent project development memory');
      expect(editPrompt).toContain('Bounded current project context');
      const savedEdit = await GameProject.findOne({ _id: created.body.id, ownerId: user._id });
      expect(savedEdit?.aiMemory?.previousChanges).toContain('Ready to play.');
      expect(await (await import('../models/Project.js')).GameVersion.countDocuments({ projectId: created.body.id })).toBe(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects a project owned by someone else without calling Gemini', async () => {
    const owner = await makeUser();
    const other = await makeUser();
    const created = await request(app).post('/api/projects').set('Authorization', bearer(owner)).send({ title: 'Private project' });
    const mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
    try {
      const result = await request(app).post(`/api/projects/${created.body.id}/ai`)
        .set('Authorization', bearer(other)).send({ prompt: 'Make it a brighter world', operation: 'edit', confirmed: true, requestId: '30333333-3333-4333-8333-333333333333' });
      expect(result.status).toBe(404);
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('profiles', () => {
  it('returns game cards with creator data required by the profile renderer', async () => {
    const creator = await makeUser({ avatar: '' });
    await Game.create({
      title: 'Profile game', slug: `profile-game-${Date.now()}`, description: 'A test game',
      creatorId: creator._id, creatorUsername: creator.username, category: 'Adventure',
      status: 'published', visibility: 'public', scene: INITIAL_SCENE, settings: DEFAULT_GAME_SETTINGS,
    });

    const res = await request(app).get(`/api/users/${creator.username}`).set('Authorization', bearer(creator));
    expect(res.status).toBe(200);
    expect(res.body.avatar).toBe('');
    expect(res.body.games).toHaveLength(1);
    expect(res.body.games[0].creator).toMatchObject({
      id: String(creator._id), username: creator.username, displayName: creator.displayName,
    });
    expect(res.body.games[0].favorites).toBe(0);
  });

  it('returns an empty games collection for a profile without published games', async () => {
    const creator = await makeUser({ avatar: '' });
    const res = await request(app).get(`/api/users/${creator.username}`).set('Authorization', bearer(creator));
    expect(res.status).toBe(200);
    expect(res.body.avatar).toBe('');
    expect(res.body.games).toEqual([]);
    expect(res.body.creatorStats).toMatchObject({ games: 0, followers: 0 });
  });
});

describe('matchmaking', () => {
  async function makePublishedGame(creator: UserDocument) {
    return Game.create({
      title: 'Co-op Arena',
      slug: `co-op-arena-${Date.now()}`,
      description: 'Arena',
      creatorId: creator._id,
      creatorUsername: creator.username,
      category: 'Adventure',
      status: 'published',
      visibility: 'public',
      maxPlayers: 10,
      scene: INITIAL_SCENE,
      settings: DEFAULT_GAME_SETTINGS,
      publishedAt: new Date(),
    });
  }

  it('allocates an existing online server and records the session', async () => {
    const creator = await makeUser();
    const player = await makeUser();
    const game = await makePublishedGame(creator);
    const server = await GameServer.create({
      gameId: game._id,
      instanceId: 'inst_test_allocated',
      gameTitle: game.title,
      serverUrl: 'http://127.0.0.1:1',
      region: 'local',
      maxPlayers: 10,
      currentPlayers: 0,
      status: 'online',
      isPrivate: false,
      lastHeartbeat: new Date(),
    });

    const joined = await request(app)
      .post(`/api/games/${game._id}/join`)
      .set('Authorization', bearer(player))
      .send({});
    expect(joined.status).toBe(200);
    expect(joined.body.instanceId).toBe(server.instanceId);
    expect(joined.body.socketUrl).toBe('http://127.0.0.1:1');
    expect(joined.body.token).toBeTruthy();

    const session = await GameSession.findOne({ userId: player._id, instanceId: server.instanceId }).lean();
    expect(session?.status).toBe('active');

    const left = await request(app)
      .post(`/api/games/${game._id}/leave`)
      .set('Authorization', bearer(player))
      .send({ instanceId: server.instanceId });
    expect(left.status).toBe(200);

    const closed = await GameSession.findOne({ userId: player._id, instanceId: server.instanceId }).lean();
    expect(closed?.status).toBe('left');
    expect(closed?.leftAt).toBeTruthy();
  });

  it('rejects joining a game that is not published', async () => {
    const creator = await makeUser();
    const player = await makeUser();
    const game = await Game.create({
      title: 'Draft Game',
      slug: `draft-${Date.now()}`,
      creatorId: creator._id,
      creatorUsername: creator.username,
      category: 'Adventure',
      status: 'draft',
      scene: INITIAL_SCENE,
      settings: DEFAULT_GAME_SETTINGS,
    });

    const res = await request(app)
      .post(`/api/games/${game._id}/join`)
      .set('Authorization', bearer(player))
      .send({});
    expect(res.status).toBe(404);
  });

  it('rejects joining a private server by instance id without an invite code', async () => {
    const creator = await makeUser();
    const player = await makeUser();
    const game = await makePublishedGame(creator);
    await GameServer.create({ gameId: game._id, instanceId: 'inst_private_only', gameTitle: game.title, serverUrl: 'http://127.0.0.1:1', region: 'local', maxPlayers: 10, currentPlayers: 1, status: 'online', isPrivate: true, inviteCode: 'ABC1234', lastHeartbeat: new Date() });

    const res = await request(app).post(`/api/games/${game._id}/join`).set('Authorization', bearer(player)).send({ instanceId: 'inst_private_only' });
    expect(res.status).toBe(404);
  });

  it('maps an instance manager 404 to a service failure instead of a missing game', async () => {
    const creator = await makeUser();
    const player = await makeUser();
    const game = await makePublishedGame(creator);
    const mockFetch = vi.fn().mockResolvedValue(new Response('route not found', { status: 404 }));
    vi.stubGlobal('fetch', mockFetch);
    try {
      const res = await request(app)
        .post(`/api/games/${game._id}/join`)
        .set('Authorization', bearer(player))
        .send({});
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('unavailable');
      expect(res.body.error).toContain('(404)');
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(String(mockFetch.mock.calls[0]?.[0])).toContain('/internal/instances');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('registers an instance manager success and returns playable connection information', async () => {
    const creator = await makeUser();
    const player = await makeUser();
    const game = await makePublishedGame(creator);
    const serverUrl = 'https://games.example.test';
    const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      instanceId: 'inst_manager_created', gameId: String(game._id), serverUrl, maxPlayers: 10, currentPlayers: 0, inviteCode: null,
    }), { status: 201, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', mockFetch);
    try {
      const joined = await request(app)
        .post(`/api/games/${game._id}/join`)
        .set('Authorization', bearer(player))
        .send({});
      expect(joined.status).toBe(200);
      expect(joined.body.instanceId).toBe('inst_manager_created');
      expect(joined.body.socketUrl).toBe(serverUrl);
      expect(joined.body.server.instanceId).toBe('inst_manager_created');
      expect(joined.body.token).toBeTruthy();
      const registered = await GameServer.findOne({ instanceId: 'inst_manager_created' }).lean();
      expect(registered?.gameId.toString()).toBe(String(game._id));
      expect(registered?.status).toBe('online');
      expect(mockFetch).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('wallet ledger and Paystack webhook', () => {
  it('credits exactly once for a repeated ledger reference', async () => {
    const user = await makeUser();
    const input = {
      userId: String(user._id),
      amount: 500,
      type: 'topup' as const,
      reference: 'ledger:idempotent:1',
      description: 'Test top-up',
    };

    const first = await creditWallet(input);
    const second = await creditWallet(input);

    expect(first.duplicate).toBe(false);
    expect(first.balance).toBe(500);
    expect(second.duplicate).toBe(true);
    expect(second.balance).toBe(500);

    const stored = await User.findById(user._id).lean();
    expect(stored?.walletBalance).toBe(500);
    expect(await WalletTransaction.countDocuments({ reference: input.reference })).toBe(1);
  });

  it('rejects an unsigned/invalidly signed webhook', async () => {
    const res = await request(app)
      .post('/api/wallet/webhook')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', 'deadbeef')
      .send(JSON.stringify({ event: 'charge.success', data: { reference: 'unknown' } }));

    expect(res.status).toBe(401);
  });

  it('accepts a correctly signed webhook and stays idempotent for successful payments', async () => {
    const user = await makeUser();
    const reference = 'paystack_ref_success';
    await Payment.create({
      userId: user._id,
      reference,
      amount: 1000,
      amountKobo: 100_000,
      currency: 'NGN',
      currencyAmount: 500,
      packageId: 'starter',
      status: 'success',
      verifiedAt: new Date(),
    });

    const raw = JSON.stringify({ event: 'charge.success', data: { reference, status: 'success' } });
    const signature = crypto
      .createHmac('sha512', process.env.PAYSTACK_SECRET_KEY ?? '')
      .update(raw)
      .digest('hex');

    const res = await request(app)
      .post('/api/wallet/webhook')
      .set('Content-Type', 'application/json')
      .set('x-paystack-signature', signature)
      .send(raw);

    expect(res.status).toBe(200);
    expect(res.body.received).toBe(true);

    const stored = await User.findById(user._id).lean();
    expect(stored?.walletBalance).toBe(0);
    expect(await WalletTransaction.countDocuments({ reference: `paystack:${reference}` })).toBe(0);
  });
});

describe('creator cosmetic marketplace', () => {
  it('reviews GLB listings, charges Blox once and equips the owned item on the universal avatar', async () => {
    const creator = await makeUser({ role: 'creator' });
    const buyer = await makeUser({ walletBalance: 100 });
    const admin = await makeUser({ role: 'administrator' });
    let assetId = '';
    try {
      const upload = await request(app).post('/api/assets/marketplace-upload').set('Authorization', bearer(creator))
        .field('name', 'Orbit glasses')
        .attach('file', Buffer.from([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00]), { filename: 'orbit.glb', contentType: 'model/gltf-binary' });
      expect(upload.status).toBe(201);
      assetId = upload.body.id as string;
      const asset = await Asset.findById(assetId).select('+privateStorageKey');
      expect(asset?.permissions).toBe('private');
      expect(asset?.storageUrl).toContain(`/api/marketplace/models/${assetId}`);
      expect((await request(app).get(`/api/marketplace/models/${assetId}`)).status).toBe(404);

      const submitted = await request(app).post('/api/marketplace').set('Authorization', bearer(creator)).send({
        assetId, title: 'Orbit glasses', description: 'A compact pair of glasses.', slot: 'eyewear', priceBlox: 40, rightsConfirmed: true,
      });
      expect(submitted.status).toBe(201);
      expect(submitted.body.listing.status).toBe('pending');
      const listingId = submitted.body.listing._id as string;
      const pending = await request(app).get('/api/admin/marketplace/pending').set('Authorization', bearer(admin));
      expect(pending.status).toBe(200);
      expect(pending.body.items).toHaveLength(1);
      expect((await request(app).get(`/api/admin/marketplace/${submitted.body.listing._id}/model`).set('Authorization', bearer(admin))).status).toBe(200);
      expect((await request(app).get(`/api/admin/marketplace/${submitted.body.listing._id}/model`).set('Authorization', bearer(creator))).status).toBe(403);
      const approved = await request(app).patch(`/api/admin/marketplace/${listingId}`).set('Authorization', bearer(admin))
        .send({ status: 'active', reviewNote: 'Approved' });
      expect(approved.status).toBe(200);
      expect((await Asset.findById(assetId))?.permissions).toBe('public');
      const served = await request(app).get(`/api/marketplace/models/${assetId}`).buffer(true).parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      });
      expect(served.status).toBe(200);
      expect(served.body).toEqual(Buffer.from([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00]));

      const purchase = await request(app).post(`/api/marketplace/${listingId}/purchase`).set('Authorization', bearer(buyer)).send({});
      expect(purchase.status).toBe(200);
      expect((await User.findById(buyer._id))?.walletBalance).toBe(60);
      expect((await User.findById(buyer._id))?.ownedCosmetics.map(String)).toContain(listingId);
      expect(await MarketplacePurchase.countDocuments({ buyerId: buyer._id, listingId })).toBe(1);
      expect(await CreatorEarning.countDocuments({ creatorId: creator._id, sourceType: 'marketplace_purchase', status: 'pending' })).toBe(1);

      const savedAvatar = await request(app).put('/api/users/me/avatar').set('Authorization', bearer(buyer)).send({
        rig: 'bloxer-mini-v1', characterAssetId: 'kenney:kenney-mini-characters:character-male-a', skinColor: '#d89a70',
        outfitColor: '#2563eb', accessories: [{ listingId }],
      });
      expect(savedAvatar.status).toBe(200);
      expect(savedAvatar.body.avatarConfig.accessories).toEqual([{ listingId, slot: 'eyewear', assetUrl: upload.body.url }]);
      const duplicate = await request(app).post(`/api/marketplace/${listingId}/purchase`).set('Authorization', bearer(buyer)).send({});
      expect(duplicate.status).toBe(409);
    } finally {
      if (assetId) await fsp.unlink(path.join(backendRootDir, 'storage', 'marketplace-private', `${assetId}.glb`)).catch(() => undefined);
    }
  });
});

describe('resource packs and assets', () => {
  it('serves a manifest with real files', async () => {
    const res = await request(app).get('/api/assets/manifest');

    expect(res.status).toBe(200);
    expect(res.body.version).toBeTruthy();
    expect(res.body.packs.length).toBeGreaterThan(0);
    expect(res.body.files.length).toBeGreaterThan(0);
    expect(res.body.totalSize).toBeGreaterThan(0);
    expect(res.body.files.every((f: { sha256?: string }) => /^[a-f0-9]{64}$/.test(f.sha256 ?? ''))).toBe(true);
  });

  it('lists stock assets', async () => {
    const res = await request(app).get('/api/assets?pageSize=60');

    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.total).toBeGreaterThan(0);
    expect(res.body.items.some((a: { source: string }) => a.source === 'stock')).toBe(true);
  });

  it('downloads a manifest file and rejects path traversal', async () => {
    const manifest = await request(app).get('/api/assets/manifest');
    const file = manifest.body.files[0] as { path: string; mime: string };

    const download = await request(app).get(`/api/assets/file/${file.path}`);
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toContain(file.mime.split('/')[0]);

    const traversal = await request(app).get('/api/assets/file/..%2f..%2fpackage.json');
    expect(traversal.status).toBe(404);
  });
});
