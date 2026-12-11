import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import { randomBytes, randomUUID } from 'node:crypto';
import { User, type UserDocument } from '../models/User.js';
import { recordPromoReferral } from './promo.service.js';
import { getEnv, googleConfigured, adminEmails } from '../config/env.js';
import { ApiError } from '../utils/http.js';
import { hashToken, sanitizeUsername } from '../utils/ids.js';
import { newId } from '../utils/ids.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt.js';
import { cacheGet, cacheDel } from '../config/redis.js';
import jwt from 'jsonwebtoken';

export interface AuthResult {
  user: UserDocument;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

function googleClient(redirectUri?: string): OAuth2Client {
  if (!googleConfigured()) {
    throw ApiError.unavailable(
      'Google sign-in is not configured on this server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
    );
  }
  return new OAuth2Client({
    clientId: getEnv().GOOGLE_CLIENT_ID,
    clientSecret: getEnv().GOOGLE_CLIENT_SECRET,
    redirectUri: redirectUri ?? getEnv().GOOGLE_CALLBACK_URL,
  });
}

export async function verifyGoogleIdToken(idToken: string): Promise<TokenPayload> {
  if (!googleConfigured()) {
    throw ApiError.unavailable(
      'Google sign-in is not configured on this server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
    );
  }
  const client = new OAuth2Client(getEnv().GOOGLE_CLIENT_ID);
  let ticket;
  try {
    ticket = await client.verifyIdToken({ idToken, audience: getEnv().GOOGLE_CLIENT_ID });
  } catch {
    throw ApiError.unauthorized('Google credential could not be verified');
  }
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email) throw ApiError.unauthorized('Google credential is missing required claims');
  if (!payload.email_verified) throw ApiError.unauthorized('Your Google email is not verified');
  return payload;
}

export async function exchangeGoogleCode(code: string, redirectUri?: string): Promise<TokenPayload> {
  const client = googleClient(redirectUri);
  let tokens;
  try {
    const result = await client.getToken(code);
    tokens = result.tokens;
  } catch {
    throw ApiError.badRequest('Google authorization code is invalid or expired');
  }
  if (!tokens.id_token) {
    throw ApiError.badRequest('Google did not return an identity token. Ensure the openid scope is requested.');
  }
  return verifyGoogleIdToken(tokens.id_token);
}

async function uniqueUsername(base: string): Promise<string> {
  let candidate = sanitizeUsername(base) || 'player';
  if (candidate.length < 3) candidate = `player_${candidate}`;
  let attempt = 0;
  while (await User.exists({ usernameLower: candidate })) {
    attempt += 1;
    const suffix = randomBytes(2).toString('hex');
    candidate = `${sanitizeUsername(base).slice(0, 14) || 'player'}_${suffix}`;
    if (attempt > 8) candidate = `player_${randomBytes(4).toString('hex')}`;
  }
  return candidate;
}

export async function findOrCreateGoogleUser(payload: TokenPayload, referralCode?: string): Promise<UserDocument> {
  const email = payload.email!.toLowerCase();
  const googleId = payload.sub!;
  let user = await User.findOne({ googleId });
  if (!user) {
    user = await User.findOne({ emailLower: email });
    if (user) {
      // Account linking: same verified Google email, attach the Google identity.
      user.googleId = googleId;
      user.avatar = user.avatar || payload.picture || '';
      await user.save();
    }
  }
  if (!user) {
    const baseName = payload.email!.split('@')[0];
    const username = await uniqueUsername(baseName);
    const isAdmin = adminEmails().includes(email);
    user = await User.create({
      googleId,
      username,
      usernameLower: username.toLowerCase(),
      displayName: payload.name || username,
      email: payload.email,
      emailLower: email,
      avatar: payload.picture || '',
      role: isAdmin ? 'administrator' : 'player',
      onboarded: false,
    });
    try {
      await recordPromoReferral(referralCode, String(user._id));
    } catch (error) {
      console.warn('[bloxer] Could not apply signup promo referral:', error instanceof Error ? error.message : error);
    }
  }
  if (user.status !== 'active') {
    throw ApiError.forbidden(
      user.status === 'banned' ? 'This account has been banned' : 'This account has been suspended',
    );
  }
  user.lastLoginAt = new Date();
  user.lastSeenAt = new Date();
  if (adminEmails().includes(email) && user.role !== 'administrator') user.role = 'administrator';
  await user.save();
  return user;
}

