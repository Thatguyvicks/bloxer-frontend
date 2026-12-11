import { useEffect, useRef, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { SplashScreen } from '@capacitor/splash-screen';
import { useAuthStore } from './store/auth';
import { useResourcesStore } from './store/resources';
import { useThemeApplier, useThemeStore } from './store/theme';
import { fetchThemePreference, updateThemePreference } from './lib/endpoints';
import { isNative } from './lib/session';
import { AppLayout } from './components/layout/AppLayout';
import { ResourceGate } from './components/ResourceGate';
import { ProfileErrorBoundary } from './components/ProfileErrorBoundary';
import { GameErrorBoundary } from './components/GameErrorBoundary';
import { PageLoader } from './components/ui';

import LoginPage from './pages/Login';
import AuthCallbackPage from './pages/AuthCallback';
import OnboardingPage from './pages/Onboarding';
import HomePage from './pages/Home';
import DiscoverPage from './pages/Discover';
import GameDetailPage from './pages/GameDetail';
import PlayerPage from './pages/Player';
import ProfilePage from './pages/Profile';
import AvatarPage from './pages/Avatar';
import FriendsPage from './pages/Friends';
import MessagesPage from './pages/Messages';
import NotificationsPage from './pages/Notifications';
import WalletPage from './pages/Wallet';
import AITokenWalletPage from './pages/AITokenWallet';
import SettingsPage from './pages/Settings';
import StudioHomePage from './pages/StudioHome';
import StudioEditorPage from './pages/StudioEditor';
import CreatorPage from './pages/Creator';
import AdminPage from './pages/Admin';
import MarketplacePage from './pages/Marketplace';

function NotFound() {
  const location = useLocation();
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <div className="text-5xl font-black text-white/10">404</div>
      <h1 className="mt-3 text-xl font-semibold">Page not found</h1>
      <p className="mt-1 max-w-sm text-sm text-white/40">
        We couldn&apos;t find <code className="rounded bg-white/10 px-1">{location.pathname}</code>. The link may be broken or the page may have moved.
      </p>
      <a href="/" className="mt-5 text-sm text-accent-300 hover:text-accent-200">Back to Home</a>
    </div>
  );
}

function RequireAuth({ children, allowOnboarding = false }: { children: ReactNode; allowOnboarding?: boolean }) {
  const user = useAuthStore((state) => state.user);
  const initialized = useAuthStore((state) => state.initialized);
  const location = useLocation();

  if (!initialized) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <PageLoader label="Restoring your session…" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (!allowOnboarding && !user.onboarded) {
    return <Navigate to="/onboarding" replace />;
  }
  if (allowOnboarding && user.onboarded) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function RequireRole({ roles, children }: { roles: string[]; children: ReactNode }) {
  const user = useAuthStore((state) => state.user);
  if (!user || !roles.includes(user.role)) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
        <h1 className="text-xl font-semibold">Access denied</h1>
        <p className="mt-1 text-sm text-white/40">You don&apos;t have permission to view this page.</p>
        <a href="/" className="mt-4 text-sm text-accent-300 hover:text-accent-200">Back to Home</a>
      </div>
    );
  }
  return <>{children}</>;
}

function Boot() {
  const bootstrap = useAuthStore((state) => state.bootstrap);
  useEffect(() => {
    void bootstrap().finally(() => {
      if (isNative()) {
        SplashScreen.hide().catch(() => undefined);
      }
    });
  }, [bootstrap]);
  return null;
}

function ThemeRoot() {
  useThemeApplier();
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const selectedTheme = useThemeStore((state) => state.selectedTheme);
  const accentColor = useThemeStore((state) => state.accentColor);
  const setPreferences = useThemeStore((state) => state.setPreferences);
  const loadedForUser = useRef<string | null>(null);
  useEffect(() => {
    if (!userId) { loadedForUser.current = null; return; }
    loadedForUser.current = null;
    let active = true;
    void fetchThemePreference().then((preference) => {
      if (active) setPreferences({ selectedTheme: preference.selectedTheme as import('./store/theme').ThemeChoice, accentColor: preference.accentColor });
    }).catch(() => undefined).finally(() => {
      if (active) {
        loadedForUser.current = userId;
        const local = useThemeStore.getState();
        void updateThemePreference({ selectedTheme: local.selectedTheme, accentColor: local.accentColor }).catch(() => undefined);
      }
    });
    return () => { active = false; };
  }, [userId, setPreferences]);
  useEffect(() => {
    if (!userId || loadedForUser.current !== userId) return;
    const handle = window.setTimeout(() => void updateThemePreference({ selectedTheme, accentColor }).catch(() => undefined), 500);
    return () => window.clearTimeout(handle);
  }, [userId, selectedTheme, accentColor]);
  return null;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!pathname.startsWith('/play') && !pathname.startsWith('/studio/')) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [pathname]);
  return null;
}

