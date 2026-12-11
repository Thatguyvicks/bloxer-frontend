import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Check, Sparkles, X } from 'lucide-react';

export const STUDIO_TUTORIAL_KEY = 'bloxer-studio-tutorial-v2';

interface Step {
  /** data-tutorial attribute of the element to highlight. */
  target: string;
  title: string;
  body: string;
  /** Preferred side of the target for the tooltip. */
  placement?: 'top' | 'bottom' | 'left' | 'right' | 'center';
}

const STEPS: Step[] = [
  {
    target: 'toolbar',
    title: 'This is your Studio',
    body: 'Build a world, test it, then publish it. This quick tour points out each part of the editor. You can skip it and replay any time with the Help (?) button.',
    placement: 'bottom',
  },
  {
    target: 'tabs',
    title: 'Find anything to build with',
    body: 'Objects lists everything in your scene. Assets holds the full Kenney library. Characters has animated people and creatures. Logic and Scripts add gameplay.',
    placement: 'right',
  },
  {
    target: 'assets',
    title: 'Add Kenney models',
    body: 'Search or filter the library, then click a model to drop it into the world. You can also drag a model straight into the viewport.',
    placement: 'right',
  },
  {
    target: 'viewport',
    title: 'Move around the world',
    body: 'Drag to orbit, scroll to zoom, and click any object to select it. Selected objects get a transform handle for moving, rotating and scaling.',
    placement: 'center',
  },
  {
    target: 'tools',
    title: 'Transform tools',
    body: 'Switch between Select, Move, Rotate and Scale. Keyboard shortcuts are Q, W, E and R. Snap keeps objects aligned to a tidy grid.',
    placement: 'bottom',
  },
  {
    target: 'inspector',
    title: 'Edit the selected object',
    body: 'The Inspector shows position, rotation, scale, colour, material and physics. Change a value here and the viewport updates immediately.',
    placement: 'left',
  },
  {
    target: 'characters',
    title: 'Add animated characters',
    body: 'Every character in this tab is a real Kenney model with idle, walk and run animations. Add one to bring your world to life.',
    placement: 'right',
  },
  {
    target: 'test',
    title: 'Test before publishing',
    body: 'Press Test to play your scene right here. Move with WASD, sprint with Shift and jump with Space. Press it again to return to editing.',
    placement: 'bottom',
  },
  {
    target: 'publish',
    title: 'Publish to the world',
    body: 'When your game is ready, press Publish. Add a thumbnail, choose a category and set who can play it.',
    placement: 'bottom',
  },
  {
    target: 'help',
    title: 'You are ready to create',
    body: 'That is the whole loop: build, test, publish. Press the Help button whenever you want to replay this tour. Have fun building!',
    placement: 'bottom',
  },
];

interface Rect { top: number; left: number; width: number; height: number }

function measure(target: string): Rect | null {
  const element = document.querySelector<HTMLElement>(`[data-tutorial="${target}"]`);
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
}

export function StudioTutorial({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);

  const step = STEPS[index];
  const isFirst = index === 0;
  const isLast = index === STEPS.length - 1;

  const refresh = useCallback(() => {
    if (!open) return;
    setRect(step ? measure(step.target) : null);
  }, [open, step]);

  useLayoutEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!open) return;
    const onResize = () => refresh();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    const interval = window.setInterval(refresh, 400);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
      window.clearInterval(interval);
    };
  }, [open, refresh]);

  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);

  if (!open || !step) return null;

  const tooltipWidth = 320;
  const pad = 8;
  let tooltip: { top: number; left: number };
  if (!rect) {
    tooltip = { top: window.innerHeight / 2 - 100, left: window.innerWidth / 2 - tooltipWidth / 2 };
  } else {
    const gap = 16;
    switch (step.placement) {
      case 'left':
        tooltip = { top: rect.top + rect.height / 2 - 90, left: rect.left - tooltipWidth - gap };
        break;
      case 'right':
        tooltip = { top: rect.top + rect.height / 2 - 90, left: rect.left + rect.width + gap };
        break;
      case 'top':
        tooltip = { top: rect.top - 190 - gap, left: rect.left + rect.width / 2 - tooltipWidth / 2 };
        break;
      case 'bottom':
        tooltip = { top: rect.top + rect.height + gap, left: rect.left + rect.width / 2 - tooltipWidth / 2 };
        break;
      default:
        tooltip = { top: window.innerHeight / 2 - 100, left: window.innerWidth / 2 - tooltipWidth / 2 };
    }
    const maxLeft = window.innerWidth - tooltipWidth - pad;
    const maxTop = window.innerHeight - 220;
    tooltip.left = Math.max(pad, Math.min(tooltip.left, maxLeft));
    tooltip.top = Math.max(pad, Math.min(tooltip.top, maxTop));
  }

  return createPortal(
    <div className="fixed inset-0 z-[120]" role="dialog" aria-modal="true" aria-label="Studio tutorial">
      {rect ? (
        <div
          className="pointer-events-none absolute rounded-lg ring-2 ring-white transition-all duration-300"
          style={{
            top: rect.top - pad,
            left: rect.left - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.72)',
          }}
        />
      ) : (
        <div className="absolute inset-0 bg-black/72" />
      )}

      <div
        className="absolute w-[320px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-white/15 bg-ink-900 shadow-float"
        style={{ top: tooltip.top, left: tooltip.left }}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/50">
            <Sparkles className="h-3.5 w-3.5" /> Step {index + 1} of {STEPS.length}
          </span>
          <button onClick={onClose} className="rounded p-1 text-white/40 hover:bg-white/10 hover:text-white" aria-label="Skip tutorial">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-4 py-4">
          <h3 className="text-base font-semibold text-white">{step.title}</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-white/60">{step.body}</p>
        </div>
        <div className="flex items-center gap-2 border-t border-white/10 px-4 py-3">
          <div className="flex flex-1 gap-1">
            {STEPS.map((item, itemIndex) => (
              <span key={item.target} className={`h-1.5 flex-1 rounded-full ${itemIndex <= index ? 'bg-white/80' : 'bg-white/15'}`} />
            ))}
          </div>
          <button onClick={onClose} className="rounded-md px-2 py-1.5 text-xs font-medium text-white/45 hover:text-white">Skip</button>
          {!isFirst && (
            <button onClick={() => setIndex((value) => Math.max(0, value - 1))} className="flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1.5 text-xs font-medium text-white/80 hover:bg-white/10">
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
          )}
          <button
            onClick={() => (isLast ? onClose() : setIndex((value) => Math.min(STEPS.length - 1, value + 1)))}
            className="flex items-center gap-1 rounded-md bg-accent px-2.5 py-1.5 text-xs font-semibold text-[color:var(--accent-contrast)] hover:opacity-90"
          >
            {isLast ? <>Finish <Check className="h-3.5 w-3.5" /></> : <>Next <ArrowRight className="h-3.5 w-3.5" /></>}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
