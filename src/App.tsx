import { useMemo, useState } from 'react';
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
  Download,
  FileSpreadsheet,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  History,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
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
import { CadastrosModal } from './components/CadastrosModal';
import { CalendarPopover } from './components/CalendarPopover';
import { ClearDataModal } from './components/ClearDataModal';
import { CronogramasModal } from './components/CronogramasModal';
import { DashboardView } from './components/DashboardView';
import { ImportScheduleModal } from './components/ImportScheduleModal';
import { LoginScreen } from './components/LoginScreen';
import { MissingConfigScreen } from './components/MissingConfigScreen';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import { ScheduleGrid } from './components/ScheduleGrid';
import { ToastProvider, useToast } from './components/ToastProvider';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { BookingConflictError, useLabData } from './hooks/useLabData';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { openCronogramaFile } from './lib/openCronograma';
import type { Booking, BookingStatus, Cronograma, CronogramaLesson, Lab } from './types';
import { BOOKING_STATUS_OPTIONS, getColorTheme } from './utils/colorPalette';
import {
  addDaysISO,
  formatDateLongPT,
  formatDateShortPT,
  getTodayISO,
} from './utils/dateUtils';
import { exportBookingsToExcel } from './utils/exportUtils';

const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin',
  coordenador: 'Coordenador',
  consulta: 'Consulta',
};

