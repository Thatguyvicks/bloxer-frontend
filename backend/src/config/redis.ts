import { Redis } from 'ioredis';
import { getEnv, redisConfigured } from './env.js';

let client: Redis | null = null;
let attempted = false;
const memory = new Map<string, { value: string; expiresAt: number }>();

export function getRedis(): Redis | null {
  if (!redisConfigured()) return null;
  if (attempted) return client;
  attempted = true;
  const redis = new Redis(getEnv().REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    retryStrategy: (times: number) => (times > 5 ? null : Math.min(times * 250, 2000)),
  });
  redis.on('error', (err: Error) => console.warn('[bloxer] Redis error:', err.message));
  redis.on('ready', () => console.log('[bloxer] Redis connected'));
  redis.connect().catch((err: Error) => {
    console.warn('[bloxer] Redis unavailable, falling back to in-process cache:', err.message);
    client = null;
  });
  client = redis;
  return client;
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const redis = getRedis();
  if (redis) {
    try {
      const raw = await redis.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      /* fall through */
    }
  }
  const entry = memory.get(key);
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt < Date.now()) {
    memory.delete(key);
    return null;
  }
  return JSON.parse(entry.value) as T;
}

export async function cacheSet(key: string, value: unknown, ttlSeconds = 30): Promise<void> {
  const raw = JSON.stringify(value);
  const redis = getRedis();
  if (redis) {
    try {
      await redis.set(key, raw, 'EX', ttlSeconds);
      return;
    } catch {
      /* fall through */
    }
  }
  memory.set(key, { value: raw, expiresAt: Date.now() + ttlSeconds * 1000 });
  if (memory.size > 5000) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
}

export async function cacheDel(patternOrKey: string): Promise<void> {
  const redis = getRedis();
  if (redis) {
    try {
      const keys = await redis.keys(patternOrKey);
      if (keys.length) await redis.del(...keys);
    } catch {
      /* ignore */
    }
  }
  if (patternOrKey.includes('*')) {
    const prefix = patternOrKey.replace('*', '');
    for (const key of memory.keys()) if (key.startsWith(prefix)) memory.delete(key);
  } else {
    memory.delete(patternOrKey);
  }
}

export async function publish(channel: string, payload: unknown): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.publish(channel, JSON.stringify(payload));
  } catch {
    /* best effort */
  }
}

export async function closeRedis(): Promise<void> {
  if (client) {
    await client.quit().catch(() => undefined);
    client = null;
  }
}
