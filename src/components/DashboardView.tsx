import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  GraduationCap,
  Layers,
  LayoutGrid,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type { Booking, BookingStatus, Cronograma, Lab, LabCategory, Sector, ShiftId, TimeSlot } from '../types';
import { getColorTheme } from '../utils/colorPalette';
import { addDaysISO, formatDateLongPT, formatDateShortPT, getTodayISO } from '../utils/dateUtils';
import { exportCategoryOccupancyPDF } from '../utils/pdfExport';
import { useToast } from './ToastProvider';
import { CategoryReportModal } from './CategoryReportModal';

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
  isAdmin?: boolean;
  onEditBooking: (booking: Booking) => void;
  onCreateBooking: (date?: string, slotId?: string, labId?: string) => void;
  onQuickStatusChange?: (bookingId: string, status: BookingStatus) => void;
  onUpdatePresence?: (bookingId: string, statusPresenca: 'pendente' | 'presente' | 'falta') => void;
  onOpenGrid: (sectorId?: string, date?: string) => void;
  onOpenCadastros?: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
  onOpenCronogramas: (initialId?: string) => void;
  onOpenByProfessor: () => void;
  userName?: string;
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
  isAdmin,
  onEditBooking,
  onCreateBooking,
  onQuickStatusChange,
  onUpdatePresence,
  onOpenGrid,
  onOpenCadastros,
  onOpenImport,
  onOpenExport,
  onOpenCronogramas,
  onOpenByProfessor,
  userName,
}: DashboardViewProps) {
  const { showToast } = useToast();
  const [labPeriodFilter, setLabPeriodFilter] = useState<'semester' | 'month' | 'all'>('semester');
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<Set<string>>(new Set());
  const [isTopCronogramasOpen, setIsTopCronogramasOpen] = useState(false);

  // Estados do Modal e Menu de Relatórios PDF de Categoria
  const [categoryReportModalOpen, setCategoryReportModalOpen] = useState(false);
  const [reportTargetCategoryId, setReportTargetCategoryId] = useState<string>('all');
  const [quickPdfMenuOpen, setQuickPdfMenuOpen] = useState(false);

  const todayISO = useMemo(() => getTodayISO(), []);
  const tomorrowISO = useMemo(() => addDaysISO(todayISO, 1), [todayISO]);

  // Lista ordenada alfabeticamente A-Z para o preview do Banco de Cronogramas
  const sortedCronogramas = useMemo(() => {
    return [...cronogramas].sort((a, b) => {
      const nameA = (a.titulo || a.arquivo_nome || '').trim();
      const nameB = (b.titulo || b.arquivo_nome || '').trim();
      const cmp = nameA.localeCompare(nameB, 'pt-BR', { sensitivity: 'base', numeric: true });
      if (cmp !== 0) return cmp;
      return (a.arquivo_nome || '').trim().localeCompare((b.arquivo_nome || '').trim(), 'pt-BR', {
        sensitivity: 'base',
        numeric: true,
      });
    });
  }, [cronogramas]);

  const handleOpenCategoryReport = (categoryId: string = 'all') => {
    setReportTargetCategoryId(categoryId);
    setCategoryReportModalOpen(true);
  };

  const handleQuickDirectExport = (detailLevel: 'summary' | 'detailed' = 'summary') => {
    try {
      exportCategoryOccupancyPDF({
        periodFilter: labPeriodFilter,
        selectedDate,
        selectedSectorId: 'all',
        targetCategoryId: 'all',
        reportDetailLevel: detailLevel,
        categories,
        sectors,
        labs,
        bookings,
        timeSlots,
        userName,
      });
      showToast(
        'success',
        'Relatório PDF gerado!',
        `Relatório de ocupação ${detailLevel === 'detailed' ? 'analítico com aulas' : 'sintético consolidado'} baixado com sucesso.`
      );
    } catch (err) {
      console.error('Erro ao gerar PDF rápido:', err);
      showToast('error', 'Falha ao gerar PDF', 'Tente novamente abrindo a personalização.');
    }
  };

  const handleQuickCategoryExport = (categoryId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      exportCategoryOccupancyPDF({
        periodFilter: labPeriodFilter,
        selectedDate,
        selectedSectorId: 'all',
        targetCategoryId: categoryId,
        reportDetailLevel: 'summary',
        categories,
        sectors,
        labs,
        bookings,
        timeSlots,
        userName,
      });
      const cat = categories.find((c) => c.id === categoryId);
      showToast(
        'success',
        'Relatório da Categoria gerado!',
        `Relatório PDF de ${cat?.nome || 'categoria'} baixado com sucesso.`
      );
    } catch (err) {
      console.error('Erro ao gerar PDF da categoria:', err);
      handleOpenCategoryReport(categoryId);
    }
  };

  const toggleCategoryExpanded = (categoryId: string) => {
    setExpandedCategoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }
      return next;
    });
  };

  // Mapeamentos rápidos
  const sectorById = useMemo(() => new Map(sectors.map((s) => [s.id, s])), [sectors]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const labById = useMemo(() => new Map(labs.map((l) => [l.id, l])), [labs]);
  const slotById = useMemo(() => new Map(timeSlots.map((t) => [t.id, t])), [timeSlots]);

  // Aulas ativas do dia selecionado
  const dayBookings = useMemo(() => {
    return bookings.filter((b) => b.data === selectedDate && b.status !== 'cancelada');
  }, [bookings, selectedDate]);

  // Próximas Aulas de Amanhã
  const proximasAulasAmanha = useMemo(() => {
    const activeTomorrow = bookings.filter((b) => b.data === tomorrowISO && b.status !== 'cancelada');

    const parsed = activeTomorrow.map((b) => {
      const slot = slotById.get(b.time_slot_id);
      let slotMinutes = 0;
      if (slot?.horario) {
        const match = slot.horario.match(/(\d{1,2}):(\d{2})/);
        if (match) {
          slotMinutes = parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
        } else {
          const matchHour = slot.horario.match(/(\d{1,2})/);
          if (matchHour) {
            slotMinutes = parseInt(matchHour[1], 10) * 60;
          }
        }
      } else if (b.periodo) {
        const match = b.periodo.match(/(\d{1,2}):(\d{2})/);
        if (match) {
          slotMinutes = parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
        }
      }
      return { booking: b, slot, slotMinutes };
    });

    parsed.sort((a, b) => a.slotMinutes - b.slotMinutes);
    return parsed.slice(0, 3);
  }, [bookings, tomorrowISO, slotById]);

  // Contagem de aulas do dia agrupadas por setor (status !== cancelada) para navegação rápida
  const sectorBookingsStats = useMemo(() => {
    const sectorConfigs = [
      {
        key: 'anatomia',
        name: 'Anatomia',
        matchKeys: ['anatomia', 'anat'],
        colorClasses: 'bg-orange-500 text-white hover:bg-orange-600',
      },
      {
        key: 'biociencias',
        name: 'Biociências',
        matchKeys: ['biociencias', 'bioc'],
        colorClasses: 'bg-teal-500 text-white hover:bg-teal-600',
      },
      {
        key: 'odonto',
        name: 'Odontologia',
        matchKeys: ['odonto', 'odontologia', 'odont'],
        colorClasses: 'bg-fuchsia-600 text-white hover:bg-fuchsia-700',
      },
      {
        key: 'edfisica',
        name: 'Educação Física',
        matchKeys: ['edfisica', 'ed_fisica', 'educacao_fisica', 'educacao fisica', 'educação física', 'ed.fisica', 'ed fis'],
        colorClasses: 'bg-lime-600 text-white hover:bg-lime-700',
      },
    ];

    return sectorConfigs.map((cfg) => {
      const matchedSector = sectors.find((s) => {
        const sId = (s.id || '').toLowerCase();
        const sNome = (s.nome || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return (
          sId === cfg.key ||
          cfg.matchKeys.some((k) => {
            const normKey = k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            return sId.includes(normKey) || sNome.includes(normKey);
          })
        );
      });

      const targetSectorId = matchedSector?.id || cfg.key;

      let count = 0;
      for (const b of dayBookings) {
        if (b.status === 'cancelada') continue;

        let matched = false;

        if (b.sector_id) {
          if (b.sector_id === targetSectorId || b.sector_id === cfg.key) {
            matched = true;
          } else {
            const bSec = b.sector_id.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            if (cfg.matchKeys.some((k) => bSec.includes(k.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))) {
              matched = true;
            }
          }
        }

        if (!matched && b.categoria) {
          const cat = categoryById.get(b.categoria);
          if (cat) {
            if (cat.sector_id === targetSectorId || cat.sector_id === cfg.key) {
              matched = true;
            } else {
              const catSec = (cat.sector_id || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
              if (cfg.matchKeys.some((k) => catSec.includes(k.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))) {
                matched = true;
              }
            }
          }
        }

        if (!matched && b.lab_id) {
          const lab = labById.get(b.lab_id);
          if (lab?.category_id) {
            const labCat = categoryById.get(lab.category_id);
            if (labCat) {
              if (labCat.sector_id === targetSectorId || labCat.sector_id === cfg.key) {
                matched = true;
              } else {
                const labSec = (labCat.sector_id || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                if (cfg.matchKeys.some((k) => labSec.includes(k.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))) {
                  matched = true;
                }
              }
            }
          }
        }

        if (matched) {
          count++;
        }
      }

      return {
        id: targetSectorId,
        key: cfg.key,
        name: cfg.name,
        count,
        colorClasses: cfg.colorClasses,
      };
    });
  }, [sectors, dayBookings, categoryById, labById]);

  // Ocupação consolidada por Turno (Manhã, Tarde, Noite) no dia selecionado
  const shiftGroupStats = useMemo(() => {
    const shifts: { id: ShiftId; label: string; period: string }[] = [
      { id: 'manha', label: 'Manhã', period: '08:00 – 11:40' },
      { id: 'tarde', label: 'Tarde', period: '13:30 – 17:10' },
      { id: 'noite', label: 'Noite', period: '18:50 – 22:00' },
    ];

    const activeLabsCount = labs.filter((l) => l.ativo).length;

    return shifts.map((sh) => {
      const matchingBookings = dayBookings.filter((b) => {
        if (b.shift === sh.id) return true;
        const slot = slotById.get(b.time_slot_id);
        return slot?.shift === sh.id;
      });

      const uniqueOccupiedLabs = new Set(
        matchingBookings.map((b) => b.lab_id || b.lab_nome).filter(Boolean)
      );
      const occupiedCount = uniqueOccupiedLabs.size;
      const percent = activeLabsCount > 0 ? Math.round((occupiedCount / activeLabsCount) * 100) : 0;

      return {
        ...sh,
        count: occupiedCount,
        total: activeLabsCount,
        percent,
        totalClasses: matchingBookings.length,
      };
    });
  }, [labs, dayBookings, slotById]);

  // Contagem total de aulas agrupada por Categoria de Laboratório no período selecionado (excluindo canceladas)
  const categoryOccupancyStats = useMemo(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth(); // 0-11
    const isS1 = currentMonth <= 5;

    const filtered = bookings.filter((b) => {
      if (b.status === 'cancelada') return false;
      if (!b.data) return false;

      if (labPeriodFilter === 'month') {
        const ym = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
        return b.data.startsWith(ym);
      } else if (labPeriodFilter === 'semester') {
        const [yStr, mStr] = b.data.split('-');
        const y = parseInt(yStr, 10);
        const m = parseInt(mStr, 10) - 1;
        if (y !== currentYear) return false;
        const bIsS1 = m <= 5;
        return bIsS1 === isS1;
      }
      return true; // 'all'
    });

    const countMap = new Map<string, number>();
    const categoryDirectCountMap = new Map<string, number>();

    for (const b of filtered) {
      let matchedLabId = b.lab_id;
      if (!matchedLabId && b.lab_nome) {
        const match = labs.find((l) => l.nome.toLowerCase() === b.lab_nome.toLowerCase());
        if (match) {
          matchedLabId = match.id;
        }
      }

      if (matchedLabId) {
        countMap.set(matchedLabId, (countMap.get(matchedLabId) || 0) + 1);
      } else if (b.categoria) {
        const catMatch = categories.find(
          (c) => c.id === b.categoria || c.nome.toLowerCase() === b.categoria.toLowerCase()
        );
        if (catMatch) {
          categoryDirectCountMap.set(catMatch.id, (categoryDirectCountMap.get(catMatch.id) || 0) + 1);
        }
      }
    }

    const categoryStatsList = categories.map((cat) => {
      const sec = sectors.find((s) => s.id === cat.sector_id);
      const catLabs = labs.filter((l) => l.category_id === cat.id);

      const labsBreakdown = catLabs
        .map((lab) => ({
          lab,
          count: countMap.get(lab.id) || 0,
        }))
        .sort((a, b) => b.count - a.count || a.lab.nome.localeCompare(b.lab.nome, 'pt-BR'));

      const directCount = categoryDirectCountMap.get(cat.id) || 0;
      const labsSum = labsBreakdown.reduce((acc, curr) => acc + curr.count, 0);
      const total = labsSum + directCount;

      return {
        category: cat,
        sector: sec,
        labs: labsBreakdown,
        total,
      };
    });

    const knownCatIds = new Set(categories.map((c) => c.id));
    const uncategorizedLabs = labs.filter((l) => !l.category_id || !knownCatIds.has(l.category_id));
    if (uncategorizedLabs.length > 0) {
      const labsBreakdown = uncategorizedLabs
        .map((lab) => ({
          lab,
          count: countMap.get(lab.id) || 0,
        }))
        .sort((a, b) => b.count - a.count || a.lab.nome.localeCompare(b.lab.nome, 'pt-BR'));

      const total = labsBreakdown.reduce((acc, curr) => acc + curr.count, 0);

      categoryStatsList.push({
        category: {
          id: 'uncategorized',
          sector_id: '',
          nome: 'Outros / Não Categorizados',
          cor: 'slate',
          ordem: 9999,
        },
        sector: undefined,
        labs: labsBreakdown,
        total,
      });
    }

    categoryStatsList.sort((a, b) => {
      if (b.total !== a.total) {
        return b.total - a.total;
      }
      return (a.category.ordem || 0) - (b.category.ordem || 0);
    });

    return categoryStatsList;
  }, [bookings, labs, sectors, categories, labPeriodFilter]);

  return (
    <div className="space-y-6 sm:space-y-8 bg-[#F1F5F9] p-2.5 sm:p-5 lg:p-6 rounded-2xl border border-gray-200/60">
      {/* 1. Barra de boas-vindas e ações rápidas no topo */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <span>Visão Executiva</span>
            <span aria-hidden="true">·</span>
            <span>{formatDateLongPT(selectedDate)}</span>
          </div>
          <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-slate-800">
            Painel Operacional de Laboratórios
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Monitoramento de ocupação, agendamentos em tempo real e capacidade física integrada.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={() => onCreateBooking(selectedDate)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#003B6D] px-4 text-xs font-bold text-white hover:bg-[#002e54] transition-all whitespace-nowrap shadow-sm hover:shadow active:scale-95 cursor-pointer animate-soft-pulse"
              title="Criar novo agendamento de aula"
            >
              <Plus className="h-4 w-4 text-white" />
              <span>Nova Aula</span>
            </button>
          )}

          {/* Botão de Acesso Rápido ao Banco de Cronogramas em Vermelho UNINOVE com pulsação suave */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsTopCronogramasOpen((prev) => !prev)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#D9162A] animate-soft-pulse-red px-3.5 text-xs font-bold text-white hover:bg-[#b51222] transition-colors whitespace-nowrap shadow-sm cursor-pointer"
              title="Acessar Banco de Cronogramas"
            >
              <FileSpreadsheet className="h-4 w-4 text-white" />
              <span>Banco de Cronogramas ({cronogramas.length})</span>
            </button>

            {isTopCronogramasOpen && (
              <div className="absolute right-0 sm:right-auto sm:left-0 top-full mt-2 w-80 sm:w-[420px] rounded-xl border border-red-200 bg-white shadow-2xl z-50 overflow-hidden text-left">
                <div className="p-4 sm:p-5 flex items-center justify-between bg-[#D9162A] text-white">
                  <div className="flex items-center gap-2.5 text-white">
                    <FileSpreadsheet className="h-4 w-4 text-white shrink-0" />
                    <h3 className="text-sm font-bold text-white">Banco de Cronogramas</h3>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsTopCronogramasOpen(false);
                        onOpenCronogramas();
                      }}
                      className="text-xs font-bold text-white bg-white/20 hover:bg-white/30 border border-white/40 inline-flex items-center gap-1 cursor-pointer transition-colors px-2.5 py-1 rounded-lg"
                    >
                      <span>Abrir banco completo</span>
                      <ChevronRight className="h-3 w-3 text-white" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsTopCronogramasOpen(false)}
                      className="text-white hover:text-white/80 p-1 cursor-pointer"
                    >
                      <X className="h-4 w-4 text-white" />
                    </button>
                  </div>
                </div>

                <div className="p-4 sm:p-5 max-h-96 overflow-y-auto">
                  <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-gray-100 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-700">Lista em ordem alfabética (A–Z)</span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsTopCronogramasOpen(false);
                        onOpenCronogramas();
                      }}
                      className="font-semibold text-[#003B6D] hover:underline cursor-pointer"
                    >
                      Abrir banco completo →
                    </button>
                  </div>

                  {sortedCronogramas.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">Nenhum cronograma cadastrado ainda.</p>
                  ) : (
                    <ul className="divide-y divide-gray-100 text-xs">
                      {sortedCronogramas.map((c) => {
                        const sec = sectorById.get(c.sector_id);
                        return (
                          <li
                            key={c.id}
                            className="py-2.5 flex items-center justify-between hover:bg-slate-50/60 px-1 rounded-md transition-colors cursor-pointer"
                            onClick={() => {
                              setIsTopCronogramasOpen(false);
                              onOpenCronogramas(c.id);
                            }}
                          >
                            <div className="pr-2 min-w-0">
                              <p className="font-semibold text-slate-800 truncate">{c.titulo}</p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {c.disciplina} · {c.professor} · {sec?.nome || ''}
                                {c.arquivo_nome ? ` · ${c.arquivo_nome}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIsTopCronogramasOpen(false);
                                onOpenCronogramas(c.id);
                              }}
                              className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer transition-colors shrink-0"
                              title="Abrir detalhes do cronograma"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenGrid()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shadow-xs cursor-pointer"
          >
            <LayoutGrid className="h-4 w-4 text-slate-500" />
            <span>Ver na Grade</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap shadow-xs cursor-pointer"
            >
              <Sparkles className="h-4 w-4 text-amber-600" />
              <span>Importar com IA</span>
            </button>
          )}
        </div>
      </div>

      {/* Bloco de Aulas Hoje e Aulas de Amanhã com Botão de Agendamento */}
      <div className="space-y-3 sm:space-y-4">
        {/* KPI Metric Strip: 1 coluna no mobile e tablet, 2 colunas lado a lado no desktop (lg) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {/* Card 1: Aulas de Hoje com Navegação Rápida por Setor */}
          <div
            onClick={() => onOpenGrid('all', selectedDate)}
            className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm transition-all duration-200 hover:shadow-md hover:border-gray-300 flex flex-col justify-between cursor-pointer"
            title="Clique no card para ver todas as aulas na Grade, ou selecione um setor abaixo para filtrar"
          >
            <div>
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-slate-400" />
                  <span>Aulas de Hoje</span>
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  {formatDateShortPT(selectedDate)}
                </span>
              </div>

              <div className="mt-2 flex items-baseline justify-between">
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-800 tabular-nums">
                    {dayBookings.length}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    {dayBookings.length === 1 ? 'aula agendada' : 'aulas agendadas'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 hidden sm:block">
                  <span>Total no mês: </span>
                  <span className="font-semibold text-slate-600 tabular-nums">{bookings.length}</span>
                </div>
              </div>
            </div>

            {/* Navegação Rápida por Setor: 2 colunas no mobile, 4 colunas no tablet (md) */}
            <div className="mt-3.5 pt-3 border-t border-gray-100">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Aulas por setor (Navegação rápida):
                </span>
                <span className="text-[10px] text-slate-400 font-medium">
                  Filtrar Grade →
                </span>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5 sm:gap-2">
                {sectorBookingsStats.map((sec) => (
                  <button
                    key={sec.key}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenGrid(sec.id, selectedDate);
                    }}
                    className={`inline-flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold shadow-xs transition-all hover:shadow hover:brightness-105 active:scale-95 cursor-pointer text-left ${sec.colorClasses}`}
                    title={`Ver grade de ${sec.name} (${sec.count} ${sec.count === 1 ? 'aula' : 'aulas'}) para ${formatDateShortPT(selectedDate)}`}
                  >
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="truncate">{sec.name}</span>
                      <span className="shrink-0 font-bold tabular-nums">({sec.count})</span>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Card 2: Aulas de Amanhã */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-slate-400" />
                  <span>Aulas de Amanhã</span>
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  {formatDateShortPT(tomorrowISO)}
                </span>
              </div>

              {proximasAulasAmanha.length === 0 ? (
                <div className="mt-3 py-4 text-center">
                  <p className="text-xs font-semibold text-slate-700">Não há aulas programadas para amanhã.</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">Não há registros futuros para o dia de amanhã.</p>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {proximasAulasAmanha.map(({ booking, slot }) => {
                    const sec = sectorById.get(booking.sector_id);
                    return (
                      <div
                        key={booking.id}
                        onClick={() => onEditBooking(booking)}
                        className="flex items-center justify-between gap-3 p-2 rounded-lg bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center gap-1 rounded bg-white border border-slate-200 px-2 py-0.5 font-bold text-slate-800 tabular-nums shrink-0">
                            <Clock className="h-3 w-3 text-slate-500" />
                            {slot?.rotulo || booking.periodo}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{booking.lab_nome}</p>
                            <p className="text-[11px] text-slate-500 truncate">{booking.tema || booking.disciplina || 'Sem tema'}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded">
                            {sec?.nome || booking.curso || 'Geral'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between text-[11px] text-slate-500">
              <span className="text-slate-400">Listando próximas aulas de amanhã</span>
              <button
                type="button"
                onClick={() => onOpenGrid('all', tomorrowISO)}
                className="text-[#003B6D] hover:text-[#002e54] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Ver Grade Completa</span>
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Demanda por Turno */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-3">
        <div>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-800">Demanda por Turno</h3>
              <p className="text-xs text-slate-500 mt-0.5">Ocupação das salas em {formatDateShortPT(selectedDate)}</p>
            </div>
            <Clock className="h-4 w-4 text-slate-400" />
          </div>

          {/* 3 Barras Horizontais dos Turnos Principais */}
          <div className="mt-3 space-y-2.5">
            {shiftGroupStats.map((sh) => (
              <div key={sh.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    {sh.label} <span className="text-slate-400 font-normal">({sh.period})</span>
                  </span>
                  <span className="tabular-nums text-slate-600 font-medium text-[11px]">
                    {sh.count > 0 ? (
                      <>
                        <strong className="text-slate-800 font-semibold">{sh.count}</strong> de {sh.total} salas ({sh.percent}%)
                      </>
                    ) : (
                      <span className="text-slate-400">0 salas ocupadas</span>
                    )}
                  </span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      sh.percent > 75
                        ? 'bg-rose-500'
                        : sh.percent > 40
                        ? 'bg-amber-500'
                        : sh.percent > 0
                        ? 'bg-blue-600'
                        : 'bg-slate-200'
                    }`}
                    style={{ width: `${Math.max(sh.percent, sh.count > 0 ? 6 : 0)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-xs font-semibold">
          <button
            type="button"
            onClick={onOpenByProfessor}
            className="text-[#003B6D] hover:text-[#002e54] inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <GraduationCap className="h-3.5 w-3.5" />
            <span>Visão por Professor</span>
            <ChevronRight className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5 transition-colors text-xs font-semibold cursor-pointer"
            title="Salvar e baixar relatório em PDF diretamente"
          >
            <Download className="h-3.5 w-3.5 text-[#003B6D]" />
            <span>Exportar Relatório (PDF)</span>
          </button>
        </div>
      </div>



      {/* 4. Ocupação por Categoria de Laboratório */}
      <div
        id="secao-ocupacao-categoria"
        className="rounded-xl border border-gray-200 bg-white p-3.5 sm:p-5 shadow-sm space-y-4 scroll-mt-28"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-slate-700 shrink-0" />
              <h3 className="text-base font-bold text-slate-800">Ocupação por Categoria de Laboratório</h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Contagem total de aulas agrupada por categoria (excluindo reservas canceladas)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filtro do Período */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-semibold max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => setLabPeriodFilter('semester')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  labPeriodFilter === 'semester'
                    ? 'bg-white text-slate-800 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                Semestre Atual
              </button>
              <button
                type="button"
                onClick={() => setLabPeriodFilter('month')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  labPeriodFilter === 'month'
                    ? 'bg-white text-slate-800 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                Este Mês
              </button>
              <button
                type="button"
                onClick={() => setLabPeriodFilter('all')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  labPeriodFilter === 'all'
                    ? 'bg-white text-slate-800 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                Todo o Período
              </button>
            </div>

            {/* Ação de Relatório em PDF */}
            <div className="relative shrink-0">
              <div className="inline-flex rounded-lg shadow-2xs">
                <button
                  type="button"
                  onClick={() => handleOpenCategoryReport('all')}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-l-lg bg-[#003B6D] text-white hover:bg-[#002e54] text-xs font-bold transition-colors cursor-pointer"
                  title="Gerar e personalizar relatório em PDF de ocupação por categoria"
                >
                  <FileText className="h-3.5 w-3.5 text-white" />
                  <span>Gerar Relatório (PDF)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuickPdfMenuOpen((v) => !v)}
                  aria-label="Mais opções de relatório PDF"
                  className="px-2 py-1.5 rounded-r-lg bg-[#003B6D] text-white hover:bg-[#002e54] border-l border-white/20 text-xs transition-colors cursor-pointer"
                >
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${quickPdfMenuOpen ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {quickPdfMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-30 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setQuickPdfMenuOpen(false);
                      handleQuickDirectExport('summary');
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#003B6D] cursor-pointer"
                  >
                    <Download className="h-4 w-4 text-[#003B6D] shrink-0" />
                    <div>
                      <div className="font-bold">Baixar PDF Sintético</div>
                      <div className="text-[10px] text-slate-500 font-normal">Quadro consolidado e ranking</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickPdfMenuOpen(false);
                      handleQuickDirectExport('detailed');
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#003B6D] cursor-pointer"
                  >
                    <FileText className="h-4 w-4 text-[#003B6D] shrink-0" />
                    <div>
                      <div className="font-bold">Baixar PDF Analítico com Aulas</div>
                      <div className="text-[10px] text-slate-500 font-normal">Quadro geral + relação de todas as aulas</div>
                    </div>
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      setQuickPdfMenuOpen(false);
                      handleOpenCategoryReport('all');
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left font-bold text-[#003B6D] hover:bg-blue-50 cursor-pointer"
                  >
                    <Layers className="h-4 w-4 text-[#003B6D] shrink-0" />
                    <span>Personalizar Filtros e Detalhes...</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {categoryOccupancyStats.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">Nenhuma categoria de laboratório cadastrada.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {categoryOccupancyStats.map(({ category, sector, labs: catLabs, total }) => {
              const theme = getColorTheme(category.cor || sector?.cor || 'slate', category.id, sector?.id);
              const maxTotal = categoryOccupancyStats[0]?.total || 1;
              const percent = maxTotal > 0 ? Math.round((total / maxTotal) * 100) : 0;
              const isExpanded = expandedCategoryIds.has(category.id);

              return (
                <div
                  key={category.id}
                  className={`rounded-xl border transition-all duration-200 ${theme.softBg} hover:bg-white hover:border-slate-400 p-3 flex flex-col justify-between shadow-2xs ${
                    isExpanded
                      ? `${theme.border} ring-1 ring-slate-300`
                      : 'border-slate-300/80'
                  }`}
                >
                  <div className="space-y-2">
                    {/* Topo: Nome da Categoria, Botão PDF e Contagem de Aulas na mesma linha */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1 flex items-center gap-1.5">
                        <span className={`h-2 w-2 rounded-full ${theme.dot} shrink-0`} />
                        <h4 className="text-xs sm:text-sm font-bold text-slate-800 truncate" title={category.nome}>
                          {category.nome}
                        </h4>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleQuickCategoryExport(category.id, e)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-600 hover:text-[#003B6D] hover:bg-white transition-colors border border-slate-200/80 bg-white/70 shadow-2xs cursor-pointer"
                          title={`Gerar relatório PDF da categoria ${category.nome}`}
                        >
                          <Download className="h-2.5 w-2.5 text-[#003B6D]" />
                          <span>PDF</span>
                        </button>

                        <div className="text-right">
                          <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-800 tabular-nums">
                            {total}
                          </span>
                          <span className="text-[10px] font-medium text-slate-500 ml-0.5">aulas</span>
                        </div>
                      </div>
                    </div>

                    {/* Barra de progresso */}
                    <div className="space-y-0.5 pt-0.5">
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span>Ocupação relativa</span>
                        <span className="tabular-nums font-semibold text-slate-700">{percent}%</span>
                      </div>
                      <div className="w-full bg-slate-200/70 rounded-full h-1.5 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${theme.dot}`}
                          style={{ width: `${Math.max(percent, 4)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Rodapé / Botão para expandir e ver detalhe de cada laboratório */}
                  {catLabs.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-200/60">
                      <button
                        type="button"
                        onClick={() => toggleCategoryExpanded(category.id)}
                        className="w-full flex items-center justify-between text-[10px] font-semibold text-slate-500 hover:text-slate-800 transition-colors py-0.5 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1">
                          <FlaskConical className="h-3 w-3 text-slate-400" />
                          <span>
                            {isExpanded ? 'Ocultar salas' : `Ver detalhe das salas (${catLabs.length})`}
                          </span>
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-3 w-3 text-slate-500" />
                        ) : (
                          <ChevronDown className="h-3 w-3 text-slate-400" />
                        )}
                      </button>

                      {/* Painel expandido com contagem individual de cada laboratório */}
                      {isExpanded && (
                        <div className="mt-2.5 pt-2 border-t border-slate-200/60 space-y-1.5">
                          {catLabs.map(({ lab, count }) => {
                            const labShare = total > 0 ? Math.round((count / total) * 100) : 0;
                            return (
                              <div
                                key={lab.id}
                                className="flex items-center justify-between py-1 px-1.5 rounded hover:bg-white text-xs transition-colors"
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="font-medium text-slate-800 truncate">{lab.nome}</div>
                                  <div className="text-[10px] text-slate-400">
                                    {lab.andar ? `${lab.andar} · ` : ''}Cap: {lab.capacidade || 30}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="font-bold text-slate-800 tabular-nums">{count}</span>
                                  <span className="text-[10px] text-slate-500 ml-1">
                                    {count === 1 ? 'aula' : 'aulas'} {total > 0 && `(${labShare}%)`}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal para personalização e emissão de relatório PDF de Ocupação por Categoria */}
      <CategoryReportModal
        isOpen={categoryReportModalOpen}
        onClose={() => setCategoryReportModalOpen(false)}
        categories={categories}
        sectors={sectors}
        labs={labs}
        bookings={bookings}
        timeSlots={timeSlots}
        selectedDate={selectedDate}
        initialPeriod={labPeriodFilter}
        initialCategoryId={reportTargetCategoryId}
        userName={userName}
      />
    </div>
  );
}