function LabSchedulerWorkspace() {
  const { sessionUser, canEdit, isAdmin, logout } = useAuth();
  const { showToast } = useToast();

  const {
    sectors,
    categories,
    labs,
    timeSlots,
    catalogItems,
    professors,
    disciplines,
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
    addCatalogItem,
    deleteCatalogItem,
    toggleAutoReallocate,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
  } = useLabData(sessionUser);

  // Sempre inicia na data local atual
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISO());
  const [workspaceView, setWorkspaceView] = useState<'dashboard' | 'grid' | 'cadastros'>('dashboard');
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [calendarOpen, setCalendarOpen] = useState(false);

  // Filtros
  const [selectedSectorId, setSelectedSectorId] = useState<string>('all');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [notificationPopoverOpen, setNotificationPopoverOpen] = useState(false);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);

  // Menus & Modais
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [presencePopoverOpen, setPresencePopoverOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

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

  const [cadastrosOpen, setCadastrosOpen] = useState(false);
  const [cronogramasState, setCronogramasState] = useState<{
    open: boolean;
    initialId: string | null;
  }>({ open: false, initialId: null });
  const [importOpen, setImportOpen] = useState(false);
  const [byProfessorOpen, setByProfessorOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);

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
          periodo_academico: booking.periodo_academico,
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
    setCronogramasState({ open: false, initialId: null });
    if (lesson.booking_id) {
      const existing = bookings.find((b) => b.id === lesson.booking_id);
      if (existing) {
        setSelectedDate(existing.data);
        setBookingModalState({ open: true, booking: existing });
        return;
      }
    }

    const fallbackLab =
      labs.find((l) => l.id === lesson.lab_id) ||
      labs.find((l) => categoryById.get(l.category_id)?.sector_id === crono.sector_id) ||
      labs[0];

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
      turma: lesson.turma || crono.turma,
      periodo: crono.periodo,
      periodo_academico: crono.periodo_academico,
      aula: lesson.tema,
      tema: lesson.tema,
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

  const handleOpenSignedCronograma = async (cronoId: string, download = false) => {
    const crono = cronogramas.find((c) => c.id === cronoId);
    if (!crono) {
      showToast('error', 'Cronograma não encontrado', 'Este registro não foi encontrado.');
      return;
    }
    await openCronogramaFile(supabase, crono, download);
  };

  const handleExport = (mode: 'periodo' | 'setor' | 'professor') => {
    setExportMenuOpen(false);
    const scopeBookings =
      selectedSectorId === 'all'
        ? bookings
        : bookings.filter((b) => b.sector_id === selectedSectorId);
    exportBookingsToExcel({
      mode,
      bookings: scopeBookings,
      sectors,
      timeSlots,
      fileNameSuffix: selectedDate,
    });
    showToast('success', 'Planilha Excel gerada');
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
    <div className="min-h-screen bg-slate-50 flex flex-col w-full max-w-full overflow-x-hidden">
      <OfflineBanner />

      {/* Faixa institucional dos 4 setores (Roxo=Anatomia, Grafite=Biociências, Fúcsia=Odonto, Pedra=Ed.Física) */}
      <div className="no-print h-1 w-full grid grid-cols-4">
        <div className="bg-purple-600" title="Anatomia Humana" />
        <div className="bg-slate-700" title="Biociências" />
        <div className="bg-fuchsia-600" title="Odontologia" />
        <div className="bg-stone-600" title="Educação Física" />
      </div>

      {/* Cabeçalho principal responsivo (Mobile e PC) */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white w-full max-w-full">
        {/* Linha 1: Identidade, Visão (Dashboard/Grade) e Ações Rápidas */}
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2 px-3.5 sm:px-6 py-2 w-full min-w-0">
          {/* Esquerda: Identidade (com truncamento fluido para nunca forçar largura) */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 sm:flex-initial">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white shadow-2xs">
              <FlaskConical className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </div>
            <div className="min-w-0 truncate">
              <h1 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight truncate">
                Laboratórios de Saúde
              </h1>
              <p className="hidden sm:block text-[11px] text-slate-500 truncate">
                {sessionUser.nome} · {ROLE_LABELS[sessionUser.papel] || sessionUser.papel}
              </p>
            </div>
          </div>

          {/* Centro (Desktop): Alternância Dashboard / Grade / Cadastros (Admin) */}
          <div className="hidden md:inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setWorkspaceView('dashboard')}
              className={`min-h-[32px] inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                workspaceView === 'dashboard'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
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
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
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
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FolderKanban className="h-3.5 w-3.5" />
                <span>Cadastros e Estrutura</span>
              </button>
            )}
          </div>

          {/* Direita: Ações, Status, Presença e Menu */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Alternância Dashboard / Grade / Cadastros no Mobile */}
            <div className="inline-flex md:hidden rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setWorkspaceView('dashboard')}
                title="Visão Dashboard"
                className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
                  workspaceView === 'dashboard'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceView('grid')}
                title="Visão Grade"
                className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
                  workspaceView === 'grid'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setWorkspaceView('cadastros')}
                  title="Cadastros e Estrutura"
                  className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
                    workspaceView === 'cadastros'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FolderKanban className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Usuários Online e Status Realtime (Unificado e ultracompacto) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setPresencePopoverOpen((v) => !v)}
                title={`Supabase ${syncStatus === 'synced' ? 'Sincronizado em tempo real' : 'Reconectando'} · ${Math.max(1, onlineUsers.length)} usuário(s) conectado(s)`}
                className="inline-flex h-7 sm:h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 sm:px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 tabular-nums whitespace-nowrap shrink-0 transition-colors"
              >
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    syncStatus === 'synced' ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
                  }`}
                />
                <Users className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-slate-500 shrink-0" />
                <span>{Math.max(1, onlineUsers.length)}</span>
                <span className="hidden xl:inline">online</span>
              </button>

              {presencePopoverOpen && (
                <div className="absolute right-0 top-full z-40 mt-1.5 w-64 max-w-[calc(100vw-24px)] rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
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

            {/* Ícone de Sino (Notificações Internas) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotificationPopoverOpen((v) => !v)}
                title="Notificações"
                className="relative inline-flex h-7 sm:h-8 w-7 sm:w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
              >
                <Bell className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                {notifications.some((n) => !n.lida) && (
                  <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500"></span>
                  </span>
                )}
              </button>

              {notificationPopoverOpen && (
                <div className="absolute right-0 top-full z-50 mt-1.5 w-80 sm:w-96 max-w-[calc(100vw-24px)] rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl">
                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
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
                          className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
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
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-lg border p-2.5 text-xs transition-colors ${
                            n.lida
                              ? 'border-slate-100 bg-slate-50/50 text-slate-600'
                              : 'border-indigo-100 bg-indigo-50/30 text-slate-900 font-medium'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                {!n.lida && <span className="h-2 w-2 rounded-full bg-indigo-600 shrink-0" />}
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
                                  className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void deleteNotification(n.id)}
                                title="Excluir notificação"
                                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setSqlModalOpen(true)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 hover:text-slate-950"
                    >
                      <Terminal className="h-3.5 w-3.5 text-slate-500" />
                      SQL do Supabase (Tabela notifications)
                    </button>
                  </div>
                </div>
              )}
            </div>

            <PWAInstallButton />

            {canEdit && (
              <button
                type="button"
                onClick={() =>
                  setBookingModalState({
                    open: true,
                    booking: null,
                    presetDate: selectedDate,
                  })
                }
                title="Agendar nova aula"
                className="h-7 sm:h-8 inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2 sm:px-3 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors shadow-2xs"
              >
                <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">Nova Aula</span>
              </button>
            )}

            {/* Menu de Ações */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setActionsMenuOpen((v) => !v)}
                className="h-7 sm:h-8 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 sm:px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 transition-colors"
              >
                <Menu className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline">Menu</span>
              </button>

              {actionsMenuOpen && (
                <div className="absolute right-0 top-full z-40 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      setByProfessorOpen(true);
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-50"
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
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-slate-500" />
                    Banco de Cronogramas
                  </button>

                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          setImportOpen(true);
                        }}
                        className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <Sparkles className="h-4 w-4 text-amber-600" />
                        Importar com Gemini (IA)
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          setCadastrosOpen(true);
                        }}
                        className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <FolderKanban className="h-4 w-4 text-slate-500" />
                        Cadastros e Estrutura
                      </button>
                    </>
                  )}

                  <div className="my-1 border-t border-slate-100" />

                  <button
                    type="button"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      setExportMenuOpen((v) => !v);
                    }}
                    className="flex w-full min-h-[40px] items-center justify-between rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2.5">
                      <Download className="h-4 w-4 text-slate-500" />
                      Exportar Excel (.xlsx)
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                  </button>

                  {exportMenuOpen && (
                    <div className="ml-4 space-y-0.5 border-l border-slate-200 pl-2 pb-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          handleExport('periodo');
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left text-slate-700 hover:bg-slate-50"
                      >
                        Agenda do período
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          handleExport('setor');
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left text-slate-700 hover:bg-slate-50"
                      >
                        Separado por setor
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          handleExport('professor');
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left text-slate-700 hover:bg-slate-50"
                      >
                        Consolidado por professor
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      window.print();
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Printer className="h-4 w-4 text-slate-500" />
                    Imprimir / PDF da Grade
                  </button>

                  {isAdmin && (
                    <>
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          setAuditOpen(true);
                        }}
                        className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <History className="h-4 w-4 text-slate-500" />
                        Auditoria (Admin)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          setClearOpen(true);
                        }}
                        className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-4 w-4" />
                        Limpar Dados (Admin)
                      </button>
                    </>
                  )}

                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={async () => {
                      setActionsMenuOpen(false);
                      await logout();
                      showToast('info', 'Sessão encerrada');
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-lg px-3 text-left font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <LogOut className="h-4 w-4 text-slate-500" />
                    Trocar usuário ({sessionUser.nome})
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Linha 2: Navegador de Data e Modo Dia/Semana (Compacta e elegante) */}
        <div className="border-t border-slate-100 bg-slate-50/70 px-3.5 sm:px-6 py-1.5 w-full">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2 min-w-0">
            {/* Navegação de Data + Calendário Popover */}
            <div className="relative flex items-center rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs min-w-0">
              <button
                type="button"
                onClick={() =>
                  setSelectedDate((d) => addDaysISO(d, viewMode === 'week' ? -7 : -1))
                }
                aria-label="Dia ou semana anterior"
                className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
              >
                <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>

              <button
                type="button"
                onClick={() => setCalendarOpen((v) => !v)}
                className="flex h-7 sm:h-8 items-center gap-1.5 rounded px-2 sm:px-2.5 text-xs sm:text-sm font-bold text-slate-900 hover:bg-slate-100 whitespace-nowrap tabular-nums transition-colors min-w-0"
              >
                <Calendar className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <span className="hidden sm:inline">{formatDateLongPT(selectedDate)}</span>
                <span className="sm:hidden">{formatDateShortPT(selectedDate)}</span>
                <ChevronDown className="h-3 w-3 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() =>
                  setSelectedDate((d) => addDaysISO(d, viewMode === 'week' ? 7 : 1))
                }
                aria-label="Próximo dia ou semana"
                className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
              >
                <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>

              <button
                type="button"
                onClick={() => setSelectedDate(getTodayISO())}
                className="ml-0.5 hidden sm:inline-flex h-7 sm:h-8 items-center rounded px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap transition-colors"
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

            {/* Alternância Dia / Semana (apenas na visão de Grade) */}
            {workspaceView === 'grid' && (
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('day')}
                  className={`h-7 sm:h-8 rounded px-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    viewMode === 'day'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Dia
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('week')}
                  className={`h-7 sm:h-8 rounded px-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    viewMode === 'week'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semana
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Linha 3: Filtros da Grade (Scroll horizontal elegante e sem quebras feias no mobile) */}
        {workspaceView === 'grid' && (
          <div className="border-t border-slate-100 bg-slate-50/70 px-3.5 sm:px-6 py-2 w-full max-w-full overflow-hidden">
            <div className="mx-auto flex max-w-[1600px] flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 min-w-0">
              {/* Chips de Setor com Rolagem Horizontal Suave */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 w-full min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSectorId('all');
                    setSelectedCategoryId('all');
                  }}
                  className={`h-8 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    selectedSectorId === 'all'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Todos os setores
                </button>

                {sectors.map((sector) => {
                  const theme = getColorTheme(sector.cor, undefined, sector.id);
                  const active = selectedSectorId === sector.id;
                  return (
                    <button
                      key={sector.id}
                      type="button"
                      onClick={() => {
                        setSelectedSectorId(sector.id);
                        setSelectedCategoryId('all');
                      }}
                      className={`h-8 inline-flex items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? `${theme.badgeBg} ${theme.badgeText} ${theme.border}`
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${theme.dot}`} />
                      <span>{sector.nome}</span>
                    </button>
                  );
                })}

                {visibleCategories.length > 1 && (
                  <select
                    aria-label="Filtrar por categoria"
                    value={selectedCategoryId}
                    onChange={(e) => setSelectedCategoryId(e.target.value)}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 shrink-0"
                  >
                    <option value="all">Todas as áreas</option>
                    {visibleCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Status e Busca */}
              <div className="flex items-center gap-2 w-full lg:w-auto min-w-0">
                <select
                  aria-label="Filtrar por status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 shrink-0 max-w-[130px] sm:max-w-none"
                >
                  <option value="all">Todos os status</option>
                  {BOOKING_STATUS_OPTIONS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>

                <div className="relative flex-1 min-w-0 lg:w-64">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar professor, disciplina..."
                    className="h-8 w-full min-w-0 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Cabeçalho exclusivo para impressão/PDF */}
      <div className="hidden print-only border-b border-slate-300 px-4 py-3">
        <h1 className="text-base font-bold text-slate-900">
          Agendamento de Laboratórios de Saúde — {formatDateLongPT(selectedDate)}
        </h1>
        <p className="text-xs text-slate-600">
          Emitido por {sessionUser.nome} em {new Date().toLocaleString('pt-BR')}
        </p>
      </div>

      {/* Área principal */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-3.5 py-4 sm:px-6 sm:py-6 space-y-3">
        {latestBooking && latestBooking.updated_by && latestBooking.updated_at && (
          <div className="no-print text-xs text-slate-500 font-medium">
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
            onEditBooking={(b) => setBookingModalState({ open: true, booking: b })}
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
            onOpenGrid={() => setWorkspaceView('grid')}
            onOpenImport={() => setImportOpen(true)}
            onOpenExport={() => handleExport('periodo')}
            onOpenCronogramas={() => setCronogramasState({ open: true, initialId: null })}
            onOpenByProfessor={() => setByProfessorOpen(true)}
          />
        ) : workspaceView === 'cadastros' && isAdmin ? (
          <CadastrosEstruturaView
            sectors={sectors}
            categories={categories}
            labs={labs}
            professors={professors}
            disciplines={disciplines}
            actorName={sessionUser.nome}
            onRefreshAll={() => refreshAll(true)}
            onSaveLab={saveLab}
            onDeleteLab={deleteLab}
            onSaveProfessor={saveProfessor}
            onDeleteProfessor={deleteProfessor}
            onSaveDiscipline={saveDiscipline}
            onDeleteDiscipline={deleteDiscipline}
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
            searchQuery={searchQuery}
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
        cronogramas={cronogramas}
        autoReallocate={autoReallocate}
        findFreeLabsForSlot={findFreeLabsForSlot}
        onSave={saveBooking}
        onDelete={deleteBooking}
        onQuickAddCatalog={addCatalogItem}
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
      <CadastrosModal
        open={cadastrosOpen}
        isAdmin={isAdmin}
        actorName={sessionUser.nome}
        sectors={sectors}
        categories={categories}
        labs={labs}
        timeSlots={timeSlots}
        catalogItems={catalogItems}
        autoReallocate={autoReallocate}
        onAddCatalogItem={addCatalogItem}
        onDeleteCatalogItem={deleteCatalogItem}
        onToggleAutoReallocate={toggleAutoReallocate}
        onRefreshAll={() => refreshAll(true)}
        onClose={() => setCadastrosOpen(false)}
      />

      <CronogramasModal
        open={cronogramasState.open}
        canEdit={canEdit}
        actorName={sessionUser.nome}
        initialCronogramaId={cronogramasState.initialId}
        sectors={sectors}
        labs={labs}
        timeSlots={timeSlots}
        cronogramas={cronogramas}
        lessons={cronogramaLessons}
        onRefreshAll={() => refreshAll(true)}
        onScheduleLesson={handleScheduleCronogramaLesson}
        onClose={() => setCronogramasState({ open: false, initialId: null })}
      />

      <ImportScheduleModal
        open={importOpen}
        sectors={sectors}
        categories={categories}
        labs={labs}
        timeSlots={timeSlots}
        bookings={bookings}
        onRefreshAll={() => refreshAll(true)}
        onClose={() => setImportOpen(false)}
      />

      <ByProfessorModal
        open={byProfessorOpen}
        bookings={bookings}
        sectors={sectors}
        timeSlots={timeSlots}
        onSelectBooking={(b) => {
          setSelectedDate(b.data);
          setBookingModalState({ open: true, booking: b });
        }}
        onClose={() => setByProfessorOpen(false)}
      />

      {isAdmin && (
        <>
          <AuditLogModal open={auditOpen} onClose={() => setAuditOpen(false)} />
          <ClearDataModal
            open={clearOpen}
            sectors={sectors}
            onRefreshAll={() => refreshAll(true)}
            onClose={() => setClearOpen(false)}
          />
        </>
      )}

      {sqlModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
                  <Terminal className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">SQL da Tabela notifications</h3>
                  <p className="text-xs text-slate-500">Execute este script no Editor SQL do seu projeto Supabase</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSqlModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4">
              <textarea
                readOnly
                rows={12}
                value={`CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.app_users(id) ON DELETE CASCADE,
  titulo text NOT NULL,
  mensagem text NOT NULL,
  lida boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Permitir leitura e escrita de notificacoes"
  ON public.notifications
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id_lida
  ON public.notifications (user_id, lida);`}
                className="w-full font-mono text-xs rounded-xl border border-slate-300 bg-slate-50 p-3 text-slate-800 focus:outline-none"
              />
            </div>
            <div className="mt-4 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.app_users(id) ON DELETE CASCADE,
  titulo text NOT NULL,
  mensagem text NOT NULL,
  lida boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Permitir leitura e escrita de notificacoes"
  ON public.notifications
  FOR ALL
  USING (true)
  WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id_lida
  ON public.notifications (user_id, lida);`);
                  showToast('success', 'SQL copiado para a área de transferência!');
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Copiar SQL
              </button>
              <button
                type="button"
                onClick={() => setSqlModalOpen(false)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function AppGate() {
  const { loading, sessionUser } = useAuth();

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
    return <LoginScreen />;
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

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AppGate />
      </AuthProvider>
    </ToastProvider>
  );
}
