import React from 'react';
import { create } from 'zustand';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Check, X } from '../icons/RiffanIcons';

export type ToastTone = 'info' | 'success' | 'warn' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastStoreState {
  items: ToastItem[];
  push: (message: string, tone?: ToastTone, durationMs?: number) => void;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastStoreState>((set) => ({
  items: [],
  push: (message, tone = 'info', durationMs = 3400) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ items: [...s.items.slice(-3), { id, message, tone }] }));
    if (durationMs > 0) {
      setTimeout(() => {
        set((s) => ({ items: s.items.filter((item) => item.id !== id) }));
      }, durationMs);
    }
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((item) => item.id !== id) })),
}));

export const toast = {
  info: (msg: string) => useToastStore.getState().push(msg, 'info'),
  success: (msg: string) => useToastStore.getState().push(msg, 'success'),
  warn: (msg: string) => useToastStore.getState().push(msg, 'warn'),
  error: (msg: string) => useToastStore.getState().push(msg, 'error'),
};

const TONE_STYLE: Record<ToastTone, string> = {
  info: 'border-[var(--brand-primary)]/45 text-[var(--text-primary)]',
  success: 'border-[var(--semantic-win)]/50 text-emerald-100',
  warn: 'border-[var(--semantic-warn)]/50 text-amber-100',
  error: 'border-[var(--semantic-error)]/60 text-red-100',
};

export const ToastViewport: React.FC = () => {
  const items = useToastStore((s) => s.items);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div
      aria-live="polite"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-[260] flex flex-col gap-2 max-w-sm w-full pointer-events-none"
    >
      <AnimatePresence>
        {items.map((t) => (
          <motion.div
            key={t.id}
            role={t.tone === 'error' || t.tone === 'warn' ? 'alert' : 'status'}
            aria-live={t.tone === 'error' ? 'assertive' : 'polite'}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className={`rtv3-toast rtv3-toast-${t.tone} pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-[var(--radius-md)] bg-[var(--bg-elevated)] border shadow-[var(--shadow-elevation-2)] text-xs font-medium ${TONE_STYLE[t.tone]}`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {t.tone === 'success' ? (
                <Check className="w-4 h-4 text-[var(--semantic-win)] shrink-0" />
              ) : t.tone === 'error' || t.tone === 'warn' ? (
                <AlertCircle className="w-4 h-4 text-[var(--semantic-warn)] shrink-0" />
              ) : null}
              <span className="truncate">{t.message}</span>
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Cerrar notificación"
              className="p-1 text-[var(--text-muted)] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
