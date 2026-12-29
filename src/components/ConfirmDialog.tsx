import React from 'react';
import { X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'gold' | 'danger' | 'neutral';
  loading?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'gold',
  loading = false,
  error = null,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  const confirmClass =
    tone === 'danger'
      ? 'bg-[#991b1b] hover:bg-[#7f1d1d] text-white'
      : tone === 'neutral'
      ? 'bg-[#1a1814] hover:bg-[#332f28] text-white'
      : 'bg-[#8c670d] hover:bg-[#735309] text-white';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md bg-white border border-[#e7e0d0] rounded-xl p-6 shadow-lg">
        <div className="flex items-start justify-between gap-4 mb-3">
          <h2
            id="confirm-dialog-title"
            className="font-display text-2xl font-semibold text-[#1a1814] leading-tight"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-[#787061] hover:text-[#1a1814] hover:bg-[#f5efe0] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-[#524c41] leading-relaxed mb-5 whitespace-pre-line">
          {description}
        </p>
        {error && (
          <div
            role="alert"
            className="mb-5 p-3 rounded-lg border bg-[#fef2f2] border-[#fecaca] text-xs text-[#991b1b] leading-relaxed"
          >
            {error}
          </div>
        )}
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2.5 text-sm font-medium text-[#524c41] bg-[#fcfbf7] border border-[#e7e0d0] hover:bg-[#f5efe0] rounded-lg transition-colors whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap disabled:opacity-60 ${confirmClass}`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
