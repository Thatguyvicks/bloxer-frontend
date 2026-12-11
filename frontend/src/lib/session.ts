import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type { AvatarConfig, EmoteId } from '@bloxer/shared';

export const isNative = () => Capacitor.isNativePlatform();

const DEFAULT_API_URL = 'https://bloxerbackend-production.up.railway.app';
const configuredApiUrl = (import.meta.env.VITE_API_URL || DEFAULT_API_URL).trim();

// Android blocks cleartext HTTP, so a native bundle must always talk to HTTPS.
// Local web development can still use an HTTP API by setting VITE_API_URL.
export const API_URL = (
  isNative() && configuredApiUrl.startsWith('http://')
    ? configuredApiUrl.replace(/^http:\/\//, 'https://')
    : configuredApiUrl
).replace(/\/$/, '');
export const APP_NAME = import.meta.env.VITE_APP_NAME || 'Bloxer';
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
export const PAYSTACK_PUBLIC_KEY = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY || '';

const REFRESH_KEY = 'bloxer.native.refresh';

let accessToken: string | null = null;
let nativeRefreshToken: string | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function getNativeRefreshToken(): string | null {
  return nativeRefreshToken;
}

export async function loadNativeSession(): Promise<void> {
  if (!isNative()) return;
  try {
    const { value } = await Preferences.get({ key: REFRESH_KEY });
    nativeRefreshToken = value ?? null;
  } catch {
    nativeRefreshToken = null;
  }
}

export async function persistNativeRefresh(token: string | null): Promise<void> {
  nativeRefreshToken = token;
  if (!isNative()) return;
  try {
    if (token) await Preferences.set({ key: REFRESH_KEY, value: token });
    else await Preferences.remove({ key: REFRESH_KEY });
  } catch {
    /* storage failures should not crash the session */
  }
}

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
  avatar?: string;
  avatarConfig: AvatarConfig;
  equippedEmotes: EmoteId[];
  bio: string;
  role: 'player' | 'creator' | 'moderator' | 'administrator';
  walletBalance: number;
  followers: number;
  following: number;
  createdAt: string;
  onboarded: boolean;
  badges?: string[];
}

export interface AuthResponse {
  accessToken: string;
  user: SessionUser;
  refreshToken?: string;
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function emitSession(payload: { user?: SessionUser; logout?: boolean }) {
  window.dispatchEvent(new CustomEvent('bloxer:session', { detail: payload }));
}

export function applyAuthResponse(data: AuthResponse) {
  accessToken = data.accessToken;
  if (data.refreshToken) void persistNativeRefresh(data.refreshToken);
  emitSession({ user: data.user });
}

export function clearSession() {
  accessToken = null;
  void persistNativeRefresh(null);
  emitSession({ logout: true });
}

export function assetUrl(url?: string | null): string {
  if (!url) return '';
  if (/^(https?:|data:|blob:|capacitor:|file:)/i.test(url)) return url;
  return `${API_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function wsUrl(base: string): string {
  return base.replace(/^http/, 'ws');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const platform = Capacitor.getPlatform();
