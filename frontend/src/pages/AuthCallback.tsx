import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useAuthStore } from '../store/auth';
import { Brand } from '../components/layout/AppLayout';
import { Button, Spinner } from '../components/ui';

export default function AuthCallbackPage() {
  const [params] = useSearchParams();
  const loginWithCode = useAuthStore((state) => state.loginWithCode);
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const code = params.get('code');
    const queryError = params.get('error');
    if (queryError) {
      setError(
        queryError === 'access_denied'
          ? 'Sign-in was cancelled.'
          : `Google sign-in failed: ${queryError.replace(/_/g, ' ')}`,
      );
      return;
    }
    if (!code) {
      setError('Missing sign-in code. Please try again.');
      return;
    }
    void loginWithCode(code)
      .then(() => {
        const user = useAuthStore.getState().user;
        navigate(user?.onboarded ? '/' : '/onboarding', { replace: true });
      })
      .catch((err: Error) => setError(err.message));
  }, [params, loginWithCode, navigate]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4">
      <Link to="/" className="mb-8 flex items-center gap-3">
        <Brand size={42} />
        <span className="text-2xl font-black">Bloxer</span>
      </Link>
      <div className="surface w-full max-w-sm p-8 text-center">
        {error ? (
          <>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-danger/15 text-red-300">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-semibold">Could not sign you in</h1>
            <p className="mt-2 text-sm text-white/50">{error}</p>
            <Link to="/login" className="mt-6 block">
              <Button className="w-full">Back to sign in</Button>
            </Link>
          </>
        ) : (
          <>
            <Spinner className="mx-auto h-8 w-8" />
            <h1 className="mt-4 text-lg font-semibold">Finishing sign-in…</h1>
            <p className="mt-1 text-sm text-white/45">Securing your session.</p>
          </>
        )}
      </div>
    </div>
  );
}
