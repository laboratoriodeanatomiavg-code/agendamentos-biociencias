import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  GraduationCap,
  Layers,
  Plus,
  Printer,
  Search,
  X,
} from 'lucide-react';
import type { Booking, BookingStatus, Cronograma, Lab, LabCategory, Sector, ShiftId, TimeSlot } from '../types';
import { getLabFixedColor } from '../utils/colorPalette';
import { addDaysISO, formatDateLongPT, formatDateShortPT, getTodayISO } from '../utils/dateUtils';
import { toUppercaseTitle, toTitleCase } from '../utils/textUtils';
import { exportCategoryOccupancyPDF } from '../utils/pdfExport';
import { useToast } from './ToastProvider';
import { CategoryReportModal } from './CategoryReportModal';
import { SearchableSelect } from './SearchableSelect';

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
  onOpenGridAtBooking?: (booking: Booking) => void;
  onCreateBooking: (date?: string, slotId?: string, labId?: string) => void;
  onQuickStatusChange?: (bookingId: string, status: BookingStatus) => void;
  onUpdatePresence?: (bookingId: string, statusPresenca: 'pendente' | 'presente' | 'falta') => void;
  onOpenGrid: (sectorId?: string, date?: string) => void;
  onOpenCadastros?: () => void;
  onOpenExport: () => void;
  onCustomExport?: (
    period: 'hoje' | 'semana' | 'mes' | 'todos',
    sectorId: string,
    actionType: 'visualizar' | 'baixar',
    filteredBookings: Booking[]
  ) => void;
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
  onOpenGridAtBooking,
  onCreateBooking,
  onQuickStatusChange,
  onUpdatePresence,
  onOpenGrid,
  onOpenCadastros,
  onOpenExport,
  onOpenCronogramas,
  onOpenByProfessor,
  userName,
  onCustomExport,
}: DashboardViewProps) {
  const { showToast } = useToast();
  const [labPeriodFilter, setLabPeriodFilter] = useState<'semester' | 'month' | 'all'>('semester');
  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(null);
  const [isOcupacaoExpanded, setIsOcupacaoExpanded] = useState(false);
  // Mapeamentos rápidos
  const sectorById = useMemo(() => new Map(sectors.map((s) => [s.id, s])), [sectors]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const labById = useMemo(() => new Map(labs.map((l) => [l.id, l])), [labs]);
  const slotById = useMemo(() => new Map(timeSlots.map((t) => [t.id, t])), [timeSlots]);

  const todayISO = useMemo(() => getTodayISO(), []);
  const tomorrowISO = useMemo(() => addDaysISO(todayISO, 1), [todayISO]);

  // Estados do Modal e Menu de Relatórios PDF de Categoria
  const [categoryReportModalOpen, setCategoryReportModalOpen] = useState(false);
  const [reportTargetCategoryId, setReportTargetCategoryId] = useState<string>('all');
  const [quickPdfMenuOpen, setQuickPdfMenuOpen] = useState(false);

  // Estados do Menu de Opções de Exportar Relatório (PDF)
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const [reportPeriod, setReportPeriod] = useState<'hoje' | 'semana' | 'mes' | 'todos'>('mes');
  const [reportSector, setReportSector] = useState<string>('all');

  const filteredReportBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (b.status === 'cancelada') return false;
      if (!b.data) return false;

      if (reportSector !== 'all') {
        const lab = labById.get(b.lab_id);
        const cat = categoryById.get(b.categoria || lab?.category_id || '');
        const bSec = b.sector_id || cat?.sector_id;
        if (bSec !== reportSector) return false;
      }

      if (reportPeriod === 'hoje') {
        return b.data === selectedDate;
      } else if (reportPeriod === 'mes') {
        const ym = selectedDate ? selectedDate.slice(0, 7) : todayISO.slice(0, 7);
        return b.data.startsWith(ym);
      } else if (reportPeriod === 'semana') {
        const d = new Date(selectedDate + 'T00:00:00');
        const day = d.getDay();
        const diffToMonday = d.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(new Date(d.setDate(diffToMonday)).setHours(0, 0, 0, 0));
        const sunday = new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000);
        const bDate = new Date(b.data + 'T00:00:00');
        return bDate >= monday && bDate <= sunday;
      }
      return true;
    });
  }, [bookings, reportPeriod, reportSector, selectedDate, todayISO, labById, categoryById]);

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


  const toggleCategoryExpanded = (categoryId: string) => {
    setExpandedCategoryId((prev) => (prev === categoryId ? null : categoryId));
  };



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
        colorClasses:
          'bg-orange-50 border-orange-200 text-orange-700 hover:bg-orange-100/70 hover:border-orange-300',
        dotClass: 'bg-orange-500',
        badgeClasses: 'bg-orange-100/80 text-orange-700',
      },
      {
        key: 'biociencias',
        name: 'Biociências',
        matchKeys: ['biociencias', 'bioc'],
        colorClasses:
          'bg-teal-50 border-teal-200 text-teal-700 hover:bg-teal-100/70 hover:border-teal-300',
        dotClass: 'bg-teal-500',
        badgeClasses: 'bg-teal-100/80 text-teal-700',
      },
      {
        key: 'odonto',
        name: 'Odontologia',
        matchKeys: ['odonto', 'odontologia', 'odont'],
        colorClasses:
          'bg-fuchsia-50 border-fuchsia-200 text-fuchsia-700 hover:bg-fuchsia-100/70 hover:border-fuchsia-300',
        dotClass: 'bg-fuchsia-600',
        badgeClasses: 'bg-fuchsia-100/80 text-fuchsia-700',
      },
      {
        key: 'edfisica',
        name: 'Educação Física',
        matchKeys: ['edfisica', 'ed_fisica', 'educacao_fisica', 'educacao fisica', 'educação física', 'ed.fisica', 'ed fis'],
        colorClasses:
          'bg-lime-50 border-lime-200 text-lime-700 hover:bg-lime-100/70 hover:border-lime-300',
        dotClass: 'bg-lime-600',
        badgeClasses: 'bg-lime-100/80 text-lime-700',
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
        dotClass: cfg.dotClass,
        badgeClasses: cfg.badgeClasses,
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

  const getCategorySectorColors = (
    categoryId: string,
    categoryName: string,
    categoryColor?: string,
    sectorId?: string,
    sectorName?: string
  ) => {
    if (categoryId === 'uncategorized') {
      return {
        borderTop: 'border-t-slate-400',
        dot: 'bg-slate-400',
        bar: 'bg-slate-400',
      };
    }
    const fixed = getLabFixedColor(
      sectorId || sectorName || categoryColor,
      categoryName,
      categoryId
    );
    switch (fixed.id) {
      case 'biociencias':
        return {
          borderTop: 'border-t-teal-500',
          dot: 'bg-teal-500',
          bar: 'bg-teal-500',
        };
      case 'odonto':
        return {
          borderTop: 'border-t-fuchsia-600',
          dot: 'bg-fuchsia-600',
          bar: 'bg-fuchsia-600',
        };
      case 'edfisica':
        return {
          borderTop: 'border-t-lime-600',
          dot: 'bg-lime-600',
          bar: 'bg-lime-600',
        };
      case 'anatomia':
      default:
        return {
          borderTop: 'border-t-orange-500',
          dot: 'bg-orange-500',
          bar: 'bg-orange-500',
        };
    }
  };

  const desktopSearchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchModalOpen, setMobileSearchModalOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.innerWidth >= 768) {
          desktopSearchInputRef.current?.focus();
        } else {
          setMobileSearchModalOpen(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const filteredBookings = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const normalizeText = (str: string) => {
      if (!str) return '';
      return str
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    };
    const q = normalizeText(searchQuery);
    return bookings.filter((b) => {
      if (b.status === 'cancelada') return false;
      const lab = labById.get(b.lab_id);
      const labName = lab?.nome || b.lab_nome || '';
      const fields = [
        normalizeText(b.professor),
        normalizeText(b.disciplina),
        normalizeText(b.curso),
        normalizeText(b.turma),
        normalizeText(b.tema),
        normalizeText(b.aula),
        normalizeText(labName),
        normalizeText(b.data),
      ];
      return fields.some((f) => f.includes(q));
    });
  }, [bookings, searchQuery, labById]);

  const handleBookingClick = (booking: Booking) => {
    if (onOpenGridAtBooking) {
      onOpenGridAtBooking(booking);
    } else {
      onEditBooking(booking);
    }
  };

  return (
    <div className="space-y-2 sm:space-y-3 bg-slate-200 p-2 sm:p-4 lg:p-5 rounded-xl sm:rounded-2xl border border-gray-200/60">
      {/* 1. Barra de boas-vindas, busca e ações rápidas no topo */}
      <div className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 space-y-2 sm:space-y-3 shadow-sm">
        {/* Topo do Banner: Título à esquerda e Pesquisa Global alinhada à direita */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 sm:gap-3">
          {/* Left: Título e Subtítulo */}
          <div className="min-w-0 space-y-0.5 sm:space-y-1">
            <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 min-w-0">
              <span className="shrink-0">{toTitleCase('Visão Executiva')}</span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="truncate">{toTitleCase(formatDateLongPT(selectedDate))}</span>
            </div>

            <h2 className="text-sm sm:text-base font-bold tracking-tight text-slate-800 leading-tight">
              {toUppercaseTitle('Painel Operacional de Laboratórios')}
            </h2>

            <p className="text-xs sm:text-sm text-slate-500 leading-snug">
              {toTitleCase('Monitoramento de ocupação, agendamentos em tempo real e capacidade física integrada.')}
            </p>
          </div>

          {/* Right: Pesquisa Global elegante alinhada à direita do título */}
          <div className="w-full md:w-80 lg:w-[380px] shrink-0">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                ref={desktopSearchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar aulas, professores, disciplinas..."
                className="w-full h-9 sm:h-10 rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-8 sm:pr-16 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#003B6D] focus:bg-white focus:outline-none transition-all shadow-2xs"
              />
              <div className="absolute right-2 sm:right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-200/60 transition-colors cursor-pointer"
                    title="Limpar busca"
                    aria-label="Limpar busca"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 bg-white border border-slate-200 shadow-2xs">
                  Ctrl + K
                </kbd>
              </div>
            </div>
          </div>
        </div>

        {/* Linha de Ações Rápidas no Banner do Dashboard */}
        <div className="border-t border-slate-100 pt-2.5 sm:pt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {/* Botão 'Grade de Agendamento' - Vermelho Institucional */}
          <button
            type="button"
            onClick={() => onOpenGrid('all', selectedDate)}
            className="min-h-[36px] h-9 px-3 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold bg-[#D9162A] text-white hover:bg-[#b81223] transition-colors shadow-sm active:scale-[0.98] cursor-pointer min-w-0 sm:shrink-0"
            title="Acessar Grade de Agendamento"
          >
            <Calendar className="h-3.5 w-3.5 text-white shrink-0" />
            <span className="truncate">Grade de Agendamento</span>
          </button>

          {/* Botão 'Banco de Cronogramas' - Azul Institucional */}
          <button
            type="button"
            onClick={() => onOpenCronogramas()}
            className="min-h-[36px] h-9 px-3 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold bg-[#003B6D] text-white hover:bg-[#002e54] transition-colors shadow-sm active:scale-[0.98] cursor-pointer min-w-0 sm:shrink-0"
            title="Acessar Banco de Cronogramas"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-white shrink-0" />
            <span className="truncate">Banco de Cronogramas</span>
          </button>

          {/* Botão '+ Nova Aula' */}
          {canEdit && (
            <button
              type="button"
              onClick={() => onCreateBooking(selectedDate)}
              className="min-h-[36px] h-9 px-3 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold bg-[#003B6D] text-white hover:bg-[#002e54] transition-colors shadow-sm active:scale-[0.98] cursor-pointer min-w-0 sm:shrink-0"
              title="Cadastrar novo agendamento de aula"
            >
              <Plus className="h-3.5 w-3.5 text-white shrink-0" />
              <span className="truncate">Nova Aula</span>
            </button>
          )}

          {/* Botão 'Exportar Relatório (PDF)' */}
          <button
            type="button"
            onClick={() => setExportDropdownOpen(true)}
            className="col-span-2 sm:col-span-1 min-h-[36px] h-9 px-3 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold border border-gray-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors shadow-2xs active:scale-[0.98] cursor-pointer min-w-0 sm:shrink-0"
            title="Salvar e baixar relatório de aulas e ocupação em PDF"
          >
            <Download className="h-3.5 w-3.5 text-rose-600 shrink-0" />
            <span className="truncate">Exportar Relatório (PDF)</span>
          </button>
        </div>
      </div>

      {/* Resultados de Busca em Tempo Real (quando há termo digitado) */}
      {searchQuery.trim() && (
        <div className="rounded-xl border border-blue-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#003B6D]/10 text-[#003B6D]">
                <Search className="h-3.5 w-3.5" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  Resultados da Busca para &ldquo;{searchQuery}&rdquo;
                </h3>
                <p className="text-[11px] text-slate-500">
                  {filteredBookings.length} {filteredBookings.length === 1 ? 'aula encontrada' : 'aulas encontradas'} em tempo real
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 bg-slate-100 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Limpar Busca</span>
            </button>
          </div>

          {filteredBookings.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Nenhuma aula encontrada para &ldquo;{searchQuery}&rdquo;. Tente buscar por professor, disciplina, curso ou laboratório.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-96 overflow-y-auto">
              {filteredBookings.map((b) => {
                const lab = labById.get(b.lab_id);
                const sec = sectorById.get(b.sector_id);
                return (
                  <div
                    key={b.id}
                    onClick={() => handleBookingClick(b)}
                    className="p-3 rounded-xl bg-slate-50 hover:bg-blue-50/50 border border-slate-200 hover:border-blue-200 transition-colors cursor-pointer text-xs space-y-1.5 shadow-2xs"
                    title="Ver aula na grade"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#003B6D] bg-white px-2 py-0.5 rounded border border-slate-200">
                        {formatDateShortPT(b.data)}
                      </span>
                      <span className="text-[10px] font-semibold bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-600">
                        {sec?.nome || b.sector_id || 'Geral'}
                      </span>
                    </div>
                    <div>
                      <p className="font-bold text-slate-900 truncate">
                        {lab?.nome || b.lab_nome} · <span className="text-[#003B6D]">{b.periodo || 'Horário padrão'}</span>
                      </p>
                      <p className="text-slate-600 truncate mt-0.5">
                        {b.tema || b.disciplina || 'Sem tema'} {b.professor ? `· Prof. ${b.professor}` : ''}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}


      {/* Bloco de Aulas Hoje e Aulas de Amanhã com Botão de Agendamento */}
      <div className="space-y-2 sm:space-y-3">
        {/* KPI Metric Strip: 1 coluna no mobile, 2 colunas lado a lado no desktop (md:grid-cols-2) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 sm:gap-3">
          {/* Card 1: Aulas de Hoje com Navegação Rápida por Setor */}
          <div
            onClick={() => onOpenGrid('all', selectedDate)}
            className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 shadow-sm transition-all duration-200 hover:shadow-md hover:border-gray-300 flex flex-col justify-between cursor-pointer"
            title="Clique no card para ver todas as aulas na Grade, ou selecione um setor abaixo para filtrar"
          >
            <div>
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span>{toUppercaseTitle('Aulas de Hoje')}</span>
                </span>
                <span className="text-[10px] sm:text-[11px] font-medium text-slate-400">
                  {toTitleCase(formatDateShortPT(selectedDate))}
                </span>
              </div>

              <div className="mt-1 sm:mt-2 flex items-baseline justify-between">
                <div className="flex items-baseline gap-1.5 sm:gap-2">
                  <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-800 tabular-nums">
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

              {dayBookings.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  {dayBookings.slice(0, 3).map((b) => {
                    const slot = slotById.get(b.time_slot_id);
                    const sec = sectorById.get(b.sector_id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleBookingClick(b);
                        }}
                        className="w-full flex items-center justify-between gap-2 sm:gap-3 p-1.5 sm:p-2 rounded-lg border border-slate-200/90 bg-white hover:bg-slate-50 cursor-pointer transition-colors text-[11px] sm:text-xs text-left shadow-2xs group"
                        title={`Ver aula na grade: ${b.lab_nome} - ${b.tema || b.disciplina || 'Sem tema'}`}
                      >
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                          <span className="inline-flex items-center gap-1 rounded bg-slate-50 group-hover:bg-white border border-slate-200 px-1.5 sm:px-2 py-0.5 font-bold text-slate-800 tabular-nums shrink-0 transition-colors">
                            <Clock className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-slate-500" />
                            {slot?.rotulo || b.periodo || 'Horário'}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{b.lab_nome}</p>
                            <p className="text-[10px] sm:text-[11px] text-slate-500 truncate">{b.tema || b.disciplina || 'Sem tema'}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-semibold text-slate-600 bg-slate-50 group-hover:bg-white border border-slate-200 px-1.5 sm:px-2 py-0.5 rounded transition-colors">
                            {sec?.nome || b.curso || 'Geral'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Navegação Rápida por Setor */}
            <div className="mt-2 pt-2 sm:mt-3 sm:pt-3 border-t border-gray-100">
              <div className="mb-1.5 sm:mb-2">
                <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Aulas por setor (Navegação rápida):
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                {sectorBookingsStats.map((sec) => (
                  <button
                    key={sec.key}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenGrid(sec.id, selectedDate);
                    }}
                    className={`group inline-flex min-h-[36px] items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border transition-all duration-150 active:scale-[0.98] cursor-pointer text-left min-w-0 ${sec.colorClasses}`}
                    title={`Ver grade de ${sec.name} (${sec.count} ${sec.count === 1 ? 'aula' : 'aulas'}) para ${formatDateShortPT(selectedDate)}`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${sec.dotClass}`}
                        aria-hidden="true"
                      />
                      <span className="truncate text-xs font-semibold">{sec.name}</span>
                      <span
                        className={`shrink-0 inline-flex items-center justify-center rounded px-1.5 py-0.5 text-[10px] sm:text-[11px] font-semibold tabular-nums leading-none ${sec.badgeClasses}`}
                      >
                        {sec.count}
                      </span>
                    </div>
                    <ChevronRight className="h-3 w-3 shrink-0 opacity-60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:opacity-90" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Card 2: Aulas de Amanhã */}
          <div className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-400" />
                  <span>{toUppercaseTitle('Aulas de Amanhã')}</span>
                </span>
                <span className="text-[10px] sm:text-[11px] font-medium text-slate-400">
                  {toTitleCase(formatDateShortPT(tomorrowISO))}
                </span>
              </div>

              {proximasAulasAmanha.length === 0 ? (
                <div className="mt-2 py-2 sm:mt-3 sm:py-4 text-center">
                  <p className="text-[11px] sm:text-xs font-semibold text-slate-700">Não há aulas programadas para amanhã.</p>
                  <p className="mt-0.5 text-[10px] sm:text-[11px] text-slate-400">Não há registros futuros para o dia de amanhã.</p>
                </div>
              ) : (
                <div className="mt-2 sm:mt-3 space-y-1.5 sm:space-y-2">
                  {proximasAulasAmanha.map(({ booking, slot }) => {
                    const sec = sectorById.get(booking.sector_id);
                    return (
                      <button
                        key={booking.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleBookingClick(booking);
                        }}
                        className="w-full flex items-center justify-between gap-2 sm:gap-3 p-2 sm:p-2.5 rounded-lg border border-slate-200/90 bg-white hover:bg-slate-50 cursor-pointer transition-colors text-[11px] sm:text-xs text-left shadow-2xs group"
                        title={`Ver aula na grade: ${booking.lab_nome} - ${booking.tema || booking.disciplina || 'Sem tema'}`}
                      >
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                          <span className="inline-flex items-center gap-1 rounded bg-slate-50 group-hover:bg-white border border-slate-200 px-1.5 sm:px-2 py-0.5 font-bold text-slate-800 tabular-nums shrink-0 transition-colors">
                            <Clock className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-slate-500" />
                            {slot?.rotulo || booking.periodo}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{booking.lab_nome}</p>
                            <p className="text-[10px] sm:text-[11px] text-slate-500 truncate">{booking.tema || booking.disciplina || 'Sem tema'}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-semibold text-slate-600 bg-slate-50 group-hover:bg-white border border-slate-200 px-1.5 sm:px-2 py-0.5 rounded transition-colors">
                            {sec?.nome || booking.curso || 'Geral'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="mt-2 pt-2 sm:mt-3 sm:pt-2.5 border-t border-gray-100 flex items-center justify-between text-[10px] sm:text-[11px] text-slate-400">
              <span>Listando próximas aulas de amanhã</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenGrid('all', tomorrowISO);
                }}
                className="text-[#003B6D] hover:text-[#002e54] font-semibold inline-flex items-center gap-0.5 transition-colors cursor-pointer"
                title="Acessar Grade de Agendamento de amanhã"
              >
                <span>Ver Grade</span>
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Demanda por Turno */}
      <div className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 shadow-sm flex flex-col justify-between space-y-2 sm:space-y-3">
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-800">{toUppercaseTitle('Demanda por Turno')}</h3>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{toTitleCase(`Ocupação das salas em ${formatDateShortPT(selectedDate)}`)}</p>
            </div>
            <Clock className="h-4 w-4 text-slate-400 shrink-0" />
          </div>

          {/* 3 Barras Horizontais dos Turnos Principais */}
          <div className="mt-2 sm:mt-3 space-y-1.5 sm:space-y-2.5">
            {shiftGroupStats.map((sh) => (
              <div key={sh.id} className="space-y-0.5 sm:space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800 truncate">
                    {sh.label} <span className="text-slate-400 font-normal">({sh.period})</span>
                  </span>
                  <span className="tabular-nums text-slate-600 font-medium text-[11px] sm:text-xs shrink-0">
                    {sh.count > 0 ? (
                      <>
                        <strong className="text-slate-800 font-semibold">{sh.count}</strong> de {sh.total} salas ({sh.percent}%)
                      </>
                    ) : (
                      <span className="text-slate-400">0 salas ocupadas</span>
                    )}
                  </span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-1.5 sm:h-2 overflow-hidden">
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

        <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
          <button
            type="button"
            onClick={onOpenByProfessor}
            className="text-[#003B6D] hover:text-[#002e54] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <GraduationCap className="h-3.5 w-3.5 shrink-0" />
            <span>Visão por Professor</span>
            <ChevronRight className="h-3 w-3 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setExportDropdownOpen(true)}
            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5 transition-colors text-xs font-semibold cursor-pointer"
            title="Salvar e baixar relatório em PDF diretamente"
          >
            <Download className="h-3.5 w-3.5 text-[#003B6D] shrink-0" />
            <span>Exportar Relatório (PDF)</span>
          </button>
        </div>
      </div>

      {/* 4. Ocupação por Categoria de Laboratório */}
      <div
        id="secao-ocupacao-categoria"
        className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 shadow-sm space-y-2 sm:space-y-3 scroll-mt-28"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setIsOcupacaoExpanded((v) => !v)}
            className="flex items-start sm:items-center gap-2 text-left group cursor-pointer min-w-0"
            title={isOcupacaoExpanded ? 'Recolher relação de categorias e laboratórios' : 'Abrir relação de categorias e laboratórios'}
          >
            <div className="p-1.5 rounded-lg bg-slate-100 group-hover:bg-[#003B6D]/10 text-slate-700 group-hover:text-[#003B6D] transition-colors shrink-0">
              <Layers className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm sm:text-base font-bold text-slate-800 group-hover:text-[#003B6D] transition-colors">
                  {toUppercaseTitle('Ocupação por Categoria de Laboratório')}
                </h3>
                {/* Ícone principal para abrir/recolher a relação na secção */}
                <span className="p-0.5 rounded text-slate-400 group-hover:text-[#003B6D] transition-colors shrink-0">
                  <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${isOcupacaoExpanded ? 'rotate-180' : ''}`} />
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                {toTitleCase('Contagem total de aulas agrupada por categoria (excluindo reservas canceladas)')}
              </p>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* Filtro do Período */}
            <div className="flex items-center gap-0.5 sm:gap-1 bg-slate-100 p-0.5 sm:p-1 rounded-lg text-[11px] sm:text-xs font-semibold max-w-full overflow-x-auto">
              <button
                type="button"
                onClick={() => setLabPeriodFilter('semester')}
                className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
                className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
                className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
                  className="min-h-[36px] h-9 inline-flex items-center gap-1.5 px-3 rounded-l-lg bg-[#003B6D] text-white hover:bg-[#002e54] text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                  title="Gerar e personalizar relatório em PDF de ocupação por categoria"
                >
                  <FileText className="h-3.5 w-3.5 text-white shrink-0" />
                  <span className="truncate">Gerar Relatório (PDF)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuickPdfMenuOpen((v) => !v)}
                  aria-label="Mais opções de relatório PDF"
                  className="min-h-[36px] h-9 px-2 rounded-r-lg bg-[#003B6D] text-white hover:bg-[#002e54] border-l border-white/20 text-xs transition-colors cursor-pointer"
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

        {/* Notificação/Barra quando a relação estiver recolhida */}
        {!isOcupacaoExpanded && (
          <div
            onClick={() => setIsOcupacaoExpanded(true)}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-dashed border-[#D9162A]/35 bg-rose-50/30 hover:bg-rose-50/60 cursor-pointer transition-colors text-xs sm:text-sm text-slate-700"
          >
            <span className="flex items-center gap-2 font-medium min-w-0">
              <Layers className="h-4 w-4 text-[#D9162A] shrink-0" />
              <span>
                Relação recolhida — {categoryOccupancyStats.length}{' '}
                {categoryOccupancyStats.length === 1 ? 'categoria cadastrada' : 'categorias cadastradas'}. Clique para abrir os laboratórios.
              </span>
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsOcupacaoExpanded(true);
              }}
              className="w-full sm:w-auto min-h-[36px] h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-[#D9162A] hover:bg-[#b81223] text-white text-xs sm:text-sm font-semibold shadow-sm shrink-0 cursor-pointer transition-colors"
            >
              <span>Abrir relação</span>
              <ChevronDown className="h-3.5 w-3.5 text-white shrink-0" />
            </button>
          </div>
        )}

        {isOcupacaoExpanded && (
          categoryOccupancyStats.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Nenhuma categoria de laboratório cadastrada.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3 items-start">
              {categoryOccupancyStats.map(({ category, sector, labs: catLabs, total }) => {
                const sectorColors = getCategorySectorColors(
                  category.id,
                  category.nome,
                  category.cor,
                  sector?.id || category.sector_id,
                  sector?.nome
                );
                const maxTotal = categoryOccupancyStats[0]?.total || 1;
                const percent = maxTotal > 0 ? Math.round((total / maxTotal) * 100) : 0;
                const canExpand = total > 0 && catLabs.length > 0;
                const isExpanded = canExpand && expandedCategoryId === category.id;

                return (
                  <div
                    key={category.id}
                    className={`rounded-xl border border-slate-200 border-t-4 ${sectorColors.borderTop} bg-white p-2 sm:p-2.5 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col ${
                      isExpanded ? 'ring-1 ring-slate-300' : ''
                    }`}
                  >
                    <div>
                      {/* Linha 1: Nome da Categoria (com pontinho colorido), Contagem de Aulas e Seta */}
                      <div
                        className={`mb-1 flex items-center justify-between gap-2 select-none ${
                          canExpand ? 'cursor-pointer group/cardhead' : ''
                        }`}
                        onClick={() => canExpand && toggleCategoryExpanded(category.id)}
                        title={
                          canExpand
                            ? isExpanded
                              ? 'Recolher relação dos laboratórios'
                              : `Abrir relação dos laboratórios (${catLabs.length})`
                            : undefined
                        }
                      >
                        <div className="min-w-0 flex-1 flex items-center gap-1.5">
                          <span className={`h-2 w-2 rounded-full ${sectorColors.dot} shrink-0`} />
                          <h4
                            className={`text-xs sm:text-sm font-bold text-slate-800 transition-colors truncate ${
                              canExpand ? 'group-hover/cardhead:text-[#003B6D]' : ''
                            }`}
                            title={category.nome}
                          >
                            {category.nome}
                          </h4>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] sm:text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                            {total} {total === 1 ? 'aula' : 'aulas'}
                          </span>
                          {canExpand && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleCategoryExpanded(category.id);
                              }}
                              className={`p-1 rounded-md transition-colors cursor-pointer ${
                                isExpanded
                                  ? 'bg-[#003B6D] text-white'
                                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                              }`}
                              title={
                                isExpanded
                                  ? 'Ocultar relação dos laboratórios'
                                  : `Abrir relação dos laboratórios (${catLabs.length})`
                              }
                              aria-label={
                                isExpanded
                                  ? 'Ocultar relação dos laboratórios'
                                  : `Abrir relação dos laboratórios (${catLabs.length})`
                              }
                              aria-expanded={isExpanded}
                            >
                              <ChevronDown
                                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Linha 2: Barra de progresso com a cor do setor e percentagem */}
                      <div className="flex items-center gap-2">
                        <div className="flex-1 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${sectorColors.bar}`}
                            style={{ width: `${total > 0 ? Math.max(percent, 4) : 0}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-semibold text-slate-600 tabular-nums shrink-0 w-8 text-right">
                          {percent}%
                        </span>
                      </div>
                    </div>

                    {/* Linha separada: Link 'Ver detalhe das salas (X)' apenas quando há aulas (> 0) */}
                    {canExpand && (
                      <div className="mt-1.5 pt-1.5 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => toggleCategoryExpanded(category.id)}
                          aria-expanded={isExpanded}
                          className="w-full flex items-center justify-between py-0.5 text-[11px] font-medium text-slate-500 hover:text-[#003B6D] transition-colors cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <FlaskConical className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span>
                              {isExpanded ? 'Ocultar salas' : `Ver detalhe das salas (${catLabs.length})`}
                            </span>
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-slate-500 shrink-0 transition-transform duration-200" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0 transition-transform duration-200" />
                          )}
                        </button>

                        {/* Painel expandido com scroll interno e transição suave */}
                        <div
                          className={`grid transition-all duration-200 ${
                            isExpanded
                              ? 'grid-rows-[1fr] opacity-100 mt-1.5 pt-1.5 border-t border-slate-100'
                              : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                          }`}
                          aria-hidden={!isExpanded}
                        >
                          <div className="min-h-0 overflow-hidden">
                            <div className="max-h-[200px] sm:max-h-[240px] overflow-y-auto space-y-1 bg-white pr-0.5">
                              {catLabs.map(({ lab, count }) => {
                                const labShare = total > 0 ? Math.round((count / total) * 100) : 0;
                                return (
                                  <div
                                    key={lab.id}
                                    className="flex items-center justify-between py-1 px-1.5 rounded hover:bg-slate-50 text-xs transition-colors"
                                  >
                                    <div className="min-w-0 pr-2">
                                      <div className="font-medium text-slate-800 truncate">{lab.nome}</div>
                                      <div className="text-[11px] text-slate-400">
                                        {lab.andar ? `${lab.andar} · ` : ''}Cap: {lab.capacidade || 30}
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                      <span className="font-bold text-slate-800 tabular-nums">{count}</span>
                                      <span className="text-[11px] text-slate-500 ml-1">
                                        {count === 1 ? 'aula' : 'aulas'} {total > 0 && `(${labShare}%)`}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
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
      {/* Modal de Busca Mobile em tela cheia / overlay */}
      {mobileSearchModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex flex-col p-4 sm:hidden animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl p-4 flex flex-col h-full max-h-[85vh] my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 text-[#003B6D]" />
                <h3 className="text-sm font-bold text-slate-900">Pesquisa Rápida (Mobile)</h3>
              </div>
              <button
                type="button"
                onClick={() => setMobileSearchModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Professor, disciplina, curso, lab..."
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-10 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#003B6D] focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1">
              <div className="text-[11px] font-semibold text-slate-400 px-1">
                Resultados ({filteredBookings.length})
              </div>
              {filteredBookings.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  {searchQuery.trim() ? `Nenhuma aula encontrada para "${searchQuery}".` : 'Digite algo para buscar nas aulas.'}
                </p>
              ) : (
                filteredBookings.map((b) => {
                  const lab = labById.get(b.lab_id);
                  const sec = sectorById.get(b.sector_id);
                  return (
                    <div
                      key={b.id}
                      onClick={() => {
                        handleBookingClick(b);
                        setMobileSearchModalOpen(false);
                      }}
                      className="p-3 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-100 transition-colors cursor-pointer text-xs space-y-1"
                      title="Ver aula na grade"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#003B6D]">{formatDateShortPT(b.data)}</span>
                        <span className="text-[10px] font-semibold bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-600">
                          {sec?.nome || b.sector_id || 'Geral'}
                        </span>
                      </div>
                      <p className="font-bold text-slate-900 truncate">
                        {lab?.nome || b.lab_nome} · {b.periodo || 'Horário padrão'}
                      </p>
                      <p className="text-[11px] text-slate-600 truncate">
                        {b.tema || b.disciplina || 'Sem tema'} {b.professor ? `· Prof. ${b.professor}` : ''}
                      </p>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-3 pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setMobileSearchModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#003B6D] text-white text-xs font-bold hover:bg-[#002e54]"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal / Menu de Opções de Exportação de Relatório (PDF) */}
      {exportDropdownOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden animate-fade-in border border-slate-200">
            {/* Header */}
            <div className="bg-[#003B6D] px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white">
                  <Download className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Opções de Exportação de Relatório (PDF)</h3>
                  <p className="text-[11px] text-blue-200">Filtre por período e setor antes de visualizar ou baixar</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExportDropdownOpen(false)}
                className="text-white/80 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Filtro de Período */}
              <div className="space-y-1.5">
                <label className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-[#003B6D]" />
                  <span>Filtro de Período</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'hoje', label: 'Hoje' },
                    { id: 'semana', label: 'Esta Semana' },
                    { id: 'mes', label: 'Este Mês' },
                    { id: 'todos', label: 'Todo o Período' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setReportPeriod(p.id as any)}
                      className={`py-2 px-3 rounded-lg border font-semibold text-center transition-all cursor-pointer ${
                        reportPeriod === p.id
                          ? 'bg-[#003B6D] text-white border-[#003B6D] shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Filtro de Setor */}
              <div className="space-y-1.5">
                <label htmlFor="export-sector-select" className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Layers className="h-4 w-4 text-[#003B6D]" />
                  <span>Filtro de Setor</span>
                </label>
                <SearchableSelect
                  id="export-sector-select"
                  ariaLabel="Filtro de Setor"
                  value={reportSector}
                  onChange={setReportSector}
                  options={[
                    { value: 'all', label: 'Todos os Setores (Geral)' },
                    ...sectors.map((s) => ({ value: s.id, label: s.nome })),
                  ]}
                  placeholder="Todos os Setores (Geral)"
                />
              </div>

              {/* Pré-visualização da Tabela / Aulas filtradas */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-slate-700 font-bold">
                  <span>Pré-visualização do Relatório</span>
                  <span className="text-[11px] bg-blue-50 text-[#003B6D] border border-blue-200 px-2 py-0.5 rounded-full font-semibold">
                    {filteredReportBookings.length} {filteredReportBookings.length === 1 ? 'aula encontrada' : 'aulas encontradas'}
                  </span>
                </div>

                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl bg-slate-50 p-2 space-y-1.5">
                  {filteredReportBookings.length === 0 ? (
                    <div className="py-6 text-center text-slate-500 text-xs">
                      Nenhuma aula encontrada para os filtros selecionados.
                    </div>
                  ) : (
                    filteredReportBookings.map((b) => {
                      const lab = labById.get(b.lab_id);
                      const sec = sectorById.get(b.sector_id);
                      return (
                        <div
                          key={b.id}
                          onClick={() => {
                            handleBookingClick(b);
                            setExportDropdownOpen(false);
                          }}
                          className="bg-white hover:bg-blue-50/50 p-2.5 rounded-lg border border-slate-200 flex items-center justify-between text-xs shadow-2xs cursor-pointer transition-colors"
                          title="Ver aula na grade"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="font-bold text-slate-900 truncate">
                              {lab?.nome || b.lab_nome} · <span className="text-[#003B6D]">{b.periodo || 'Horário padrão'}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {b.tema || b.disciplina || 'Sem tema'} {b.professor ? `· Prof. ${b.professor}` : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0 space-y-0.5">
                            <span className="inline-block font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[10px]">
                              {formatDateShortPT(b.data)}
                            </span>
                            <div className="text-[10px] text-slate-500 font-medium">
                              {sec?.nome || b.sector_id || 'Setor'}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Footer / Ações */}
            <div className="border-t border-slate-200 bg-slate-50 px-5 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => setExportDropdownOpen(false)}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>

              <div className="flex flex-col sm:flex-row w-full sm:w-auto items-center gap-2.5">
                <span className="text-[10px] text-slate-500 italic text-center sm:text-right max-w-xs">
                  Se a janela não abrir, verifique se o bloqueador de pop-ups do seu navegador está ativo para este site.
                </span>

                <div className="flex w-full sm:w-auto items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const printWindow = window.open('', '_blank');
                      console.log('Visualizar (Abrir) clicked', { reportPeriod, reportSector, count: filteredReportBookings.length });
                      setExportDropdownOpen(false);

                      const periodName = reportPeriod === 'hoje' ? 'Hoje' : reportPeriod === 'semana' ? 'Esta Semana' : reportPeriod === 'mes' ? 'Este Mês' : 'Todo o Período';
                      const sectorObj = sectors.find(s => s.id === reportSector);
                      const sectorName = reportSector === 'all' ? 'Todos os Setores (Geral)' : (sectorObj?.nome || reportSector);
                      const nowFormatted = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

                      const rowsHtml = filteredReportBookings.length === 0
                        ? `<tr><td colspan="6" style="text-align:center; padding: 20px; color: #64748b;">Nenhuma aula encontrada para os filtros selecionados.</td></tr>`
                        : filteredReportBookings.map((b, idx) => {
                            const lab = labById.get(b.lab_id);
                            const sec = sectorById.get(b.sector_id);
                            const slot = slotById.get(b.time_slot_id);
                            return `
                              <tr style="background-color: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'}; border-bottom: 1px solid #e2e8f0;">
                                <td style="padding: 8px 12px; font-size: 11px; font-family: monospace; color: #334155;">${formatDateShortPT(b.data)}</td>
                                <td style="padding: 8px 12px; font-size: 11px; font-weight: bold; color: #003B6D;">${slot?.rotulo || b.time_slot_id || '—'}</td>
                                <td style="padding: 8px 12px; font-size: 11px; font-weight: bold; color: #0f172a;">${lab?.nome || b.lab_nome || '—'}</td>
                                <td style="padding: 8px 12px; font-size: 11px; color: #334155;">${b.tema || b.disciplina || 'Sem tema'}</td>
                                <td style="padding: 8px 12px; font-size: 11px; color: #475569;">${b.professor || '—'}</td>
                                <td style="padding: 8px 12px; font-size: 11px; color: #475569;">${sec?.nome || b.sector_id || '—'}</td>
                              </tr>
                            `;
                          }).join('');

                      const htmlContent = `
                        <!DOCTYPE html>
                        <html lang="pt-BR">
                        <head>
                          <meta charset="UTF-8">
                          <title>Relatório de Agendamento - UNINOVE</title>
                          <style>
                            body { font-family: Arial, sans-serif; margin: 0; padding: 20px; color: #0f172a; background: #ffffff; }
                            .header { display: flex; align-items: flex-start; justify-content: space-between; border-bottom: 2px solid #003B6D; padding-bottom: 15px; margin-bottom: 20px; gap: 20px; }
                            .logo-area { display: flex; align-items: flex-start; gap: 12px; }
                            .logo-box { width: 48px; height: 48px; background: #003B6D; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; font-size: 18px; flex-shrink: 0; position: relative; }
                            .logo-dot { width: 8px; height: 8px; background: #D9162A; border-radius: 50%; position: absolute; top: 4px; right: 4px; }
                            .title-area h1 { margin: 0; font-size: 18px; color: #0f172a; font-weight: 900; }
                            .title-area p { margin: 2px 0 0; font-size: 11px; color: #64748b; }
                            .meta-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; font-size: 11px; color: #334155; line-height: 1.5; min-width: 220px; flex-shrink: 0; }
                            table { width: 100%; border-collapse: collapse; margin-top: 15px; }
                            th { background: #003B6D; color: white; padding: 8px 12px; font-size: 11px; text-align: left; }
                            td { padding: 8px 12px; font-size: 11px; border-bottom: 1px solid #e2e8f0; }
                            .footer { margin-top: 30px; border-top: 1px solid #cbd5e1; padding-top: 10px; font-size: 10px; color: #64748b; display: flex; justify-content: space-between; }
                            @media print {
                              body { padding: 10px; }
                              .no-print { display: none; }
                            }
                          </style>
                        </head>
                        <body>
                          <div style="text-align: center; margin-bottom: 10px;">
                            <img src="/human-body-with-cells-blue-tones.jpg" alt="Laboratórios de Saúde" style="height: 50px; object-fit: cover; display: block; margin: 0 auto; border-radius: 6px;" onerror="this.style.display='none'"/>
                          </div>
                          <div class="header">
                            <div class="logo-area">
                              <div class="logo-box">
                                U9
                                <div class="logo-dot"></div>
                              </div>
                              <div class="title-area">
                                <div style="font-size: 11px; font-weight: bold; color: #003B6D; text-transform: uppercase;">UNINOVE · Universidade Nove de Julho</div>
                                <h1>Relatório de Agendamento de Laboratórios</h1>
                                <p>Diretoria de Ciências da Saúde · Gestão Operacional de Laboratórios (LabSaúde)</p>
                              </div>
                            </div>
                            <div class="meta-box">
                              <div><strong>Período:</strong> ${periodName}</div>
                              <div><strong>Setor:</strong> ${sectorName}</div>
                              <div><strong>Emissão:</strong> ${nowFormatted}</div>
                              ${userName ? `<div><strong>Emitido por:</strong> ${userName}</div>` : ''}
                              <div><strong>Total de Aulas:</strong> ${filteredReportBookings.length}</div>
                            </div>
                          </div>

                          <table>
                            <thead>
                              <tr>
                                <th>Data</th>
                                <th>Turno/Horário</th>
                                <th>Laboratório</th>
                                <th>Tema / Disciplina</th>
                                <th>Professor</th>
                                <th>Setor</th>
                              </tr>
                            </thead>
                            <tbody>
                              ${rowsHtml}
                            </tbody>
                          </table>

                          <div class="footer">
                            <span>UNINOVE · Sistema de Gestão de Aulas e Laboratórios (LabSaúde)</span>
                            <span>Página gerada em ${nowFormatted}</span>
                          </div>

                          <script>
                            setTimeout(() => {
                              window.print();
                            }, 500);
                          </script>
                        </body>
                        </html>
                      `;

                      if (printWindow) {
                        printWindow.document.open();
                        printWindow.document.write(htmlContent);
                        printWindow.document.close();
                      } else {
                        showToast('error', 'Bloqueador de Pop-ups', 'A nova janela foi bloqueada pelo navegador. Verifique as configurações.');
                      }
                    }}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors shadow-2xs cursor-pointer"
                    title="Abre a janela de impressão apenas para visualização"
                  >
                    <Printer className="h-4 w-4 text-slate-600" />
                    <span>Visualizar (Abrir)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      console.log('Baixar PDF clicked', { reportPeriod, reportSector, count: filteredReportBookings.length });
                      setExportDropdownOpen(false);
                      if (onCustomExport) {
                        onCustomExport(reportPeriod, reportSector, 'baixar', filteredReportBookings);
                      } else {
                        showToast('success', 'Preparando PDF para download...');
                        console.log('Baixar PDF direct fallback: calling window.print() directly');
                        window.print();
                      }
                    }}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-lg bg-[#003B6D] text-xs font-bold text-white hover:bg-[#002e54] transition-colors shadow-xs cursor-pointer"
                    title="Abre a janela de impressão para salvar como PDF"
                  >
                    <Download className="h-4 w-4 text-white" />
                    <span>Baixar PDF</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}