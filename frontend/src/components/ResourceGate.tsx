import { useEffect, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Download, HardDrive, Pause, Play, RefreshCw, Sparkles } from 'lucide-react';
import { useResourcesStore, formatBytes } from '../store/resources';
import { Brand } from './layout/AppLayout';
import { Button, Progress } from './ui';

export function ResourceGate({ children }: { children: ReactNode }) {
  const status = useResourcesStore((state) => state.status);
  const manifest = useResourcesStore((state) => state.manifest);
  const downloaded = useResourcesStore((state) => state.downloadedBytes);
  const total = useResourcesStore((state) => state.totalBytes);
  const speed = useResourcesStore((state) => state.speed);
  const currentFile = useResourcesStore((state) => state.currentFile);
  const error = useResourcesStore((state) => state.error);
  const updateAvailable = useResourcesStore((state) => state.updateAvailable);
  const storage = useResourcesStore((state) => state.storage);
  const initialize = useResourcesStore((state) => state.initialize);
  const startEssential = useResourcesStore((state) => state.startEssential);
  const pause = useResourcesStore((state) => state.pause);
  const retry = useResourcesStore((state) => state.retry);
  const updateEssential = useResourcesStore((state) => state.updateEssential);

  useEffect(() => {
    if (!manifest && status === 'loading') void initialize();
  }, [manifest, status, initialize]);

  if (status === 'ready') {
    return (
      <>
        {updateAvailable && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-accent/20 bg-accent/10 px-4 py-2 text-sm text-accent-100">
            <span className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" /> A new resource pack is available. Update to get the latest models and sounds.
            </span>
            <Button size="sm" variant="secondary" onClick={() => void updateEssential()}>
              Update now
            </Button>
          </div>
        )}
        {children}
      </>
    );
  }

  if (status === 'loading' && !manifest) {
    return (
      <Shell>
        <div className="mx-auto mb-5 h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-accent" />
        <h1 className="text-2xl font-bold">Preparing Bloxer…</h1>
        <p className="mt-2 text-sm text-white/45">Checking required engine resources.</p>
      </Shell>
    );
  }

  if (status === 'error' && !manifest) {
    return (
      <Shell>
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-danger/15 text-red-300">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold">Resources unavailable</h1>
        <p className="mt-2 text-sm text-white/50">{error}</p>
        <p className="mt-2 text-xs text-white/30">
          Make sure the API is running and the resource pack has been generated (<code className="rounded bg-white/10 px-1">npm run assets</code>).
        </p>
        <Button className="mt-6" onClick={() => void initialize()} icon={<RefreshCw className="h-4 w-4" />}>
          Try again
        </Button>
      </Shell>
    );
  }

  const packed = manifest?.packs.filter((pack) => pack.essential) ?? [];
  const percent = total > 0 ? Math.min(100, (downloaded / total) * 100) : 0;
  const isDownloading = status === 'downloading' || status === 'verifying';
  const isPaused = status === 'paused';

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-accent/15 blur-[140px]" />
      <div className="relative w-full max-w-xl">
        <div className="mb-6 flex items-center justify-center gap-3">
          <Brand size={40} />
          <span className="text-2xl font-black tracking-tight">Bloxer</span>
        </div>
        <div className="surface p-6 shadow-float sm:p-8">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent-300">
              <Download className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Download game resources</h1>
              <p className="mt-1 text-sm leading-relaxed text-white/45">
                Bloxer stores models, textures and audio on your device so games load instantly and keep working offline.
                The download resumes automatically if interrupted.
              </p>
            </div>
          </div>

          <div className="mt-6 rounded-2xl border border-white/[0.07] bg-ink-900/60 p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">
                {status === 'verifying'
                  ? 'Verifying files…'
                  : isDownloading
                    ? 'Downloading essential resources'
                    : isPaused
                      ? 'Download paused'
                      : 'Ready to download'}
              </span>
              <span className="text-white/45">
                {formatBytes(downloaded)} / {formatBytes(total)}
              </span>
            </div>
            <Progress className="mt-3" value={percent} tone={status === 'error' ? 'danger' : 'accent'} />
            <div className="mt-2 flex items-center justify-between gap-3 text-xs text-white/35">
              <span className="truncate">
                {status === 'verifying'
                  ? 'Checking integrity of downloaded files'
                  : isDownloading
                    ? currentFile || 'Starting…'
                    : `${packed.reduce((sum, pack) => sum + pack.size, 0) > 0 ? packed.map((p) => p.name).join(', ') : 'Essential pack'}`}
              </span>
              {isDownloading && speed > 0 && <span className="shrink-0">{formatBytes(speed)}/s</span>}
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-200">{error}</div>
          )}

          <div className="mt-5">
            {isDownloading ? (
              <Button variant="secondary" size="lg" className="w-full" onClick={pause} icon={<Pause className="h-4 w-4" />}>
                Pause download
              </Button>
            ) : isPaused ? (
              <Button size="lg" className="w-full" onClick={() => void retry()} icon={<Play className="h-4 w-4" />}>
                Resume download
              </Button>
            ) : (
              <Button size="lg" className="w-full" onClick={() => void startEssential()} icon={<Download className="h-4 w-4" />}>
                Download {formatBytes(total)}
              </Button>
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 text-xs">
            <div className="flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-white/40">
              <HardDrive className="h-4 w-4 shrink-0" />
              {storage ? `${formatBytes(storage.usage)} used on this device` : 'Storage estimates unavailable'}
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-white/40">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
              Files verified with SHA-256
            </div>
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-white/25">
          You can manage optional packs later in Settings → Resources.
        </p>
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">{children}</div>
  );
}
