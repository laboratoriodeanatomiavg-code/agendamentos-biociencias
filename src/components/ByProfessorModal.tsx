import { useMemo, useState } from 'react';
import { AlertTriangle, Download, GraduationCap, X } from 'lucide-react';
import type { Booking, BookingStatus, Sector, TimeSlot } from '../types';
import { formatDateShortPT } from '../utils/dateUtils';
import { SearchableSelect } from './SearchableSelect';

interface ByProfessorModalProps {
  open: boolean;
  bookings: Booking[];
  sectors: Sector[];
  timeSlots: TimeSlot[];
  onSelectBooking: (booking: Booking) => void;
  onClose: () => void;
  onExportPDF?: () => void;
}

const LESSON_STATUS_BADGES: Record<BookingStatus, { label: string; className: string }> = {
  agendada: {
    label: 'Agendada',
    className: 'bg-blue-50 text-blue-700 border border-blue-200/80',
  },
  confirmada: {
    label: 'Confirmada',
    className: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80',
  },
  cancelada: {
    label: 'Cancelada',
    className: 'bg-rose-50 text-rose-700 border border-rose-200/80',
  },
  em_verificacao: {
    label: 'Atenção',
    className: 'bg-amber-50 text-amber-700 border border-amber-200/80',
  },
};

