import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Browser } from '@capacitor/browser';
import { ArrowRight, Gamepad2, Sparkles, Users, Wand2 } from 'lucide-react';
import { useAuthStore } from '../store/auth';
import { GOOGLE_CLIENT_ID, isNative } from '../lib/session';
import { createNativeHandoff, fetchAuthConfig } from '../lib/endpoints';
import { Brand } from '../components/layout/AppLayout';
import { Button, Card, Spinner } from '../components/ui';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: { client_id: string; callback: (response: { credential: string }) => void }) => void;
          prompt: () => void;
          renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
  }
}

const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';

const NATIVE_DEEP_LINK = 'bloxer://auth';

export default function LoginPage() {
  const user = useAuthStore((state) => state.user);
  const loginWithGoogle = useAuthStore((state) => state.loginWithGoogle);
  const error = useAuthStore((state) => state.error);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nativeHandoff = searchParams.get('native') === '1';
  const referralCode = searchParams.get('ref') ?? undefined;
  const [config, setConfig] = useState<{ googleEnabled: boolean; maintenanceMode?: boolean; maintenanceMessage?: string; webUrl?: string } | null>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [handoffCode, setHandoffCode] = useState<string | null>(null);
  const [nativeError, setNativeError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);
  const handoffStarted = useRef(false);

  /**
   * The native app opens this page in the system browser so it can use the same
   * Google Identity Services flow as the website (no OAuth redirect URI needed).
   * After sign-in we mint a one-time code and deep-link back into the app.
   */
  const completeNativeHandoff = useCallback(async () => {
    if (handoffStarted.current) return;
    handoffStarted.current = true;
    setNativeError(null);
    try {
      const { code } = await createNativeHandoff();
      setHandoffCode(code);
      window.location.href = `${NATIVE_DEEP_LINK}?code=${encodeURIComponent(code)}`;
    } catch (err) {
      handoffStarted.current = false;
      setNativeError(err instanceof Error ? err.message : 'Could not hand the session back to the Bloxer app.');
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    if (nativeHandoff) {
      void completeNativeHandoff();
      return;
    }
    navigate(user.onboarded ? '/' : '/onboarding', { replace: true });
  }, [user, navigate, nativeHandoff, completeNativeHandoff]);

  useEffect(() => {
    fetchAuthConfig()
      .then((data) => setConfig(data as typeof config))
      .catch(() => setConfig({ googleEnabled: false }));
  }, []);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || isNative()) return;
    if (window.google?.accounts?.id) {
      setScriptReady(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_SCRIPT}"]`);
    if (existing) {
      existing.addEventListener('load', () => setScriptReady(true));
      return;
    }
    const script = document.createElement('script');
    script.src = GOOGLE_SCRIPT;
    script.async = true;
    script.defer = true;
    script.onload = () => setScriptReady(true);
    script.onerror = () => setScriptReady(false);
    document.head.appendChild(script);
  }, []);

  useEffect(() => {
    if (!scriptReady || !window.google || !GOOGLE_CLIENT_ID || initialized.current) return;
    initialized.current = true;
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (response) => {
        setBusy(true);
        void loginWithGoogle(response.credential, referralCode)
          .then(() => {
            if (nativeHandoff) {
              void completeNativeHandoff();
              return;
            }
            const current = useAuthStore.getState().user;
            navigate(current?.onboarded ? '/' : '/onboarding', { replace: true });
          })
          .catch(() => undefined)
          .finally(() => setBusy(false));
      },
    });
    if (buttonRef.current) {
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        width: 320,
      });
    }
  }, [scriptReady, loginWithGoogle, navigate, nativeHandoff, completeNativeHandoff, referralCode]);

  const nativeLogin = async () => {
    setBusy(true);
    setNativeError(null);
    const webUrl = (config?.webUrl || 'https://bloxergame.netlify.app').replace(/\/$/, '');
    try {
      await Browser.open({ url: `${webUrl}/login?native=1${referralCode ? `&ref=${encodeURIComponent(referralCode)}` : ''}` });
    } catch (err) {
      setNativeError(err instanceof Error ? err.message : 'Could not open the sign-in browser.');
    } finally {
      setBusy(false);
    }
  };

  const googleConfigured = Boolean(GOOGLE_CLIENT_ID) && config?.googleEnabled !== false;

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden px-4 py-6 sm:py-10">
      <div className="pointer-events-none absolute -left-40 top-0 h-[420px] w-[420px] rounded-full bg-accent/20 blur-[140px]" />
      <div className="pointer-events-none absolute -right-20 bottom-0 h-[360px] w-[360px] rounded-full bg-accent/10 blur-[120px]" />

      <div className="relative grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="hidden lg:block">
          <Link to="/" className="mb-8 inline-flex items-center gap-3">
            <Brand size={42} />
            <span className="text-3xl font-black tracking-tight">Bloxer</span>
          </Link>
          <h1 className="text-5xl font-black leading-[1.05] tracking-tight">
            Play. Create.
            <br />
            <span className="bg-gradient-to-r from-accent-300 via-aqua to-candy bg-clip-text text-transparent">Connect.</span>
          </h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-white/50">
            A creator-first multiplayer gaming platform. Build worlds in the browser, publish them in minutes,
            and play with friends on any device.
          </p>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {[
              { icon: Wand2, label: '3D Studio', text: 'Build in the browser' },
              { icon: Users, label: 'Multiplayer', text: 'Live game servers' },
              { icon: Sparkles, label: 'Creator payouts', text: 'Earn from your games' },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-4">
                <item.icon className="h-5 w-5 text-accent-300" />
                <div className="mt-2 text-sm font-semibold">{item.label}</div>
                <div className="text-xs text-white/40">{item.text}</div>
              </div>
            ))}
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
          <Card className="border-white/10 p-5 shadow-float sm:p-7">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <Brand size={38} />
              <span className="text-2xl font-black">Bloxer</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight">Welcome back</h2>
            <p className="mt-1 text-sm text-white/45">Sign in with Google to jump into Bloxer.</p>

            {config?.maintenanceMode && (
              <div className="mt-5 rounded-md border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-amber-200">
                <strong>Maintenance mode:</strong> {config.maintenanceMessage || 'Some features are temporarily unavailable.'}
              </div>
            )}

            {error && (
              <div className="mt-5 rounded-md border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-200">{error}</div>
            )}

            {nativeError && (
              <div className="mt-5 rounded-md border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-200">{nativeError}</div>
            )}

            {nativeHandoff && handoffCode && (
              <div className="mt-5 rounded-md border border-success/30 bg-success/10 px-4 py-3 text-sm text-emerald-200">
                <p className="font-semibold">You are signed in.</p>
                <p className="mt-1 text-emerald-200/80">Return to the Bloxer app to finish signing in.</p>
                <Button
                  className="mt-3 w-full"
                  onClick={() => {
                    window.location.href = `${NATIVE_DEEP_LINK}?code=${encodeURIComponent(handoffCode)}`;
                  }}
                >
                  Open Bloxer
                </Button>
              </div>
            )}

            <div className="mt-7">
              {!googleConfigured ? (
                <div className="rounded-md border border-white/10 bg-ink-900/60 p-4 text-sm text-white/55">
                  <div className="mb-1 font-semibold text-white">Google sign-in is not configured</div>
                  <p>
                    Set <code className="rounded bg-white/10 px-1">GOOGLE_CLIENT_ID</code> and{' '}
                    <code className="rounded bg-white/10 px-1">GOOGLE_CLIENT_SECRET</code> in <code>backend/.env</code>, and{' '}
                    <code className="rounded bg-white/10 px-1">VITE_GOOGLE_CLIENT_ID</code> in <code>frontend/.env</code>.
                    Then restart the dev servers.
                  </p>
                </div>
              ) : isNative() ? (
                <Button size="lg" className="w-full" loading={busy} onClick={() => void nativeLogin()} icon={<GoogleMark />}>
                  Continue with Google
                </Button>
              ) : (
                <>
                  <div ref={buttonRef} className="flex min-h-[44px] justify-center">
                    {!scriptReady && (
                      <Button size="lg" className="w-full" loading disabled>
                        Loading Google sign-in…
                      </Button>
                    )}
                  </div>
                  <Button
                    size="lg"
                    className="mt-3 w-full"
                    variant="secondary"
                    loading={busy}
                    onClick={() => window.google?.accounts.id.prompt()}
                    icon={<GoogleMark />}
                  >
                    Continue with Google
                  </Button>
                </>
              )}
              {busy && (
                <div className="mt-4 flex items-center justify-center gap-2 text-xs text-white/40">
                  <Spinner className="h-4 w-4" /> Completing sign-in…
                </div>
              )}
            </div>

            <div className="mt-7 flex items-center gap-2 rounded-md border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-xs text-white/40">
              <Gamepad2 className="h-4 w-4 shrink-0 text-accent-300" />
              New here? Signing in creates your Bloxer account automatically.
            </div>

            <p className="mt-6 text-center text-xs leading-relaxed text-white/30">
              By continuing you agree to the Bloxer community rules. Your Google profile name and avatar are used to set up
              your account, and you can change them at any time.
            </p>
          </Card>
          <div className="mt-4 text-center text-xs text-white/25">
            Having trouble signing in? Make sure the API is running and Google OAuth is configured.
          </div>
        </motion.div>
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.27-4.74 3.27-8.09Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.05l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z" />
    </svg>
  );
}