export async function issueAuthSession(user: UserDocument, meta?: { userAgent?: string; ip?: string }): Promise<AuthResult> {
  const sid = newId();
  const refreshToken = signRefreshToken({ sub: String(user._id), sid });
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  user.refreshSessions = user.refreshSessions
    .filter((s) => s.expiresAt.getTime() > Date.now())
    .slice(-9)
    .concat({
      sid,
      tokenHash: hashToken(refreshToken),
      createdAt: new Date(),
      expiresAt,
      userAgent: meta?.userAgent?.slice(0, 300),
      ip: meta?.ip,
    });
  await user.save();
  const accessToken = signAccessToken({ sub: String(user._id), role: user.role, username: user.username });
  return { user, accessToken, refreshToken, refreshExpiresAt: expiresAt };
}

export async function rotateRefreshToken(
  token: string,
  meta?: { userAgent?: string; ip?: string },
): Promise<AuthResult> {
  let claims;
  try {
    claims = verifyRefreshToken(token);
  } catch {
    throw ApiError.unauthorized('Refresh token is invalid or expired');
  }
  const user = await User.findById(claims.sub);
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  if (user.status !== 'active') throw ApiError.forbidden('Account is not active');
  const session = user.refreshSessions.find((s) => s.sid === claims.sid);
  if (!session) throw ApiError.unauthorized('Session has been revoked');
  if (session.expiresAt.getTime() < Date.now()) {
    user.refreshSessions = user.refreshSessions.filter((s) => s.sid !== claims.sid);
    await user.save();
    throw ApiError.unauthorized('Session has expired');
  }
  if (session.rotatedAt || session.tokenHash !== hashToken(token)) {
    // Reuse of an already-rotated refresh token: revoke everything for this account.
    user.refreshSessions = [];
    await user.save();
    throw ApiError.unauthorized('Session reuse detected. Please sign in again.');
  }
  // Keep the old entry (marked rotated) so a replay can still be detected.
  session.rotatedAt = new Date();
  const sid = newId();
  const refreshToken = signRefreshToken({ sub: String(user._id), sid });
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  user.refreshSessions.push({
    sid,
    tokenHash: hashToken(refreshToken),
    createdAt: new Date(),
    expiresAt,
    userAgent: meta?.userAgent?.slice(0, 300),
    ip: meta?.ip,
  });
  // Bound the stored history to avoid unbounded growth from long-lived sessions.
  if (user.refreshSessions.length > 20) {
    user.refreshSessions = user.refreshSessions
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(-20);
  }
  await user.save();
  const accessToken = signAccessToken({ sub: String(user._id), role: user.role, username: user.username });
  return { user, accessToken, refreshToken, refreshExpiresAt: expiresAt };
}

export async function revokeSession(userId: string, sid: string): Promise<void> {
  await User.updateOne({ _id: userId }, { $pull: { refreshSessions: { sid } } });
}

export function parseRefreshSid(token: string): string | null {
  try {
    return verifyRefreshToken(token).sid;
  } catch {
    return null;
  }
}

/** Short-lived one-time code used to hand tokens to native apps / redirect flows. */
export async function createExchangeCode(userId: string): Promise<string> {
  const code = randomBytes(24).toString('base64url');
  await cacheSetCode(code, userId);
  return code;
}

async function cacheSetCode(code: string, userId: string) {
  const key = `auth:code:${hashToken(code)}`;
  const { getRedis } = await import('../config/redis.js');
  const redis = getRedis();
  if (redis) {
    try {
      await redis.set(key, userId, 'EX', 90);
      return;
    } catch {
      /* fall through */
    }
  }
  // memory fallback uses cacheSet with short ttl
  const { cacheSet } = await import('../config/redis.js');
  await cacheSet(key, userId, 90);
}

export async function consumeExchangeCode(code: string): Promise<string> {
  const key = `auth:code:${hashToken(code)}`;
  const { getRedis } = await import('../config/redis.js');
  const redis = getRedis();
  let userId: string | null = null;
  if (redis) {
    try {
      userId = await redis.get(key);
      if (userId) await redis.del(key);
    } catch {
      /* fall through */
    }
  }
  if (!userId) {
    userId = await cacheGet<string>(key);
    await cacheDel(key);
  }
  if (!userId) throw ApiError.badRequest('Sign-in code is invalid or has expired');
  return userId;
}

export function encodeState(redirect: string): string {
  return jwt.sign({ redirect, nonce: randomUUID() }, getEnv().JWT_SECRET, { expiresIn: '10m' });
}

export function decodeState(state: string): { redirect: string } {
  try {
    const payload = jwt.verify(state, getEnv().JWT_SECRET) as { redirect?: string };
    if (!payload.redirect) throw new Error('missing redirect');
    return { redirect: payload.redirect };
  } catch {
    throw ApiError.badRequest('OAuth state is invalid or expired');
  }
}
