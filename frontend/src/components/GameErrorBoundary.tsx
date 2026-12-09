import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/**
 * Keeps a rendering failure in the 3D game view from blanking the entire app.
 * Players get a retry path instead of a white screen.
 */
export class GameErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[bloxer] Game view failed to render:', error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      const detailPath = window.location.pathname.replace(/^\/play\//, '/game/');
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink-950 px-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-danger/15 text-2xl text-red-300">!</div>
          <h1 className="text-xl font-semibold">This game could not be displayed</h1>
          <p className="max-w-md text-sm text-white/45">
            Something went wrong while loading the 3D world. Reload the game, or go back to the game page and try again.
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => window.location.reload()}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white"
            >
              Reload game
            </button>
            <a
              href={detailPath}
              className="rounded-xl border border-white/10 px-4 py-2 text-sm font-semibold text-white/70"
            >
              Back to game
            </a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
