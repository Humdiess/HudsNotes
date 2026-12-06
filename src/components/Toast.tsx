'use client';

import { CloseIcon } from '@/components/icons/Icons';

export interface ToastState {
  id: number;
  message: string;
  tone?: 'neutral' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastProps {
  toast: ToastState | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  return (
    <div
      role={toast.tone === 'error' ? 'alert' : 'status'}
      aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
      className="fixed bottom-4 right-4 z-[90] max-w-[calc(100vw-2rem)] sm:max-w-sm rounded-[14px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] px-4 py-3 flex items-center gap-3"
    >
      <span
        className={`text-sm font-medium leading-snug ${
          toast.tone === 'error'
            ? 'text-[var(--danger)]'
            : 'text-[var(--text-primary)]'
        }`}
      >
        {toast.message}
      </span>

      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={() => {
            toast.onAction?.();
            onDismiss();
          }}
          className="shrink-0 min-h-[34px] px-2.5 rounded-[8px] text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
        >
          {toast.actionLabel}
        </button>
      )}

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Tutup notifikasi"
        className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
      >
        <CloseIcon size={15} />
      </button>
    </div>
  );
}
