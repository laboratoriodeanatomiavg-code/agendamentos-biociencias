import { useMemo, useState } from 'react';
import { AlertTriangle, Download, GraduationCap, X } from 'lucide-react';
import type { Booking, Sector, TimeSlot } from '../types';
import { getStatusStyle } from '../utils/colorPalette';
import { formatDateShortPT } from '../utils/dateUtils';
import { exportBookingsToExcel } from '../utils/exportUtils';

interface ByProfessorModalProps {
  open: boolean;
  bookings: Booking[];
  sectors: Sector[];
  timeSlots: TimeSlot[];
  onSelectBooking: (booking: Booking) => void;
  onClose: () => void;
}

export function ByProfessorModal({
  open,
  bookings,
  sectors,
  timeSlots,
  onSelectBooking,
  onClose,
}: ByProfessorModalProps) {
  const [sectorFilter, setSectorFilter] = useState('all');
  const [searchProf, setSearchProf] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const slotMap = useMemo(() => new Map(timeSlots.map((t) => [t.id, t])), [timeSlots]);

  const filtered = useMemo(() => {
    const q = searchProf.trim().toLowerCase();
    return bookings.filter((b) => {
      if (b.status === 'cancelada') return false;
      if (sectorFilter !== 'all' && b.sector_id !== sectorFilter) return false;
      if (startDate && b.data < startDate) return false;
      if (endDate && b.data > endDate) return false;
      if (q && !(b.professor || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [bookings, sectorFilter, startDate, endDate, searchProf]);

  const professorGroups = useMemo(() => {
    const map = new Map<string, Booking[]>();
    for (const b of filtered) {
      const name = (b.professor || 'Sem professor informado').trim();
      const list = map.get(name) || [];
      list.push(b);
      map.set(name, list);
    }

    return Array.from(map.entries())
      .map(([professor, list]) => {
        const sorted = [...list].sort(
          (a, b) => a.data.localeCompare(b.data) || a.time_slot_id.localeCompare(b.time_slot_id)
        );
        // Detectar conflito: mesmo professor em 2+ laboratórios no mesmo dia + time_slot_id
        const slotBuckets = new Map<string, Booking[]>();
        for (const item of sorted) {
          const k = `${item.data}__${item.time_slot_id}`;
          const arr = slotBuckets.get(k) || [];
          arr.push(item);
          slotBuckets.set(k, arr);
        }
        const conflicts = Array.from(slotBuckets.values()).filter((arr) => arr.length > 1);
        const daysCount = new Set(sorted.map((x) => x.data)).size;

        return {
          professor,
          bookings: sorted,
          totalLessons: sorted.length,
          daysCount,
          conflicts,
        };
      })
      .sort((a, b) => a.professor.localeCompare(b.professor));
  }, [filtered]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <GraduationCap className="h-5 w-5 text-slate-800" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">Visão por Professor</h2>
              <p className="text-xs text-slate-500">
                Carga horária, aulas por dia e detecção de choques de horário do mesmo docente.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportBookingsToExcel({
                  mode: 'professor',
                  bookings: filtered,
                  sectors,
                  timeSlots,
                })
              }
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Exportar Excel
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 border-b border-slate-200 bg-slate-50 p-4">
          <input
            type="text"
            value={searchProf}
            onChange={(e) => setSearchProf(e.target.value)}
            placeholder="Buscar professor..."
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
          />
          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
          >
            <option value="all">Todos os setores</option>
            {sectors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Data inicial"
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="Data final"
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {professorGroups.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Nenhuma aula ativa encontrada para os filtros selecionados.
            </div>
          ) : (
            professorGroups.map((group) => (
              <div
                key={group.professor}
                className="rounded-xl border border-slate-200 bg-white overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{group.professor}</h3>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {group.totalLessons} aula(s) ativa(s) · {group.daysCount} dia(s) ·{' '}
                      {group.totalLessons * 2}h estimadas
                    </p>
                  </div>

                  {group.conflicts.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800">
                      <AlertTriangle className="h-4 w-4" />
                      {group.conflicts.length} conflito(s) de horário simultâneo
                    </span>
                  )}
                </div>

                {group.conflicts.length > 0 && (
                  <div className="border-b border-rose-100 bg-rose-50/50 px-4 py-2 text-xs text-rose-900">
                    {group.conflicts.map((pair, idx) => (
                      <p key={idx}>
                        Choque em <strong>{formatDateShortPT(pair[0].data)}</strong> (
                        {slotMap.get(pair[0].time_slot_id)?.rotulo}):{' '}
                        {pair.map((p) => p.lab_nome).join(' e ')}
                      </p>
                    ))}
                  </div>
                )}

                <div className="divide-y divide-slate-100">
                  {group.bookings.map((b) => {
                    const st = getStatusStyle(b.status);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          onSelectBooking(b);
                          onClose();
                        }}
                        className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-xs hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-slate-800 tabular-nums">
                            {formatDateShortPT(b.data)} · {slotMap.get(b.time_slot_id)?.rotulo}
                          </span>
                          <span className="mx-2 text-slate-300">|</span>
                          <span className="font-bold text-slate-900">{b.lab_nome}</span>
                          {b.disciplina && (
                            <span className="ml-2 text-slate-700">· {b.disciplina}</span>
                          )}
                          {b.turma && <span className="ml-2 text-slate-500">({b.turma})</span>}
                        </div>
                        <span className={`font-semibold ${st.textClass}`}>{st.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