function NativeLinkHandler() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!isNative()) return;
    const removers: Array<() => void> = [];
    let lastHandled = '';
    const handleAuthUrl = (raw?: string) => {
      if (!raw) return;
      try {
        const url = new URL(raw);
        if (url.protocol !== 'bloxer:' || url.host !== 'auth') return;
        if (raw === lastHandled) return;
        lastHandled = raw;
        // Close the Custom Tab that hosted the web sign-in before opening the app route.
        void Browser.close().catch(() => undefined);
        const query = url.searchParams;
        const params = new URLSearchParams();
        const code = query.get('code');
        const error = query.get('error');
        if (code) params.set('code', code);
        if (error) params.set('error', error);
        navigate(`/auth/callback${params.toString() ? `?${params.toString()}` : ''}`, { replace: true });
      } catch {
        /* ignore malformed deep links */
      }
    };
    // A cold start launched by the OAuth return URL may arrive before the
    // appUrlOpen listener is attached, so read the launch URL as well.
    void CapacitorApp.getLaunchUrl().then((launch) => handleAuthUrl(launch?.url)).catch(() => undefined);
    void CapacitorApp.addListener('appUrlOpen', (event) => {
      handleAuthUrl(event.url);
    }).then((handle) => {
      removers.push(() => void handle.remove());
    });
    void CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) navigate(-1);
      else if (window.location.pathname !== '/') navigate('/', { replace: true });
      else void CapacitorApp.exitApp();
    }).then((handle) => {
      removers.push(() => void handle.remove());
    });
    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      const status = useResourcesStore.getState().status;
      if (isActive && status !== 'downloading' && status !== 'verifying') {
        void useResourcesStore.getState().initialize();
      }
    }).then((handle) => {
      removers.push(() => void handle.remove());
    });
    return () => removers.forEach((remove) => remove());
  }, [navigate]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeRoot />
      <Boot />
      <ScrollToTop />
      <NativeLinkHandler />
      <ResourceGate>
        <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route
          path="/onboarding"
          element={
            <RequireAuth allowOnboarding>
              <OnboardingPage />
            </RequireAuth>
          }
        />

        {/* Full-screen game routes (no app chrome) */}
        <Route
          path="/play/:slug"
          element={
            <RequireAuth>
              <GameErrorBoundary>
                <PlayerPage />
              </GameErrorBoundary>
            </RequireAuth>
          }
        />
        <Route
          path="/studio/:projectId"
          element={
            <RequireAuth>
              <StudioEditorPage />
            </RequireAuth>
          }
        />

        {/* Main application shell */}
        <Route
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route path="/" element={<HomePage />} />
          <Route path="/discover" element={<DiscoverPage />} />
          <Route path="/game/:slug" element={<GameDetailPage />} />
          <Route path="/profile/:username" element={<ProfileErrorBoundary><ProfilePage /></ProfileErrorBoundary>} />
          <Route path="/avatar" element={<AvatarPage />} />
          <Route path="/marketplace" element={<MarketplacePage />} />
          <Route path="/friends" element={<FriendsPage />} />
          <Route path="/messages/:friendId?" element={<MessagesPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/wallet" element={<WalletPage />} />
          <Route path="/wallet/ai" element={<AITokenWalletPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/studio" element={<StudioHomePage />} />
          <Route path="/creator" element={<CreatorPage />} />
          <Route
            path="/admin"
            element={
              <RequireRole roles={['moderator', 'administrator']}>
                <AdminPage />
              </RequireRole>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Route>
        </Routes>
      </ResourceGate>
    </BrowserRouter>
  );
}
