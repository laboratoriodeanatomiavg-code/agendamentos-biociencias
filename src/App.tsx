import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  History,
  KeyRound,
  Layers,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Smartphone,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AuditLogModal } from './components/AuditLogModal';
import { BookingModal } from './components/BookingModal';
import { ByProfessorModal } from './components/ByProfessorModal';
import { CadastrosEstruturaView } from './components/CadastrosEstruturaView';
import { CalendarPopover } from './components/CalendarPopover';
import { ChangePinModal } from './components/ChangePinModal';
import { ClearDataModal } from './components/ClearDataModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { CronogramasModal } from './components/CronogramasModal';
import { DashboardView } from './components/DashboardView';
import { LoginScreen } from './components/LoginScreen';
import { MissingConfigScreen } from './components/MissingConfigScreen';
import { SplashScreen } from './components/SplashScreen';
import { OfflineBanner, PWAProvider, usePWA } from './components/PWAInstallButton';
import { PrintableReport } from './components/PrintableReport';
import { ScheduleGrid } from './components/ScheduleGrid';
import { SearchableSelect } from './components/SearchableSelect';
import { ToastProvider, useToast } from './components/ToastProvider';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { BookingConflictError, useLabData } from './hooks/useLabData';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { openCronogramaFile } from './lib/openCronograma';
import type { Booking, BookingStatus, CatalogItem, CatalogItemType, Cronograma, CronogramaLesson, Lab } from './types';
import { BOOKING_STATUS_OPTIONS, getColorTheme } from './utils/colorPalette';
import {
  addDaysISO,
  formatDateLongPT,
  formatDateShortPT,
  getTodayISO,
} from './utils/dateUtils';
import { exportBookingsToPDF, exportCategoryOccupancyPDF } from './utils/pdfExport';
import { extractLeadingTurmaFromTema, stripTurmaPrefixFromTema } from './utils/hybridScheduleParser';

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  coordenador: 'Colaborador',
  consulta: 'Usuário',
};

