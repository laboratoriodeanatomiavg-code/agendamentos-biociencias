import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  Flame,
  FlaskConical,
  GraduationCap,
  LayoutGrid,
  Plus,
  Search,
  Sparkles,
  TrendingUp,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type { Booking, BookingStatus, Cronograma, Lab, LabCategory, Sector, TimeSlot } from '../types';
import { BOOKING_STATUS_OPTIONS, getColorTheme } from '../utils/colorPalette';
import { formatDateLongPT, formatDateShortPT } from '../utils/dateUtils';

interface DashboardViewProps {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  sectors: Sector[];
  categories: LabCategory[];
  labs: Lab[];
  timeSlots: TimeSlot[];
  bookings: Booking[];
  cronogramas: Cronograma[];
  canEdit: boolean;
  onEditBooking: (booking: Booking) => void;
  onCreateBooking: (date?: string, slotId?: string, labId?: string) => void;
  onQuickStatusChange: (bookingId: string, status: BookingStatus) => void;
  onUpdatePresence: (bookingId: string, statusPresenca: 'pendente' | 'presente' | 'falta') => void;
  onOpenGrid: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
  onOpenCronogramas: () => void;
  onOpenByProfessor: () => void;
}

export function DashboardView({
  selectedDate,
  onSelectDate,
  sectors,
  categories,
  labs,
  timeSlots,
  bookings,
  cronogramas,
  canEdit,
  onEditBooking,
  onCreateBooking,
  onQuickStatusChange,
  onUpdatePresence,
  onOpenGrid,
  onOpenImport,
  onOpenExport,
  onOpenCronogramas,
  onOpenByProfessor,
}: DashboardViewProps) {
  const [filterSectorId, setFilterSectorId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Mapeamentos rápidos
  const sectorById = useMemo(() => new Map(sectors.map((s) => [s.id, s])), [sectors]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const labById = useMemo(() => new Map(labs.map((l) => [l.id, l])), [labs]);
  const slotById = useMemo(() => new Map(timeSlots.map((t) => [t.id, t])), [timeSlots]);

  // Aulas do dia selecionado
  const dayBookings = useMemo(() => {
    return bookings.filter((b) => b.data === selectedDate && b.status !== 'cancelada');
  }, [bookings, selectedDate]);

  // Total de alunos atendidos no dia
  const totalAlunosHoje = useMemo(() => {
    return dayBookings.reduce((acc, curr) => acc + (curr.qtd_alunos || 0), 0);
  }, [dayBookings]);

  // Total de slots possíveis no dia (labs ativos * slots de horário)
  const totalCapacidadeSlots = useMemo(() => {
    const activeLabsCount = labs.filter((l) => l.ativo).length;
    return activeLabsCount * (timeSlots.length || 1);
  }, [labs, timeSlots]);

  // Taxa de ocupação geral no dia
  const taxaOcupacaoGeral = useMemo(() => {
    if (!totalCapacidadeSlots) return 0;
    const taxa = Math.round((dayBookings.length / totalCapacidadeSlots) * 100);
    return Math.min(100, Math.max(0, taxa));
  }, [dayBookings.length, totalCapacidadeSlots]);

  // Estatísticas por Setor no Dia
  const sectorStats = useMemo(() => {
    return sectors.map((sec) => {
      const secLabs = labs.filter((l) => {
        const cat = categoryById.get(l.category_id);
        return cat?.sector_id === sec.id && l.ativo;
      });
      const secBookings = dayBookings.filter((b) => b.sector_id === sec.id);
      const totalSlots = secLabs.length * (timeSlots.length || 1);
      const taxa = totalSlots > 0 ? Math.round((secBookings.length / totalSlots) * 100) : 0;

      return {
        sector: sec,
        totalLabs: secLabs.length,
        totalAulasHoje: secBookings.length,
        taxaOcupacao: taxa,
      };
    });
  }, [sectors, labs, categoryById, dayBookings, timeSlots]);

  // Ocupação por Turno no Dia
  const shiftStats = useMemo(() => {
    return timeSlots.map((slot) => {
      const slotBookings = dayBookings.filter((b) => b.time_slot_id === slot.id);
      const activeLabsCount = labs.filter((l) => l.ativo).length;
      const percent = activeLabsCount > 0 ? Math.round((slotBookings.length / activeLabsCount) * 100) : 0;
      return {
        slot,
        count: slotBookings.length,
        total: activeLabsCount,
        percent,
      };
    });
  }, [timeSlots, dayBookings, labs]);

  // Aulas do dia filtradas pela busca / setor / status
  const filteredDayBookings = useMemo(() => {
    return dayBookings.filter((b) => {
      if (filterSectorId !== 'all' && b.sector_id !== filterSectorId) return false;
      if (filterStatus !== 'all' && b.status !== filterStatus) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          b.disciplina.toLowerCase().includes(q) ||
          b.professor.toLowerCase().includes(q) ||
          b.turma.toLowerCase().includes(q) ||
          b.curso.toLowerCase().includes(q) ||
          b.lab_nome.toLowerCase().includes(q) ||
          b.tema.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [dayBookings, filterSectorId, filterStatus, searchQuery]);

  // Top 5 Professores com mais aulas no sistema
  const topProfessores = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of bookings) {
      if (b.status === 'cancelada') continue;
      const p = b.professor.trim();
      if (!p) continue;
      map.set(p, (map.get(p) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [bookings]);

  return (
    <div className="space-y-6">
      {/* Barra de boas-vindas e ações rápidas no topo */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Visão Executiva</span>
            <span aria-hidden="true">·</span>
            <span>{formatDateLongPT(selectedDate)}</span>
          </div>
          <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Painel Operacional de Laboratórios
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-600">
            Monitoramento de ocupação, agendamentos em tempo real e capacidade física integrada.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={() => onCreateBooking(selectedDate)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Nova Aula</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenGrid}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <LayoutGrid className="h-4 w-4 text-slate-500" />
            <span>Ver na Grade</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4 text-amber-600" />
              <span>Importar com IA</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Metric Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* KPI 1: Aulas Hoje */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Aulas Hoje</span>
            <Calendar className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {dayBookings.length}
            </span>
            <span className="text-xs text-slate-500">agendadas</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
            <span className="text-slate-400">Total no mês:</span>
            <span className="font-semibold text-slate-700 tabular-nums">{bookings.length}</span>
          </div>
        </div>

        {/* KPI 2: Taxa de Ocupação */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Taxa de Ocupação</span>
            <TrendingUp className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {taxaOcupacaoGeral}%
            </span>
            <span className="text-xs text-slate-500">dos slots</span>
          </div>
          <div className="mt-2 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                taxaOcupacaoGeral > 80
                  ? 'bg-rose-500'
                  : taxaOcupacaoGeral > 50
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              }`}
              style={{ width: `${taxaOcupacaoGeral}%` }}
            />
          </div>
        </div>

        {/* KPI 3: Alunos Atendidos */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Alunos Atendidos</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {totalAlunosHoje}
            </span>
            <span className="text-xs text-slate-500">alunos hoje</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
            <span className="text-slate-400">Capacidade média:</span>
            <span className="font-semibold text-slate-700">32 / sala</span>
          </div>
        </div>

        {/* KPI 4: Laboratórios Ativos */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Laboratórios Físicos</span>
            <FlaskConical className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {labs.filter((l) => l.ativo).length}
            </span>
            <span className="text-xs text-slate-500">em 4 setores</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
            <span className="text-slate-400">Cronogramas:</span>
            <span className="font-semibold text-slate-700 tabular-nums">{cronogramas.length}</span>
          </div>
        </div>
      </div>

      {/* Grid de 2 Colunas: Ocupação por Setor e Ocupação por Turnos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Setores (2 colunas) */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Ocupação por Setor Institucional</h3>
              <p className="text-xs text-slate-500">Status dos laboratórios no dia {formatDateShortPT(selectedDate)}</p>
            </div>
            <span className="text-xs font-medium text-slate-400">{sectors.length} Setores</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {sectorStats.map(({ sector, totalLabs, totalAulasHoje, taxaOcupacao }) => {
              const theme = getColorTheme(sector.cor, undefined, sector.id);
              return (
                <div
                  key={sector.id}
                  onClick={() => {
                    setFilterSectorId((curr) => (curr === sector.id ? 'all' : sector.id));
                  }}
                  className={`cursor-pointer rounded-lg border p-4 transition-all ${
                    filterSectorId === sector.id
                      ? `${theme.badgeBg} ${theme.border} ring-2 ring-slate-900/10`
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${theme.dot}`} />
                      <span className="text-xs font-bold text-slate-900">{sector.nome}</span>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                      {taxaOcupacao}% ocupado
                    </span>
                  </div>

                  <p className="mt-1 text-[11px] text-slate-500">{sector.subtitulo}</p>

                  <div className="mt-3 flex items-center justify-between text-xs text-slate-700">
                    <span>
                      <strong className="text-slate-900 tabular-nums">{totalAulasHoje}</strong> aulas hoje
                    </span>
                    <span className="text-slate-400">
                      {totalLabs} {totalLabs === 1 ? 'laboratório' : 'laboratórios'}
                    </span>
                  </div>

                  <div className="mt-2 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${theme.dot}`}
                      style={{ width: `${taxaOcupacao}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Turnos e Horários do Dia (1 coluna) */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Demanda por Turno</h3>
              <Clock className="h-4 w-4 text-slate-400" />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">Laboratórios em uso em cada horário</p>

            <div className="mt-4 space-y-3">
              {shiftStats.map(({ slot, count, total, percent }) => (
                <div key={slot.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {slot.rotulo} <span className="text-slate-400 font-normal">({slot.horario})</span>
                    </span>
                    <span className="tabular-nums text-slate-600">
                      <strong>{count}</strong> de {total} salas
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        percent > 75
                          ? 'bg-rose-500'
                          : percent > 40
                          ? 'bg-amber-500'
                          : 'bg-blue-600'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
            <button
              type="button"
              onClick={onOpenByProfessor}
              className="text-xs font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              <span>Visão por Professor</span>
              <ChevronRight className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={onOpenExport}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Exportar Excel</span>
            </button>
          </div>
        </div>
      </div>

      {/* Lista de Aulas e Agendamentos do Dia com Filtros Rápidos */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Aulas Agendadas para {formatDateShortPT(selectedDate)}
            </h3>
            <p className="text-xs text-slate-500">
              {filteredDayBookings.length} {filteredDayBookings.length === 1 ? 'aula encontrada' : 'aulas encontradas'}
            </p>
          </div>

          {/* Filtros em linha */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar disciplina, prof, lab..."
                className="min-h-[34px] w-48 sm:w-56 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filtrar setor"
              value={filterSectorId}
              onChange={(e) => setFilterSectorId(e.target.value)}
              className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
            >
              <option value="all">Todos os setores</option>
              {sectors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
            >
              <option value="all">Todos os status</option>
              {BOOKING_STATUS_OPTIONS.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tabela de Aulas */}
        {filteredDayBookings.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">Nenhuma aula agendada para os filtros selecionados</p>
            <p className="mt-1 text-xs text-slate-500">
              {canEdit ? 'Clique em "Nova Aula" para agendar uma atividade neste dia.' : 'Não há registros para esta data.'}
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => onCreateBooking(selectedDate)}
                className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Agendar Primeira Aula
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Horário</th>
                  <th className="py-2.5 px-3">Laboratório / Setor</th>
                  <th className="py-2.5 px-3">Disciplina / Tema</th>
                  <th className="py-2.5 px-3">Professor / Turma</th>
                  <th className="py-2.5 px-3">Alunos</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Presença (Check-in)</th>
                  {canEdit && <th className="py-2.5 px-3 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDayBookings.map((b) => {
                  const sec = sectorById.get(b.sector_id);
                  const theme = getColorTheme(sec?.cor || 'slate');
                  const slot = slotById.get(b.time_slot_id);

                  return (
                    <tr
                      key={b.id}
                      className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                      onClick={() => onEditBooking(b)}
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-slate-900 tabular-nums">
                        {slot?.rotulo || b.periodo}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{b.lab_nome}</div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1">
                          <span className={`h-1.5 w-1.5 rounded-full ${theme.dot}`} />
                          <span>{sec?.nome || 'Geral'}</span>
                        </div>
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 line-clamp-1">{b.disciplina}</div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">{b.tema || b.aula || 'Sem tema'}</div>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-medium text-slate-800">{b.professor || 'A definir'}</div>
                        <div className="text-[11px] text-slate-500">{b.turma || b.curso || 'Turma geral'}</div>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-700">
                        {b.qtd_alunos > 0 ? `${b.qtd_alunos} alunos` : '—'}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {canEdit ? (
                          <select
                            aria-label="Alterar status"
                            value={b.status}
                            onChange={(e) => onQuickStatusChange(b.id, e.target.value as BookingStatus)}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                          >
                            {BOOKING_STATUS_OPTIONS.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[11px] font-semibold text-slate-700 capitalize">
                            {b.status}
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-2">
                          {b.status_presenca === 'presente' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-semibold" title="Presente">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Presente
                            </span>
                          ) : b.status_presenca === 'falta' ? (
                            <span className="inline-flex items-center gap-1 text-rose-700 bg-rose-50 px-2 py-0.5 rounded text-[11px] font-semibold" title="Falta">
                              <XCircle className="h-3.5 w-3.5 text-rose-600" /> Falta
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-600 bg-slate-100 px-2 py-0.5 rounded text-[11px] font-medium" title="Pendente">
                              <Clock className="h-3.5 w-3.5 text-slate-400" /> Pendente
                            </span>
                          )}

                          {canEdit && (
                            <div className="flex items-center gap-1.5 no-print">
                              <button
                                type="button"
                                title="Confirmar Presença"
                                onClick={() => onUpdatePresence(b.id, 'presente')}
                                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                  b.status_presenca === 'presente'
                                    ? 'bg-emerald-600 text-white shadow-2xs'
                                    : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                                }`}
                              >
                                <Check className="h-3 w-3" />
                                <span>Confirmar Presença</span>
                              </button>

                              <button
                                type="button"
                                title="Marcar Falta"
                                onClick={() => onUpdatePresence(b.id, 'falta')}
                                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                  b.status_presenca === 'falta'
                                    ? 'bg-rose-600 text-white shadow-2xs'
                                    : 'bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-200'
                                }`}
                              >
                                <X className="h-3 w-3" />
                                <span>Marcar Falta</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </td>

                      {canEdit && (
                        <td className="py-2.5 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => onEditBooking(b)}
                            className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                          >
                            Editar
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Seção Inferior: Cronogramas Cadastrados e Professores Ativos */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Cronogramas Recentes */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-bold text-slate-900">Banco de Cronogramas</h3>
            </div>
            <button
              type="button"
              onClick={onOpenCronogramas}
              className="text-xs font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1"
            >
              <span>Ver todos ({cronogramas.length})</span>
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>

          {cronogramas.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">Nenhum cronograma cadastrado ainda.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {cronogramas.slice(0, 4).map((c) => {
                const sec = sectorById.get(c.sector_id);
                return (
                  <li key={c.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-slate-900">{c.titulo}</p>
                      <p className="text-[11px] text-slate-500">
                        {c.disciplina} · {c.professor} · {sec?.nome || ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenCronogramas}
                      className="text-slate-400 hover:text-slate-700 p-1"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Professores com Maior Frequência */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-bold text-slate-900">Docentes com Mais Aulas</h3>
            </div>
            <button
              type="button"
              onClick={onOpenByProfessor}
              className="text-xs font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1"
            >
              <span>Ver grade por professor</span>
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>

          {topProfessores.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">Nenhum professor com aulas agendadas.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {topProfessores.map(([prof, count], idx) => (
                <li key={prof} className="py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 font-bold text-[10px] text-slate-700 tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-slate-800">{prof}</span>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                    {count} {count === 1 ? 'aula' : 'aulas'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
