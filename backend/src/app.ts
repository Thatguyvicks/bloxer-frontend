import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import path from 'node:path';
import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import gameRoutes from './routes/game.routes.js';
import projectRoutes from './routes/project.routes.js';
import assetRoutes from './routes/asset.routes.js';
import walletRoutes from './routes/wallet.routes.js';
import creatorRoutes from './routes/creator.routes.js';
import socialRoutes from './routes/social.routes.js';
import adminRoutes from './routes/admin.routes.js';
import aiRoutes from './routes/ai.routes.js';
import marketplaceRoutes from './routes/marketplace.routes.js';
import { paystackWebhook } from './controllers/wallet.controller.js';
import { errorHandler, notFoundHandler } from './utils/http.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { getEnv, isDev } from './config/env.js';
import { getSettings } from './models/Social.js';
import { cacheGet, cacheSet } from './config/redis.js';
import { uploadsRoot } from './services/resources.service.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const allowedOrigins = new Set(
    [
      getEnv().CLIENT_URL,
      'capacitor://localhost',
      'ionic://localhost',
      'http://localhost',
      'https://localhost',
    ].map((u) => u.replace(/\/$/, '')),
  );

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin.replace(/\/$/, ''))) return callback(null, true);
        if (isDev() && /^https?:\/\/localhost(:\d+)?$/.test(origin)) return callback(null, true);
        return callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Client-Native', 'X-Paystack-Signature'],
      exposedHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length'],
      maxAge: 86400,
    }),
  );

  // Paystack webhook must receive the exact raw bytes before JSON parsing.
  app.post(
    '/api/wallet/webhook',
    express.raw({ type: '*/*', limit: '1mb' }),
    paystackWebhook,
  );

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());
  if (isDev()) app.use(morgan('dev'));

  app.use('/uploads', express.static(uploadsRoot, {
    maxAge: '30d',
    immutable: true,
    index: false,
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  }));

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'bloxer-api',
      version: (process.env.RAILWAY_GIT_COMMIT_SHA ?? process.env.GIT_COMMIT_SHA ?? '').slice(0, 12) || null,
      gameServerMode: getEnv().GAME_SERVER_EMBEDDED ? 'embedded' : 'pool',
      time: new Date().toISOString(),
    });
  });

  app.use('/api', apiLimiter);

  // Maintenance mode guard (admins and auth remain available).
  app.use('/api', async (req, res, next) => {
    if (req.path.startsWith('/auth') || req.path.startsWith('/admin') || req.path.startsWith('/wallet/webhook')) {
      next();
      return;
    }
    try {
      let settings = await cacheGet<{ maintenanceMode: boolean; maintenanceMessage: string }>('settings:public');
      if (!settings) {
        const doc = await getSettings();
        settings = {
          maintenanceMode: doc?.maintenanceMode ?? false,
          maintenanceMessage: doc?.maintenanceMessage ?? '',
        };
        await cacheSet('settings:public', settings, 15);
      }
      if (settings.maintenanceMode) {
        res.status(503).json({ error: settings.maintenanceMessage || 'Maintenance mode', code: 'maintenance' });
        return;
      }
    } catch {
      /* never block traffic if settings lookup fails */
    }
    next();
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/games', gameRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api/assets', assetRoutes);
  app.use('/api/wallet', walletRoutes);
  app.use('/api/creator', creatorRoutes);
  app.use('/api/social', socialRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/marketplace', marketplaceRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

export const uploadsDir = path.resolve(uploadsRoot);
