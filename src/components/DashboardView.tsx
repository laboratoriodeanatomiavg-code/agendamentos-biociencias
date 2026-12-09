import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  Flame,
  FlaskConical,
  GraduationCap,
  Layers,
  LayoutGrid,
  Plus,
  Printer,
  Search,
  Sparkles,
  TrendingUp,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type { Booking, BookingStatus, Cronograma, Lab, LabCategory, Sector, ShiftId, TimeSlot } from '../types';
import { BOOKING_STATUS_OPTIONS, getColorTheme } from '../utils/colorPalette';
import { formatDateLongPT, formatDateShortPT, getTodayISO } from '../utils/dateUtils';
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
  onQuickStatusChange: (bookingId: string, status: BookingStatus) => void;
  onUpdatePresence: (bookingId: string, statusPresenca: 'pendente' | 'presente' | 'falta') => void;
  onOpenGrid: (sectorId?: string, date?: string) => void;
  onOpenCadastros?: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
  onOpenCronogramas: () => void;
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
  const [filterSectorId, setFilterSectorId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [labPeriodFilter, setLabPeriodFilter] = useState<'semester' | 'month' | 'all'>('semester');
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<Set<string>>(new Set());

  // Estados do Modal e Menu de Relatórios PDF de Categoria
  const [categoryReportModalOpen, setCategoryReportModalOpen] = useState(false);
  const [reportTargetCategoryId, setReportTargetCategoryId] = useState<string>('all');
  const [quickPdfMenuOpen, setQuickPdfMenuOpen] = useState(false);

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

  const scrollToCategoryOccupancy = () => {
    const el = document.getElementById('secao-ocupacao-categoria');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Mapeamentos rápidos
  const sectorById = useMemo(() => new Map(sectors.map((s) => [s.id, s])), [sectors]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const labById = useMemo(() => new Map(labs.map((l) => [l.id, l])), [labs]);
  const slotById = useMemo(() => new Map(timeSlots.map((t) => [t.id, t])), [timeSlots]);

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

    // Mapeamento de contagem por lab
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

    // Monta dados por categoria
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

  // Data específica da secção de Aulas Agendadas (independente ou sincronizada com selectedDate)
  const [sectionDate, setSectionDate] = useState<string>(selectedDate);
  React.useEffect(() => {
    setSectionDate(selectedDate);
  }, [selectedDate]);

  // Aulas do dia selecionado na secção
  const dayBookings = useMemo(() => {
    return bookings.filter((b) => b.data === sectionDate && b.status !== 'cancelada');
  }, [bookings, sectionDate]);

  // Próximas Aulas do dia (filtrando por data = hoje e horário > hora atual)
  const proximasAulas = useMemo(() => {
    const todayISO = getTodayISO();
    if (sectionDate !== todayISO) return [];

    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    const activeToday = bookings.filter((b) => b.data === todayISO && b.status !== 'cancelada');

    const parsed = activeToday.map((b) => {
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
      }
      return { booking: b, slot, slotMinutes };
    });

    const future = parsed.filter((item) => item.slotMinutes > currentMinutes);
    future.sort((a, b) => a.slotMinutes - b.slotMinutes);
    return future.slice(0, 3);
  }, [bookings, sectionDate, slotById]);

  // Contagem de aulas do dia agrupadas por setor (status !== cancelada) para navegação rápida
  const sectorBookingsStats = useMemo(() => {
    const sectorConfigs = [
      {
        key: 'anatomia',
        name: 'Anatomia',
        matchKeys: ['anatomia', 'anat'],
        colorClasses:
          'bg-orange-100 text-orange-800 border-orange-300 hover:bg-orange-200/90 hover:border-orange-400 active:bg-orange-200',
      },
      {
        key: 'biociencias',
        name: 'Biociências',
        matchKeys: ['biociencias', 'bioc'],
        colorClasses:
          'bg-teal-100 text-teal-800 border-teal-300 hover:bg-teal-200/90 hover:border-teal-400 active:bg-teal-200',
      },
      {
        key: 'odonto',
        name: 'Odontologia',
        matchKeys: ['odonto', 'odontologia', 'odont'],
        colorClasses:
          'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300 hover:bg-fuchsia-200/90 hover:border-fuchsia-400 active:bg-fuchsia-200',
      },
      {
        key: 'edfisica',
        name: 'Educação Física',
        matchKeys: ['edfisica', 'ed_fisica', 'educacao_fisica', 'educacao fisica', 'educação física', 'ed.fisica', 'ed fis'],
        colorClasses:
          'bg-lime-100 text-lime-800 border-lime-300 hover:bg-lime-200/90 hover:border-lime-400 active:bg-lime-200',
      },
    ];

    return sectorConfigs.map((cfg) => {
      // 1. Identificar o setor correspondente na lista de sectors da aplicação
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

      // 2. Contar reservas com status diferente de 'cancelada' para a data selecionada
      let count = 0;
      for (const b of dayBookings) {
        if (b.status === 'cancelada') continue;

        let matched = false;

        // Correspondência direta por sector_id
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

        // Fallback por categoria da reserva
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

        // Fallback por laboratório da reserva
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

  // Helper para normalizar texto (remover acentos e minúsculas para busca case-insensitive e accent-insensitive)
  const normalizeText = (str: string): string => {
    if (!str) return '';
    return str
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  };

  // Aulas do dia filtradas pela busca global (varredura completa: Professor, Disciplina, Curso, Turma, Tema, Lab) / setor / status
  const filteredDayBookings = useMemo(() => {
    return dayBookings.filter((b) => {
      if (filterSectorId !== 'all' && b.sector_id !== filterSectorId) return false;
      if (filterStatus !== 'all' && b.status !== filterStatus) return false;
      if (searchQuery.trim()) {
        const q = normalizeText(searchQuery);
        const match =
          normalizeText(b.professor).includes(q) ||
          normalizeText(b.disciplina).includes(q) ||
          normalizeText(b.curso).includes(q) ||
          normalizeText(b.turma).includes(q) ||
          normalizeText(b.tema).includes(q) ||
          normalizeText(b.aula).includes(q) ||
          normalizeText(b.lab_nome).includes(q);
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
    <div className="space-y-8 bg-slate-50 p-4 sm:p-6 lg:p-7 rounded-2xl border border-slate-200/60">
      {/* 1. Barra de boas-vindas e ações rápidas no topo */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-2xs">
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
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#003B6D] px-3.5 text-xs font-semibold text-white hover:bg-[#004c8c] transition-colors whitespace-nowrap shadow-2xs"
            >
              <Plus className="h-4 w-4" />
              <span>Nova Aula</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenGrid}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shadow-2xs"
          >
            <LayoutGrid className="h-4 w-4 text-slate-500" />
            <span>Ver na Grade</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap shadow-2xs"
            >
              <Sparkles className="h-4 w-4 text-amber-600" />
              <span>Importar com IA</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Metric Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* KPI 1: Aulas Hoje com Navegação Rápida por Setor */}
        <div
          onClick={() => onOpenGrid('all', sectionDate)}
          className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs transition-all duration-200 hover:shadow-md hover:border-slate-300 flex flex-col justify-between cursor-pointer"
          title="Clique no card para ver todas as aulas na Grade, ou selecione um setor abaixo para filtrar"
        >
          <div>
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
              <span className="flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-slate-400" />
                <span>Aulas Hoje</span>
              </span>
              <span className="text-[11px] font-medium text-slate-400">
                {formatDateShortPT(sectionDate)}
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

          {/* Navegação Rápida por Setor com Botões Clicáveis */}
          <div className="mt-3.5 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Aulas por setor (Navegação rápida):
              </span>
              <span className="text-[10px] text-slate-400 font-medium">
                Filtrar Grade →
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {sectorBookingsStats.map((sec) => (
                <button
                  key={sec.key}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenGrid(sec.id, sectionDate);
                  }}
                  className={`inline-flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all hover:brightness-95 active:scale-95 cursor-pointer text-left shadow-2xs ${sec.colorClasses}`}
                  title={`Ver grade de ${sec.name} (${sec.count} ${sec.count === 1 ? 'aula' : 'aulas'}) para ${formatDateShortPT(sectionDate)}`}
                >
                  <span className="truncate">{sec.name}</span>
                  <span className="shrink-0 font-bold tabular-nums">
                    ({sec.count} {sec.count === 1 ? 'aula' : 'aulas'})
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* KPI 2: Próximas Aulas (occupies md:col-span-2) */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs md:col-span-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
              <span className="flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-slate-400" />
                <span>Próximas Aulas de Hoje</span>
              </span>
              <span className="text-[11px] font-medium text-slate-400">
                {formatDateShortPT(selectedDate)}
              </span>
            </div>

            {proximasAulas.length === 0 ? (
              <div className="mt-3 py-4 text-center">
                <p className="text-xs font-semibold text-slate-700">Não há mais aulas programadas para hoje.</p>
                <p className="mt-0.5 text-[11px] text-slate-400">Todas as aulas do dia já ocorreram ou não há registros futuros.</p>
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                {proximasAulas.map(({ booking, slot }) => {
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
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span className="text-slate-400">Listando próximas 3 aulas do dia</span>
            <button
              type="button"
              onClick={() => onOpenGrid('all', selectedDate)}
              className="text-blue-700 hover:text-blue-900 font-semibold inline-flex items-center gap-1"
            >
              <span>Ver Grade Completa</span>
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Em primeiro: Aulas Agendadas (após os botões/KPIs) */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-4">
        {(() => {
          const isToday = sectionDate === getTodayISO();
          const dateFormatted = formatDateShortPT(sectionDate);
          const sectionTitle = isToday
            ? `Aulas Agendadas para Hoje - ${dateFormatted}`
            : `Aulas Agendadas para ${dateFormatted}`;
          return (
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-800">
                    {sectionTitle}
                  </h3>
                  <div className="relative inline-flex items-center">
                    <input
                      type="date"
                      value={sectionDate}
                      onChange={(e) => {
                        if (e.target.value) {
                          setSectionDate(e.target.value);
                          onSelectDate(e.target.value);
                        }
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10"
                      title="Escolher outra data"
                    />
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:border-slate-300 transition-colors shadow-2xs"
                      title="Escolher data no calendário"
                    >
                      <Calendar className="h-4 w-4 text-slate-600" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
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
                    placeholder="Buscar prof, disciplina, curso, turma, lab..."
                    className="min-h-[34px] w-52 sm:w-64 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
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
          );
        })()}

        {/* Lista de Aulas: Mobile Cards & Desktop Table */}
        {filteredDayBookings.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">Nenhuma aula agendada para os filtros selecionados</p>
            <p className="mt-1 text-xs text-slate-500">
              {canEdit ? 'Clique em "Nova Aula" para agendar uma atividade neste dia.' : 'Não há registros para esta data.'}
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => onCreateBooking(sectionDate)}
                className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Agendar Primeira Aula
              </button>
            )}
          </div>
        ) : (
          <>
            {/* 1. Layout de Cards Verticais no Telemóvel (Mobile) */}
            <div className="block md:hidden space-y-3">
              {filteredDayBookings.map((b) => {
                const sec = sectorById.get(b.sector_id);
                const theme = getColorTheme(sec?.cor || 'slate');
                const slot = slotById.get(b.time_slot_id);

                return (
                  <div
                    key={b.id}
                    onClick={() => onEditBooking(b)}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3 cursor-pointer hover:border-slate-300 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800 tabular-nums">
                          <Clock className="h-3 w-3 text-slate-500" />
                          {slot?.rotulo || b.periodo}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
                          <span className={`h-2 w-2 rounded-full ${theme.dot}`} />
                          {sec?.nome || 'Geral'}
                        </span>
                      </div>

                      <div onClick={(e) => e.stopPropagation()}>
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
                          <span className="text-[11px] font-semibold text-slate-700 capitalize px-2 py-0.5 bg-slate-100 rounded">
                            {b.status}
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-slate-900">{b.lab_nome}</h4>
                    </div>

                    <div className="bg-slate-50 rounded-lg p-2.5 space-y-1">
                      <div className="text-xs font-bold text-slate-900">{b.disciplina}</div>
                      <div className="text-xs text-slate-600 font-medium">{b.tema || b.aula || 'Sem tema especificado'}</div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-semibold">Professor</span>
                        <span className="font-semibold text-slate-900">{b.professor || 'A definir'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-semibold">Turma / Curso</span>
                        <span className="font-semibold text-slate-900">{b.turma || b.curso || '—'}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                      <div className="text-slate-600">
                        <span className="font-semibold text-slate-900">{b.qtd_alunos > 0 ? `${b.qtd_alunos} alunos` : 'Nenhum aluno inf.'}</span>
                      </div>

                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {b.status_presenca === 'presente' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-1 rounded text-[11px] font-semibold">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Presente
                          </span>
                        ) : b.status_presenca === 'falta' ? (
                          <span className="inline-flex items-center gap-1 text-rose-700 bg-rose-50 px-2 py-1 rounded text-[11px] font-semibold">
                            <XCircle className="h-3.5 w-3.5 text-rose-600" /> Falta
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-600 bg-slate-100 px-2 py-1 rounded text-[11px] font-medium">
                            <Clock className="h-3.5 w-3.5 text-slate-400" /> Pendente
                          </span>
                        )}
                      </div>
                    </div>

                    {canEdit && (
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onUpdatePresence(b.id, 'presente')}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                              b.status_presenca === 'presente'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            Presença
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdatePresence(b.id, 'falta')}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                              b.status_presenca === 'falta'
                                ? 'bg-rose-600 text-white'
                                : 'bg-rose-50 text-rose-800 border border-rose-200'
                            }`}
                          >
                            Falta
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onEditBooking(b)}
                          className="text-xs font-semibold text-[#003B6D] hover:underline"
                        >
                          Editar Aula
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 2. Tabela de Colunas Alinhadas no Computador (Desktop) */}
            <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200">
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
          </>
        )}
      </div>

      {/* 3. Logo depois das aulas agendadas: Demanda por Turno */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-2xs flex flex-col justify-between space-y-3">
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

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-semibold">
          <button
            type="button"
            onClick={onOpenByProfessor}
            className="text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 transition-colors"
          >
            <GraduationCap className="h-3.5 w-3.5" />
            <span>Visão por Professor</span>
            <ChevronRight className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5 transition-colors text-xs font-semibold"
            title="Salvar e baixar relatório em PDF diretamente"
          >
            <Download className="h-3.5 w-3.5 text-[#003B6D]" />
            <span>Exportar Relatório (PDF)</span>
          </button>
        </div>
      </div>

      {/* 4. Seguinte: Banco de Cronogramas e Professores Ativos */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Cronogramas Recentes */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-bold text-slate-800">Banco de Cronogramas</h3>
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
                      <p className="font-semibold text-slate-800">{c.titulo}</p>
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
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-bold text-slate-800">Docentes com Mais Aulas</h3>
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

      {/* 5. Por último na tela: Ocupação por Categoria de Laboratório */}
      <div
        id="secao-ocupacao-categoria"
        className="rounded-xl border border-slate-200/80 bg-white p-3.5 sm:p-5 shadow-2xs space-y-4 scroll-mt-28"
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
                className={`px-2.5 sm:px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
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
                className={`px-2.5 sm:px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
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
                className={`px-2.5 sm:px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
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
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#003B6D]"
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
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#003B6D]"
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
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left font-bold text-[#003B6D] hover:bg-blue-50"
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
            {categoryOccupancyStats.map(({ category, sector, labs: catLabs, total }, idx) => {
              const theme = getColorTheme(category.cor || sector?.cor || 'slate', category.id, sector?.id);
              const maxTotal = categoryOccupancyStats[0]?.total || 1;
              const percent = maxTotal > 0 ? Math.round((total / maxTotal) * 100) : 0;
              const isExpanded = expandedCategoryIds.has(category.id);
              const labNames = catLabs.map((item) => item.lab.nome).join(', ');

              return (
                <div
                  key={category.id}
                  className={`rounded-xl border transition-all duration-200 ${theme.softBg} hover:bg-white hover:border-slate-400 p-4 flex flex-col justify-between shadow-2xs ${
                    isExpanded
                      ? `${theme.border} ring-1 ring-slate-300`
                      : 'border-slate-300/80'
                  }`}
                >
                  <div className="space-y-3">
                    {/* Topo: Indicador de setor, Nome da Categoria, Botão PDF e Destaque do Total de Aulas */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`h-2.5 w-2.5 rounded-full ${theme.dot} shrink-0`} />
                          <h4 className="text-sm font-bold text-slate-800 truncate" title={category.nome}>
                            {category.nome}
                          </h4>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 font-medium">
                          {sector?.nome || 'Setor Geral'} · {catLabs.length} {catLabs.length === 1 ? 'lab' : 'labs'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleQuickCategoryExport(category.id, e)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold text-slate-600 hover:text-[#003B6D] hover:bg-white transition-colors border border-slate-200/80 bg-white/70 shadow-2xs"
                          title={`Gerar relatório PDF da categoria ${category.nome}`}
                        >
                          <Download className="h-3 w-3 text-[#003B6D]" />
                          <span>PDF</span>
                        </button>

                        {/* Destaque do número de aulas em negrito */}
                        <div className="text-right">
                          <span className="text-2xl font-bold tracking-tight text-slate-800 tabular-nums">
                            {total}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500 ml-1">aulas</span>
                        </div>
                      </div>
                    </div>

                    {/* Barra de progresso destacada relativa ao valor máximo */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>Ocupação relativa</span>
                        <span className="tabular-nums font-semibold text-slate-700">{percent}%</span>
                      </div>
                      <div className="w-full bg-slate-200/70 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${theme.dot}`}
                          style={{ width: `${Math.max(percent, 4)}%` }}
                        />
                      </div>
                    </div>

                    {/* Texto com laboratórios que compõem a categoria */}
                    <div className="text-xs text-slate-500 truncate" title={labNames}>
                      <span className="font-medium text-slate-600">Salas: </span>
                      {labNames || 'Nenhum laboratório cadastrado nesta categoria'}
                    </div>
                  </div>

                  {/* Rodapé / Botão para expandir e ver detalhe de cada laboratório */}
                  {catLabs.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200/60">
                      <button
                        type="button"
                        onClick={() => toggleCategoryExpanded(category.id)}
                        className="w-full flex items-center justify-between text-[11px] font-medium text-slate-500 hover:text-slate-800 transition-colors"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <FlaskConical className="h-3.5 w-3.5 text-slate-400" />
                          <span>
                            {isExpanded ? 'Ocultar salas' : `Ver detalhe das salas (${catLabs.length})`}
                          </span>
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5 text-slate-500" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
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
