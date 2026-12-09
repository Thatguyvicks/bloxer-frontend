import { useEffect, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { useResourcesStore } from '../store/resources';
import { Button } from './ui';

/**
 * Resource packs are an optional engine cache. Games and Studio already ship
 * with the bundled Kenney library inside the web build, so a missing or
 * unreachable pack must never block the app from starting.
 */
export function ResourceGate({ children }: { children: ReactNode }) {
  const manifest = useResourcesStore((state) => state.manifest);
  const status = useResourcesStore((state) => state.status);
  const updateAvailable = useResourcesStore((state) => state.updateAvailable);
  const initialize = useResourcesStore((state) => state.initialize);
  const updateEssential = useResourcesStore((state) => state.updateEssential);

  useEffect(() => {
    if (!manifest && status === 'loading') void initialize();
  }, [manifest, status, initialize]);

  return (
    <>
      {updateAvailable && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-accent/20 bg-accent/10 px-4 py-2 text-sm text-accent-100">
          <span className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" /> A new optional resource pack is available.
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
