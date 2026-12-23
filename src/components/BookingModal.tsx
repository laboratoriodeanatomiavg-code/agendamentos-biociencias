import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Copy,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { BookingConflictError, type BookingInput } from '../hooks/useLabData';
import type {
  Booking,
  BookingStatus,
  CatalogItem,
  CatalogItemType,
  Cronograma,
  Lab,
  LabCategory,
  Sector,
  TimeSlot,
  Professor,
  Discipline,
  Course,
  Turma,
} from '../types';
import { BOOKING_STATUS_OPTIONS } from '../utils/colorPalette';
import { ConfirmDialog } from './ConfirmDialog';
import { useToast } from './ToastProvider';
import { SearchableSelect } from './SearchableSelect';
import { supabase } from '../lib/supabase';
import {
  extractLeadingTurmaFromTema,
  stripTurmaPrefixFromTema,
} from '../utils/hybridScheduleParser';
import { toUppercaseTitle, toTitleCase } from '../utils/textUtils';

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

function formatShortDateTime(isoString?: string | null): string {
  if (!isoString) return '—';
  try {
    const dt = new Date(isoString);
    if (isNaN(dt.getTime())) return '—';
    const dateStr = dt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });
    const timeStr = dt.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
    return `${dateStr} ${timeStr}`;
  } catch {
    return '—';
  }
}

const FIELD_TRANSLATIONS: Record<string, string> = {
  data: 'data',
  time_slot_id: 'horário',
  lab_id: 'laboratório',
  disciplina: 'disciplina',
  professor: 'professor',
  curso: 'curso',
  turma: 'turma',
  aula: 'aula',
  tema: 'tema',
  qtd_alunos: 'nº de alunos',
  status: 'status',
  observacoes: 'observações',
  materiais: 'materiais',
  cronograma_id: 'cronograma',
};

interface BookingModalProps {
  open: boolean;
  canEdit: boolean;
  initialBooking: Booking | null;
  presetDate?: string;
  presetSlotId?: string;
  presetLabId?: string;
  presetSectorId?: string;
  isDuplicateMode?: boolean;
  sectors: Sector[];
  categories: LabCategory[];
  labs: Lab[];
  timeSlots: TimeSlot[];
  catalogItems: CatalogItem[];
  professors: Professor[];
  disciplines: Discipline[];
  turmas?: Turma[];
  courses?: Course[];
  cronogramas: Cronograma[];
  autoReallocate: boolean;
  findFreeLabsForSlot: (
    dateISO: string,
    timeSlotId: string,
    sectorId: string,
    excludeBookingId?: string
  ) => Lab[];
  onSave: (input: BookingInput, existingId?: string) => Promise<Booking>;
  onDelete: (bookingId: string) => Promise<void>;
  onQuickAddCatalog: (
    tipo: CatalogItemType,
    sectorId: string | null,
    valor: string
  ) => Promise<CatalogItem>;
  onDeleteProfessor?: (id: string) => Promise<void>;
  onDeleteDiscipline?: (id: string) => Promise<void>;
  onDeleteTurma?: (id: string) => Promise<void>;
  onDeleteCourse?: (id: string) => Promise<void>;
  onDeleteCatalogItem?: (id: string) => Promise<void>;
  onRefreshAll?: () => Promise<void>;
  onClose: () => void;
}

