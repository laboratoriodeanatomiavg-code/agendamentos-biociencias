import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { CATEGORY_DEFAULT_COLOR_MAP, SECTOR_DEFAULT_COLOR_MAP } from '../utils/colorPalette';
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
  ShiftId,
  Professor,
  Discipline,
  Turma,
  NotificationItem,
  Course,
  PeriodItem,
} from '../types';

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

const compareProfessors = (a: Professor, b: Professor): number => {
  return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
};

const compareDisciplines = (a: Discipline, b: Discipline): number => {
  return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
};

const compareTurmas = (a: Turma, b: Turma): number => {
  return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
};

const compareLabs = (a: Lab, b: Lab): number => {
  return a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true, sensitivity: 'base' });
};

const compareSectors = (a: Sector, b: Sector): number => {
  return (a.ordem ?? 0) - (b.ordem ?? 0);
};

const compareCategories = (a: LabCategory, b: LabCategory): number => {
  return (a.ordem ?? 0) - (b.ordem ?? 0);
};

const compareTimeSlots = (a: TimeSlot, b: TimeSlot): number => {
  return (a.ordem ?? 0) - (b.ordem ?? 0);
};

const compareCatalogItems = (a: CatalogItem, b: CatalogItem): number => {
  return a.valor.localeCompare(b.valor, 'pt-BR', { sensitivity: 'base' });
};

const compareCourses = (a: Course, b: Course): number => {
  return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
};

const comparePeriods = (a: PeriodItem, b: PeriodItem): number => {
  return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
};

const sanitizeSector = (s: Sector): Sector => {
  let cor = s.cor;
  if (s.id === 'anatomia') cor = 'orange';
  else if (s.id === 'biociencias') cor = 'teal';
  else if (s.id === 'odonto') cor = 'fuchsia';
  else if (s.id === 'edfisica') cor = 'lime';
  return {
    ...s,
    nome: (s.nome || '').toLocaleUpperCase('pt-BR'),
    cor,
  };
};

const sanitizeCategory = (c: LabCategory): LabCategory => {
  let cor = c.cor;
  if (c.sector_id === 'anatomia' || c.id === 'cat-anatomia') cor = 'orange';
  else if (c.sector_id === 'biociencias' || c.id.startsWith('cat-biociencias')) cor = 'teal';
  else if (c.sector_id === 'odonto' || c.id.startsWith('cat-odonto')) cor = 'fuchsia';
  else if (c.sector_id === 'edfisica' || c.id.startsWith('cat-edfisica')) cor = 'lime';
  return { ...c, cor };
};

