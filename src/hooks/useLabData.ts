import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import type {
  AppUserSummary,
  Booking,
  BookingStatus,
  CatalogItem,
  CatalogItemType,
  Cronograma,
  CronogramaLesson,
  Lab,
  LabCategory,
  Sector,
  TimeSlot,
} from '../types';

// ---------------------------------------------------------------------------
// Paginação: o Supabase corta cada consulta em 1000 linhas por padrão.
// Buscamos de 500 em 500 até acabar, para nunca perder aulas silenciosamente.
// ---------------------------------------------------------------------------
const PAGE_SIZE = 500;

interface OrderColumn {
  column: string;
  ascending: boolean;
}

async function fetchAllPages(
  table: 'bookings' | 'cronograma_lessons' | 'cronogramas',
  orderColumns: OrderColumn[]
): Promise<{ data: unknown[] | null; error: { message: string } | null }> {
  const client = supabase;
  if (!client) {
    return { data: null, error: { message: 'Supabase não configurado.' } };
  }

  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = client.from(table).select('*');
    for (const item of orderColumns) {
      query = query.order(item.column, { ascending: item.ascending });
    }
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) return { data: null, error: { message: error.message } };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return { data: rows, error: null };
}

// ---------------------------------------------------------------------------
// Realtime incremental: aplica cada evento direto no estado, sem recarregar
// todas as tabelas para todos os usuários (economiza tráfego do Supabase).
// ---------------------------------------------------------------------------
function upsertById<T extends { id: string }>(
  list: T[],
  row: T,
  compare: (a: T, b: T) => number
): T[] {
  const index = list.findIndex((item) => item.id === row.id);
  const next =
    index === -1
      ? [...list, row]
      : list.map((item, i) => (i === index ? { ...item, ...row } : item));
  return next.sort(compare);
}

function removeById<T extends { id: string }>(list: T[], id: string | undefined): T[] {
  if (!id) return list;
  return list.filter((item) => item.id !== id);
}

const compareBookings = (a: Booking, b: Booking): number => {
  if (a.data !== b.data) return a.data < b.data ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
};

const compareLessons = (a: CronogramaLesson, b: CronogramaLesson): number => {
  if (a.ordem !== b.ordem) return a.ordem - b.ordem;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
};

const compareCronogramas = (a: Cronograma, b: Cronograma): number => {
  if (a.importado_em !== b.importado_em) return a.importado_em < b.importado_em ? 1 : -1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
};

export type SyncStatus = 'connecting' | 'synced' | 'reconnecting';

export interface OnlineUserPresence {
  userId: string;
  nome: string;
  papel: string;
  onlineAt: string;
}

export class BookingConflictError extends Error {
  occupiedBy: string;
  existingBooking: Booking | null;
  freeLabs: Lab[];

  constructor(message: string, occupiedBy: string, existingBooking: Booking | null, freeLabs: Lab[]) {
    super(message);
    this.name = 'BookingConflictError';
    this.occupiedBy = occupiedBy;
    this.existingBooking = existingBooking;
    this.freeLabs = freeLabs;
  }
}

export interface BookingInput {
  data: string;
  shift: 'manha' | 'tarde' | 'noite';
  time_slot_id: string;
  categoria: string;
  lab_id: string;
  lab_nome: string;
  disciplina: string;
  professor: string;
  curso: string;
  turma: string;
  periodo: string;
  periodo_academico: string;
  aula: string;
  tema: string;
  qtd_alunos: number;
  status: BookingStatus;
  status_presenca?: 'pendente' | 'presente' | 'falta';
  observacoes: string;
  materiais: string[];
  cronograma_id: string | null;
  batch_id?: string | null;
  sector_id: string;
}