export function BookingModal({
  open,
  canEdit,
  initialBooking,
  presetDate,
  presetSlotId,
  presetLabId,
  presetSectorId,
  isDuplicateMode = false,
  sectors,
  categories,
  labs,
  timeSlots,
  catalogItems,
  professors,
  disciplines,
  turmas = [],
  courses = [],
  cronogramas,
  autoReallocate,
  findFreeLabsForSlot,
  onSave,
  onDelete,
  onQuickAddCatalog,
  onDeleteProfessor,
  onDeleteDiscipline,
  onDeleteTurma,
  onDeleteCourse,
  onDeleteCatalogItem,
  onRefreshAll,
  onClose,
}: BookingModalProps) {
  const { showToast } = useToast();

  const isEditing = Boolean(initialBooking && !isDuplicateMode);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const sectorById = useMemo(
    () => new Map(sectors.map((s) => [s.id, s])),
    [sectors]
  );

  const [data, setData] = useState('');
  const [timeSlotId, setTimeSlotId] = useState('');
  const [labId, setLabId] = useState('');
  const [disciplina, setDisciplina] = useState('');
  const [professor, setProfessor] = useState('');
  const [curso, setCurso] = useState('');
  const [turma, setTurma] = useState('');
  const [tema, setTema] = useState('');
  const [savingQuickAddType, setSavingQuickAddType] = useState<CatalogItemType | null>(null);
  const [qtdAlunos, setQtdAlunos] = useState(0);
  const [status, setStatus] = useState<BookingStatus>('agendada');
  const [observacoes, setObservacoes] = useState('');
  const [materiaisText, setMateriaisText] = useState('');
  const [cronogramaId, setCronogramaId] = useState('');

  // bookingSectorId can be 'all' (Todos os Setores) or a specific sector ID
  const [bookingSectorId, setBookingSectorId] = useState<string>(
    presetSectorId && presetSectorId !== 'all' ? presetSectorId : 'all'
  );

  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [conflictState, setConflictState] = useState<{
    message: string;
    freeLabs: Lab[];
  } | null>(null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyItems, setHistoryItems] = useState<any[]>([]);

  const [localCatalogItems, setLocalCatalogItems] = useState<CatalogItem[]>(catalogItems);
  const [localCourses, setLocalCourses] = useState<Course[]>(courses);

  useEffect(() => {
    setLocalCatalogItems(catalogItems);
  }, [catalogItems]);

  useEffect(() => {
    setLocalCourses(courses);
  }, [courses]);

  const handleToggleHistory = async () => {
    if (!historyOpen) {
      if (!initialBooking?.id) return;
      setHistoryOpen(true);
      setHistoryLoading(true);
      try {
        const { data, error } = await supabase.rpc('booking_history', {
          p_booking_id: initialBooking.id,
        });
        if (error) throw error;
        setHistoryItems(Array.isArray(data) ? data.slice(0, 10) : []);
      } catch (err) {
        showToast('error', 'Erro ao carregar histórico');
        setHistoryItems([]);
      } finally {
        setHistoryLoading(false);
      }
    } else {
      setHistoryOpen(false);
    }
  };

  useEffect(() => {
    if (!open) {
      setHistoryOpen(false);
      setHistoryItems([]);
      // Resetar todos os estados locais do formulário ao fechar o modal
      setData('');
      setTimeSlotId('');
      setLabId('');
      setDisciplina('');
      setProfessor('');
      setCurso('');
      setTurma('');
      setTema('');
      setQtdAlunos(0);
      setStatus('agendada');
      setObservacoes('');
      setMateriaisText('');
      setCronogramaId('');

      setConflictState(null);
      return;
    }

    // Recarregar opções do Supabase sempre que o modal for aberto
    async function fetchFreshCatalog() {
      try {
        if (!supabase) return;
        const [catRes, coursesRes] = await Promise.all([
          supabase
            .from('catalog_items')
            .select('*')
            .order('valor', { ascending: true }),
          supabase
            .from('courses')
            .select('*')
            .order('name', { ascending: true }),
        ]);
        if (!catRes.error && catRes.data) {
          setLocalCatalogItems(catRes.data as CatalogItem[]);
        }
        if (!coursesRes.error && coursesRes.data) {
          setLocalCourses(coursesRes.data as Course[]);
        }
      } catch {
        // Fallback to prop
      }
    }
    void fetchFreshCatalog();

    setConflictState(null);

    if (initialBooking) {
      setData(initialBooking.data);
      setTimeSlotId(initialBooking.time_slot_id);
      setLabId(initialBooking.lab_id);
      setDisciplina(initialBooking.disciplina);
      setProfessor(initialBooking.professor);
      setCurso(initialBooking.curso);
      const rawTema = (initialBooking.tema || initialBooking.aula || '').trim();
      const extractedTurma = extractLeadingTurmaFromTema(rawTema);
      const cleanedTema = stripTurmaPrefixFromTema(rawTema);
      setTurma((initialBooking.turma || '').trim() || extractedTurma.turma || '');
      setTema(cleanedTema || rawTema);
      setQtdAlunos(initialBooking.qtd_alunos || 0);
      setStatus(isDuplicateMode ? 'agendada' : initialBooking.status);
      setObservacoes(initialBooking.observacoes || '');
      setMateriaisText((initialBooking.materiais || []).join(', '));
      setCronogramaId(initialBooking.cronograma_id || '');

      const foundLab = labs.find((l) => l.id === initialBooking.lab_id);
      const cat = foundLab ? categoryById.get(foundLab.category_id) : undefined;
      setBookingSectorId(initialBooking.sector_id || cat?.sector_id || 'all');
    } else {
      const defaultSlot =
        timeSlots.find((t) => t.id === presetSlotId) || timeSlots[0];
      setData(presetDate || new Date().toISOString().slice(0, 10));
      setTimeSlotId(defaultSlot?.id || '');

      setDisciplina('');
      setProfessor('');
      setCurso('');
      setTurma('');
      setTema('');
      setQtdAlunos(0);
      setStatus('agendada');
      setObservacoes('');
      setMateriaisText('');
      setCronogramaId('');

      if (presetLabId) {
        setLabId(presetLabId);
        const lab = labs.find((l) => l.id === presetLabId);
        const cat = lab ? categoryById.get(lab.category_id) : undefined;
        setBookingSectorId(cat?.sector_id || (presetSectorId && presetSectorId !== 'all' ? presetSectorId : 'all'));
      } else if (presetSectorId && presetSectorId !== 'all') {
        setBookingSectorId(presetSectorId);
        const firstLabInSector = labs.find((l) => {
          if (!l.ativo) return false;
          const cat = categoryById.get(l.category_id);
          return cat?.sector_id === presetSectorId;
        });
        setLabId(firstLabInSector?.id || '');
      } else {
        // Modo Todos os Laboratórios / Todos os Setores
        setBookingSectorId('all');
        setLabId('');
      }
    }
  }, [open, initialBooking, isDuplicateMode, labs, presetDate, presetLabId, presetSectorId, presetSlotId, timeSlots, categoryById, sectors]);

  const handleSectorChange = (newSec: string) => {
    setBookingSectorId(newSec);
    if (newSec !== 'all') {
      const currentLab = labs.find((l) => l.id === labId);
      const currentCat = currentLab ? categoryById.get(currentLab.category_id) : undefined;
      if (!currentCat || currentCat.sector_id !== newSec) {
        const firstInSec = labs.find((l) => {
          if (!l.ativo) return false;
          const c = categoryById.get(l.category_id);
          return c?.sector_id === newSec;
        });
        setLabId(firstInSec?.id || '');
      }
    }
  };

  const handleLabChange = (newLabId: string) => {
    setLabId(newLabId);
    if (newLabId) {
      const chosen = labs.find((l) => l.id === newLabId);
      if (chosen) {
        const cat = categoryById.get(chosen.category_id);
        if (cat?.sector_id && bookingSectorId !== 'all' && bookingSectorId !== cat.sector_id) {
          setBookingSectorId(cat.sector_id);
        }
      }
    }
  };

  const availableLabs = useMemo(() => {
    return labs.filter((l) => {
      if (!l.ativo && l.id !== labId) return false;
      if (bookingSectorId === 'all') return true;
      const cat = categoryById.get(l.category_id);
      return cat?.sector_id === bookingSectorId;
    });
  }, [labs, categoryById, bookingSectorId, labId]);

  const labsBySector = useMemo(() => {
    const list: { sector: Sector; labs: Lab[] }[] = [];
    const secMap = new Map<string, { sector: Sector; labs: Lab[] }>();
    for (const sec of sectors) {
      const entry = { sector: sec, labs: [] as Lab[] };
      secMap.set(sec.id, entry);
      list.push(entry);
    }
    for (const lab of availableLabs) {
      const cat = categoryById.get(lab.category_id);
      const secId = cat?.sector_id;
      if (secId && secMap.has(secId)) {
        secMap.get(secId)!.labs.push(lab);
      } else {
        let uncategorized = secMap.get('outros');
        if (!uncategorized) {
          uncategorized = {
            sector: { id: 'outros', nome: 'Outros Laboratórios', subtitulo: '', cor: 'gray', ordem: 999 },
            labs: [],
          };
          secMap.set('outros', uncategorized);
          list.push(uncategorized);
        }
        uncategorized.labs.push(lab);
      }
    }
    return list.filter((g) => g.labs.length > 0);
  }, [sectors, availableLabs, categoryById]);

  const selectedLab = useMemo(() => labs.find((l) => l.id === labId), [labs, labId]);
  const selectedCategory = selectedLab ? categoryById.get(selectedLab.category_id) : undefined;
  const activeSectorId = selectedCategory?.sector_id || (bookingSectorId !== 'all' ? bookingSectorId : undefined);
  const selectedSector = useMemo(() => {
    if (activeSectorId) {
      return sectorById.get(activeSectorId);
    }
    return undefined;
  }, [activeSectorId, sectorById]);

  const getOptionsFor = (tipo: CatalogItemType) =>
    localCatalogItems
      .filter((i) => {
        if (i.tipo !== tipo) return false;
        if (!activeSectorId) return true;
        return !i.sector_id || i.sector_id === activeSectorId;
      })
      .map((i) => i.valor);

  const professorOptions = useMemo(() => {
    const byKey = new Map<string, string>();
    professors
      .filter((p) => {
        if (!activeSectorId) return true;
        return !p.sector_ids || p.sector_ids.length === 0 || p.sector_ids.includes(activeSectorId);
      })
      .forEach((p) => {
        const name = p.name?.trim();
        if (name) {
          const key = name.toLocaleLowerCase('pt-BR');
          if (!byKey.has(key)) byKey.set(key, name);
        }
      });
    getOptionsFor('professor').forEach((val) => {
      const name = val?.trim();
      if (name) {
        const key = name.toLocaleLowerCase('pt-BR');
        if (!byKey.has(key)) byKey.set(key, name);
      }
    });
    return Array.from(byKey.values()).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
    );
  }, [professors, localCatalogItems, activeSectorId]);

  const disciplineOptions = useMemo(() => {
    const byKey = new Map<string, string>();
    disciplines
      .filter((d) => {
        if (!activeSectorId) return true;
        return !d.sector_ids || d.sector_ids.length === 0 || d.sector_ids.includes(activeSectorId);
      })
      .forEach((d) => {
        const name = d.name?.trim();
        if (name) {
          const key = name.toLocaleLowerCase('pt-BR');
          if (!byKey.has(key)) byKey.set(key, name);
        }
      });
    getOptionsFor('disciplina').forEach((val) => {
      const name = val?.trim();
      if (name) {
        const key = name.toLocaleLowerCase('pt-BR');
        if (!byKey.has(key)) byKey.set(key, name);
      }
    });
    return Array.from(byKey.values()).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
    );
  }, [disciplines, localCatalogItems, activeSectorId]);
  const courseOptions = useMemo(() => {
    const byKey = new Map<string, string>();
    localCourses.forEach((c) => {
      const name = c.name?.trim();
      if (name) {
        const key = name.toLocaleLowerCase('pt-BR');
        if (!byKey.has(key)) byKey.set(key, name);
      }
    });
    localCatalogItems
      .filter((i) => i.tipo === 'curso')
      .forEach((i) => {
        const val = i.valor?.trim();
        if (val) {
          const key = val.toLocaleLowerCase('pt-BR');
          if (!byKey.has(key)) byKey.set(key, val);
        }
      });
    return Array.from(byKey.values()).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
    );
  }, [localCourses, localCatalogItems]);

  const turmaOptions = useMemo(() => {
    const set = new Set<string>();
    turmas
      .filter(
        (t) =>
          !activeSectorId ||
          !t.sector_ids ||
          t.sector_ids.length === 0 ||
          t.sector_ids.includes(activeSectorId)
      )
      .forEach((t) => set.add(t.name));
    getOptionsFor('turma').forEach((v) => set.add(v));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }, [turmas, localCatalogItems, activeSectorId]);

  const themeOptions = useMemo(() => {
    const set = new Set<string>();
    localCatalogItems
      .filter(
        (i) =>
          (i.tipo === 'conteudo' || (i.tipo as string) === 'tema') &&
          (!activeSectorId || !i.sector_id || i.sector_id === activeSectorId)
      )
      .forEach((i) => set.add(i.valor));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }, [localCatalogItems, activeSectorId]);

  const materialOptions = useMemo(() => getOptionsFor('material'), [localCatalogItems, activeSectorId]);

  const submitWithLab = async (targetLabId: string) => {
    const targetLab = labs.find((l) => l.id === targetLabId);
    const targetSlot = timeSlots.find((s) => s.id === timeSlotId);
    if (!targetLab || !targetSlot || !data) {
      showToast('warning', 'Dados obrigatórios', 'Preencha data, horário e laboratório.');
      return;
    }

    const cat = categoryById.get(targetLab.category_id);
    const sectorId = cat?.sector_id || activeSectorId;

    // Se laboratório estiver inativo e auto_reallocate ativo, sugere livre automaticamente
    if (!targetLab.ativo && autoReallocate) {
      const freeLabs = findFreeLabsForSlot(data, targetSlot.id, sectorId, isEditing ? initialBooking?.id : undefined);
      if (freeLabs.length > 0) {
        setConflictState({
          message: `O laboratório "${targetLab.nome}" está desativado/bloqueado. Sugerimos realocar para um laboratório livre do mesmo setor:`,
          freeLabs,
        });
        return;
      }
    }

    const materiais = materiaisText
      .split(/[,;\n]/)
      .map((m) => m.trim())
      .filter(Boolean);

    const rawTemaInput = tema.trim();
    const extractedFromTemaInput = extractLeadingTurmaFromTema(rawTemaInput);
    const cleanTemaInput = stripTurmaPrefixFromTema(rawTemaInput) || rawTemaInput;
    const resolvedTurmaInput = turma.trim() || extractedFromTemaInput.turma || '';

    const payload: BookingInput = {
      data,
      shift: targetSlot.shift,
      time_slot_id: targetSlot.id,
      categoria: targetLab.category_id,
      lab_id: targetLab.id,
      lab_nome: targetLab.nome,
      disciplina: disciplina.trim(),
      professor: professor.trim(),
      curso: curso.trim(),
      turma: resolvedTurmaInput,
      periodo: targetSlot.rotulo,
      aula: cleanTemaInput,
      tema: cleanTemaInput,
      qtd_alunos: Math.max(0, Number(qtdAlunos) || 0),
      status,
      observacoes: observacoes.trim(),
      materiais,
      cronograma_id: cronogramaId || null,
      sector_id: sectorId,
    };

    setSaving(true);
    setConflictState(null);
    try {
      await onSave(payload, isEditing ? initialBooking?.id : undefined);
      showToast('success', isEditing ? 'Agendamento atualizado' : 'Aula agendada com sucesso');
      onClose();
    } catch (err) {
      if (err instanceof BookingConflictError) {
        setConflictState({
          message: err.message,
          freeLabs: err.freeLabs,
        });
        showToast('warning', 'Conflito de horário', err.message);
      } else {
        showToast('error', 'Erro ao salvar', err instanceof Error ? err.message : '');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    await submitWithLab(labId);
  };

  const handleQuickAdd = async (tipo: CatalogItemType, value: string, rethrow = false) => {
    const clean = value.trim();
    if (!clean) return;
    setSavingQuickAddType(tipo);
    try {
      const created = await onQuickAddCatalog(
        tipo,
        tipo === 'curso' ? null : (activeSectorId ?? null),
        clean
      );
      setLocalCatalogItems((prev) => {
        if (prev.some((i) => i.id === created.id)) return prev;
        return [...prev, created].sort((a, b) => a.valor.localeCompare(b.valor));
      });
      if (tipo === 'curso') {
        setLocalCourses((prev) => {
          const normalized = clean.toLocaleLowerCase('pt-BR');
          if (prev.some((c) => c.name.trim().toLocaleLowerCase('pt-BR') === normalized)) return prev;
          return [...prev, { id: `temp-${created.id}`, name: clean }].sort((a, b) =>
            a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' })
          );
        });
      }
      if (onRefreshAll) {
        try {
          await onRefreshAll();
          console.log('[BookingModal] onRefreshAll() chamado e dados recarregados após cadastro rápido:', {
            tipo,
            valor: clean,
            sectorId: tipo === 'curso' ? null : (activeSectorId ?? null),
            createdId: created?.id,
          });
        } catch (refreshErr) {
          console.error('[BookingModal] Erro ao executar onRefreshAll() após cadastro rápido:', refreshErr);
        }
      } else {
        console.warn('[BookingModal] onRefreshAll não foi fornecido ao BookingModal.');
      }
      showToast('success', 'Item adicionado aos cadastros', clean);
    } catch (err) {
      showToast('error', 'Não foi possível cadastrar', err instanceof Error ? err.message : '');
      if (rethrow) throw err;
    } finally {
      setSavingQuickAddType(null);
    }
  };

  const handleQuickDelete = async (tipo: CatalogItemType, value: string) => {
    const clean = value.trim();
    if (!clean) return;
    const normalized = clean.toLocaleLowerCase('pt-BR');

    try {
      const removedCatalogIds: string[] = [];
      const matchingCatalog = localCatalogItems.filter((item) => {
        const typeMatches =
          tipo === 'conteudo'
            ? item.tipo === 'conteudo' || (item.tipo as string) === 'tema'
            : item.tipo === tipo;
        if (!typeMatches) return false;
        if (tipo !== 'curso' && activeSectorId && item.sector_id && item.sector_id !== activeSectorId) {
          return false;
        }
        return item.valor.trim().toLocaleLowerCase('pt-BR') === normalized;
      });

      const tasks: Promise<void>[] = [];

      if (tipo === 'professor' && onDeleteProfessor) {
        professors
          .filter((p) => {
            const matchesSector =
              !activeSectorId ||
              !p.sector_ids ||
              p.sector_ids.length === 0 ||
              p.sector_ids.includes(activeSectorId);
            return matchesSector && p.name.trim().toLocaleLowerCase('pt-BR') === normalized;
          })
          .forEach((p) => tasks.push(onDeleteProfessor(p.id)));
      } else if (tipo === 'disciplina' && onDeleteDiscipline) {
        disciplines
          .filter((d) => {
            const matchesSector =
              !activeSectorId ||
              !d.sector_ids ||
              d.sector_ids.length === 0 ||
              d.sector_ids.includes(activeSectorId);
            return matchesSector && d.name.trim().toLocaleLowerCase('pt-BR') === normalized;
          })
          .forEach((d) => tasks.push(onDeleteDiscipline(d.id)));
      } else if (tipo === 'turma' && onDeleteTurma) {
        turmas
          .filter((t) => {
            const matchesSector =
              !activeSectorId ||
              !t.sector_ids ||
              t.sector_ids.length === 0 ||
              t.sector_ids.includes(activeSectorId);
            return matchesSector && t.name.trim().toLocaleLowerCase('pt-BR') === normalized;
          })
          .forEach((t) => tasks.push(onDeleteTurma(t.id)));
      } else if (tipo === 'curso' && onDeleteCourse) {
        localCourses
          .filter((c) => c.name.trim().toLocaleLowerCase('pt-BR') === normalized)
          .forEach((c) => {
            if (!c.id.startsWith('temp-')) {
              tasks.push(onDeleteCourse(c.id));
            }
          });
      }

      if (onDeleteCatalogItem) {
        matchingCatalog.forEach((item) => {
          removedCatalogIds.push(item.id);
          tasks.push(onDeleteCatalogItem(item.id));
        });
      }

      if (tasks.length === 0) {
        throw new Error('Registro não encontrado para exclusão.');
      }

      await Promise.all(tasks);

      if (removedCatalogIds.length > 0) {
        const removedSet = new Set(removedCatalogIds);
        setLocalCatalogItems((prev) => prev.filter((item) => !removedSet.has(item.id)));
      }
      if (tipo === 'curso') {
        setLocalCourses((prev) =>
          prev.filter((c) => c.name.trim().toLocaleLowerCase('pt-BR') !== normalized)
        );
      }

      if (onRefreshAll) {
        await onRefreshAll();
      }
      showToast('success', 'Item excluído dos cadastros', clean);
    } catch (err) {
      showToast('error', 'Não foi possível excluir', err instanceof Error ? err.message : '');
      throw err;
    }
  };

  const handleDelete = async () => {
    if (!initialBooking) return;
    try {
      await onDelete(initialBooking.id);
      showToast('success', 'Agendamento excluído');
      onClose();
    } catch (err) {
      console.error('[BookingModal] Erro ao excluir agendamento:', err);
      const message =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
            ? err
            : 'Erro desconhecido ao excluir o agendamento.';
      showToast('error', 'Falha ao excluir', message);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-2.5 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[85vh] supports-[max-height:85dvh]:max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="shrink-0 flex items-start justify-between gap-3 border-b border-slate-100 bg-white px-5 py-4 sm:px-6">
          <div>
            <div className="flex items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {toUppercaseTitle(
                  isEditing
                    ? 'Editar Agendamento'
                    : isDuplicateMode
                      ? 'Duplicar Agendamento'
                      : 'Novo Agendamento'
                )}
              </p>
              {selectedSector && (
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide border ${
                    selectedSector.id === 'anatomia'
                      ? 'bg-orange-50 text-orange-700 border-orange-200'
                      : selectedSector.id === 'biociencias'
                      ? 'bg-teal-50 text-teal-700 border-teal-200'
                      : selectedSector.id === 'odonto'
                      ? 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200'
                      : selectedSector.id === 'edfisica'
                      ? 'bg-lime-50 text-lime-800 border-lime-300'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {toTitleCase(selectedSector.nome)}
                </span>
              )}
            </div>
            <h2 className="mt-0.5 text-lg font-bold text-slate-900">
              {selectedLab
                ? `${toUppercaseTitle(selectedLab.nome)}${selectedCategory ? ` · ${toTitleCase(selectedCategory.nome)}` : ''}`
                : 'SELECIONE O LABORATÓRIO'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 sm:px-6 space-y-4">
            {conflictState && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                <div className="flex items-start gap-2 font-bold">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>{conflictState.message}</span>
                </div>
            {conflictState.freeLabs.length > 0 ? (
              <div className="mt-3">
                <p className="font-semibold text-amber-900">
                  Laboratórios livres do mesmo setor neste horário:
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {conflictState.freeLabs.map((freeLab) => (
                    <button
                      key={freeLab.id}
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setLabId(freeLab.id);
                        void submitWithLab(freeLab.id);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                    >
                      Mover para {freeLab.nome}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-2 text-amber-900">
                Não há outros laboratórios livres neste mesmo setor e horário. Escolha outra data ou
                horário.
              </p>
            )}
          </div>
        )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Data</label>
              <input
                type="date"
                required
                disabled={!canEdit}
                value={data}
                onChange={(e) => setData(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm tabular-nums disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Turno / Horário</label>
              <div className="mt-1">
                <SearchableSelect
                  required
                  disabled={!canEdit}
                  value={timeSlotId}
                  onChange={setTimeSlotId}
                  options={timeSlots.map((slot) => ({ value: slot.id, label: `${slot.shift.toUpperCase()} — ${slot.rotulo}` }))}
                  placeholder="Selecione o horário..."
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Setor</label>
              <div className="mt-1">
                <SearchableSelect
                  disabled={!canEdit}
                  value={bookingSectorId}
                  onChange={handleSectorChange}
                  options={[{ value: 'all', label: 'Todos os Setores (Todos os Labs)' }, ...sectors.map((s) => ({ value: s.id, label: s.nome }))]}
                  placeholder="Todos os Setores"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Laboratório</label>
              <div className="mt-1">
                <SearchableSelect
                  required
                  disabled={!canEdit}
                  value={labId}
                  onChange={handleLabChange}
                  options={(bookingSectorId === 'all' ? labs : availableLabs).map((lab) => {
                    const cat = categoryById.get(lab.category_id);
                    const sec = sectors.find((s) => s.id === cat?.sector_id);
                    return {
                      value: lab.id,
                      label: lab.nome,
                      sublabel: [sec?.nome, cat?.nome].filter(Boolean).join(' · ') || lab.andar || '',
                    };
                  })}
                  placeholder="Selecione o laboratório..."
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700">Professor(a)</label>
                {canEdit && professor.trim() && !professorOptions.includes(professor.trim()) && (
                  <button
                    type="button"
                    disabled={savingQuickAddType === 'professor'}
                    onClick={() => void handleQuickAdd('professor', professor)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {savingQuickAddType === 'professor' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Salvar no catálogo
                  </button>
                )}
              </div>
              <div className="mt-1">
                <SearchableSelect
                  disabled={!canEdit}
                  value={professor}
                  onChange={setProfessor}
                  options={[{ value: '', label: 'Selecione o professor...' }, ...professorOptions.map((opt) => ({ value: opt, label: opt }))]}
                  placeholder="Selecione o professor..."
                  onCreateNew={canEdit ? (val) => handleQuickAdd('professor', val, true) : undefined}
                  createNewLabel="Cadastrar"
                  onDeleteItem={canEdit && (onDeleteProfessor || onDeleteCatalogItem) ? (val) => handleQuickDelete('professor', val) : undefined}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700">Curso</label>
                {canEdit && curso.trim() && !courseOptions.includes(curso.trim()) && (
                  <button
                    type="button"
                    disabled={savingQuickAddType === 'curso'}
                    onClick={() => void handleQuickAdd('curso', curso)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {savingQuickAddType === 'curso' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Salvar curso
                  </button>
                )}
              </div>
              <div className="mt-1">
                <SearchableSelect
                  disabled={!canEdit}
                  value={curso}
                  onChange={setCurso}
                  options={[{ value: '', label: 'Selecione o curso...' }, ...courseOptions.map((opt) => ({ value: opt, label: opt }))]}
                  placeholder="Selecione o curso..."
                  onCreateNew={canEdit ? (val) => handleQuickAdd('curso', val, true) : undefined}
                  createNewLabel="Cadastrar curso"
                  onDeleteItem={canEdit && (onDeleteCourse || onDeleteCatalogItem) ? (val) => handleQuickDelete('curso', val) : undefined}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700">Disciplina</label>
                {canEdit && disciplina.trim() && !disciplineOptions.includes(disciplina.trim()) && (
                  <button
                    type="button"
                    disabled={savingQuickAddType === 'disciplina'}
                    onClick={() => void handleQuickAdd('disciplina', disciplina)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {savingQuickAddType === 'disciplina' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Salvar no catálogo
                  </button>
                )}
              </div>
              <div className="mt-1">
                <SearchableSelect
                  disabled={!canEdit}
                  value={disciplina}
                  onChange={setDisciplina}
                  options={[{ value: '', label: 'Selecione a disciplina...' }, ...disciplineOptions.map((opt) => ({ value: opt, label: opt }))]}
                  placeholder="Selecione a disciplina..."
                  onCreateNew={canEdit ? (val) => handleQuickAdd('disciplina', val, true) : undefined}
                  createNewLabel="Cadastrar"
                  onDeleteItem={canEdit && (onDeleteDiscipline || onDeleteCatalogItem) ? (val) => handleQuickDelete('disciplina', val) : undefined}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700">Turma</label>
                {canEdit && turma.trim() && !turmaOptions.includes(turma.trim()) && (
                  <button
                    type="button"
                    disabled={savingQuickAddType === 'turma'}
                    onClick={() => void handleQuickAdd('turma', turma)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {savingQuickAddType === 'turma' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Salvar
                  </button>
                )}
              </div>
              <div className="mt-1">
                <SearchableSelect
                  disabled={!canEdit}
                  value={turma}
                  onChange={setTurma}
                  options={[{ value: '', label: 'Selecione a turma...' }, ...turmaOptions.map((opt) => ({ value: opt, label: opt }))]}
                  placeholder="Selecione a turma..."
                  onCreateNew={canEdit ? (val) => handleQuickAdd('turma', val, true) : undefined}
                  createNewLabel="Cadastrar"
                  onDeleteItem={canEdit && (onDeleteTurma || onDeleteCatalogItem) ? (val) => handleQuickDelete('turma', val) : undefined}
                />
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">
                Tema / Conteúdo da Aula
              </label>
              {canEdit && tema.trim() && !themeOptions.includes(tema.trim()) && (
                <button
                  type="button"
                  disabled={savingQuickAddType === 'conteudo'}
                  onClick={() => void handleQuickAdd('conteudo', tema)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer disabled:opacity-50"
                >
                  {savingQuickAddType === 'conteudo' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Salvar conteúdo
                </button>
              )}
            </div>
            <div className="mt-1">
              <SearchableSelect
                disabled={!canEdit}
                value={tema}
                onChange={setTema}
                options={[{ value: '', label: 'Selecione o tema / conteúdo...' }, ...themeOptions.map((opt) => ({ value: opt, label: opt }))]}
                placeholder="Selecione o tema / conteúdo..."
                onCreateNew={canEdit ? (val) => handleQuickAdd('conteudo', val, true) : undefined}
                createNewLabel="Cadastrar conteúdo"
                onDeleteItem={canEdit && onDeleteCatalogItem ? (val) => handleQuickDelete('conteudo', val) : undefined}
              />
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Status</label>
                  <div className="mt-1">
                    <SearchableSelect
                      disabled={!canEdit}
                      value={status}
                      onChange={(val) => setStatus(val as BookingStatus)}
                      options={BOOKING_STATUS_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
                      placeholder="Status"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Qtd. Alunos</label>
                  <input
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={qtdAlunos}
                    onChange={(e) => setQtdAlunos(Number(e.target.value))}
                    className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm tabular-nums disabled:bg-slate-50 bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Cronograma Vinculado
                  </label>
                  <div className="mt-1">
                    <SearchableSelect
                      disabled={!canEdit}
                      value={cronogramaId}
                      onChange={setCronogramaId}
                      options={[{ value: '', label: 'Nenhum' }, ...cronogramas.map((c) => ({ value: c.id, label: c.titulo }))]}
                      placeholder="Nenhum"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Materiais (separados por vírgula)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={materiaisText}
                  onChange={(e) => setMateriaisText(e.target.value)}
                  placeholder="Ex.: Microscópios, Lâminas"
                  className="mt-1 w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50 bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Observações</label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Observações operacionais"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 bg-white"
                />
              </div>
            </div>

          {isEditing && initialBooking && (
            <div className="border-t border-slate-100 pt-3 pb-1 space-y-1.5">
              <p className="text-xs text-slate-500">
                {initialBooking.created_by ? `Criada por ${initialBooking.created_by} em ${formatFullDateTime(initialBooking.created_at)} · ` : ''}
                Última alteração por {initialBooking.updated_by || 'Sistema'} em {formatFullDateTime(initialBooking.updated_at)}
              </p>
              <div>
                <button
                  type="button"
                  onClick={() => void handleToggleHistory()}
                  className="text-xs font-semibold text-slate-900 underline hover:text-slate-700"
                >
                  {historyOpen ? 'Ocultar histórico' : 'Ver histórico'}
                </button>

                {historyOpen && (
                  <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1.5 max-h-48 overflow-y-auto">
                    {historyLoading ? (
                      <p className="text-slate-500">Carregando...</p>
                    ) : historyItems.length === 0 ? (
                      <p className="text-slate-500">Sem histórico.</p>
                    ) : (
                      historyItems.map((item, idx) => {
                        const tipo = item.tipo || item.action || 'UPDATE';
                        const ator = item.ator || item.actor_nome || 'Sistema';
                        const quando = item.quando || item.timestamp || item.created_at;
                        const whenStr = formatShortDateTime(quando);
                        const rawCampos = item.campos || item.fields || item.columns || [];
                        const camposArr = Array.isArray(rawCampos)
                          ? rawCampos.map((c: string) => FIELD_TRANSLATIONS[c] || c)
                          : [];

                        if (tipo === 'INSERT') {
                          return (
                            <div key={idx} className="leading-snug">
                              {whenStr} · {ator} criou a aula
                            </div>
                          );
                        } else {
                          return (
                            <div key={idx} className="leading-snug">
                              {whenStr} · {ator} alterou: {camposArr.length > 0 ? camposArr.join(', ') : 'dados'}
                            </div>
                          );
                        }
                      })
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          </div>

          <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:px-6">
            <div className="flex items-center gap-2">
              {canEdit && isEditing && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    Excluir
                  </button>
                  <button
                    type="button"
                    onClick={() => void submitWithLab(labId)}
                    className="hidden"
                  />
                </>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {canEdit ? 'Cancelar' : 'Fechar'}
              </button>
              {canEdit && (
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Salvando...
                    </>
                  ) : isDuplicateMode ? (
                    <>
                      <Copy className="h-4 w-4" />
                      Criar cópia
                    </>
                  ) : (
                    'Salvar agendamento'
                  )}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        danger
        title="Excluir agendamento?"
        description="Esta ação removerá o agendamento permanentemente do banco de dados Supabase e ficará registrada na auditoria."
        confirmLabel="Excluir definitivamente"
        onConfirm={handleDelete}
        onClose={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
