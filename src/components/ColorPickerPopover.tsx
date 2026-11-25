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
      className="absolute right-0 top-full z-40 mt-1.5 w-48 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg"
    >
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        Cor do laboratório
      </p>
      <div className="grid grid-cols-3 gap-1.5">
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
              className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] font-medium ${
                active
                  ? 'border-slate-900 bg-slate-50 text-slate-900'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className={`h-3 w-3 shrink-0 rounded-full ${c.dot}`} />
              <span className="truncate">{c.label}</span>
              {active && <Check className="ml-auto h-3 w-3 shrink-0" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