const sanitizeLab = (l: Lab, categoriesList: LabCategory[]): Lab => {
  const cat = categoriesList.find((c) => c.id === l.category_id);
  const secId = cat?.sector_id;
  let cor = l.cor;
  if (secId === 'anatomia' || l.category_id === 'cat-anatomia') cor = 'orange';
  else if (secId === 'biociencias' || l.category_id.startsWith('cat-biociencias')) cor = 'teal';
  else if (secId === 'odonto' || l.category_id.startsWith('cat-odonto')) cor = 'fuchsia';
  else if (secId === 'edfisica' || l.category_id.startsWith('cat-edfisica')) cor = 'lime';
  return { ...l, cor };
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
  const [professors, setProfessors] = useState<Professor[]>([]);
  const [disciplines, setDisciplines] = useState<Discipline[]>([]);
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [periods, setPeriods] = useState<PeriodItem[]>([]);
  const [cronogramas, setCronogramas] = useState<Cronograma[]>([]);
  const [cronogramaLessons, setCronogramaLessons] = useState<CronogramaLesson[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [autoReallocate, setAutoReallocate] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting');
  const [onlineUsers, setOnlineUsers] = useState<OnlineUserPresence[]>([]);

  const notifyCoordinatorsAndAdmins = useCallback(async (titulo: string, mensagem: string) => {
    if (!supabase) return;
    try {
      const { data: users } = await supabase
        .from('app_users')
        .select('id')
        .in('papel', ['coordenador', 'admin']);
      if (!users || users.length === 0) return;
      const rows = users.map((u) => ({
        user_id: u.id,
        titulo,
        mensagem,
        lida: false,
      }));
      const { data: inserted, error } = await supabase.from('notifications').insert(rows).select('*');
      if (!error && inserted && sessionUser) {
        const myInserted = (inserted as NotificationItem[]).filter((n) => n.user_id === sessionUser.id);
        if (myInserted.length > 0) {
          setNotifications((prev) => [...myInserted, ...prev]);
        }
      }
    } catch (e) {
      console.error('Erro ao notificar coordenadores:', e);
    }
  }, [sessionUser]);

  const markNotificationRead = useCallback(async (id: string) => {
    if (!supabase) return;
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, lida: true } : n)));
    await supabase.from('notifications').update({ lida: true }).eq('id', id);
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    if (!supabase || !sessionUser) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, lida: true })));
    await supabase.from('notifications').update({ lida: true }).eq('user_id', sessionUser.id);
  }, [sessionUser]);

  const deleteNotification = useCallback(async (id: string) => {
    if (!supabase) return;
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await supabase.from('notifications').delete().eq('id', id);
  }, [sessionUser]);

  const wasDisconnectedRef = useRef(false);
  const categoriesRef = useRef<LabCategory[]>(categories);
  useEffect(() => {
    categoriesRef.current = categories;
  }, [categories]);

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
        profRes,
        discRes,
        turmaRes,
        courseRes,
        periodRes,
        profSecRes,
        discSecRes,
        turmaSecRes,
        cronoRes,
        lessonRes,
        bookRes,
        settingRes,
        notifRes,
      ] = await Promise.all([
        supabase.from('sectors').select('*').order('ordem', { ascending: true }),
        supabase.from('lab_categories').select('*').order('ordem', { ascending: true }),
        supabase.from('labs').select('*').order('ordem', { ascending: true }),
        supabase.from('time_slots').select('*').order('ordem', { ascending: true }),
        supabase.from('catalog_items').select('*').order('valor', { ascending: true }),
        supabase.from('professors').select('*').order('name', { ascending: true }),
        supabase.from('disciplines').select('*').order('name', { ascending: true }),
        supabase.from('turmas').select('*').order('name', { ascending: true }),
        supabase.from('courses').select('*').order('name', { ascending: true }),
        supabase.from('periods').select('*').order('name', { ascending: true }),
        supabase.from('professor_sectors').select('*'),
        supabase.from('discipline_sectors').select('*'),
        supabase.from('turma_sectors').select('*'),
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
        sessionUser?.id
          ? supabase
              .from('notifications')
              .select('*')
              .eq('user_id', sessionUser.id)
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [] }),
      ]);

      const firstError =
        secRes.error ||
        catRes.error ||
        labRes.error ||
        slotRes.error ||
        catalogRes.error ||
        profRes.error ||
        discRes.error ||
        cronoRes.error ||
        lessonRes.error ||
        bookRes.error ||
        settingRes.error;

      if (firstError) {
        throw new Error(firstError.message);
      }

      const fetchedSectors = (secRes.data ?? []) as Sector[];
      const fetchedCategories = (catRes.data ?? []) as LabCategory[];
      const fetchedLabs = (labRes.data ?? []) as Lab[];
      setNotifications((notifRes.data ?? []) as NotificationItem[]);

      const catOrderMap = new Map(fetchedCategories.map((c, idx) => [c.id, c.ordem ?? idx]));
      fetchedLabs.sort((a, b) => {
        const catOrderA = catOrderMap.get(a.category_id) ?? 0;
        const catOrderB = catOrderMap.get(b.category_id) ?? 0;
        if (catOrderA !== catOrderB) return catOrderA - catOrderB;
        return a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true, sensitivity: 'base' });
      });

      const profSectorsData = (profSecRes.data ?? []) as { professor_id: string; sector_id: string }[];
      const discSectorsData = (discSecRes.data ?? []) as { discipline_id: string; sector_id: string }[];
      const turmaSectorsData = (turmaSecRes.data ?? []) as { turma_id: string; sector_id: string }[];

      const profMap = new Map<string, string[]>();
      for (const ps of profSectorsData) {
        const list = profMap.get(ps.professor_id) || [];
        list.push(ps.sector_id);
        profMap.set(ps.professor_id, list);
      }

      const discMap = new Map<string, string[]>();
      for (const ds of discSectorsData) {
        const list = discMap.get(ds.discipline_id) || [];
        list.push(ds.sector_id);
        discMap.set(ds.discipline_id, list);
      }

      const turmaMap = new Map<string, string[]>();
      for (const ts of turmaSectorsData) {
        const list = turmaMap.get(ts.turma_id) || [];
        list.push(ts.sector_id);
        turmaMap.set(ts.turma_id, list);
      }

      const fetchedProfessors = ((profRes.data ?? []) as Professor[]).map((p) => ({
        ...p,
        sector_ids: profMap.get(p.id) || [],
      }));

      const fetchedDisciplines = ((discRes.data ?? []) as Discipline[]).map((d) => ({
        ...d,
        sector_ids: discMap.get(d.id) || [],
      }));

      const fetchedTurmas = (turmaRes.error ? [] : (turmaRes.data ?? []) as Turma[]).map((t) => ({
        ...t,
        sector_ids: turmaMap.get(t.id) || [],
      }));

      // Sanitização estrita pela paleta oficial fixa:
      // Anatomia = orange (Laranja), Biociências = teal (Azul Petróleo), Odonto = fuchsia (Fúcsia), EdFísica = lime (Verde Musgo)
      const sanitizedSectors = fetchedSectors.map(sanitizeSector);
      const sanitizedCategories = fetchedCategories.map(sanitizeCategory);
      categoriesRef.current = sanitizedCategories;
      const sanitizedLabs = fetchedLabs.map((l) => sanitizeLab(l, sanitizedCategories));

      setSectors(sanitizedSectors);
      setCategories(sanitizedCategories);
      setLabs(sanitizedLabs);
      setTimeSlots((slotRes.data ?? []) as TimeSlot[]);
      setCatalogItems((catalogRes.data ?? []) as CatalogItem[]);
      setProfessors(fetchedProfessors);
      setDisciplines(fetchedDisciplines);
      setTurmas(fetchedTurmas);
      setCourses((courseRes.data ?? []) as Course[]);
      setPeriods((periodRes.data ?? []) as PeriodItem[]);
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'labs' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setLabs((prev) => removeById(prev, oldId));
        } else {
          const rawLab = payload.new as Lab;
          setLabs((prev) => {
            const sanitized = sanitizeLab(rawLab, categoriesRef.current);
            return upsertById(prev, sanitized, compareLabs);
          });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lab_categories' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setCategories((prev) => removeById(prev, oldId));
        } else {
          const row = sanitizeCategory(payload.new as LabCategory);
          setCategories((prev) => upsertById(prev, row, compareCategories));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sectors' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setSectors((prev) => removeById(prev, oldId));
        } else {
          const row = sanitizeSector(payload.new as Sector);
          setSectors((prev) => upsertById(prev, row, compareSectors));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'time_slots' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setTimeSlots((prev) => removeById(prev, oldId));
        } else {
          const row = payload.new as TimeSlot;
          setTimeSlots((prev) => upsertById(prev, row, compareTimeSlots));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'catalog_items' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setCatalogItems((prev) => removeById(prev, oldId));
        } else {
          const row = payload.new as CatalogItem;
          setCatalogItems((prev) => upsertById(prev, row, compareCatalogItems));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'professors' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setProfessors((prev) => removeById(prev, oldId));
        } else {
          const row = payload.new as Professor;
          setProfessors((prev) => {
            const existing = prev.find((p) => p.id === row.id);
            const updated: Professor = {
              ...row,
              sector_ids: existing?.sector_ids ?? (row.sector_ids || []),
            };
            return upsertById(prev, updated, compareProfessors);
          });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'disciplines' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setDisciplines((prev) => removeById(prev, oldId));
        } else {
          const row = payload.new as Discipline;
          setDisciplines((prev) => {
            const existing = prev.find((d) => d.id === row.id);
            const updated: Discipline = {
              ...row,
              sector_ids: existing?.sector_ids ?? (row.sector_ids || []),
            };
            return upsertById(prev, updated, compareDisciplines);
          });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'turmas' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setTurmas((prev) => removeById(prev, oldId));
        } else {
          const row = payload.new as Turma;
          setTurmas((prev) => {
            const existing = prev.find((t) => t.id === row.id);
            const updated: Turma = {
              ...row,
              sector_ids: existing?.sector_ids ?? (row.sector_ids || []),
            };
            return upsertById(prev, updated, compareTurmas);
          });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'professor_sectors' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const row = payload.new as { professor_id: string; sector_id: string };
          if (row?.professor_id && row?.sector_id) {
            setProfessors((prev) =>
              prev.map((p) =>
                p.id === row.professor_id && !p.sector_ids?.includes(row.sector_id)
                  ? { ...p, sector_ids: [...(p.sector_ids || []), row.sector_id] }
                  : p
              )
            );
          }
        } else if (payload.eventType === 'DELETE') {
          const row = payload.old as { professor_id?: string; sector_id?: string };
          if (row?.professor_id) {
            setProfessors((prev) =>
              prev.map((p) =>
                p.id === row.professor_id
                  ? {
                      ...p,
                      sector_ids: row.sector_id
                        ? (p.sector_ids || []).filter((s) => s !== row.sector_id)
                        : [],
                    }
                  : p
              )
            );
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'discipline_sectors' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const row = payload.new as { discipline_id: string; sector_id: string };
          if (row?.discipline_id && row?.sector_id) {
            setDisciplines((prev) =>
              prev.map((d) =>
                d.id === row.discipline_id && !d.sector_ids?.includes(row.sector_id)
                  ? { ...d, sector_ids: [...(d.sector_ids || []), row.sector_id] }
                  : d
              )
            );
          }
        } else if (payload.eventType === 'DELETE') {
          const row = payload.old as { discipline_id?: string; sector_id?: string };
          if (row?.discipline_id) {
            setDisciplines((prev) =>
              prev.map((d) =>
                d.id === row.discipline_id
                  ? {
                      ...d,
                      sector_ids: row.sector_id
                        ? (d.sector_ids || []).filter((s) => s !== row.sector_id)
                        : [],
                    }
                  : d
              )
            );
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'turma_sectors' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const row = payload.new as { turma_id: string; sector_id: string };
          if (row?.turma_id && row?.sector_id) {
            setTurmas((prev) =>
              prev.map((t) =>
                t.id === row.turma_id && !t.sector_ids?.includes(row.sector_id)
                  ? { ...t, sector_ids: [...(t.sector_ids || []), row.sector_id] }
                  : t
              )
            );
          }
        } else if (payload.eventType === 'DELETE') {
          const row = payload.old as { turma_id?: string; sector_id?: string };
          if (row?.turma_id) {
            setTurmas((prev) =>
              prev.map((t) =>
                t.id === row.turma_id
                  ? {
                      ...t,
                      sector_ids: row.sector_id
                        ? (t.sector_ids || []).filter((s) => s !== row.sector_id)
                        : [],
                    }
                  : t
              )
            );
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'courses' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setCourses((prev) => removeById(prev, oldId));
        } else {
          const row = payload.new as Course;
          setCourses((prev) => upsertById(prev, row, compareCourses));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'periods' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          setPeriods((prev) => removeById(prev, oldId));
        } else {
          const row = payload.new as PeriodItem;
          setPeriods((prev) => upsertById(prev, row, comparePeriods));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, (payload) => {
        if (payload.eventType !== 'DELETE') {
          const row = payload.new as { chave?: string; valor?: unknown };
          if (row?.chave === 'auto_reallocate') {
            setAutoReallocate(Boolean(row.valor === true));
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string }).id;
          if (oldId) setNotifications((prev) => prev.filter((n) => n.id !== oldId));
        } else if (payload.eventType === 'INSERT') {
          const row = payload.new as NotificationItem;
          if (sessionUser && row.user_id === sessionUser.id) {
            setNotifications((prev) => upsertById(prev, row, (a, b) => b.created_at.localeCompare(a.created_at)));
          }
        } else if (payload.eventType === 'UPDATE') {
          const row = payload.new as NotificationItem;
          if (sessionUser && row.user_id === sessionUser.id) {
            setNotifications((prev) => prev.map((n) => (n.id === row.id ? { ...n, ...row } : n)));
          }
        }
      })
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
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (supabase) {
        void supabase.removeChannel(dbChannel);
        void supabase.removeChannel(presenceChannel);
      }
    };
  }, [fetchAll, sessionUser]);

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

      if (!existingId) {
        void notifyCoordinatorsAndAdmins(
          'Novo Agendamento',
          `Novo agendamento criado por ${input.professor} (${input.disciplina}) para o laboratório ${input.lab_nome} em ${input.data} (${input.shift}).`
        );
      }

      return saved;
    },
    [buildConflictError, notifyCoordinatorsAndAdmins, sessionUser?.nome]
  );

  const updateBookingStatus = useCallback(
    async (bookingId: string, status: BookingStatus): Promise<void> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const previous = bookings.find((b) => b.id === bookingId);
      if (!previous) return;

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

      if (status === 'cancelada' && previous.status !== 'cancelada') {
        void notifyCoordinatorsAndAdmins(
          'Vaga Livre (Cancelamento)',
          `O agendamento do laboratório ${previous.lab_nome} em ${previous.data} (${previous.shift}) foi cancelado. A vaga está livre.`
        );
      }
    },
    [bookings, buildConflictError, notifyCoordinatorsAndAdmins, sessionUser?.nome]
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
    const previous = bookings.find((b) => b.id === bookingId);
    const { error } = await supabase.from('bookings').delete().eq('id', bookingId);
    if (error) {
      throw new Error(error.message);
    }
    if (previous && previous.status !== 'cancelada') {
      void notifyCoordinatorsAndAdmins(
        'Vaga Livre (Remoção)',
        `O agendamento do laboratório ${previous.lab_nome} em ${previous.data} (${previous.shift}) foi removido. A vaga está livre.`
      );
    }
    setBookings((prev) => prev.filter((b) => b.id !== bookingId));
  }, [bookings, notifyCoordinatorsAndAdmins]);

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

  const saveLab = useCallback(
    async (
      input: {
        nome: string;
        andar: string;
        capacidade: number;
        category_id: string;
        cor?: string;
        observacoes?: string;
        ativo?: boolean;
      },
      existingId?: string
    ): Promise<Lab> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const trimName = input.nome.trim();
      if (!trimName) throw new Error('Nome do laboratório é obrigatório.');
      if (!input.category_id) throw new Error('Categoria do laboratório é obrigatória.');

      const cat = categories.find((c) => c.id === input.category_id);
      const sectorId = cat ? cat.sector_id : null;

      const labId =
        existingId ||
        trimName
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-') +
          '-' +
          Date.now().toString(36);

      const payload = {
        id: labId,
        category_id: input.category_id,
        sector_id: sectorId,
        nome: trimName,
        andar: input.andar || '',
        capacidade: Number(input.capacidade) || 30,
        cor:
          !input.cor || ['emerald', 'teal', 'green', 'mint', 'lime'].includes(input.cor)
            ? CATEGORY_DEFAULT_COLOR_MAP[input.category_id] || 'orange'
            : input.cor,
        observacoes: input.observacoes || '',
        ativo: input.ativo ?? true,
        updated_by: sessionUser?.nome || 'sistema',
      };

      const { data, error } = existingId
        ? await supabase.from('labs').update(payload).eq('id', existingId).select('*').single()
        : await supabase.from('labs').insert(payload).select('*').single();

      if (error) throw new Error(error.message);

      const saved = data as Lab;
      setLabs((prev) => upsertById(prev, saved, (a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
      return saved;
    },
    [categories, sessionUser?.nome]
  );

  const deleteLab = useCallback(async (id: string): Promise<void> => {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { error } = await supabase.from('labs').delete().eq('id', id);
    if (error) throw new Error(error.message);
    setLabs((prev) => removeById(prev, id));
  }, []);

  const saveProfessor = useCallback(
    async (input: { name: string; sector_ids?: string[] }, existingId?: string): Promise<Professor> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const cleanName = input.name.trim();
      if (!cleanName) throw new Error('Nome do professor é obrigatório.');

      const payload = {
        name: cleanName,
        updated_by: sessionUser?.nome || 'sistema',
      };

      const { data, error } = existingId
        ? await supabase.from('professors').update(payload).eq('id', existingId).select('*').single()
        : await supabase.from('professors').insert(payload).select('*').single();

      if (error) {
        if (error.code === '23505') {
          throw new Error('Já existe um professor com este nome.');
        }
        throw new Error(error.message);
      }

      const profId = (data as Professor).id;
      await supabase.from('professor_sectors').delete().eq('professor_id', profId);
      if (input.sector_ids && input.sector_ids.length > 0) {
        await supabase.from('professor_sectors').insert(
          input.sector_ids.map((sector_id) => ({ professor_id: profId, sector_id }))
        );
      }

      const saved: Professor = {
        ...(data as Professor),
        sector_ids: input.sector_ids || [],
      };
      setProfessors((prev) => upsertById(prev, saved, compareProfessors));
      return saved;
    },
    [sessionUser?.nome]
  );

  const deleteProfessor = useCallback(async (id: string): Promise<void> => {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { error } = await supabase.from('professors').delete().eq('id', id);
    if (error) throw new Error(error.message);
    setProfessors((prev) => removeById(prev, id));
  }, []);

  const saveDiscipline = useCallback(
    async (input: { name: string; sector_ids?: string[] }, existingId?: string): Promise<Discipline> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const cleanName = input.name.trim();
      if (!cleanName) throw new Error('Nome da disciplina é obrigatório.');

      const payload = {
        name: cleanName,
        updated_by: sessionUser?.nome || 'sistema',
      };

      const { data, error } = existingId
        ? await supabase.from('disciplines').update(payload).eq('id', existingId).select('*').single()
        : await supabase.from('disciplines').insert(payload).select('*').single();

      if (error) {
        if (error.code === '23505') {
          throw new Error('Já existe uma disciplina com este nome.');
        }
        throw new Error(error.message);
      }

      const discId = (data as Discipline).id;
      await supabase.from('discipline_sectors').delete().eq('discipline_id', discId);
      if (input.sector_ids && input.sector_ids.length > 0) {
        await supabase.from('discipline_sectors').insert(
          input.sector_ids.map((sector_id) => ({ discipline_id: discId, sector_id }))
        );
      }

      const saved: Discipline = {
        ...(data as Discipline),
        sector_ids: input.sector_ids || [],
      };
      setDisciplines((prev) => upsertById(prev, saved, compareDisciplines));
      return saved;
    },
    [sessionUser?.nome]
  );

  const deleteDiscipline = useCallback(async (id: string): Promise<void> => {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { error } = await supabase.from('disciplines').delete().eq('id', id);
    if (error) throw new Error(error.message);
    setDisciplines((prev) => removeById(prev, id));
  }, []);

  const saveTurma = useCallback(
    async (input: { name: string; sector_ids?: string[] }, existingId?: string): Promise<Turma> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const cleanName = input.name.trim();
      if (!cleanName) throw new Error('Nome da turma é obrigatório.');

      const payload = {
        name: cleanName,
        updated_by: sessionUser?.nome || 'sistema',
      };

      const { data, error } = existingId
        ? await supabase.from('turmas').update(payload).eq('id', existingId).select('*').single()
        : await supabase.from('turmas').insert(payload).select('*').single();

      if (error) {
        if (error.code === '23505') {
          throw new Error('Já existe uma turma com este nome.');
        }
        if (error.code === '42P01' || error.message.includes('relation') || error.message.includes('does not exist') || error.message.includes('schema cache')) {
          throw new Error('A tabela "turmas" ainda não foi criada no Supabase. Clique em "SQL da Tabela" para criá-la.');
        }
        throw new Error(error.message);
      }

      const turmaId = (data as Turma).id;
      await supabase.from('turma_sectors').delete().eq('turma_id', turmaId);
      if (input.sector_ids && input.sector_ids.length > 0) {
        await supabase.from('turma_sectors').insert(
          input.sector_ids.map((sector_id) => ({ turma_id: turmaId, sector_id }))
        );
      }

      const saved: Turma = {
        ...(data as Turma),
        sector_ids: input.sector_ids || [],
      };
      setTurmas((prev) => upsertById(prev, saved, compareTurmas));
      return saved;
    },
    [sessionUser?.nome]
  );

  const deleteTurma = useCallback(async (id: string): Promise<void> => {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { error } = await supabase.from('turmas').delete().eq('id', id);
    if (error) throw new Error(error.message);
    setTurmas((prev) => removeById(prev, id));
  }, []);

  const saveCourse = useCallback(
    async (input: { name: string }, existingId?: string): Promise<Course> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const cleanName = input.name.trim();
      if (!cleanName) throw new Error('Nome do curso é obrigatório.');
      const payload = { name: cleanName, updated_by: sessionUser?.nome || 'sistema' };
      const { data, error } = existingId
        ? await supabase.from('courses').update(payload).eq('id', existingId).select('*').single()
        : await supabase.from('courses').insert(payload).select('*').single();
      if (error) {
        if (error.code === '23505') throw new Error('Já existe um curso com este nome.');
        if (error.code === '42P01' || error.message.includes('relation') || error.message.includes('does not exist')) {
          throw new Error('A tabela "courses" ainda não foi criada no Supabase.');
        }
        throw new Error(error.message);
      }
      const saved = data as Course;
      setCourses((prev) => upsertById(prev, saved, (a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      return saved;
    },
    [sessionUser?.nome]
  );

  const deleteCourse = useCallback(async (id: string): Promise<void> => {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { error } = await supabase.from('courses').delete().eq('id', id);
    if (error) throw new Error(error.message);
    setCourses((prev) => removeById(prev, id));
  }, []);

  const savePeriod = useCallback(
    async (input: { name: string }, existingId?: string): Promise<PeriodItem> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const cleanName = input.name.trim();
      if (!cleanName) throw new Error('Nome do período é obrigatório.');
      const payload = { name: cleanName, updated_by: sessionUser?.nome || 'sistema' };
      const { data, error } = existingId
        ? await supabase.from('periods').update(payload).eq('id', existingId).select('*').single()
        : await supabase.from('periods').insert(payload).select('*').single();
      if (error) {
        if (error.code === '23505') throw new Error('Já existe um período com este nome.');
        if (error.code === '42P01' || error.message.includes('relation') || error.message.includes('does not exist')) {
          throw new Error('A tabela "periods" ainda não foi criada no Supabase.');
        }
        throw new Error(error.message);
      }
      const saved = data as PeriodItem;
      setPeriods((prev) => upsertById(prev, saved, (a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      return saved;
    },
    [sessionUser?.nome]
  );

  const deletePeriod = useCallback(async (id: string): Promise<void> => {
    if (!supabase) throw new Error('Supabase não configurado.');
    const { error } = await supabase.from('periods').delete().eq('id', id);
    if (error) throw new Error(error.message);
    setPeriods((prev) => removeById(prev, id));
  }, []);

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
    professors,
    disciplines,
    turmas,
    courses,
    periods,
    cronogramas,
    cronogramaLessons,
    bookings,
    notifications,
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
    savePeriod,
    deletePeriod,
    addCatalogItem,
    deleteCatalogItem,
    toggleAutoReallocate,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    saveTimeSlot: useCallback(
      async (
        input: {
          shift: ShiftId;
          rotulo: string;
          horario: string;
          extra: boolean;
          tipo: string;
          curso: string;
        },
        existingId?: string
      ): Promise<TimeSlot> => {
        if (!supabase) throw new Error('Supabase não configurado.');
        const slotId = existingId || `slot-${input.shift}-${Date.now().toString(36)}`;
        const payload = {
          id: slotId,
          shift: input.shift,
          rotulo: input.rotulo,
          horario: input.horario,
          extra: input.extra,
          tipo: input.tipo || 'aula',
          curso: input.curso || null,
          ordem: timeSlots.length + 1,
          updated_by: sessionUser?.nome || 'sistema',
        };
        const { data, error } = existingId
          ? await supabase.from('time_slots').update(payload).eq('id', existingId).select('*').single()
          : await supabase.from('time_slots').insert(payload).select('*').single();
        if (error) throw new Error(error.message);
        const saved = data as TimeSlot;
        setTimeSlots((prev) => upsertById(prev, saved, (a, b) => a.ordem - b.ordem));
        return saved;
      },
      [sessionUser?.nome, timeSlots.length]
    ),
    deleteTimeSlot: useCallback(async (id: string): Promise<void> => {
      if (!supabase) throw new Error('Supabase não configurado.');
      const { error } = await supabase.from('time_slots').delete().eq('id', id);
      if (error) throw new Error(error.message);
      setTimeSlots((prev) => prev.filter((t) => t.id !== id));
    }, []),
  };
}