function LabSchedulerWorkspace() {
  const { sessionUser, canEdit, isAdmin, logout } = useAuth();
  const { showToast } = useToast();
  const pwa = usePWA();

  const {
    sectors,
    categories,
    labs,
    timeSlots,
    catalogItems,
    professors,
    disciplines,
    turmas,
    courses,
    cronogramas,
    cronogramaLessons,
    bookings,
    notifications,
    autoReallocate,
    loading,
    loadError,
    syncStatus,
    onlineUsers,
    refreshAll,
    findFreeLabsForSlot,
    saveBooking,
    updateBookingStatus,
    updateBookingPresence,
    deleteBooking,
    updateLabColor,
    saveLab,
    deleteLab,
    saveProfessor,
    deleteProfessor,
    saveDiscipline,
    deleteDiscipline,
    saveTurma,
    deleteTurma,
    saveCourse,
    deleteCourse,
    addCatalogItem,
    deleteCatalogItem,
    toggleAutoReallocate,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    saveTimeSlot,
    deleteTimeSlot,
  } = useLabData(sessionUser);

  // Sempre inicia na data local atual
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISO());
  const [workspaceView, setWorkspaceView] = useState<'dashboard' | 'grid' | 'cadastros'>('dashboard');
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [calendarOpen, setCalendarOpen] = useState(false);
  // Relógio digital no cabeçalho (HH:MM) atualizado a cada minuto
  const [currentTime, setCurrentTime] = useState<string>(() => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  });

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      setCurrentTime(`${hh}:${mm}`);
    };

    updateTime();
    const interval = setInterval(updateTime, 60000);
    return () => clearInterval(interval);
  }, []);

  // Filtros
  const [selectedSectorId, setSelectedSectorId] = useState<string>('all');
  const sectorButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const el = sectorButtonRefs.current[selectedSectorId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
    }
  }, [selectedSectorId]);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [notificationPopoverOpen, setNotificationPopoverOpen] = useState(false);

  const labById = useMemo(() => new Map(labs.map((l) => [l.id, l])), [labs]);
  const sectorById = useMemo(() => new Map(sectors.map((s) => [s.id, s])), [sectors]);



  // Menus & Modais
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [presencePopoverOpen, setPresencePopoverOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const notificationRef = useRef<HTMLDivElement>(null);
  const presenceRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const [headerHeight, setHeaderHeight] = useState(112);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.ceil(el.getBoundingClientRect().height);
      if (next > 0) setHeaderHeight(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [workspaceView, sessionUser]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(target)) {
        setActionsMenuOpen(false);
      }
      if (notificationRef.current && !notificationRef.current.contains(target)) {
        setNotificationPopoverOpen(false);
      }
      if (presenceRef.current && !presenceRef.current.contains(target)) {
        setPresencePopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);
  const [printReportMode, setPrintReportMode] = useState<'periodo' | 'setor' | 'professor' | 'dia' | 'categoria'>('periodo');
  const [customPrintBookings, setCustomPrintBookings] = useState<Booking[]>([]);

  const [bookingModalState, setBookingModalState] = useState<{
    open: boolean;
    booking: Booking | null;
    presetDate?: string;
    presetSlotId?: string;
    presetLabId?: string;
    presetSectorId?: string;
    isDuplicate?: boolean;
  }>({ open: false, booking: null });

  const [moveConflictPrompt, setMoveConflictPrompt] = useState<{
    booking: Booking;
    targetDate: string;
    targetSlotId: string;
    message: string;
    freeLabs: Lab[];
  } | null>(null);

  const [cronogramasState, setCronogramasState] = useState<{
    open: boolean;
    initialId: string | null;
    initialMode?: 'list' | 'selector' | 'hybrid' | 'fast' | 'ai';
  }>({ open: false, initialId: null, initialMode: 'list' });
  const [byProfessorOpen, setByProfessorOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [changePinOpen, setChangePinOpen] = useState(false);
  const [deleteNotificationId, setDeleteNotificationId] = useState<string | null>(null);

  const bookedDates = useMemo(() => {
    const set = new Set<string>();
    for (const b of bookings) {
      if (b.status !== 'cancelada') set.add(b.data);
    }
    return set;
  }, [bookings]);

  const cronogramaIds = useMemo(
    () => new Set(cronogramas.map((c) => c.id)),
    [cronogramas]
  );

  const visibleCategories = useMemo(() => {
    if (selectedSectorId === 'all') return categories;
    return categories.filter((c) => c.sector_id === selectedSectorId);
  }, [categories, selectedSectorId]);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const [highlightedBookingId, setHighlightedBookingId] = useState<string | null>(null);

  const openGridAtBooking = useCallback((booking: Booking) => {
    // 1. Muda workspaceView para 'grid' (Grade) e modo diário
    setWorkspaceView('grid');
    setViewMode('day');

    // 2. Define selectedDate para booking.data
    if (booking.data) {
      setSelectedDate(booking.data);
    }

    // 3. Define selectedSectorId para o setor da aula
    // (via booking.sector_id ou booking.categoria → category.sector_id ou lab_id)
    let targetSectorId: string | undefined = booking.sector_id;
    let targetCategoryId: string = 'all';

    if (booking.categoria) {
      const cat = categories.find((c) => c.id === booking.categoria);
      if (cat) {
        if (!targetSectorId) targetSectorId = cat.sector_id;
        targetCategoryId = cat.id;
      }
    }

    if ((!targetSectorId || targetCategoryId === 'all') && booking.lab_id) {
      const lab = labs.find((l) => l.id === booking.lab_id);
      if (lab) {
        const cat = categories.find((c) => c.id === lab.category_id);
        if (cat) {
          if (!targetSectorId) targetSectorId = cat.sector_id;
          if (targetCategoryId === 'all') targetCategoryId = cat.id;
        }
      }
    }

    // Valida e aplica o setor
    if (targetSectorId && sectors.some((s) => s.id === targetSectorId)) {
      setSelectedSectorId(targetSectorId);
    } else {
      setSelectedSectorId('all');
    }

    // Valida e aplica a categoria (se aplicável)
    if (targetCategoryId !== 'all' && categories.some((c) => c.id === targetCategoryId)) {
      setSelectedCategoryId(targetCategoryId);
    } else {
      setSelectedCategoryId('all');
    }

    // Destaque visual e scroll suave para a aula selecionada na grade
    if (booking.id) {
      setHighlightedBookingId(booking.id);
      setTimeout(() => {
        setHighlightedBookingId((prev) => (prev === booking.id ? null : prev));
      }, 4000);
    }

    // 4. Fecha qualquer modal aberto
    setBookingModalState({ open: false, booking: null });
    setByProfessorOpen(false);
    setCronogramasState({ open: false, initialId: null, initialMode: 'list' });
    setAuditOpen(false);
    setClearOpen(false);
    setChangePinOpen(false);
    setNotificationPopoverOpen(false);
    setActionsMenuOpen(false);
    setPresencePopoverOpen(false);
    setExportMenuOpen(false);
    setCalendarOpen(false);
  }, [categories, labs, sectors]);

  const handleQuickStatusChange = async (bookingId: string, nextStatus: BookingStatus) => {
    if (!canEdit) return;
    try {
      await updateBookingStatus(bookingId, nextStatus);
      showToast('success', 'Status atualizado');
    } catch (err) {
      showToast('error', 'Não foi possível alterar status', err instanceof Error ? err.message : '');
    }
  };

  const handleUpdatePresence = async (bookingId: string, statusPresenca: 'pendente' | 'presente' | 'falta') => {
    if (!canEdit) return;
    try {
      await updateBookingPresence(bookingId, statusPresenca);
      showToast('success', statusPresenca === 'presente' ? 'Presença confirmada' : statusPresenca === 'falta' ? 'Falta marcada' : 'Status de presença redefinido');
    } catch (err) {
      showToast('error', 'Não foi possível atualizar presença', err instanceof Error ? err.message : '');
    }
  };

  const handleMoveBooking = async (
    booking: Booking,
    targetDate: string,
    targetSlotId: string,
    targetLabId: string
  ) => {
    const targetLab = labs.find((l) => l.id === targetLabId);
    const targetSlot = timeSlots.find((t) => t.id === targetSlotId);
    if (!targetLab || !targetSlot) return;

    const cat = categoryById.get(targetLab.category_id);
    const sectorId = cat?.sector_id || booking.sector_id;

    try {
      await saveBooking(
        {
          data: targetDate,
          shift: targetSlot.shift,
          time_slot_id: targetSlot.id,
          categoria: targetLab.category_id,
          lab_id: targetLab.id,
          lab_nome: targetLab.nome,
          disciplina: booking.disciplina,
          professor: booking.professor,
          curso: booking.curso,
          turma: booking.turma,
          periodo: targetSlot.rotulo,
          aula: booking.aula,
          tema: booking.tema,
          qtd_alunos: booking.qtd_alunos,
          status: booking.status,
          observacoes: booking.observacoes,
          materiais: booking.materiais || [],
          cronograma_id: booking.cronograma_id,
          batch_id: booking.batch_id,
          sector_id: sectorId,
        },
        booking.id
      );
      showToast('success', 'Aula movida', `${targetLab.nome} · ${targetSlot.rotulo}`);
    } catch (err) {
      if (err instanceof BookingConflictError) {
        setMoveConflictPrompt({
          booking,
          targetDate,
          targetSlotId,
          message: err.message,
          freeLabs: err.freeLabs,
        });
        showToast('warning', 'Conflito ao mover aula', err.message);
      } else {
        showToast('error', 'Falha ao mover aula', err instanceof Error ? err.message : '');
      }
    }
  };

  const handleScheduleCronogramaLesson = (
    lesson: CronogramaLesson,
    crono: Cronograma
  ) => {
    let existing = lesson.booking_id ? bookings.find((b) => b.id === lesson.booking_id) : undefined;
    if (!existing) {
      existing = bookings.find(
        (b) =>
          b.status !== 'cancelada' &&
          b.cronograma_id === crono.id &&
          b.data === lesson.data &&
          (b.time_slot_id === lesson.slot_id || !lesson.slot_id)
      );
    }
    if (existing) {
      openGridAtBooking(existing);
      return;
    }

    setCronogramasState({ open: false, initialId: null });

    const fallbackLab =
      labs.find((l) => l.id === lesson.lab_id) ||
      labs.find((l) => categoryById.get(l.category_id)?.sector_id === crono.sector_id) ||
      labs[0];

    const extractedFromLesson = extractLeadingTurmaFromTema(lesson.tema || '');
    const cleanLessonTema = stripTurmaPrefixFromTema(lesson.tema || '') || lesson.tema || '';
    const synthetic: Booking = {
      id: '',
      data: lesson.data || selectedDate,
      shift: timeSlots.find((t) => t.id === lesson.slot_id)?.shift || 'manha',
      time_slot_id: lesson.slot_id || timeSlots[0]?.id || '',
      categoria: fallbackLab?.category_id || '',
      lab_id: fallbackLab?.id || '',
      lab_nome: fallbackLab?.nome || '',
      disciplina: lesson.disciplina || crono.disciplina,
      professor: lesson.professor || crono.professor,
      curso: crono.curso,
      turma: (lesson.turma || '').trim() || extractedFromLesson.turma || crono.turma,
      periodo: crono.periodo,
      aula: cleanLessonTema,
      tema: cleanLessonTema,
      qtd_alunos: 0,
      status: 'agendada',
      status_presenca: 'pendente',
      observacoes: lesson.observacoes,
      materiais: lesson.materiais || [],
      cronograma_id: crono.id,
      batch_id: null,
      sector_id: crono.sector_id,
    };

    if (lesson.data) setSelectedDate(lesson.data);
    setBookingModalState({
      open: true,
      booking: synthetic,
      isDuplicate: true, // abre em modo criação com campos preenchidos
    });
  };

  const handleQuickAddCatalog = async (
    tipo: CatalogItemType,
    sectorId: string | null,
    valor: string
  ): Promise<CatalogItem> => {
    const clean = valor.trim();
    const created = await addCatalogItem(tipo, sectorId, clean);
    const normalized = clean.toLocaleLowerCase('pt-BR');
    try {
      if (tipo === 'professor' && !professors.some((p) => p.name.trim().toLocaleLowerCase('pt-BR') === normalized)) {
        await saveProfessor({ name: clean, sector_ids: sectorId ? [sectorId] : [] });
      } else if (tipo === 'disciplina' && !disciplines.some((d) => d.name.trim().toLocaleLowerCase('pt-BR') === normalized)) {
        await saveDiscipline({ name: clean, sector_ids: sectorId ? [sectorId] : [] });
      } else if (tipo === 'turma' && !turmas.some((t) => t.name.trim().toLocaleLowerCase('pt-BR') === normalized)) {
        await saveTurma({ name: clean, sector_ids: sectorId ? [sectorId] : [] });
      } else if (tipo === 'curso' && !courses.some((c) => c.name.trim().toLocaleLowerCase('pt-BR') === normalized)) {
        await saveCourse({ name: clean });
      }
      console.log('[App] Cadastro rápido sincronizado na tabela estruturada:', {
        tipo,
        sectorId,
        valor: clean,
      });
    } catch (err) {
      // Mantém o cadastro rápido bem-sucedido caso a tabela estruturada já possua o item ou restrinja escrita
      console.warn('[App] Falha ao sincronizar cadastro rápido na tabela estruturada:', {
        tipo,
        sectorId,
        valor: clean,
        error: err instanceof Error ? err.message : err,
      });
    }
    return created;
  };

  const handleScheduleCronogramaLessonDirect = async (
    lesson: CronogramaLesson,
    crono: Cronograma
  ): Promise<void> => {
    if (!lesson.data) {
      throw new Error('Data não definida nesta aula.');
    }

    const targetSlot = timeSlots.find((t) => t.id === lesson.slot_id);
    if (!targetSlot) {
      throw new Error('Horário/turno não definido ou inválido nesta aula.');
    }

    const targetLab =
      labs.find((l) => l.id === lesson.lab_id) ||
      labs.find((l) => l.ativo && categoryById.get(l.category_id)?.sector_id === crono.sector_id) ||
      labs.find((l) => categoryById.get(l.category_id)?.sector_id === crono.sector_id) ||
      labs[0];

    if (!targetLab) {
      throw new Error('Nenhum laboratório disponível encontrado.');
    }

    const cat = categoryById.get(targetLab.category_id);
    const sectorId = cat?.sector_id || crono.sector_id;

    const extractedFromLesson = extractLeadingTurmaFromTema(lesson.tema || '');
    const cleanLessonTema = stripTurmaPrefixFromTema(lesson.tema || '') || lesson.tema || '';

    const saved = await saveBooking({
      data: lesson.data,
      shift: targetSlot.shift,
      time_slot_id: targetSlot.id,
      categoria: targetLab.category_id,
      lab_id: targetLab.id,
      lab_nome: targetLab.nome,
      disciplina: lesson.disciplina || crono.disciplina || '',
      professor: lesson.professor || crono.professor || '',
      curso: crono.curso || '',
      turma: (lesson.turma || '').trim() || extractedFromLesson.turma || crono.turma || '',
      periodo: targetSlot.rotulo,
      aula: cleanLessonTema,
      tema: cleanLessonTema,
      qtd_alunos: 0,
      status: 'agendada',
      status_presenca: 'pendente',
      observacoes: lesson.observacoes || '',
      materiais: lesson.materiais || [],
      cronograma_id: crono.id,
      batch_id: null,
      sector_id: sectorId,
    });

    if (supabase) {
      await supabase
        .from('cronograma_lessons')
        .update({
          booking_id: saved.id,
          updated_by: sessionUser.nome,
          updated_at: new Date().toISOString(),
        })
        .eq('id', lesson.id);
    }
  };

  const handleOpenSignedCronograma = async (cronoId: string, download = false) => {
    const crono = cronogramas.find((c) => c.id === cronoId);
    if (!crono) {
      showToast('error', 'Cronograma não encontrado', 'Este registro não foi encontrado.');
      return;
    }
    await openCronogramaFile(supabase, crono, download, (title, msg) =>
      showToast('error', title, msg)
    );
  };

  const handleExportPDF = (
    mode: 'periodo' | 'setor' | 'professor' | 'dia' | 'categoria' = 'periodo',
    action: 'download' | 'print' = 'download'
  ) => {
    setExportMenuOpen(false);
    setActionsMenuOpen(false);
    setPrintReportMode(mode);

    const scopeBookings =
      selectedSectorId === 'all'
        ? bookings
        : bookings.filter((b) => b.sector_id === selectedSectorId);

    setCustomPrintBookings(scopeBookings);

    if (action === 'download') {
      try {
        if (mode === 'categoria') {
          exportCategoryOccupancyPDF({
            periodFilter: 'semester',
            selectedDate,
            selectedSectorId,
            targetCategoryId: 'all',
            reportDetailLevel: 'summary',
            categories,
            sectors,
            labs,
            bookings: scopeBookings,
            timeSlots,
            userName: sessionUser?.nome,
          });
        } else {
          exportBookingsToPDF({
            mode,
            bookings: scopeBookings,
            sectors,
            timeSlots,
            selectedSectorId,
            selectedDate,
            userName: sessionUser?.nome,
          });
        }
        showToast(
          'success',
          'Relatório PDF salvo com sucesso!',
          'O arquivo .pdf foi baixado diretamente no seu dispositivo.'
        );
      } catch (err) {
        console.error('Erro ao gerar PDF:', err);
        showToast('error', 'Erro ao gerar PDF', 'Tentando abrir janela de impressão do navegador.');
        console.log('handleExportPDF catch: calling window.print() directly');
        window.print();
      }
    } else {
      showToast('info', 'Abrindo visualização para impressão...');
      console.log('handleExportPDF print: calling window.print() directly');
      window.print();
    }
  };

  const handleCustomExport = (
    period: 'hoje' | 'semana' | 'mes' | 'todos',
    sectorId: string,
    actionType: 'visualizar' | 'baixar',
    filteredBookings: Booking[]
  ) => {
    console.log('handleCustomExport called:', { period, sectorId, actionType, count: filteredBookings.length });
    setSelectedSectorId(sectorId);
    setPrintReportMode('setor');
    setCustomPrintBookings(filteredBookings);

    if (actionType === 'baixar') {
      try {
        exportBookingsToPDF({
          mode: sectorId !== 'all' ? 'setor' : 'periodo',
          bookings: filteredBookings,
          sectors,
          timeSlots,
          selectedSectorId: sectorId,
          selectedDate,
          userName: sessionUser?.nome,
        });
        showToast('success', 'Baixar PDF / Salvar', `Relatório gerado com sucesso para ${filteredBookings.length} aulas.`);
      } catch (err) {
        console.error('Erro ao gerar PDF:', err);
        showToast('error', 'Erro ao gerar PDF', 'Abrindo janela de impressão para salvar como PDF.');
        console.log('handleCustomExport baixar catch: calling window.print() directly');
        window.print();
      }
    } else {
      showToast('info', 'Modo Visualizar', `Exibindo relatório com ${filteredBookings.length} aulas.`);
      console.log('handleCustomExport visualizar: calling window.print() directly');
      window.print();
    }
  };

  const latestBooking = useMemo(() => {
    if (!bookings || bookings.length === 0) return null;
    let latest = bookings[0];
    let latestTime = latest.updated_at ? new Date(latest.updated_at).getTime() : 0;
    for (let i = 1; i < bookings.length; i++) {
      const b = bookings[i];
      const t = b.updated_at ? new Date(b.updated_at).getTime() : 0;
      if (t > latestTime) {
        latestTime = t;
        latest = b;
      }
    }
    return latestTime > 0 ? latest : null;
  }, [bookings]);

  if (!sessionUser) return null;

  return (
    <div className="min-h-screen bg-slate-200 flex flex-col w-full max-w-full overflow-x-hidden">
      {/* Cabeçalho principal fixo responsivo (Mobile, Chromebook e PC) com Azul Institucional UNINOVE */}
      <header
        ref={headerRef}
        className="no-print fixed top-0 left-0 right-0 z-30 border-b border-[#254B82] bg-[#1F4E79] text-white w-full max-w-full"
      >
        <OfflineBanner />
        {/* Linha 1: Identidade, Visão (Dashboard/Grade) e Ações Rápidas */}
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-6 py-1.5 sm:py-2.5 w-full min-w-0">
          {/* Esquerda: Identidade (com truncamento fluido para nunca forçar largura) */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 sm:flex-initial">
            <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg bg-white overflow-hidden p-0.5 shadow-2xs">
              <img
                src="/human-body-with-cells-blue-tones.jpg"
                alt="Laboratórios de Saúde"
                className="h-full w-full object-cover rounded-md"
              />
            </div>
            <div className="min-w-0 truncate">
              <h1 className="text-sm sm:text-base font-bold text-white leading-tight truncate">
                Laboratórios de Saúde · UNINOVE
              </h1>
              <div className="flex items-center gap-2">
                <p className="hidden sm:block text-[11px] text-white/80 truncate">
                  {sessionUser.nome} · {ROLE_LABELS[sessionUser.papel] || sessionUser.papel}
                </p>
                <button
                  type="button"
                  onClick={() => setChangePinOpen(true)}
                  title="Alterar meu PIN de acesso"
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-md bg-white/15 hover:bg-white/25 px-2 py-0.5 text-[11px] font-semibold text-white transition-colors cursor-pointer"
                >
                  <KeyRound className="h-3 w-3" />
                  <span>Alterar meu PIN</span>
                </button>
              </div>
            </div>
          </div>

          {/* Centro (Desktop): Alternância Dashboard / Grade / Cadastros (Admin) */}
          <div className="hidden md:inline-flex rounded-lg border border-white/20 bg-white/10 p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setWorkspaceView('dashboard')}
              className={`min-h-[32px] inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                workspaceView === 'dashboard'
                  ? 'bg-white text-[#003B6D] shadow-2xs'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Dashboard</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceView('grid')}
              className={`min-h-[32px] inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                workspaceView === 'grid'
                  ? 'bg-white text-[#003B6D] shadow-2xs'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Grade</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setWorkspaceView('cadastros')}
                className={`min-h-[32px] inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                  workspaceView === 'cadastros'
                    ? 'bg-white text-[#003B6D] shadow-2xs'
                    : 'text-white hover:bg-white/10'
                }`}
              >
                <FolderKanban className="h-3.5 w-3.5" />
                <span>Cadastros e Estrutura</span>
              </button>
            )}
          </div>

          {/* Direita: Ações, Status, Presença e Menu */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Alternância Dashboard / Grade / Cadastros no Mobile */}
            <div className="inline-flex md:hidden rounded-lg border border-white/20 bg-white/10 p-0.5">
              <button
                type="button"
                onClick={() => setWorkspaceView('dashboard')}
                title="Visão Dashboard"
                className={`flex h-6 w-6 items-center justify-center rounded transition-colors ${
                  workspaceView === 'dashboard'
                    ? 'bg-white text-[#003B6D] shadow-2xs'
                    : 'text-white hover:bg-white/10'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceView('grid')}
                title="Visão Grade"
                className={`flex h-6 w-6 items-center justify-center rounded transition-colors ${
                  workspaceView === 'grid'
                    ? 'bg-white text-[#003B6D] shadow-2xs'
                    : 'text-white hover:bg-white/10'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setWorkspaceView('cadastros')}
                  title="Cadastros e Estrutura"
                  className={`flex h-6 w-6 items-center justify-center rounded transition-colors ${
                    workspaceView === 'cadastros'
                      ? 'bg-white text-[#003B6D] shadow-2xs'
                      : 'text-white hover:bg-white/10'
                  }`}
                >
                  <FolderKanban className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Usuários Online e Status Realtime */}
            <div ref={presenceRef} className="relative">
              <button
                type="button"
                onClick={() => setPresencePopoverOpen((v) => !v)}
                title={`Supabase ${syncStatus === 'synced' ? 'Sincronizado' : 'Reconectando'} · ${Math.max(1, onlineUsers.length)} usuário(s)`}
                className="inline-flex h-7 sm:h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2 sm:px-2.5 text-xs font-semibold text-white hover:bg-white/20 tabular-nums whitespace-nowrap shrink-0 transition-colors"
              >
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    syncStatus === 'synced' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                  }`}
                />
                <Users className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-white/80 shrink-0" />
                <span>{Math.max(1, onlineUsers.length)}</span>
                <span className="hidden xl:inline">online</span>
              </button>

              {presencePopoverOpen && (
                <div className="absolute right-0 top-full z-40 mt-1.5 w-64 max-w-[calc(100vw-24px)] rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-lg">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div>
                      <p className="text-xs font-bold text-slate-900">Conectados agora</p>
                      <p className="text-[10px] text-emerald-700 font-medium flex items-center gap-1 mt-0.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block" />
                        Supabase em Tempo Real
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPresencePopoverOpen(false)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {onlineUsers.map((u) => (
                      <li key={u.userId} className="flex items-center justify-between">
                        <span className="font-medium text-slate-800 truncate">{u.nome}</span>
                        <span className="text-[11px] text-slate-500">
                          {ROLE_LABELS[u.papel] || u.papel}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>



            {/* Ícone de Sino (Notificações) */}
            <div ref={notificationRef} className="relative">
              <button
                type="button"
                onClick={() => setNotificationPopoverOpen((v) => !v)}
                title="Notificações"
                className="relative inline-flex h-7 sm:h-8 w-7 sm:w-8 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors shrink-0"
              >
                <Bell className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                {notifications.some((n) => !n.lida) && (
                  <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D9162A] opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#D9162A]"></span>
                  </span>
                )}
              </button>

              {notificationPopoverOpen && (
                <div className="absolute right-0 top-full z-50 mt-1.5 w-80 sm:w-96 max-w-[calc(100vw-24px)] rounded-xl border border-slate-200 bg-white p-3.5 text-slate-900 shadow-xl">
                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#003B6D]/10 text-[#003B6D]">
                        <Bell className="h-3.5 w-3.5" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900">Notificações</p>
                        <p className="text-[10px] text-slate-500">
                          {notifications.filter((n) => !n.lida).length} não lida(s)
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {notifications.length > 0 && (
                        <button
                          type="button"
                          onClick={() => void markAllNotificationsRead()}
                          className="text-[11px] font-semibold text-[#003B6D] hover:text-[#004c8c]"
                        >
                          Marcar todas lidas
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotificationPopoverOpen(false)}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 max-h-80 overflow-y-auto space-y-2 pr-1">
                    {notifications.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">
                        Nenhuma notificação por enquanto.
                      </div>
                    ) : (
                      notifications.map((n) => {
                        const matchedBooking = bookings.find(
                          (b) =>
                            (n.mensagem &&
                              ((b.tema && n.mensagem.includes(b.tema)) ||
                                (b.aula && n.mensagem.includes(b.aula)) ||
                                (b.professor && n.mensagem.includes(b.professor)))) ||
                            (n.titulo &&
                              ((b.tema && n.titulo.includes(b.tema)) ||
                                (b.aula && n.titulo.includes(b.aula))))
                        );
                        return (
                          <div
                            key={n.id}
                            onClick={() => {
                              if (matchedBooking) {
                                void markNotificationRead(n.id);
                                openGridAtBooking(matchedBooking);
                              }
                            }}
                            className={`rounded-lg border p-2.5 text-xs transition-colors ${
                              matchedBooking ? 'cursor-pointer hover:border-blue-300' : ''
                            } ${
                              n.lida
                                ? 'border-slate-100 bg-slate-50/50 text-slate-600'
                                : 'border-blue-100 bg-blue-50/40 text-slate-900 font-medium'
                            }`}
                            title={matchedBooking ? 'Ver aula na grade' : undefined}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  {!n.lida && <span className="h-2 w-2 rounded-full bg-[#D9162A] shrink-0" />}
                                  <p className="font-bold text-slate-900 truncate">{n.titulo}</p>
                                </div>
                              <p className="mt-1 text-slate-600 text-[11px] leading-relaxed">{n.mensagem}</p>
                              <p className="mt-1.5 text-[10px] text-slate-400">
                                {new Date(n.created_at).toLocaleString('pt-BR')}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {!n.lida && (
                                <button
                                  type="button"
                                  onClick={() => void markNotificationRead(n.id)}
                                  title="Marcar como lida"
                                  className="p-1 rounded text-slate-400 hover:text-[#003B6D] hover:bg-blue-50"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDeleteNotificationId(n.id)}
                                title="Excluir notificação"
                                className="p-1 rounded text-slate-400 hover:text-[#D9162A] hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  </div>
                </div>
              )}
            </div>

            {/* Menu de Ações */}
            <div ref={actionsMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setActionsMenuOpen((v) => !v)}
                className="h-7 sm:h-8 inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2 sm:px-2.5 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap shrink-0 transition-colors"
              >
                <Menu className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">Menu</span>
              </button>

              {actionsMenuOpen && (
                <div className="absolute right-0 top-full z-40 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg text-xs text-slate-800">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        setBookingModalState({
                          open: true,
                          booking: null,
                          presetDate: selectedDate,
                        });
                      }}
                      className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-[#003B6D] hover:bg-blue-50"
                    >
                      <Plus className="h-4 w-4 text-[#003B6D]" />
                      Cadastrar Nova Aula
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      setByProfessorOpen(true);
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
                  >
                    <GraduationCap className="h-4 w-4 text-slate-500" />
                    Visão por Professor
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      setCronogramasState({ open: true, initialId: null });
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-slate-500" />
                    Banco de Cronogramas
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        setWorkspaceView('cadastros');
                      }}
                      className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
                    >
                      <FolderKanban className="h-4 w-4 text-slate-600" />
                      <span>Cadastros e Estrutura</span>
                    </button>
                  )}

                  <div className="my-1 border-t border-slate-100" />

                  <div className="rounded-lg hover:bg-slate-100 transition-colors">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => handleExportPDF('periodo', 'download')}
                        className="flex flex-1 min-h-[40px] items-center gap-2.5 px-3 text-left font-semibold text-slate-800 hover:text-[#003B6D] transition-colors"
                        title="Salvar e baixar relatório em PDF diretamente"
                      >
                        <Download className="h-4 w-4 text-[#003B6D]" />
                        <span>Exportar Relatório (PDF)</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExportMenuOpen((v) => !v);
                        }}
                        aria-label="Opções de relatório"
                        className="p-2.5 text-slate-400 hover:text-slate-700 transition-colors"
                      >
                        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${exportMenuOpen ? 'rotate-180' : ''}`} />
                      </button>
                    </div>

                    {exportMenuOpen && (
                      <div className="ml-4 space-y-0.5 border-l-2 border-[#003B6D]/20 pl-2 pb-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() => handleExportPDF('periodo', 'download')}
                          className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-slate-700 hover:bg-blue-50 hover:text-[#003B6D] transition-colors"
                        >
                          <Download className="h-3 w-3 text-blue-600" />
                          Salvar PDF — Agenda Geral
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportPDF('dia', 'download')}
                          className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-slate-700 hover:bg-blue-50 hover:text-[#003B6D] transition-colors"
                        >
                          <Download className="h-3 w-3 text-blue-600" />
                          Salvar PDF — Aulas do Dia
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportPDF('setor', 'download')}
                          className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-slate-700 hover:bg-blue-50 hover:text-[#003B6D] transition-colors"
                        >
                          <Download className="h-3 w-3 text-blue-600" />
                          Salvar PDF — Por Setor
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportPDF('professor', 'download')}
                          className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-slate-700 hover:bg-blue-50 hover:text-[#003B6D] transition-colors"
                        >
                          <Download className="h-3 w-3 text-blue-600" />
                          Salvar PDF — Por Professor
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportPDF('categoria', 'download')}
                          className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-slate-700 hover:bg-blue-50 hover:text-[#003B6D] transition-colors"
                        >
                          <Layers className="h-3 w-3 text-blue-600" />
                          Salvar PDF — Ocupação por Categoria
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportPDF('periodo', 'print')}
                          className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-slate-500 hover:bg-slate-200 hover:text-slate-800 pt-1 border-t border-slate-100 transition-colors"
                        >
                          <Printer className="h-3 w-3" />
                          Imprimir no Navegador
                        </button>
                      </div>
                    )}
                  </div>

                  {isAdmin && (
                    <>
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          setAuditOpen(true);
                        }}
                        className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
                      >
                        <History className="h-4 w-4 text-slate-500" />
                        <span>Auditoria (Admin)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          setClearOpen(true);
                        }}
                        className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-[#D9162A] hover:bg-rose-50 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>Limpar Dados (Admin)</span>
                      </button>
                    </>
                  )}

                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={async () => {
                      setActionsMenuOpen(false);
                      showToast('info', 'Atualizando app...', 'Limpando cache do navegador e recarregando a versão mais recente.');
                      try {
                        if ('serviceWorker' in navigator) {
                          const registrations = await navigator.serviceWorker.getRegistrations();
                          for (const reg of registrations) {
                            await reg.unregister();
                          }
                        }
                        if ('caches' in window) {
                          const keys = await caches.keys();
                          for (const key of keys) {
                            await caches.delete(key);
                          }
                        }
                      } catch (err) {
                        console.warn('[PWA] Erro ao limpar caches:', err);
                      }
                      window.location.reload();
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-[#003B6D] hover:bg-blue-50 transition-colors cursor-pointer"
                    title="Limpa caches persistentes do Service Worker e recarrega a versão mais recente do aplicativo"
                  >
                    <RefreshCw className="h-4 w-4 text-[#003B6D]" />
                    <span>Recarregar e Atualizar App</span>
                  </button>
                  {pwa && !pwa.isInstalled && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          pwa.openInstallGuide();
                        }}
                        className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-[#003B6D] bg-blue-50/70 hover:bg-blue-100/80 transition-colors"
                      >
                        <Smartphone className="h-4 w-4 text-[#003B6D]" />
                        <span>Instalar App no Celular</span>
                      </button>
                      <div className="my-1 border-t border-slate-100" />
                    </>
                  )}
                  <div className="rounded-lg bg-slate-50 p-2.5 mb-1 border border-slate-100">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Usuário conectado</p>
                    <p className="font-bold text-slate-900 truncate">{sessionUser.nome}</p>
                    <p className="text-[11px] text-slate-500 capitalize">{ROLE_LABELS[sessionUser.papel] || sessionUser.papel}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      setChangePinOpen(true);
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <KeyRound className="h-4 w-4 text-[#003B6D]" />
                    <span>Alterar meu PIN</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setActionsMenuOpen(false);
                      await logout();
                      showToast('info', 'Sessão encerrada');
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <LogOut className="h-4 w-4 text-slate-500" />
                    <span>Trocar usuário / Sair</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Linha 2: Navegador de Data e Modo Dia/Semana */}
        <div className="border-t border-white/15 bg-[#002f56]/60 px-2.5 sm:px-6 py-1 sm:py-1.5 w-full">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-1.5 sm:gap-2 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <div className="relative flex items-center rounded-lg border border-white/20 bg-white/10 p-0.5 shadow-2xs min-w-0">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDate((d) => addDaysISO(d, viewMode === 'week' ? -7 : -1))
                  }
                  aria-label="Dia ou semana anterior"
                  className="flex h-6 w-6 sm:h-8 sm:w-8 items-center justify-center rounded text-white hover:bg-white/20 transition-colors shrink-0"
                >
                  <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setCalendarOpen((v) => !v)}
                  className="flex h-6 sm:h-8 items-center gap-1 sm:gap-1.5 rounded px-1.5 sm:px-2.5 text-[11px] sm:text-sm font-bold text-white hover:bg-white/25 whitespace-nowrap tabular-nums transition-colors min-w-0"
                >
                  <Calendar className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-white/85 shrink-0" />
                  <span className="hidden sm:inline">{formatDateLongPT(selectedDate)}</span>
                  <span className="sm:hidden">{formatDateShortPT(selectedDate)}</span>
                  <ChevronDown className="h-3 w-3 text-white/70 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setSelectedDate((d) => addDaysISO(d, viewMode === 'week' ? 7 : 1))
                  }
                  aria-label="Próximo dia ou semana"
                  className="flex h-6 w-6 sm:h-8 sm:w-8 items-center justify-center rounded text-white hover:bg-white/20 transition-colors shrink-0"
                >
                  <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedDate(getTodayISO())}
                  className="ml-0.5 hidden sm:inline-flex h-7 sm:h-8 items-center rounded px-2 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap transition-colors"
                >
                  Hoje
                </button>

                <CalendarPopover
                  open={calendarOpen}
                  selectedDate={selectedDate}
                  bookedDates={bookedDates}
                  onSelectDate={(iso) => setSelectedDate(iso)}
                  onClose={() => setCalendarOpen(false)}
                />
              </div>

              {/* Relógio Digital */}
              <div
                className="inline-flex h-6 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-lg border border-white/20 bg-white/10 px-1.5 sm:px-2.5 text-[11px] sm:text-xs font-semibold text-white/90 shadow-2xs tabular-nums select-none shrink-0"
                title="Hora atual (atualizada a cada minuto)"
              >
                <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-white/75" />
                <span>{currentTime}</span>
              </div>
            </div>

            {workspaceView === 'grid' && (
              <div className="inline-flex rounded-lg border border-white/20 bg-white/10 p-0.5 shadow-2xs shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('day')}
                  className={`h-6 sm:h-8 rounded px-2 sm:px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
                    viewMode === 'day'
                      ? 'bg-white text-[#003B6D]'
                      : 'text-white hover:bg-white/20'
                  }`}
                >
                  Dia
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('week')}
                  className={`h-6 sm:h-8 rounded px-2 sm:px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
                    viewMode === 'week'
                      ? 'bg-white text-[#003B6D]'
                      : 'text-white hover:bg-white/20'
                  }`}
                >
                  Semana
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Linha 3: Filtros da Grade */}
        {workspaceView === 'grid' && (
          <div className="border-t border-white/15 bg-[#002f56]/80 px-2.5 sm:px-6 py-1.5 sm:py-2 w-full max-w-full overflow-hidden">
            <div className="mx-auto flex max-w-[1600px] flex-col lg:flex-row lg:items-center lg:justify-between gap-2 sm:gap-2.5 min-w-0">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 w-full min-w-0">
                <button
                  ref={(el) => (sectorButtonRefs.current['all'] = el)}
                  type="button"
                  onClick={() => {
                    setSelectedSectorId('all');
                    setSelectedCategoryId('all');
                  }}
                  className={`h-7 sm:h-8 rounded-lg border px-2 sm:px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-colors scroll-mx-3 ${
                    selectedSectorId === 'all'
                      ? 'border-white bg-white text-[#003B6D] animate-pulse shadow-md'
                      : 'border-white/20 bg-transparent text-white hover:bg-white/10'
                  }`}
                >
                  Todos os setores
                </button>

                {sectors.map((sector) => {
                  const active = selectedSectorId === sector.id;
                  const theme = getColorTheme(sector.cor, undefined, sector.id);
                  const textClass = getSectorTextTheme(sector.cor || sector.id);
                  return (
                    <button
                      ref={(el) => (sectorButtonRefs.current[sector.id] = el)}
                      key={sector.id}
                      type="button"
                      onClick={() => {
                        setSelectedSectorId(sector.id);
                        setSelectedCategoryId('all');
                      }}
                      className={`h-7 sm:h-8 inline-flex items-center gap-1.5 rounded-lg border px-2 sm:px-2.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-colors scroll-mx-3 ${
                        active
                          ? `border-white bg-white ${textClass} animate-pulse shadow-md`
                          : 'border-white/20 bg-transparent text-white hover:bg-white/10'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full shrink-0 ${theme.dot}`} />
                      <span>{sector.nome}</span>
                    </button>
                  );
                })}

                {visibleCategories.length > 1 && (
                  <div className="w-48 shrink-0">
                    <SearchableSelect
                      variant="dark"
                      size="sm"
                      ariaLabel="Filtrar por categoria"
                      value={selectedCategoryId}
                      onChange={setSelectedCategoryId}
                      options={[
                        { value: 'all', label: 'Todas as áreas' },
                        ...visibleCategories.map((c) => ({ value: c.id, label: c.nome })),
                      ]}
                      placeholder="Todas as áreas"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 w-full lg:w-auto min-w-0">
                <div className="w-44 shrink-0">
                  <SearchableSelect
                    variant="dark"
                    size="sm"
                    ariaLabel="Filtrar por status"
                    value={statusFilter}
                    onChange={setStatusFilter}
                    options={[
                      { value: 'all', label: 'Todos os status' },
                      ...BOOKING_STATUS_OPTIONS.map((st) => ({ value: st.id, label: st.label })),
                    ]}
                    placeholder="Todos os status"
                  />
                </div>


              </div>
            </div>
          </div>
        )}
      </header>

      {/* Visualização de Relatório Dedicada para Impressão e Exportação em PDF */}
      <PrintableReport
        mode={printReportMode}
        bookings={
          customPrintBookings.length > 0
            ? customPrintBookings
            : selectedSectorId === 'all'
            ? bookings
            : bookings.filter((b) => b.sector_id === selectedSectorId)
        }
        sectors={sectors}
        timeSlots={timeSlots}
        labs={labs}
        categories={categories}
        selectedSectorId={selectedSectorId}
        selectedDate={selectedDate}
        userName={sessionUser?.nome}
      />

      {/* Área principal com compensação dinâmica para o cabeçalho fixo */}
      <div className="no-print flex-1 flex flex-col w-full" style={{ paddingTop: `${headerHeight}px` }}>
      <main className="no-print mx-auto w-full max-w-[1600px] flex-1 px-2 py-2 sm:px-6 sm:py-6 space-y-2 sm:space-y-3">
        {latestBooking && latestBooking.updated_by && latestBooking.updated_at && (
          <div className="no-print px-1 sm:px-0 text-[11px] sm:text-xs text-slate-500 font-medium truncate">
            Última alteração na agenda: {latestBooking.updated_by} · {formatFullDateTime(latestBooking.updated_at)}
          </div>
        )}
        {loadError ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
            <p className="font-bold">Erro ao carregar dados do Supabase</p>
            <p className="mt-1 text-xs">{loadError}</p>
            <button
              type="button"
              onClick={() => void refreshAll(false)}
              className="mt-3 inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-rose-700 px-4 text-xs font-semibold text-white"
            >
              <RefreshCw className="h-4 w-4" />
              Recarregar do Supabase
            </button>
          </div>
        ) : loading ? (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
            <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
            <div className="grid grid-cols-4 gap-3">
              <div className="h-32 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-32 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-32 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-32 animate-pulse rounded-lg bg-slate-100" />
            </div>
          </div>
        ) : workspaceView === 'dashboard' ? (
          <DashboardView
            selectedDate={selectedDate}
            onSelectDate={(iso) => setSelectedDate(iso)}
            sectors={sectors}
            categories={categories}
            labs={labs}
            timeSlots={timeSlots}
            bookings={bookings}
            cronogramas={cronogramas}
            canEdit={canEdit}
            isAdmin={isAdmin}
            onOpenCadastros={() => setWorkspaceView('cadastros')}
            onEditBooking={openGridAtBooking}
            onOpenGridAtBooking={openGridAtBooking}
            onCreateBooking={(date, slotId, labId) =>
              setBookingModalState({
                open: true,
                booking: null,
                presetDate: date || selectedDate,
                presetSlotId: slotId,
                presetLabId: labId,
                presetSectorId: selectedSectorId,
              })
            }
            onQuickStatusChange={(id, status) => void handleQuickStatusChange(id, status)}
            onUpdatePresence={(id, presenca) => void handleUpdatePresence(id, presenca)}
            onOpenGrid={(sectorId, targetDate) => {
              if (targetDate) {
                setSelectedDate(targetDate);
              }
              if (sectorId) {
                setSelectedSectorId(sectorId);
                setSelectedCategoryId('all');
              }
              setViewMode('day');
              setWorkspaceView('grid');
            }}
            onOpenExport={() => handleExportPDF('periodo')}
            onCustomExport={handleCustomExport}
            onOpenCronogramas={(initialId?: string) => setCronogramasState({ open: true, initialId: initialId || null })}
            onOpenByProfessor={() => setByProfessorOpen(true)}
            userName={sessionUser?.nome}
          />
        ) : workspaceView === 'cadastros' && isAdmin ? (
          <CadastrosEstruturaView
            sectors={sectors}
            categories={categories}
            labs={labs}
            professors={professors}
            disciplines={disciplines}
            turmas={turmas}
            courses={courses}
            catalogItems={catalogItems}
            actorName={sessionUser.nome}
            isAdmin={isAdmin}
            onRefreshAll={() => refreshAll(true)}
            onSaveLab={saveLab}
            onDeleteLab={deleteLab}
            onSaveProfessor={saveProfessor}
            onDeleteProfessor={deleteProfessor}
            onSaveDiscipline={saveDiscipline}
            onDeleteDiscipline={deleteDiscipline}
            onSaveTurma={saveTurma}
            onDeleteTurma={deleteTurma}
            onSaveCourse={saveCourse}
            onDeleteCourse={deleteCourse}
            onAddCatalogItem={addCatalogItem}
            onDeleteCatalogItem={deleteCatalogItem}
          />
        ) : (
          <ScheduleGrid
            viewMode={viewMode}
            selectedDate={selectedDate}
            canEdit={canEdit}
            sectors={sectors}
            categories={categories}
            labs={labs}
            timeSlots={timeSlots}
            bookings={bookings}
            cronogramaIds={cronogramaIds}
            selectedSectorId={selectedSectorId}
            selectedCategoryId={selectedCategoryId}
            statusFilter={statusFilter}
            highlightedBookingId={highlightedBookingId}

            isLoading={loading}
            onCellCreate={(dateISO, slotId, labId) =>
              setBookingModalState({
                open: true,
                booking: null,
                presetDate: dateISO,
                presetSlotId: slotId,
                presetLabId: labId,
                presetSectorId: selectedSectorId,
              })
            }
            onEditBooking={(b) => setBookingModalState({ open: true, booking: b })}
            onDuplicateBooking={(b) =>
              setBookingModalState({ open: true, booking: b, isDuplicate: true })
            }
            onQuickStatusChange={(id, status) => void handleQuickStatusChange(id, status)}
            onUpdatePresence={(id, presenca) => void handleUpdatePresence(id, presenca)}
            onMoveBooking={(b, d, s, l) => void handleMoveBooking(b, d, s, l)}
            onOpenCronograma={(cronoId, download) => void handleOpenSignedCronograma(cronoId, download)}
            onUpdateLabColor={async (labId, colorId) => {
              try {
                await updateLabColor(labId, colorId);
                showToast('success', 'Cor do laboratório atualizada');
              } catch (err) {
                showToast(
                  'error',
                  'Falha ao salvar cor',
                  err instanceof Error ? err.message : ''
                );
              }
            }}
          />
        )}
      </main>
      </div>

      {/* Modal de Agendamento */}
      <BookingModal
        open={bookingModalState.open}
        canEdit={canEdit}
        initialBooking={bookingModalState.booking}
        presetDate={bookingModalState.presetDate}
        presetSlotId={bookingModalState.presetSlotId}
        presetLabId={bookingModalState.presetLabId}
        presetSectorId={bookingModalState.presetSectorId}
        isDuplicateMode={bookingModalState.isDuplicate}
        sectors={sectors}
        categories={categories}
        labs={labs}
        timeSlots={timeSlots}
        catalogItems={catalogItems}
        professors={professors}
        disciplines={disciplines}
        turmas={turmas}
        courses={courses}
        cronogramas={cronogramas}
        autoReallocate={autoReallocate}
        findFreeLabsForSlot={findFreeLabsForSlot}
        onSave={saveBooking}
        onDelete={deleteBooking}
        onQuickAddCatalog={handleQuickAddCatalog}
        onDeleteProfessor={deleteProfessor}
        onDeleteDiscipline={deleteDiscipline}
        onDeleteTurma={deleteTurma}
        onDeleteCourse={deleteCourse}
        onDeleteCatalogItem={deleteCatalogItem}
        onRefreshAll={() => refreshAll(true)}
        onClose={() => setBookingModalState({ open: false, booking: null })}
      />

      {/* Modal de Conflito ao Arrastar/Mover */}
      {moveConflictPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-amber-300 bg-white p-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <h3 className="text-base font-bold text-slate-900">Conflito ao mover aula</h3>
                <p className="mt-1 text-sm text-slate-700">{moveConflictPrompt.message}</p>
              </div>
            </div>

            {moveConflictPrompt.freeLabs.length > 0 ? (
              <div className="mt-4 space-y-2">
                <p className="text-xs font-semibold text-slate-600">
                  Mover para outro laboratório livre do mesmo setor:
                </p>
                <div className="flex flex-wrap gap-2">
                  {moveConflictPrompt.freeLabs.map((freeLab) => (
                    <button
                      key={freeLab.id}
                      type="button"
                      onClick={async () => {
                        const ctx = moveConflictPrompt;
                        setMoveConflictPrompt(null);
                        await handleMoveBooking(
                          ctx.booking,
                          ctx.targetDate,
                          ctx.targetSlotId,
                          freeLab.id
                        );
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                    >
                      {freeLab.nome}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-4 text-xs text-slate-600">
                Não há laboratórios livres equivalentes neste mesmo horário.
              </p>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setMoveConflictPrompt(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Demais Modais */}
      <CronogramasModal
        open={cronogramasState.open}
        canEdit={canEdit}
        isAdmin={isAdmin}
        actorName={sessionUser.nome}
        initialCronogramaId={cronogramasState.initialId}
        initialMode={cronogramasState.initialMode}
        sectors={sectors}
        categories={categories}
        labs={labs}
        timeSlots={timeSlots}
        cronogramas={cronogramas}
        lessons={cronogramaLessons}
        bookings={bookings}
        onRefreshAll={() => refreshAll(true)}
        onScheduleLesson={handleScheduleCronogramaLesson}
        onScheduleLessonDirect={handleScheduleCronogramaLessonDirect}
        onOpenGridAtBooking={openGridAtBooking}
        onClose={() => setCronogramasState({ open: false, initialId: null, initialMode: 'list' })}
      />

      <ByProfessorModal
        open={byProfessorOpen}
        bookings={bookings}
        sectors={sectors}
        timeSlots={timeSlots}
        onSelectBooking={openGridAtBooking}
        onClose={() => setByProfessorOpen(false)}
        onExportPDF={() => handleExportPDF('professor')}
      />

      <ChangePinModal
        open={changePinOpen}
        onClose={() => setChangePinOpen(false)}
        userName={sessionUser.nome}
        userRole={ROLE_LABELS[sessionUser.papel] || sessionUser.papel}
      />

      {isAdmin && (
        <>
          <AuditLogModal open={auditOpen} isAdmin={isAdmin} onClose={() => setAuditOpen(false)} />
          <ClearDataModal
            open={clearOpen}
            sectors={sectors}
            onRefreshAll={() => refreshAll(true)}
            onClose={() => setClearOpen(false)}
          />
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteNotificationId)}
        title="Excluir notificação?"
        description="Tem certeza que deseja excluir esta notificação? Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        danger
        onConfirm={async () => {
          if (deleteNotificationId) {
            await deleteNotification(deleteNotificationId);
          }
        }}
        onClose={() => setDeleteNotificationId(null)}
      />

    </div>
  );
}

function AppGate() {
  const { loading, sessionUser, markPinResetComplete, logout } = useAuth();
  const [showSplash, setShowSplash] = useState(true);

  if (!isSupabaseConfigured) {
    return <MissingConfigScreen />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md space-y-3 rounded-xl border border-slate-200 bg-white p-6">
          <div className="h-5 w-48 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-11 w-full animate-pulse rounded-lg bg-slate-100" />
          <div className="h-11 w-full animate-pulse rounded-lg bg-slate-200" />
        </div>
      </div>
    );
  }

  if (!sessionUser) {
    if (showSplash) {
      return <SplashScreen onEnter={() => setShowSplash(false)} />;
    }
    return <LoginScreen />;
  }

  // Se o login retornar sucesso mas o utilizador tiver pin_reset_pendente = true,
  // o frontend mostra o modal ChangePinModal em vez de redirecionar para o Dashboard.
  if (sessionUser.pin_reset_pendente) {
    return (
      <div className="relative min-h-screen flex flex-col justify-between overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center blur-sm scale-105"
          style={{ backgroundImage: `url('/human-body-with-cells-blue-tones.jpg')` }}
        />
        <div className="absolute inset-0 bg-black/60" />

        <div className="relative z-10 h-1.5 w-full grid grid-cols-4">
          <div className="bg-amber-500" />
          <div className="bg-blue-600" />
          <div className="bg-rose-500" />
          <div className="bg-emerald-600" />
        </div>

        <main className="relative z-10 flex-1 flex items-center justify-center p-4">
          <ChangePinModal
            open={true}
            isForced={true}
            userName={sessionUser.nome}
            userRole={ROLE_LABELS[sessionUser.papel] || sessionUser.papel}
            onClose={() => {}}
            onSuccess={() => {
              markPinResetComplete();
            }}
            onCancelLogout={async () => {
              await logout();
            }}
          />
        </main>

        <footer className="relative z-10 py-4 text-center text-xs text-white/90 drop-shadow">
          Laboratórios de Saúde · UNINOVE · Segurança de Acesso
        </footer>
      </div>
    );
  }

  return <LabSchedulerWorkspace />;
}

function formatFullDateTime(isoString?: string | null): string {
  if (!isoString) return '—';
  try {
    const dt = new Date(isoString);
    if (isNaN(dt.getTime())) return '—';
    const dateStr = dt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
    const timeStr = dt.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
    return `${dateStr} às ${timeStr}`;
  } catch {
    return '—';
  }
}

function getSectorTextTheme(sectorIdOrColor?: string): string {
  const norm = (sectorIdOrColor || '').toLowerCase().trim();
  if (norm.includes('anat') || norm.includes('orange')) return 'text-orange-600';
  if (norm.includes('bioc') || norm.includes('teal') || norm.includes('cyan')) return 'text-teal-600';
  if (norm.includes('odon') || norm.includes('fuch') || norm.includes('pink') || norm.includes('purple')) return 'text-fuchsia-700';
  if (norm.includes('edfis') || norm.includes('lime') || norm.includes('green')) return 'text-lime-700';
  return 'text-orange-600';
}

export default function App() {
  return (
    <ToastProvider>
      <PWAProvider>
        <AuthProvider>
          <AppGate />
        </AuthProvider>
      </PWAProvider>
    </ToastProvider>
  );
}
