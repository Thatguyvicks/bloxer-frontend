import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props { children: ReactNode }
interface State { failed: boolean }

export class ProfileErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[bloxer] Profile page failed to render:', error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center px-6 text-center">
          <h1 className="text-xl font-semibold">We couldn’t load this profile</h1>
          <p className="mt-2 text-sm text-white/45">The profile data may be incomplete. Reload the page or return to Bloxer.</p>
          <div className="mt-5 flex gap-3">
            <button onClick={() => window.location.reload()} className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white">Reload profile</button>
            <a href="/" className="rounded-xl border border-white/10 px-4 py-2 text-sm font-semibold text-white/70">Go home</a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
