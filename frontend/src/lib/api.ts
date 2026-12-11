import {
  API_URL,
  applyAuthResponse,
  clearSession,
  getAccessToken,
  getNativeRefreshToken,
  isNative,
  type AuthResponse,
  type SessionUser,
} from './session';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, message: string, code = 'error', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let refreshPromise: Promise<AuthResponse | null> | null = null;

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    const error = data as { error?: string; code?: string; details?: unknown };
    throw new ApiError(res.status, error.error || `Request failed (${res.status})`, error.code, error.details);
  }
  return data as T;
}

export async function refreshSession(): Promise<AuthResponse | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const native = isNative();
      const refreshToken = native ? getNativeRefreshToken() : null;
      const res = await fetch(`${API_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          ...(native ? { 'x-client-native': 'true' } : {}),
        },
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as AuthResponse;
      applyAuthResponse(data);
      return data;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  retry?: boolean;
  formData?: boolean;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, retry = true, formData = false } = options;
  const headers: Record<string, string> = {};
  const token = getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (isNative()) headers['x-client-native'] = 'true';
  let payload: BodyInit | undefined;
  if (body !== undefined) {
    if (formData) {
      payload = body as FormData;
    } else {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }
  const res = await fetch(`${API_URL}/api${path}`, {
    method,
    headers,
    credentials: 'include',
    body: payload,
    signal,
  });

  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return api<T>(path, { ...options, retry: false });
    }
    clearSession();
  }
  return parseResponse<T>(res);
}

export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  return api<T>(path, { method: 'POST', body: form, formData: true });
}

export async function googleLogin(credential: string, referralCode?: string): Promise<AuthResponse> {
  const res = await fetch(`${API_URL}/api/auth/google`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...(isNative() ? { 'x-client-native': 'true' } : {}) },
    body: JSON.stringify({ credential, referralCode }),
  });
  const data = await parseResponse<AuthResponse>(res);
  applyAuthResponse(data);
  return data;
}

export async function exchangeLogin(code: string): Promise<AuthResponse> {
  const res = await fetch(`${API_URL}/api/auth/exchange`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...(isNative() ? { 'x-client-native': 'true' } : {}) },
    body: JSON.stringify({ code }),
  });
  const data = await parseResponse<AuthResponse>(res);
  applyAuthResponse(data);
  return data;
}

export async function logoutRequest(): Promise<void> {
  try {
    const token = getAccessToken();
    const native = isNative();
    const refreshToken = native ? getNativeRefreshToken() : null;
    await fetch(`${API_URL}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'content-type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(native ? { 'x-client-native': 'true' } : {}),
      },
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    });
  } catch {
    /* local session is still cleared */
  } finally {
    clearSession();
  }
}

export async function fetchMe(): Promise<{ user: SessionUser; currencyName: string }> {
  return api('/auth/me');
}

export function apiOrigin(): string {
  return API_URL;
}
