import type { Request, Response } from 'express';
import { getEnv } from '../config/env.js';
import { DEFAULT_AVATAR_CONFIG } from '@bloxer/shared';
import { DEFAULT_EQUIPPED_EMOTES } from '@bloxer/shared';
import {
  consumeExchangeCode,
  createExchangeCode,
  decodeState,
  encodeState,
  exchangeGoogleCode,
  findOrCreateGoogleUser,
  issueAuthSession,
  parseRefreshSid,
  revokeSession,
  rotateRefreshToken,
  verifyGoogleIdToken,
} from '../services/auth.service.js';
import { User } from '../models/User.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { audit } from '../utils/audit.js';
import { getSettings } from '../models/Social.js';

const REFRESH_COOKIE = 'bloxer_rt';

/**
 * The web app and API are commonly deployed on different hosts (e.g. Netlify +
 * Railway). A SameSite=Lax cookie is rejected in that cross-site context, so
 * emit SameSite=None; Secure when the request origin is a different site.
 */
function requestIsCrossSite(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).hostname;
    const apiHost = new URL(getEnv().BACKEND_URL).hostname;
    return originHost !== apiHost;
  } catch {
    return false;
  }
}

function refreshCookieOptions(req: Request, expiresAt: Date) {
  const crossSite = requestIsCrossSite(req);
  return {
    httpOnly: true,
    secure: crossSite || getEnv().NODE_ENV === 'production',
    sameSite: crossSite ? ('none' as const) : ('lax' as const),
    expires: expiresAt,
    path: '/api/auth',
  };
}

function safeAuthUser(user: Awaited<ReturnType<typeof findOrCreateGoogleUser>>) {
  return {
    id: String(user._id),
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    avatar: user.avatar,
    avatarConfig: user.avatarConfig ?? DEFAULT_AVATAR_CONFIG,
    equippedEmotes: user.equippedEmotes ?? DEFAULT_EQUIPPED_EMOTES,
    bio: user.bio,
    role: user.role,
    walletBalance: user.walletBalance,
    followers: user.followers.length,
    following: user.following.length,
    createdAt: user.createdAt.toISOString(),
    onboarded: user.onboarded,
    badges: user.badges,
  };
}

function sendAuth(
  req: Request,
  res: Response,
  result: Awaited<ReturnType<typeof issueAuthSession>>,
) {
  const nativeClient = req.headers['x-client-native'] === 'true' || req.query.native === 'true';
  res.cookie(REFRESH_COOKIE, result.refreshToken, refreshCookieOptions(req, result.refreshExpiresAt));
  res.json({
    accessToken: result.accessToken,
    user: safeAuthUser(result.user),
    ...(nativeClient ? { refreshToken: result.refreshToken, refreshExpiresAt: result.refreshExpiresAt } : {}),
  });
}

export const googleLogin = asyncHandler(async (req, res) => {
  const { credential, referralCode } = req.body as { credential: string; referralCode?: string };
  const payload = await verifyGoogleIdToken(credential);
  const user = await findOrCreateGoogleUser(payload, referralCode);
  const session = await issueAuthSession(user, { userAgent: req.headers['user-agent'], ip: req.ip });
  sendAuth(req, res, session);
});

export const googleCodeLogin = asyncHandler(async (req, res) => {
  const { code, redirectUri, referralCode } = req.body as { code: string; redirectUri?: string; referralCode?: string };
  const payload = await exchangeGoogleCode(code, redirectUri);
  const user = await findOrCreateGoogleUser(payload, referralCode);
  const session = await issueAuthSession(user, { userAgent: req.headers['user-agent'], ip: req.ip });
  sendAuth(req, res, session);
});

export const exchangeLogin = asyncHandler(async (req, res) => {
  const { code } = req.body as { code: string };
  const userId = await consumeExchangeCode(code);
  const user = await User.findById(userId);
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  const session = await issueAuthSession(user, { userAgent: req.headers['user-agent'], ip: req.ip });
  sendAuth(req, res, session);
});

