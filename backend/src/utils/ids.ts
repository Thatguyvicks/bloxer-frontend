import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { DEFAULT_AVATAR_CONFIG } from '@bloxer/shared';

export function newId(): string {
  return randomUUID();
}

export function shortId(prefix = ''): string {
  const id = randomBytes(9).toString('base64url');
  return prefix ? `${prefix}_${id}` : id;
}

export function inviteCode(): string {
  return randomBytes(4).toString('hex').toUpperCase().slice(0, 7);
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'game';
}

export function sanitizeUsername(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 20);
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parsePagination(query: Record<string, unknown>, defaultSize = 24, maxSize = 60) {
  const page = clampInt(query.page, 1, 100000, 1);
  const pageSize = clampInt(query.pageSize, 1, maxSize, defaultSize);
  return { page, pageSize, skip: (page - 1) * pageSize, limit: pageSize };
}

/** Strip fields that must never leak from a user document. */
export function publicUserShape(user: Record<string, unknown>) {
  return {
    id: String(user._id ?? user.id),
    username: user.username,
    displayName: user.displayName,
    bio: user.bio ?? '',
    avatar: user.avatar ?? '',
    avatarConfig: user.avatarConfig ?? DEFAULT_AVATAR_CONFIG,
    role: user.role,
    followers: Array.isArray(user.followers) ? user.followers.length : (user.followers as number) ?? 0,
    following: Array.isArray(user.following) ? user.following.length : (user.following as number) ?? 0,
    createdAt: (user.createdAt as Date)?.toISOString?.() ?? user.createdAt,
    badges: user.badges ?? [],
  };
}
