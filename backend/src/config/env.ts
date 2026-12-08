import { config as loadDotenv } from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { z } from 'zod';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
loadDotenv({ path: path.join(backendRoot, '.env') });

const boolFromString = (v: string | undefined) => v === 'true';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z.string().min(24, 'JWT_SECRET must be at least 24 characters'),
  JWT_REFRESH_SECRET: z.string().min(24, 'JWT_REFRESH_SECRET must be at least 24 characters'),

  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  GOOGLE_CALLBACK_URL: z.string().optional().default('http://localhost:5000/api/auth/google/callback'),

  PAYSTACK_SECRET_KEY: z.string().optional().default(''),
  PAYSTACK_PUBLIC_KEY: z.string().optional().default(''),
  PAYSTACK_WEBHOOK_SECRET: z.string().optional().default(''),

  // Gemini is used only by backend services. Never mirror this value into VITE_* variables.
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default('gemini-3.8-flash'),

  CLIENT_URL: z.string().default('http://localhost:5173'),
  BACKEND_URL: z.string().default('http://localhost:5000'),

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
  cached = parsed.data;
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
