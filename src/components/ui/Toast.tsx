import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import {
  ToastContext,
  type ToastOptions,
  type ToastVariant,
} from './toastContext';

interface ToastItem extends Required<Pick<ToastOptions, 'title' | 'variant'>> {
  id: string;
  description?: string;
}

const VARIANT_STYLES: Record<
  ToastVariant,
  { icon: ReactNode; border: string; iconColor: string }
> = {
  success: {
    icon: <CheckCircle2 className="h-4 w-4" />,
    border: 'border-emerald-500/30',
    iconColor: 'text-emerald-500',
  },
  error: {
    icon: <AlertCircle className="h-4 w-4" />,
    border: 'border-rose-500/30',
    iconColor: 'text-rose-500',
  },
  warning: {
    icon: <AlertTriangle className="h-4 w-4" />,
    border: 'border-amber-500/30',
    iconColor: 'text-amber-500',
  },
  info: {
    icon: <Info className="h-4 w-4" />,
    border: 'border-border',
    iconColor: 'text-accent',
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    ({
      title,
      description,
      variant = 'info',
      durationMs = 3400,
    }: ToastOptions) => {
      const id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      setToasts((prev) => [...prev.slice(-4), { id, title, description, variant }]);

      window.setTimeout(() => {
        dismiss(id);
      }, durationMs);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-full max-w-sm flex-col gap-2"
      >
        <AnimatePresence initial={false}>
          {toasts.map((item) => {
            const style = VARIANT_STYLES[item.variant];
            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 24, scale: 0.96 }}
                transition={{ duration: 0.18 }}
                className={`pointer-events-auto flex items-start gap-3 rounded-xl border ${style.border} bg-surface p-3.5 shadow-lg`}
              >
                <span className={`mt-0.5 shrink-0 ${style.iconColor}`}>
                  {style.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-fg">{item.title}</p>
                  {item.description && (
                    <p className="mt-0.5 text-xs text-fg-muted">
                      {item.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="Dismiss notification"
                  className="shrink-0 cursor-pointer rounded-md p-0.5 text-fg-subtle transition hover:bg-surface-muted hover:text-fg"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
