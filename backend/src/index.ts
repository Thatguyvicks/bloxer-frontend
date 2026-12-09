import http from 'node:http';
import { createApp } from './app.js';
import { connectDb } from './config/db.js';
import { getEnv } from './config/env.js';
import { initNotificationSocket } from './sockets/notifications.js';
import { ensureDirs } from './services/resources.service.js';
import { reconcileServers } from './services/matchmaking.service.js';
import { releaseMatureEarnings } from './services/wallet.service.js';
import { GameSession } from './models/Server.js';
import { closeRedis } from './config/redis.js';
import { closeNotificationSocket } from './sockets/notifications.js';
import { startAIGenerationWorker, stopAIGenerationWorker } from './services/aiGeneration.service.js';
import { attachGameServer, shutdownGameServer } from './game-servers/runtime.js';

async function main() {
  const env = getEnv();
  await connectDb();
  await ensureDirs();
  startAIGenerationWorker();

  const app = createApp();
  const server = http.createServer(app);
  initNotificationSocket(server, env.CLIENT_URL);

  if (env.GAME_SERVER_EMBEDDED) {
    const configured = env.GAME_SERVER_PUBLIC_URL.trim();
    const isLocalUrl = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(configured);
    const publicUrl = (configured && !isLocalUrl ? configured : env.BACKEND_URL).replace(/\/$/, '');
    attachGameServer(server, {
      publicUrl,
      allowedOrigins: [
        env.CLIENT_URL,
        'capacitor://localhost',
        'ionic://localhost',
        'http://localhost',
        'https://localhost',
      ],
    });
    console.log(`[bloxer] Embedded game server enabled (public: ${publicUrl})`);
  }

  server.listen(env.PORT, () => {
    console.log(`[bloxer] API listening on http://localhost:${env.PORT}`);
    console.log(`[bloxer] Environment: ${env.NODE_ENV}`);
  });

  const reconcileTimer = setInterval(() => {
    reconcileServers().catch((err) => console.warn('[bloxer] Reconcile failed:', err.message));
  }, 15_000);
  reconcileTimer.unref();

  const earningsTimer = setInterval(() => {
    releaseMatureEarnings().catch((err) => console.warn('[bloxer] Earnings release failed:', err.message));
  }, 60 * 60 * 1000);
  earningsTimer.unref();

  const sessionCleanupTimer = setInterval(async () => {
    try {
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const stale = await GameSession.find({
        status: 'active',
        joinedAt: { $lt: cutoff },
      })
        .select('_id instanceId joinedAt')
        .limit(500)
        .lean();
      if (stale.length) {
        await GameSession.updateMany(
          { _id: { $in: stale.map((s) => s._id) } },
          {
            $set: { status: 'left', leftAt: new Date() },
            $inc: { durationSeconds: 0 },
          },
        );
      }
    } catch (err) {
      console.warn('[bloxer] Session cleanup failed:', (err as Error).message);
    }
  }, 10 * 60 * 1000);
  sessionCleanupTimer.unref();

  const shutdown = async (signal: string) => {
    console.log(`[bloxer] ${signal} received, shutting down`);
    clearInterval(reconcileTimer);
    clearInterval(earningsTimer);
    clearInterval(sessionCleanupTimer);
    stopAIGenerationWorker();
    if (env.GAME_SERVER_EMBEDDED) await shutdownGameServer().catch(() => undefined);
    await closeNotificationSocket().catch(() => undefined);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeRedis().catch(() => undefined);
    const mongoose = await import('mongoose');
    await mongoose.disconnect().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[bloxer] Fatal startup error:', err);
  process.exit(1);
});
