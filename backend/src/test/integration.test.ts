import crypto from 'node:crypto';
import type { Express } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { DEFAULT_GAME_SETTINGS, INITIAL_SCENE } from '@bloxer/shared';
import { createApp } from '../app.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { Game } from '../models/Game.js';
import { GameProject } from '../models/Project.js';
import { GameServer, GameSession } from '../models/Server.js';
import { User, type UserDocument } from '../models/User.js';
import { Payment, WalletTransaction } from '../models/Economy.js';
import { issueAuthSession } from '../services/auth.service.js';
import { creditWallet } from '../services/wallet.service.js';
import { signAccessToken } from '../utils/jwt.js';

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
      settings: DEFAULT_GAME_SETTINGS, sceneData,
    };
    const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(definition) }] } }],
      usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 800, totalTokenCount: 920 },
    }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', mockFetch);
    try {
      const result = await request(app).post(`/api/projects/${created.body.id}/ai`)
        .set('Authorization', bearer(user)).send({ prompt: 'Create a small obby with a finish platform', operation: 'generate', confirmed: true });
      expect(result.status).toBe(200);
      expect(result.body.title).toBe('AI Obby');
      expect(result.body.sceneData.objects.some((object: { id: string }) => object.id === 'ai_finish')).toBe(true);
      expect(result.body.usage.totalTokens).toBe(920);
      expect(result.body.tokenCost).toBe(30);
      expect(result.body.tokenBalance).toBe(20);
      const saved = await GameProject.findOne({ _id: created.body.id, ownerId: user._id });
      expect(saved?.title).toBe('AI Obby');
      expect(saved?.version).toBe(2);
      expect(await (await import('../models/Project.js')).GameVersion.countDocuments({ projectId: created.body.id })).toBe(2);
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
        .set('Authorization', bearer(other)).send({ prompt: 'Make it a brighter world', operation: 'edit', confirmed: true });
      expect(result.status).toBe(404);
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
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
