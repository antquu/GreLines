import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

const DEFAULT_DURATION_MS = 4000;

export interface ToastMessage {
  id: string;
  text: string;
  badge?: React.ReactNode;
  detail?: string;
  icon?: React.ReactNode;
}

export function Toast({
  message,
  isLight = false,
  durationMs = DEFAULT_DURATION_MS,
  onDismiss,
  onClick,
}: {
  message: ToastMessage | null;
  isLight?: boolean;
  durationMs?: number;
  onDismiss: () => void;
  onClick?: () => void;
}) {
  const id = message?.id;
  const ink = isLight ? '#0a0a0a' : '#ffffff';
  const soft = isLight ? '#525252' : '#a3a3a3';

  useEffect(() => {
    if (!id) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, durationMs]);

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          key={message.id}
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
          className="pointer-events-none fixed inset-x-0 z-[10400] flex justify-center px-4"
          style={{ top: 'max(calc(var(--gl-safe-top) + 0.5rem), 1rem)' }}
        >
          <div
            className={`pointer-events-auto flex w-full max-w-[420px] items-center gap-3 rounded-2xl border px-4 py-3 shadow-2xl ${
              isLight ? 'border-slate-200 shadow-slate-300/50' : 'border-white/5'
            } ${
              onClick ? 'cursor-pointer transition active:scale-[0.99]' : ''
            }`}
            style={{ backgroundColor: isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(10, 10, 10, 0.95)', color: ink, backdropFilter: 'blur(10px)' }}
            onClick={onClick ? () => { onDismiss(); onClick(); } : undefined}
            role="status"
            aria-live="polite"
          >
            {message.icon && <span className="flex-shrink-0" style={{ color: ink }}>{message.icon}</span>}
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate text-[0.9375rem] font-semibold leading-tight" style={{ color: ink }}>{message.text}</span>
                {message.badge && <span className="flex-shrink-0">{message.badge}</span>}
              </span>
              {message.detail && (
                <span className="mt-0.5 block truncate text-[0.8125rem]" style={{ color: soft }}>{message.detail}</span>
              )}
            </span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