export function ByProfessorModal({
  open,
  bookings,
  sectors,
  timeSlots,
  onSelectBooking,
  onClose,
  onExportPDF,
}: ByProfessorModalProps) {
  const [sectorFilter, setSectorFilter] = useState('all');
  const [profFilter, setProfFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const slotMap = useMemo(() => new Map(timeSlots.map((t) => [t.id, t])), [timeSlots]);

  const professorOptions = useMemo(() => {
    const names = new Set<string>();
    for (const b of bookings) {
      if (b.status === 'cancelada') continue;
      if (sectorFilter !== 'all' && b.sector_id !== sectorFilter) continue;
      const name = (b.professor || 'Sem professor informado').trim();
      if (name) names.add(name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [bookings, sectorFilter]);

  const filtered = useMemo(() => {
    return bookings.filter((b) => {
      if (b.status === 'cancelada') return false;
      if (sectorFilter !== 'all' && b.sector_id !== sectorFilter) return false;
      if (startDate && b.data < startDate) return false;
      if (endDate && b.data > endDate) return false;
      const profName = (b.professor || 'Sem professor informado').trim();
      if (profFilter !== 'all' && profName !== profFilter) return false;
      return true;
    });
  }, [bookings, sectorFilter, startDate, endDate, profFilter]);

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
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-xl border border-slate-200/80 bg-white overflow-hidden shadow-2xs">
        <div className="border-b border-slate-200 bg-white px-3.5 py-2.5 sm:px-4 sm:py-3">
          <div className="flex items-start sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <GraduationCap className="h-4 w-4 text-[#003B6D] shrink-0 mt-0.5 sm:mt-0" />
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-semibold text-[#003B6D]">Visão por Professor</h2>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Carga horária, aulas por dia e detecção de choques de horário do mesmo docente.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
              <button
                type="button"
                onClick={onExportPDF || (() => window.print())}
                className="hidden sm:inline-flex min-h-[32px] h-8 items-center gap-1.5 rounded-lg bg-[#003B6D]/90 hover:bg-[#003B6D] px-2.5 text-[11px] sm:text-xs font-semibold text-white transition-colors whitespace-nowrap"
                title="Salvar e baixar relatório em PDF diretamente"
              >
                <Download className="h-3.5 w-3.5 text-white" />
                Exportar Relatório (PDF)
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#003B6D] shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-2 sm:hidden">
            <button
              type="button"
              onClick={onExportPDF || (() => window.print())}
              className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#003B6D]/90 hover:bg-[#003B6D] px-2.5 text-[11px] font-semibold text-white transition-colors"
              title="Salvar e baixar relatório em PDF diretamente"
            >
              <Download className="h-3.5 w-3.5 text-white" />
              Exportar Relatório (PDF)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 border-b border-slate-200 bg-slate-50 p-2.5 sm:p-3">
          <div>
            <SearchableSelect
              size="sm"
              ariaLabel="Filtrar por professor"
              value={profFilter}
              onChange={setProfFilter}
              options={[
                { value: 'all', label: 'Todos os professores' },
                ...professorOptions.map((name) => ({ value: name, label: name })),
              ]}
              placeholder="Todos os professores"
            />
          </div>
          <div>
            <SearchableSelect
              size="sm"
              ariaLabel="Filtrar por setor"
              value={sectorFilter}
              onChange={(val) => {
                setSectorFilter(val);
                setProfFilter('all');
              }}
              options={[
                { value: 'all', label: 'Todos os setores' },
                ...sectors.map((s) => ({ value: s.id, label: s.nome })),
              ]}
              placeholder="Todos os setores"
            />
          </div>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Data inicial"
            className="min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-800 focus:border-[#003B6D] focus:outline-none"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="Data final"
            className="min-h-[40px] sm:min-h-[32px] sm:h-8 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-800 focus:border-[#003B6D] focus:outline-none"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 sm:p-3 space-y-2 bg-slate-50/40">
          {professorGroups.length === 0 ? (
            <div className="py-10 text-center text-xs sm:text-sm text-slate-500">
              Nenhuma aula ativa encontrada para os filtros selecionados.
            </div>
          ) : (
            professorGroups.map((group) => (
              <div
                key={group.professor}
                className="rounded-lg border border-slate-200/80 bg-white overflow-hidden shadow-none"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50 px-3 py-2">
                  <div>
                    <h3 className="text-xs sm:text-sm font-semibold text-[#003B6D]">{group.professor}</h3>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {group.totalLessons} aula(s) ativa(s) · {group.daysCount} dia(s) ·{' '}
                      {group.totalLessons * 2}h estimadas
                    </p>
                  </div>

                  {group.conflicts.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-[#D9162A]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {group.conflicts.length} conflito(s) de horário simultâneo
                    </span>
                  )}
                </div>

                {group.conflicts.length > 0 && (
                  <div className="border-b border-rose-100 bg-rose-50/50 px-3 py-1.5 text-[11px] text-[#D9162A]">
                    {group.conflicts.map((pair, idx) => (
                      <p key={idx}>
                        Choque em <strong>{formatDateShortPT(pair[0].data)}</strong> (
                        {slotMap.get(pair[0].time_slot_id)?.rotulo}):{' '}
                        {pair.map((p) => p.lab_nome).join(' e ')}
                      </p>
                    ))}
                  </div>
                )}

                <div className="p-2 sm:p-2.5 space-y-1.5 bg-slate-50/40">
                  {group.bookings.map((b) => {
                    const badge = LESSON_STATUS_BADGES[b.status] || LESSON_STATUS_BADGES.agendada;
                    const slotLabel = slotMap.get(b.time_slot_id)?.rotulo;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          onSelectBooking(b);
                          onClose();
                        }}
                        className="flex w-full flex-col sm:flex-row sm:items-center justify-between gap-1.5 rounded-lg border border-slate-200/80 border-l-4 border-l-[#003B6D] bg-white px-2.5 py-2 text-left text-xs transition-colors hover:bg-blue-50/40 shadow-none"
                      >
                        <div className="min-w-0 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-0.5 sm:gap-x-1.5">
                          <span className="font-mono font-semibold text-[#003B6D] tabular-nums">
                            {formatDateShortPT(b.data)}
                            {slotLabel ? ` · ${slotLabel}` : ''}
                          </span>
                          <span className="hidden sm:inline text-slate-300">|</span>
                          <span className="font-semibold text-[#003B6D]">{b.lab_nome}</span>
                          {b.disciplina && (
                            <span className="font-medium text-[#003B6D] break-words">
                              · {b.disciplina}
                            </span>
                          )}
                          {b.turma && (
                            <span className="text-[#003B6D]/70">({b.turma})</span>
                          )}
                        </div>
                        <span
                          className={`inline-flex shrink-0 self-start sm:self-center items-center rounded-md px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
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
