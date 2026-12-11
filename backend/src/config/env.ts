import { config as loadDotenv } from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { z } from 'zod';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
loadDotenv({ path: path.join(backendRoot, '.env') });

const boolFromString = (v: string | undefined) => v === 'true';

// Railway injects RAILWAY_PUBLIC_DOMAIN automatically for public services. Derive a usable
// backend base URL so OAuth callbacks do not silently fall back to localhost in production.
const railwayPublicDomain = (process.env.RAILWAY_PUBLIC_DOMAIN ?? '').trim();
const isLocalhostUrl = (value: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(value);
export function resolveEmbeddedGameServer(
  requested: string | undefined,
  environment: { nodeEnv?: string; pool?: string; serverUrl?: string } = {
    nodeEnv: process.env.NODE_ENV,
    pool: process.env.GAME_SERVER_POOL,
    serverUrl: process.env.GAME_SERVER_URL,
  },
): boolean {
  if (requested?.trim().toLowerCase() === 'true' || requested?.trim() === '1') return true;
  // In production, localhost points back to the API container. If every
  // configured target is local, host Socket.IO alongside the API instead.
  const poolTargets = (environment.pool ?? '').split(',').map((url) => url.trim()).filter(Boolean);
  const targets = poolTargets.length ? poolTargets : [environment.serverUrl?.trim() || 'http://localhost:5001'];
  return environment.nodeEnv === 'production' && targets.every(isLocalhostUrl);
}
const explicitBackendUrl = (process.env.BACKEND_URL ?? '').trim().replace(/\/$/, '');
const defaultBackendUrl =
  explicitBackendUrl && !(railwayPublicDomain && isLocalhostUrl(explicitBackendUrl))
    ? explicitBackendUrl
    : railwayPublicDomain
      ? `https://${railwayPublicDomain}`
      : 'http://localhost:5000';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z.string().min(24, 'JWT_SECRET must be at least 24 characters'),
  JWT_REFRESH_SECRET: z.string().min(24, 'JWT_REFRESH_SECRET must be at least 24 characters'),

  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  GOOGLE_CALLBACK_URL: z.string().optional().default(`${defaultBackendUrl}/api/auth/callback`),

  PAYSTACK_SECRET_KEY: z.string().optional().default(''),
  PAYSTACK_PUBLIC_KEY: z.string().optional().default(''),
  PAYSTACK_WEBHOOK_SECRET: z.string().optional().default(''),
  // Optional direct Google Pay merchant ID. Paystack checkout uses its dashboard channel toggle instead.
  GOOGLE_PAY_MERCHANT_ID: z.string().optional().default(''),

  // Gemini is used only by backend services. Never mirror this value into VITE_* variables.
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default('gemini-3.8-flash'),

  CLIENT_URL: z.string().default('http://localhost:5173'),
  BACKEND_URL: z.string().default(defaultBackendUrl),

  REDIS_URL: z.string().optional().default(''),

  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),

  ASSET_STORAGE_URL: z.string().optional().default(''),

  GAME_SERVER_PORT: z.coerce.number().default(5001),
  GAME_SERVER_REGION: z.string().default('local'),
  GAME_SERVER_URL: z.string().default('http://localhost:5001'),
  GAME_SERVER_PUBLIC_URL: z.string().optional().default(''),
  GAME_SERVER_SECRET: z.string().min(8, 'GAME_SERVER_SECRET is required'),
  GAME_SERVER_POOL: z.string().optional().default(''),
  // Runs the game server inside the API process so a single Railway service can
  // host both. Set to "true" on single-service deployments.
  GAME_SERVER_EMBEDDED: z
    .string()
    .optional()
    .default('false')
    .transform((value) => resolveEmbeddedGameServer(value)),

  ADMIN_EMAILS: z.string().optional().default(''),
  RESOURCE_PACK_DIR: z.string().optional().default(''),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    console.error(`\n[bloxer] Invalid environment configuration:\n${details}\n`);
    throw new Error('Invalid environment configuration');
  }
  const env = parsed.data;
  // When running on Railway, never send OAuth users back to localhost even if the
  // dashboard still holds development values.
  if (railwayPublicDomain) {
    if (isLocalhostUrl(env.BACKEND_URL)) env.BACKEND_URL = `https://${railwayPublicDomain}`;
    // Rewrite localhost or malformed callback paths (e.g. missing /api) to the canonical route.
    if (
      !env.GOOGLE_CALLBACK_URL ||
      isLocalhostUrl(env.GOOGLE_CALLBACK_URL) ||
      !/\/api\/auth\/[^/]+/.test(env.GOOGLE_CALLBACK_URL)
    ) {
      env.GOOGLE_CALLBACK_URL = `${env.BACKEND_URL.replace(/\/$/, '')}/api/auth/callback`;
    }
  }
  cached = env;
  return cached;
}

export const isTest = () => getEnv().NODE_ENV === 'test';
export const googleConfigured = () => Boolean(getEnv().GOOGLE_CLIENT_ID && getEnv().GOOGLE_CLIENT_SECRET);
export const paystackConfigured = () => Boolean(getEnv().PAYSTACK_SECRET_KEY);
export const cloudinaryConfigured = () =>
  Boolean(getEnv().CLOUDINARY_CLOUD_NAME && getEnv().CLOUDINARY_API_KEY && getEnv().CLOUDINARY_API_SECRET);
export const redisConfigured = () => Boolean(getEnv().REDIS_URL);
export const adminEmails = () =>
  getEnv()
    .ADMIN_EMAILS.split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
export const gameServerPool = () => {
  const pool = getEnv().GAME_SERVER_POOL.split(',').map((u) => u.trim()).filter(Boolean);
  return pool.length ? pool : [getEnv().GAME_SERVER_URL];
};
export const backendRootDir = backendRoot;
export const publicBaseUrl = () => getEnv().BACKEND_URL.replace(/\/$/, '');
export const isProduction = () => getEnv().NODE_ENV === 'production';
export const isDev = () => getEnv().NODE_ENV === 'development';
export { boolFromString };
