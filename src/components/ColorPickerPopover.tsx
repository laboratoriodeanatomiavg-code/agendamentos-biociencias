import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { LAB_COLOR_PALETTE } from '../utils/colorPalette';

interface ColorPickerPopoverProps {
  open: boolean;
  currentColor: string;
  onSelect: (colorId: string) => void;
  onClose: () => void;
}

export function ColorPickerPopover({
  open,
  currentColor,
  onSelect,
  onClose,
}: ColorPickerPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClick);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={ref}
      className="absolute right-0 top-full z-40 mt-1.5 w-60 rounded-lg border border-slate-200/80 bg-white p-2.5 shadow-sm"
    >
      <div className="mb-1.5 border-b border-slate-100 pb-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-normal text-slate-700">
          Cor do laboratório
        </p>
        <p className="text-[10px] text-slate-400">
          Verde reservado para aulas confirmadas
        </p>
      </div>
      <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
        {LAB_COLOR_PALETTE.map((c) => {
          const active = c.id === currentColor;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onSelect(c.id);
                onClose();
              }}
              className={`w-full flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors text-left ${
                active
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300'
              }`}
            >
              <span className={`h-3 w-3 shrink-0 rounded-full ${c.dot}`} />
              <span className="truncate flex-1">{c.label}</span>
              {active && <Check className="h-3.5 w-3.5 shrink-0 text-white" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