/**
 * Issues a short-lived one-time code so a user who signed in inside the web
 * app can hand the session back to the native (Android/iOS) app through the
 * bloxer://auth deep link. This avoids the server-side OAuth redirect URI,
 * which must exactly match an authorized URL in Google Cloud Console.
 */
export const nativeHandoff = asyncHandler(async (req, res) => {
  const user = req.user!;
  const code = await createExchangeCode(String(user._id));
  res.json({ code, expiresIn: 90 });
});

export const refresh = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE] ?? (req.body?.refreshToken as string | undefined);
  if (!token) throw ApiError.unauthorized('No refresh token supplied');
  const result = await rotateRefreshToken(token, { userAgent: req.headers['user-agent'], ip: req.ip });
  sendAuth(req, res, result);
});

export const logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE] ?? (req.body?.refreshToken as string | undefined);
  if (token) {
    const sid = parseRefreshSid(token);
    if (sid && req.user) await revokeSession(String(req.user._id), sid);
  }
  res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
  res.json({ ok: true });
});

export const me = asyncHandler(async (req, res) => {
  const user = req.user!;
  const settings = await getSettings();
  res.json({
    user: safeAuthUser(user),
    currencyName: settings?.currencyName ?? 'Blox',
    role: user.role,
  });
});

function allowedRedirect(redirect: string): boolean {
  const env = getEnv();
  if (redirect.startsWith(env.CLIENT_URL)) return true;
  if (redirect === 'bloxer://auth' || redirect.startsWith('bloxer://auth/')) return true;
  if (env.NODE_ENV !== 'production' && (redirect.startsWith('http://localhost') || redirect.startsWith('capacitor://'))) {
    return true;
  }
  return false;
}

/** Starts a server-side Google OAuth flow (used by the Android app via system browser). */
export const oauthStart = asyncHandler(async (req, res) => {
  const redirect = String(req.query.redirect ?? `${getEnv().CLIENT_URL}/auth/callback`);
  if (!allowedRedirect(redirect)) throw ApiError.badRequest('Redirect target is not allowed');
  if (!getEnv().GOOGLE_CLIENT_ID) {
    throw ApiError.unavailable('Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.');
  }
  const params = new URLSearchParams({
    client_id: getEnv().GOOGLE_CLIENT_ID,
    redirect_uri: getEnv().GOOGLE_CALLBACK_URL,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',
    prompt: 'select_account',
    state: encodeState(redirect),
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

export const oauthCallback = asyncHandler(async (req, res) => {
  const { code, state, error } = req.query as Record<string, string | undefined>;
  let redirect = `${getEnv().CLIENT_URL}/auth/callback`;
  try {
    if (state) redirect = decodeState(state).redirect;
  } catch {
    /* validated below */
  }
  const append = (base: string, params: Record<string, string>) => {
    const [baseWithoutHash, hash] = base.split('#');
    const url = new URL(baseWithoutHash);
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    return `${url.toString()}${hash ? `#${hash}` : ''}`;
  };
  if (error) return res.redirect(append(redirect, { error }));
  if (!code) return res.redirect(append(redirect, { error: 'missing_code' }));
  try {
    const payload = await exchangeGoogleCode(code, getEnv().GOOGLE_CALLBACK_URL);
    const user = await findOrCreateGoogleUser(payload);
    const exchangeCode = await createExchangeCode(String(user._id));
    return res.redirect(append(redirect, { code: exchangeCode }));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'oauth_failed';
    return res.redirect(append(redirect, { error: message }));
  }
});

export const becomeCreator = asyncHandler(async (req, res) => {
  const user = req.user!;
  if (user.role === 'administrator' || user.role === 'moderator') {
    res.json({ role: user.role });
    return;
  }
  if (user.role !== 'creator') {
    user.role = 'creator';
    user.creatorSince = new Date();
    if (!user.badges.includes('creator')) user.badges.push('creator');
    await user.save();
    await audit(req, 'user.become_creator', 'User', String(user._id));
  }
  res.json({ role: user.role });
});
