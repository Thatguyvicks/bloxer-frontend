import http from 'node:http';
import crypto from 'node:crypto';
import { randomUUID } from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { Server as SocketServer } from 'socket.io';
import { z } from 'zod';
import { getEnv, isDev } from '../config/env.js';
import { connectDb } from '../config/db.js';
import { verifyInstanceToken, type InstanceClaims } from '../utils/jwt.js';
import { sceneSchema } from '../validators/schemas.js';
import { GameInstance } from './instance.js';
import { GameServer } from '../models/Server.js';
import type { SceneData } from '@bloxer/shared';
import { SOCKET_EVENTS } from '@bloxer/shared';

const instances = new Map<string, GameInstance>();
let io: SocketServer;
const env = getEnv();
// Railway (and most PaaS hosts) inject PORT and expect the process to bind it.
// Locally GAME_SERVER_PORT is set in backend/.env, so it still wins there.
const onRailway = Boolean(
  process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_SERVICE_ID || process.env.RAILWAY_PUBLIC_DOMAIN,
);
const port = onRailway && process.env.PORT ? Number(process.env.PORT) : env.GAME_SERVER_PORT;
// On Railway derive the public hostname automatically so clients receive a
// reachable WebSocket URL even when GAME_SERVER_PUBLIC_URL was not configured.
const railwayDomain = (process.env.RAILWAY_PUBLIC_DOMAIN ?? '').trim();
const configuredPublicUrl = env.GAME_SERVER_PUBLIC_URL.trim();
const publicUrl =
  configuredPublicUrl && !(railwayDomain && /^http:\/\/(localhost|127\.0\.0\.1)/i.test(configuredPublicUrl))
    ? configuredPublicUrl
    : railwayDomain
      ? `https://${railwayDomain}`
      : isDev()
        ? `http://localhost:${port}`
        : env.GAME_SERVER_URL;

const createSchema = z.object({
  gameId: z.string().regex(/^[a-f0-9]{24}$/i),
  gameTitle: z.string().min(1).max(80),
  maxPlayers: z.number().int().min(1).max(100),
  isPrivate: z.boolean().optional().default(false),
  inviteCode: z.string().max(20).nullable().optional(),
  region: z.string().max(40).optional().default('local'),
  scene: sceneSchema,
  createdBy: z.string().optional(),
});

function secretOk(header: string | string[] | undefined): boolean {
  const supplied = Array.isArray(header) ? header[0] : header;
  if (!supplied) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(env.GAME_SERVER_SECRET);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function main() {
  await connectDb();

  const app = express();
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(express.json({ limit: '10mb' }));

  const allowed = [env.CLIENT_URL, 'capacitor://localhost', 'ionic://localhost', 'http://localhost', 'https://localhost'];
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || allowed.some((a) => origin.startsWith(a)) || (isDev() && origin.startsWith('http://localhost'))) {
          cb(null, true);
        } else cb(new Error('Origin not allowed'));
      },
      credentials: true,
    }),
  );

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'bloxer-game-server',
      region: env.GAME_SERVER_REGION,
      instances: instances.size,
      players: Array.from(instances.values()).reduce((a, i) => a + i.playerCount, 0),
      uptime: process.uptime(),
      time: new Date().toISOString(),
    });
  });

  app.use('/internal', (req, res, next) => {
    if (req.path === '/ping') {
      next();
      return;
    }
    if (!secretOk(req.headers['x-game-server-secret'])) {
      res.status(401).json({ error: 'Invalid internal credentials' });
      return;
    }
    next();
  });

  app.get('/internal/ping', (_req, res) => res.json({ ok: true }));

  app.post('/internal/instances', async (req, res) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid instance payload', details: parsed.error.issues });
      return;
    }
    const data = parsed.data;
    const instanceId = `inst_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const instance = new GameInstance(
      io,
      {
        instanceId,
        gameId: data.gameId,
        gameTitle: data.gameTitle,
        maxPlayers: data.maxPlayers,
        isPrivate: data.isPrivate,
        inviteCode: data.isPrivate ? data.inviteCode ?? null : null,
        region: data.region || env.GAME_SERVER_REGION,
        serverUrl: publicUrl,
        scene: data.scene as unknown as SceneData,
        createdBy: data.createdBy,
      },
      (id) => instances.delete(id),
    );
    instances.set(instanceId, instance);
    await instance.init();
    res.status(201).json({
      instanceId,
      gameId: data.gameId,
      serverUrl: publicUrl,
      maxPlayers: data.maxPlayers,
      currentPlayers: 0,
      inviteCode: data.isPrivate ? data.inviteCode ?? null : null,
    });
  });

  app.get('/internal/instances', (req, res) => {
    const gameId = req.query.gameId as string | undefined;
    const items = Array.from(instances.values())
      .map((i) => i.summary)
      .filter((i) => !gameId || i.gameId === gameId);
    res.json({ items });
  });

  app.delete('/internal/instances/:id', async (req, res) => {
    const instance = instances.get(req.params.id);
    if (!instance) {
      res.status(404).json({ error: 'Instance not found' });
      return;
    }
    await instance.shutdown('admin');
    res.json({ ok: true });
  });

  app.post('/internal/instances/:id/leave', async (req, res) => {
    const instance = instances.get(req.params.id);
    if (!instance) {
      res.status(404).json({ error: 'Instance not found' });
      return;
    }
    const userId = String(req.body?.userId ?? '');
    if (!userId) {
      res.status(400).json({ error: 'userId required' });
      return;
    }
    await instance.removePlayerByUserId(userId);
    res.json({ ok: true });
  });

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

  const server = http.createServer(app);
  io = new SocketServer(server, {
    path: '/socket.io',
    cors: {
      origin: (origin, cb) => {
        if (!origin || allowed.some((a) => origin.startsWith(a)) || (isDev() && origin.startsWith('http://localhost'))) {
          cb(null, true);
        } else cb(new Error('Origin not allowed'));
      },
      credentials: true,
    },
    pingInterval: 10_000,
    pingTimeout: 15_000,
    maxHttpBufferSize: 100_000,
  });

  io.use((socket, next) => {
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

  io.on('connection', async (socket) => {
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
    socket.on(SOCKET_EVENTS.CHAT, (payload) => {
      instance.handleChat(socket.id, typeof payload === 'string' ? payload : payload?.message);
    });
    socket.on(SOCKET_EVENTS.EVENT, (payload) => {
      if (payload?.type === 'collect' && typeof payload.objectId === 'string') {
        void instance.handleCollect(socket.id, payload.objectId);
      }
    });
    socket.on('disconnect', () => {
      void instance.removePlayer(socket.id);
    });
  });

  server.listen(port, () => {
    console.log(`[game-server] listening on :${port} (public: ${publicUrl}) region=${env.GAME_SERVER_REGION}`);
    if (!env.GAME_SERVER_PUBLIC_URL && !railwayDomain && !isDev()) {
      console.warn('[game-server] GAME_SERVER_PUBLIC_URL is not set; clients will connect to GAME_SERVER_URL');
    }
  });

  const heartbeat = setInterval(async () => {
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

  const shutdown = async (signal: string) => {
    console.log(`[game-server] ${signal}, closing ${instances.size} instances`);
    clearInterval(heartbeat);
    await Promise.all(Array.from(instances.values()).map((i) => i.shutdown('shutdown')));
    await new Promise<void>((resolve) => server.close(() => resolve()));
    const mongoose = await import('mongoose');
    await mongoose.disconnect().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[game-server] fatal:', err);
  process.exit(1);
});
