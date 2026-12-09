import http from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { getEnv, isDev } from '../config/env.js';
import { connectDb } from '../config/db.js';
import {
  attachGameServer,
  createInstance,
  createInstanceSchema,
  gameServerStats,
  hasInstance,
  listInstances,
  removePlayer,
  shutdownGameServer,
  shutdownInstance,
} from './runtime.js';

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
    const stats = gameServerStats();
    res.json({
      ok: true,
      service: 'bloxer-game-server',
      region: env.GAME_SERVER_REGION,
      instances: stats.instances,
      players: stats.players,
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
    const parsed = createInstanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid instance payload', details: parsed.error.issues });
      return;
    }
    try {
      const instance = await createInstance(parsed.data);
      res.status(201).json(instance);
    } catch (err) {
      console.error('[game-server] create instance failed:', (err as Error).message);
      res.status(500).json({ error: 'Could not create instance' });
    }
  });

  app.get('/internal/instances', (req, res) => {
    const gameId = req.query.gameId as string | undefined;
    res.json({ items: listInstances(gameId) });
  });

  app.delete('/internal/instances/:id', async (req, res) => {
    const removed = await shutdownInstance(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Instance not found' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/internal/instances/:id/leave', async (req, res) => {
    if (!hasInstance(req.params.id)) {
      res.status(404).json({ error: 'Instance not found' });
      return;
    }
    const userId = String(req.body?.userId ?? '');
    if (!userId) {
      res.status(400).json({ error: 'userId required' });
      return;
    }
    await removePlayer(req.params.id, userId);
    res.json({ ok: true });
  });

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

  const server = http.createServer(app);
  attachGameServer(server, { publicUrl, allowedOrigins: allowed });

  server.listen(port, () => {
    console.log(`[game-server] listening on :${port} (public: ${publicUrl}) region=${env.GAME_SERVER_REGION}`);
    if (!env.GAME_SERVER_PUBLIC_URL && !railwayDomain && !isDev()) {
      console.warn('[game-server] GAME_SERVER_PUBLIC_URL is not set; clients will connect to GAME_SERVER_URL');
    }
  });

  const shutdown = async (signal: string) => {
    console.log(`[game-server] ${signal}, closing instances`);
    await shutdownGameServer();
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
