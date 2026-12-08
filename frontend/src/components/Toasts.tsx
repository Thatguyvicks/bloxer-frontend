import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToastStore } from '../store/ui';
import { IconButton } from './ui';

const icons = {
  success: CheckCircle2,
  error: AlertTriangle,
  info: Info,
};

const tones = {
  success: 'border-success/30 text-emerald-300',
  error: 'border-danger/30 text-red-300',
  info: 'border-aqua/30 text-cyan-300',
};

export function Toasts() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[200] flex flex-col items-center gap-2 px-3 sm:inset-x-auto sm:right-4 sm:top-4 sm:items-end">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const Icon = icons[toast.kind];
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: -12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 20, scale: 0.97 }}
              className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-white/10 bg-ink-800/95 px-4 py-3 shadow-float backdrop-blur"
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${tones[toast.kind]}`} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white">{toast.title}</div>
                {toast.message && <div className="mt-0.5 text-xs leading-relaxed text-white/55">{toast.message}</div>}
              </div>
              <IconButton label="Dismiss" size="sm" onClick={() => dismiss(toast.id)} className="-mr-1 -mt-1">
                <X className="h-3.5 w-3.5" />
              </IconButton>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