export function useLabData(sessionUser: AppUserSummary | null) {
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [categories, setCategories] = useState<LabCategory[]>([]);
  const [labs, setLabs] = useState<Lab[]>([]);
  const [timeSlots, setTimeSlots] = useState<TimeSlot[]>([]);
  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);
  const [cronogramas, setCronogramas] = useState<Cronograma[]>([]);
  const [cronogramaLessons, setCronogramaLessons] = useState<CronogramaLesson[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [autoReallocate, setAutoReallocate] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting');
  const [onlineUsers, setOnlineUsers] = useState<OnlineUserPresence[]>([]);

  const wasDisconnectedRef = useRef(false);
  const refreshTimerRef = useRef<number | null>(null);

  const fetchAll = useCallback(async (silent = false) => {
    if (!supabase || !sessionUser) return;
    if (!silent) setLoading(true);
    setLoadError(null);

    try {
      const [
        secRes,
        catRes,
        labRes,
        slotRes,
        catalogRes,
        cronoRes,
        lessonRes,
        bookRes,
        settingRes,
      ] = await Promise.all([
        supabase.from('sectors').select('*').order('ordem', { ascending: true }),
        supabase.from('lab_categories').select('*').order('ordem', { ascending: true }),
        supabase.from('labs').select('*').order('ordem', { ascending: true }),
        supabase.from('time_slots').select('*').order('ordem', { ascending: true }),
        supabase.from('catalog_items').select('*').order('valor', { ascending: true }),
        fetchAllPages('cronogramas', [
          { column: 'importado_em', ascending: false },
          { column: 'id', ascending: true },
        ]),
        fetchAllPages('cronograma_lessons', [
          { column: 'ordem', ascending: true },
          { column: 'id', ascending: true },
        ]),
        fetchAllPages('bookings', [
          { column: 'data', ascending: true },
          { column: 'id', ascending: true },
        ]),
        supabase.from('app_settings').select('*').eq('chave', 'auto_reallocate').maybeSingle(),
      ]);

      const firstError =
        secRes.error ||
        catRes.error ||
        labRes.error ||
        slotRes.error ||
        catalogRes.error ||
        cronoRes.error ||
        lessonRes.error ||
        bookRes.error ||
        settingRes.error;

      if (firstError) {
        throw new Error(firstError.message);
      }

      setSectors((secRes.data ?? []) as Sector[]);
      setCategories((catRes.data ?? []) as LabCategory[]);
      setLabs((labRes.data ?? []) as Lab[]);
      setTimeSlots((slotRes.data ?? []) as TimeSlot[]);
      setCatalogItems((catalogRes.data ?? []) as CatalogItem[]);
      setCronogramas((cronoRes.data ?? []) as Cronograma[]);
      setCronogramaLessons((lessonRes.data ?? []) as CronogramaLesson[]);
      setBookings((bookRes.data ?? []) as Booking[]);
      setAutoReallocate(Boolean(settingRes.data?.valor === true));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Erro ao carregar dados do Supabase.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [sessionUser]);

  const scheduleSilentRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = window.setTimeout(() => {
      void fetchAll(true);
    }, 180);
  }, [fetchAll]);

  useEffect(() => {
    if (!sessionUser || !supabase) {
      setLoading(false);
      return;
    }

    void fetchAll(false);

    const dbChannel = supabase
      .channel('labs-realtime-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setBookings((prev) => removeById(prev, oldId));
        } else {
          const row = payload.new as Booking;
          setBookings((prev) => upsertById(prev, row, compareBookings));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cronogramas' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setCronogramas((prev) => removeById(prev, oldId));
        } else {
          const row = payload.new as Cronograma;
          setCronogramas((prev) => upsertById(prev, row, compareCronogramas));
        }
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cronograma_lessons' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id?: string }).id;
            setCronogramaLessons((prev) => removeById(prev, oldId));
          } else {
            const row = payload.new as CronogramaLesson;
            setCronogramaLessons((prev) => upsertById(prev, row, compareLessons));
          }
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'catalog_items' }, () =>
        scheduleSilentRefresh()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'labs' }, () =>
        scheduleSilentRefresh()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lab_categories' }, () =>
        scheduleSilentRefresh()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sectors' }, () =>
        scheduleSilentRefresh()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'time_slots' }, () =>
        scheduleSilentRefresh()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, () =>
        scheduleSilentRefresh()
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setSyncStatus('synced');
          if (wasDisconnectedRef.current) {
            wasDisconnectedRef.current = false;
            void fetchAll(true);
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          wasDisconnectedRef.current = true;
          setSyncStatus('reconnecting');
        }
      });

    const presenceChannel = supabase.channel('labs-online-presence', {
      config: {
        presence: {
          key: sessionUser.id,
        },
      },
    });

    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const state = presenceChannel.presenceState<OnlineUserPresence>();
        const map = new Map<string, OnlineUserPresence>();
        Object.values(state).forEach((entries) => {
          (entries as unknown as OnlineUserPresence[]).forEach((entry) => {
            if (entry.userId) map.set(entry.userId, entry);
          });
        });
        setOnlineUsers(Array.from(map.values()));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({
            userId: sessionUser.id,
            nome: sessionUser.nome,
            papel: sessionUser.papel,
            onlineAt: new Date().toISOString(),
          });
        }
      });

    const handleOffline = () => {
      wasDisconnectedRef.current = true;
      setSyncStatus('reconnecting');
    };
    const handleOnline = () => {
      void fetchAll(true);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (supabase) {
        void supabase.removeChannel(dbChannel);
        void supabase.removeChannel(presenceChannel);
      }
    };
  }, [fetchAll, scheduleSilentRefresh, sessionUser]);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const findFreeLabsForSlot = useCallback(
    (dateISO: string, timeSlotId: string, sectorId: string, excludeBookingId?: string): Lab[] => {
      const occupiedIds = new Set(
        bookings
          .filter(
            (b) =>
              b.data === dateISO &&
              b.time_slot_id === timeSlotId &&
              b.status !== 'cancelada' &&
              b.id !== excludeBookingId
          )
          .map((b) => b.lab_id)
      );

      return labs.filter((lab) => {
        if (!lab.ativo) return false;
        const cat = categoryById.get(lab.category_id);
        if (!cat || cat.sector_id !== sectorId) return false;
        return !occupiedIds.has(lab.id);
      });
    },
    [bookings, categoryById, labs]
  );

  const buildConflictError = useCallback(
    async (
      dateISO: string,
      timeSlotId: string,
      labId: string,
      sectorId: string,
      excludeBookingId?: string
    ): Promise<BookingConflictError> => {
      let existing: Booking | null = null;
      if (supabase) {
        let query = supabase
          .from('bookings')
          .select('*')
          .eq('data', dateISO)
          .eq('time_slot_id', timeSlotId)
          .eq('lab_id', labId)
          .neq('status', 'cancelada')
          .limit(1);
        if (excludeBookingId) {
          query = query.neq('id', excludeBookingId);
        }
        const { data } = await query.maybeSingle();
        existing = (data as Booking | null) || null;
      }

      const occupantParts = [existing?.professor, existing?.turma].filter(Boolean);
      const occupiedBy =
        occupantParts.length > 0
          ? occupantParts.join(' · ')
          : existing?.disciplina || 'outro agendamento ativo';

      const freeLabs = findFreeLabsForSlot(dateISO, timeSlotId, sectorId, excludeBookingId);
      return new BookingConflictError(
        `Laboratório já ocupado nesse horário por ${occupiedBy}.`,
        occupiedBy,
        existing,
        freeLabs
      );
    },
    [findFreeLabsForSlot]
  );

  const saveBooking = useCallback(
    async (input: BookingInput, existingId?: string): Promise<Booking> => {
      if (!supabase) throw new Error('Supabase não configurado.');

      const payload = {
        ...input,
        updated_by: sessionUser?.nome || 'sistema',
      };

      const { data, error } = existingId
        ? await supabase.from('bookings').update(payload).eq('id', existingId).select('*').single()
        : await supabase.from('bookings').insert(payload).select('*').single();

      if (error) {
        if (error.code === '23505') {
          throw await buildConflictError(
            input.data,
            input.time_slot_id,
            input.lab_id,
            input.sector_id,
            existingId
          );
        }
        throw new Error(error.message);
      }

      const saved = data as Booking;
      setBookings((prev) => {
        const exists = prev.some((b) => b.id === saved.id);
        return exists ? prev.map((b) => (b.id === saved.id ? saved : b)) : [...prev, saved];
      });
      return saved;
    },
    [buildConflictError, sessionUser?.nome]
  );

  const updateBookingStatus = useCallback(
    async (bookingId: string, status: BookingStatus): Promise<void> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const previous = bookings.find((b) => b.id === bookingId);
      if (!previous) return;

      // Atualização otimista com rollback em caso de falha (ex: conflito ao reativar cancelada)
      setBookings((prev) => prev.map((b) => (b.id === bookingId ? { ...b, status } : b)));

      const { data, error } = await supabase
        .from('bookings')
        .update({ status, updated_by: sessionUser?.nome || 'sistema' })
        .eq('id', bookingId)
        .select('*')
        .single();

      if (error) {
        setBookings((prev) => prev.map((b) => (b.id === bookingId ? previous : b)));
        if (error.code === '23505') {
          throw await buildConflictError(
            previous.data,
            previous.time_slot_id,
            previous.lab_id,
            previous.sector_id,
            bookingId
          );
        }
        throw new Error(error.message);
      }

      const updated = data as Booking;
      setBookings((prev) => prev.map((b) => (b.id === bookingId ? updated : b)));
    },
    [bookings, buildConflictError, sessionUser?.nome]
  );

  const updateBookingPresence = useCallback(
    async (bookingId: string, statusPresenca: 'pendente' | 'presente' | 'falta'): Promise<void> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const previous = bookings.find((b) => b.id === bookingId);
      if (!previous) return;

      setBookings((prev) => prev.map((b) => (b.id === bookingId ? { ...b, status_presenca: statusPresenca } : b)));

      const { data, error } = await supabase
        .from('bookings')
        .update({ status_presenca: statusPresenca, updated_by: sessionUser?.nome || 'sistema' })
        .eq('id', bookingId)
        .select('*')
        .single();

      if (error) {
        setBookings((prev) => prev.map((b) => (b.id === bookingId ? previous : b)));
        throw new Error(error.message);
      }

      const updated = data as Booking;
      setBookings((prev) => prev.map((b) => (b.id === bookingId ? updated : b)));
    },
    [bookings, sessionUser?.nome]
  );

  const deleteBooking = useCallback(async (bookingId: string): Promise<void> => {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { error } = await supabase.from('bookings').delete().eq('id', bookingId);
    if (error) {
      throw new Error(error.message);
    }
    setBookings((prev) => prev.filter((b) => b.id !== bookingId));
  }, []);

  const updateLabColor = useCallback(
    async (labId: string, color: string): Promise<void> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const { data, error } = await supabase
        .from('labs')
        .update({ cor: color, updated_by: sessionUser?.nome || 'sistema' })
        .eq('id', labId)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      const updated = data as Lab;
      setLabs((prev) => prev.map((l) => (l.id === labId ? updated : l)));
    },
    [sessionUser?.nome]
  );

  const addCatalogItem = useCallback(
    async (tipo: CatalogItemType, sectorId: string | null, valor: string): Promise<CatalogItem> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const clean = valor.trim();
      if (!clean) throw new Error('Valor inválido.');

      const { data, error } = await supabase
        .from('catalog_items')
        .insert({
          tipo,
          sector_id: sectorId,
          valor: clean,
          updated_by: sessionUser?.nome || 'sistema',
        })
        .select('*')
        .single();

      if (error) {
        if (error.code === '23505') {
          throw new Error('Este item já está cadastrado.');
        }
        throw new Error(error.message);
      }

      const item = data as CatalogItem;
      setCatalogItems((prev) => [...prev, item].sort((a, b) => a.valor.localeCompare(b.valor)));
      return item;
    },
    [sessionUser?.nome]
  );

  const deleteCatalogItem = useCallback(async (itemId: string): Promise<void> => {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { error } = await supabase.from('catalog_items').delete().eq('id', itemId);
    if (error) throw new Error(error.message);
    setCatalogItems((prev) => prev.filter((i) => i.id !== itemId));
  }, []);

  const toggleAutoReallocate = useCallback(
    async (enabled: boolean): Promise<void> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const { error } = await supabase.from('app_settings').upsert({
        chave: 'auto_reallocate',
        valor: enabled,
        updated_by: sessionUser?.nome || 'sistema',
      });
      if (error) throw new Error(error.message);
      setAutoReallocate(enabled);
    },
    [sessionUser?.nome]
  );

  return {
    sectors,
    categories,
    labs,
    timeSlots,
    catalogItems,
    cronogramas,
    cronogramaLessons,
    bookings,
    autoReallocate,
    loading,
    loadError,
    syncStatus,
    onlineUsers,
    refreshAll: fetchAll,
    findFreeLabsForSlot,
    saveBooking,
    updateBookingStatus,
    updateBookingPresence,
    deleteBooking,
    updateLabColor,
    addCatalogItem,
    deleteCatalogItem,
    toggleAutoReallocate,
  };
}
