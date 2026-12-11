import { create } from 'zustand';
import {
  api,
  ApiError,
  exchangeLogin,
  googleLogin,
  logoutRequest,
  refreshSession,
} from '../lib/api';
import { clearSession, loadNativeSession, type SessionUser } from '../lib/session';

interface AuthState {
  user: SessionUser | null;
  initialized: boolean;
  loading: boolean;
  error: string | null;
  bootstrap: () => Promise<void>;
  loginWithGoogle: (credential: string, referralCode?: string) => Promise<void>;
  loginWithCode: (code: string) => Promise<void>;
  logout: () => Promise<void>;
  patchUser: (patch: Partial<SessionUser>) => void;
  setBalance: (balance: number) => void;
  becomeCreator: () => Promise<void>;
  setError: (error: string | null) => void;
}

let listening = false;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  initialized: false,
  loading: false,
  error: null,

  bootstrap: async () => {
    if (!listening) {
      listening = true;
      window.addEventListener('bloxer:session', (event) => {
        const detail = (event as CustomEvent<{ user?: SessionUser; logout?: boolean }>).detail;
        if (detail?.logout) set({ user: null });
        else if (detail?.user) set({ user: detail.user });
      });
    }
    await loadNativeSession();
    try {
      const data = await refreshSession();
      if (data?.user) set({ user: data.user, initialized: true });
      else set({ initialized: true });
    } catch {
      set({ initialized: true });
    }
  },

  loginWithGoogle: async (credential, referralCode) => {
    set({ loading: true, error: null });
    try {
      const data = await googleLogin(credential, referralCode);
      set({ user: data.user, loading: false, error: null });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof ApiError ? err.message : 'Google sign-in failed. Please try again.',
      });
      throw err;
    }
  },

  loginWithCode: async (code) => {
    set({ loading: true, error: null });
    try {
      const data = await exchangeLogin(code);
      set({ user: data.user, loading: false, error: null });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof ApiError ? err.message : 'Could not complete sign-in.',
      });
      throw err;
    }
  },

  logout: async () => {
    set({ loading: true });
    await logoutRequest();
    clearSession();
    set({ user: null, loading: false, error: null });
  },

  patchUser: (patch) => {
    const user = get().user;
    if (!user) return;
    set({ user: { ...user, ...patch } });
  },

  setBalance: (balance) => {
    const user = get().user;
    if (!user) return;
    set({ user: { ...user, walletBalance: balance } });
  },

  becomeCreator: async () => {
    await api('/auth/become-creator', { method: 'POST' });
    set({ user: get().user ? { ...get().user!, role: 'creator' } : null });
  },

  setError: (error) => set({ error }),
}));
