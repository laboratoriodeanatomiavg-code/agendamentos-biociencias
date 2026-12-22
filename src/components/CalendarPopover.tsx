import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  getCalendarDaysGrid,
  getMonthLabelPT,
  getTodayISO,
  parseISODate,
} from '../utils/dateUtils';

interface CalendarPopoverProps {
  open: boolean;
  selectedDate: string;
  bookedDates: Set<string>;
  onSelectDate: (iso: string) => void;
  onClose: () => void;
}

const WEEKDAY_HEADERS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

export function CalendarPopover({
  open,
  selectedDate,
  bookedDates,
  onSelectDate,
  onClose,
}: CalendarPopoverProps) {
  const initialDate = parseISODate(selectedDate);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      const dt = parseISODate(selectedDate);
      setViewYear(dt.getFullYear());
      setViewMonth(dt.getMonth());
    }
  }, [open, selectedDate]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open, onClose]);

  const cells = useMemo(() => getCalendarDaysGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const todayISO = getTodayISO();

  if (!open) return null;

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Calendário"
      className="absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-28px)] rounded-lg border border-slate-200/80 bg-white p-2.5 sm:p-3 shadow-sm"
    >
      <div className="flex items-center justify-between gap-1.5 pb-2">
        <button
          type="button"
          onClick={prevMonth}
          aria-label="Mês anterior"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-xs sm:text-sm font-semibold text-slate-900">
          {getMonthLabelPT(viewYear, viewMonth)}
        </span>
        <button
          type="button"
          onClick={nextMonth}
          aria-label="Próximo mês"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-400">
        {WEEKDAY_HEADERS.map((d, idx) => (
          <div key={idx} className="py-1">
            {d}
          </div>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((iso, idx) => {
          if (!iso) {
            return <div key={`empty-${idx}`} className="h-9" />;
          }
          const dayNum = Number(iso.slice(8, 10));
          const isSelected = iso === selectedDate;
          const isToday = iso === todayISO;
          const hasBookings = bookedDates.has(iso);

          return (
            <button
              key={iso}
              type="button"
              onClick={() => {
                onSelectDate(iso);
                onClose();
              }}
              className={`relative flex h-9 w-full flex-col items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                isSelected
                  ? 'bg-slate-900 text-white'
                  : isToday
                    ? 'border border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
                    : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>{dayNum}</span>
              {hasBookings && (
                <span
                  className={`mt-0.5 h-1 w-1 rounded-full ${
                    isSelected ? 'bg-amber-400' : 'bg-blue-600'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
        <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <span className="h-2 w-2 rounded-full bg-blue-600" />
          Com aulas
        </span>
        <button
          type="button"
          onClick={() => {
            onSelectDate(todayISO);
            onClose();
          }}
          className="rounded-md px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-slate-100"
        >
          Ir para Hoje
        </button>
      </div>
    </div>
  );
}
