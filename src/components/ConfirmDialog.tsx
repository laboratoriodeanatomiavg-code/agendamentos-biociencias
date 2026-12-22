import { useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  requireKeyword?: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger = false,
  requireKeyword,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const keywordValid = !requireKeyword || typed.trim().toUpperCase() === requireKeyword.toUpperCase();

  const handleConfirm = async () => {
    if (!keywordValid || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm();
      setTyped('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200/80 bg-white p-3.5 sm:p-4 shadow-2xs">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                danger ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <h3 id="confirm-dialog-title" className="text-sm sm:text-base font-semibold text-slate-900">
                {title}
              </h3>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {requireKeyword && (
          <div className="mt-3">
            <label className="block text-[11px] font-semibold text-slate-700">
              Digite <span className="font-mono text-rose-700">{requireKeyword}</span> para confirmar
            </label>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={requireKeyword}
              className="mt-1 w-full min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 px-2.5 font-mono text-xs focus:border-slate-900 focus:outline-none"
            />
          </div>
        )}

        <div className="mt-4 flex items-center justify-end gap-1.5">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] sm:text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={!keywordValid || submitting}
            onClick={() => void handleConfirm()}
            className={`min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-[11px] sm:text-xs font-semibold text-white disabled:opacity-50 ${
              danger ? 'bg-[#D9162A]/90 hover:bg-[#D9162A]' : 'bg-[#003B6D]/90 hover:bg-[#003B6D]'
            }`}
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
