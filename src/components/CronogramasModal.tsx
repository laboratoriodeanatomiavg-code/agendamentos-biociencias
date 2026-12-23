import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownAZ,
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FileUp,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { BookingConflictError } from '../hooks/useLabData';
import { supabase } from '../lib/supabase';
import { ensurePdfForWordUpload } from '../lib/convertDocxToPdf';
import {
  getCronogramaSignedUrl,
  isCronogramaDownloadOnly,
  isCronogramaPdf,
  openCronogramaFile,
} from '../lib/openCronograma';
import type {
  Booking,
  Cronograma,
  CronogramaLesson,
  Lab,
  Sector,
  TimeSlot,
} from '../types';
import { formatBytes, formatDateShortPT } from '../utils/dateUtils';
import { ConfirmDialog } from './ConfirmDialog';
import { useToast } from './ToastProvider';
import { SearchableSelect } from './SearchableSelect';

interface CronogramasModalProps {
  open: boolean;
  canEdit: boolean;
  isAdmin?: boolean;
  actorName: string;
  initialCronogramaId?: string | null;
  sectors: Sector[];
  labs: Lab[];
  timeSlots: TimeSlot[];
  cronogramas: Cronograma[];
  lessons: CronogramaLesson[];
  bookings?: Booking[];
  onRefreshAll: () => Promise<void>;
  onScheduleLesson: (lesson: CronogramaLesson, cronograma: Cronograma) => void;
  onScheduleLessonDirect: (lesson: CronogramaLesson, cronograma: Cronograma) => Promise<void>;
  onClose: () => void;
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function CronogramasModal({
  open,
  canEdit,
  isAdmin,
  actorName,
  initialCronogramaId,
  sectors,
  labs,
  timeSlots,
  cronogramas,
  lessons,
  bookings = [],
  onRefreshAll,
  onScheduleLesson,
  onScheduleLessonDirect,
  onClose,
}: CronogramasModalProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  const [selectedId, setSelectedId] = useState<string | null>(initialCronogramaId || null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [mobileView, setMobileView] = useState<'list' | 'details' | 'form'>('list');

  // Trava a rolagem da página de fundo quando o modal estiver aberto
  useEffect(() => {
    if (open) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [open]);

  // Novo cronograma
  const [titulo, setTitulo] = useState('');
  const [sectorId, setSectorId] = useState(sectors[0]?.id || 'anatomia');
  const [disciplina, setDisciplina] = useState('');
  const [curso, setCurso] = useState('');
  const [professor, setProfessor] = useState('');
  const [turma, setTurma] = useState('');
  const [periodoAcademico, setPeriodoAcademico] = useState('');
  const [descricao, setDescricao] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // Modo de edição de cronograma existente
  const [isEditing, setIsEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editTitulo, setEditTitulo] = useState('');
  const [editSectorId, setEditSectorId] = useState(sectors[0]?.id || 'anatomia');
  const [editDisciplina, setEditDisciplina] = useState('');
  const [editCurso, setEditCurso] = useState('');
  const [editProfessor, setEditProfessor] = useState('');
  const [editTurma, setEditTurma] = useState('');
  const [editPeriodoAcademico, setEditPeriodoAcademico] = useState('');
  const [editDescricao, setEditDescricao] = useState('');
  const [editFile, setEditFile] = useState<File | null>(null);
  const [editRemoveFile, setEditRemoveFile] = useState(false);
  const [syncLinkedBookings, setSyncLinkedBookings] = useState(true);

  // Edição / criação de aula individual do cronograma
  const [lessonModal, setLessonModal] = useState<{
    open: boolean;
    isNew: boolean;
    lessonId?: string;
    ordem: number;
    tema: string;
    data: string;
    slot_id: string;
    lab_id: string;
    professor: string;
    turma: string;
    disciplina: string;
    observacoes: string;
  } | null>(null);
  const [savingLesson, setSavingLesson] = useState(false);
  const [deleteLessonTarget, setDeleteLessonTarget] = useState<CronogramaLesson | null>(null);
  const [deletingLesson, setDeletingLesson] = useState(false);

  // Exclusão com opção de manter ou excluir agendamentos vinculados
  const [deleteTarget, setDeleteTarget] = useState<Cronograma | null>(null);
  const [deleteLinkedBookings, setDeleteLinkedBookings] = useState(false);
  const [deletingCronograma, setDeletingCronograma] = useState(false);
  const [openingFileId, setOpeningFileId] = useState<string | null>(null);
  const [filePreview, setFilePreview] = useState<{
    cronogramaId: string;
    url: string | null;
    isPdf: boolean;
    isDownloadOnly: boolean;
    loading: boolean;
    error: string | null;
    fetchedAt: number;
  } | null>(null);
  const [showInlinePreview, setShowInlinePreview] = useState(true);
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0);
  const [showDeleteAllConfirm, setShowDeleteAllConfirm] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [selectedCronogramaIds, setSelectedCronogramaIds] = useState<string[]>([]);
  const [showDeleteSelectedConfirm, setShowDeleteSelectedConfirm] = useState(false);
  const [deletingSelected, setDeletingSelected] = useState(false);

  // Seleção múltipla e agendamento em lote de aulas do cronograma
  const [selectedLessonIds, setSelectedLessonIds] = useState<string[]>([]);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    label: string;
  } | null>(null);
  const [batchSummary, setBatchSummary] = useState<{
    total: number;
    successCount: number;
    conflicts: Array<{ lesson: CronogramaLesson; reason: string }>;
    errors: Array<{ lesson: CronogramaLesson; reason: string }>;
  } | null>(null);

  const handleConfirmDeleteSelected = async () => {
    if (!supabase || !isAdmin || selectedCronogramaIds.length === 0) return;
    setDeletingSelected(true);
    try {
      const targetCronos = cronogramas.filter((c) => selectedCronogramaIds.includes(c.id));
      for (const crono of targetCronos) {
        try {
          const { data, error } = await supabase.rpc('delete_cronograma_with_options', {
            p_cronograma_id: crono.id,
            p_delete_bookings: true,
          });
          if (error) throw error;
          const result = data as { arquivo_path?: string | null } | null;
          const storagePath = result?.arquivo_path || crono.arquivo_path;
          if (storagePath) {
            try {
              await supabase.storage.from('cronogramas').remove([storagePath]);
            } catch {}
          }
        } catch {
          if (crono.arquivo_path) {
            try {
              await supabase.storage.from('cronogramas').remove([crono.arquivo_path]);
            } catch {}
          }
          await supabase.from('cronogramas').delete().eq('id', crono.id);
        }
      }
      setSelectedCronogramaIds([]);
      setSelectedId(null);
      setMobileView('list');
      setShowDeleteSelectedConfirm(false);
      await onRefreshAll();
      showToast('success', `${targetCronos.length} cronograma(s) excluído(s) com sucesso.`);
    } catch (err) {
      showToast('error', 'Erro ao excluir cronogramas selecionados', err instanceof Error ? err.message : '');
    } finally {
      setDeletingSelected(false);
    }
  };

  const handleConfirmDeleteAll = async () => {
    if (!supabase || !isAdmin) return;
    setDeletingAll(true);
    try {
      for (const crono of cronogramas) {
        try {
          const { data, error } = await supabase.rpc('delete_cronograma_with_options', {
            p_cronograma_id: crono.id,
            p_delete_bookings: true,
          });
          if (error) throw error;
          const result = data as { arquivo_path?: string | null } | null;
          const storagePath = result?.arquivo_path || crono.arquivo_path;
          if (storagePath) {
            try {
              await supabase.storage.from('cronogramas').remove([storagePath]);
            } catch {}
          }
        } catch {
          if (crono.arquivo_path) {
            try {
              await supabase.storage.from('cronogramas').remove([crono.arquivo_path]);
            } catch {}
          }
          await supabase.from('cronogramas').delete().eq('id', crono.id);
        }
      }
      setSelectedCronogramaIds([]);
      setSelectedId(null);
      setMobileView('list');
      setShowDeleteAllConfirm(false);
      await onRefreshAll();
      showToast('success', 'Todos os cronogramas foram excluídos com sucesso.');
    } catch (err) {
      showToast('error', 'Erro ao excluir todos os cronogramas', err instanceof Error ? err.message : '');
    } finally {
      setDeletingAll(false);
    }
  };

  // Busca / filtro na lista
  const [filterText, setFilterText] = useState('');

  // Ordenação alfabética pelo título ou nome do arquivo (A-Z)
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

  const filteredCronogramas = useMemo(() => {
    if (!filterText.trim()) return sortedCronogramas;
    const q = filterText.toLowerCase().trim();
    return sortedCronogramas.filter((c) => {
      const matchTitulo = c.titulo?.toLowerCase().includes(q);
      const matchArquivo = c.arquivo_nome?.toLowerCase().includes(q);
      const matchDisciplina = c.disciplina?.toLowerCase().includes(q);
      const matchProfessor = c.professor?.toLowerCase().includes(q);
      const matchTurma = c.turma?.toLowerCase().includes(q);
      return matchTitulo || matchArquivo || matchDisciplina || matchProfessor || matchTurma;
    });
  }, [sortedCronogramas, filterText]);

  React.useEffect(() => {
    if (open) {
      setShowNewForm(false);
      setIsEditing(false);
      setMobileView('list');

      if (initialCronogramaId) {
        setSelectedId(initialCronogramaId);
      } else {
        setSelectedId(null);
      }
    }
  }, [open, initialCronogramaId]);

  const activeCronograma = useMemo(
    () => sortedCronogramas.find((c) => c.id === selectedId) || null,
    [sortedCronogramas, selectedId]
  );

  const activeLessons = useMemo(
    () =>
      activeCronograma
        ? lessons.filter((l) => l.cronograma_id === activeCronograma.id)
        : [],
    [activeCronograma, lessons]
  );

  const getLinkedBooking = (lesson: CronogramaLesson): Booking | undefined => {
    if (lesson.booking_id) {
      const found = bookings.find((b) => b.id === lesson.booking_id && b.status !== 'cancelada');
      if (found) return found;
    }
    if (!activeCronograma || !lesson.data) return undefined;
    return bookings.find(
      (b) =>
        b.status !== 'cancelada' &&
        b.cronograma_id === activeCronograma.id &&
        b.data === lesson.data &&
        (b.time_slot_id === lesson.slot_id || !lesson.slot_id)
    );
  };

  const isLessonScheduled = (lesson: CronogramaLesson): boolean => {
    return Boolean(lesson.booking_id || getLinkedBooking(lesson));
  };

  const schedulableLessons = useMemo(
    () => activeLessons.filter((l) => !isLessonScheduled(l)),
    [activeLessons, bookings, activeCronograma]
  );

  React.useEffect(() => {
    setSelectedLessonIds([]);
    setBatchSummary(null);
  }, [selectedId, open]);

  React.useEffect(() => {
    if (!open || showNewForm || isEditing || !activeCronograma || !activeCronograma.arquivo_path) {
      setFilePreview(null);
      return;
    }

    let cancelled = false;
    const isPdf = isCronogramaPdf(activeCronograma);
    const isDownloadOnly = isCronogramaDownloadOnly(activeCronograma);

    setFilePreview({
      cronogramaId: activeCronograma.id,
      url: null,
      isPdf,
      isDownloadOnly,
      loading: true,
      error: null,
      fetchedAt: 0,
    });

    void getCronogramaSignedUrl(supabase, activeCronograma, isDownloadOnly, 1800).then((res) => {
      if (cancelled) return;
      if ('url' in res) {
        setFilePreview({
          cronogramaId: activeCronograma.id,
          url: res.url,
          isPdf,
          isDownloadOnly,
          loading: false,
          error: null,
          fetchedAt: Date.now(),
        });
      } else {
        setFilePreview({
          cronogramaId: activeCronograma.id,
          url: null,
          isPdf,
          isDownloadOnly,
          loading: false,
          error: res.errorMessage,
          fetchedAt: 0,
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    showNewForm,
    isEditing,
    activeCronograma?.id,
    activeCronograma?.arquivo_path,
    activeCronograma?.arquivo_nome,
    activeCronograma?.arquivo_tipo,
    activeCronograma?.updated_at,
    previewRefreshKey,
  ]);

  const sectorMap = useMemo(() => new Map(sectors.map((s) => [s.id, s.nome])), [sectors]);
  const labMap = useMemo(() => new Map(labs.map((l) => [l.id, l.nome])), [labs]);
  const slotMap = useMemo(() => new Map(timeSlots.map((t) => [t.id, t.rotulo])), [timeSlots]);

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) {
      showToast('error', 'Arquivo muito grande', 'O tamanho máximo permitido é 10 MB.');
      e.target.value = '';
      return;
    }
    setFile(f);
    if (!titulo.trim()) {
      setTitulo(f.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleEditFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) {
      showToast('error', 'Arquivo muito grande', 'O tamanho máximo permitido é 10 MB.');
      e.target.value = '';
      return;
    }
    setEditFile(f);
    setEditRemoveFile(false);
  };

  const getContentType = (f: File) => {
    if (f.type && f.type !== 'application/octet-stream') return f.type;
    const name = f.name.toLowerCase();
    if (name.endsWith('.pdf')) return 'application/pdf';
    if (name.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (name.endsWith('.doc')) return 'application/msword';
    if (name.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (name.endsWith('.xls')) return 'application/vnd.ms-excel';
    if (name.endsWith('.csv')) return 'text/csv';
    if (name.endsWith('.txt')) return 'text/plain';
    return 'application/octet-stream';
  };

  const handleCreateCronograma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !canEdit || !titulo.trim()) return;

    setUploading(true);
    let uploadedPath: string | null = null;
    try {
      let fileToUpload: File | null = file;
      let convertedFromWord = false;
      if (fileToUpload) {
        const prepared = await ensurePdfForWordUpload(fileToUpload, supabase);
        fileToUpload = prepared.file;
        convertedFromWord = prepared.convertedFromWord;

        const safeName = fileToUpload.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        uploadedPath = `${sectorId}/${Date.now()}_${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from('cronogramas')
          .upload(uploadedPath, fileToUpload, {
            contentType: getContentType(fileToUpload),
            upsert: false,
          });
        if (uploadErr) throw new Error(uploadErr.message);
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('cronogramas')
        .insert({
          titulo: titulo.trim(),
          sector_id: sectorId,
          disciplina: disciplina.trim(),
          curso: curso.trim(),
          professor: professor.trim(),
          turma: turma.trim(),
          periodo_academico: periodoAcademico.trim(),
          descricao: descricao.trim(),
          arquivo_path: uploadedPath,
          arquivo_nome: fileToUpload?.name || null,
          arquivo_tipo: fileToUpload ? getContentType(fileToUpload) : null,
          arquivo_tamanho: fileToUpload?.size || null,
          updated_by: actorName,
        })
        .select('*')
        .single();

      if (insertErr) {
        if (uploadedPath) {
          await supabase.storage.from('cronogramas').remove([uploadedPath]);
        }
        throw new Error(insertErr.message);
      }

      setTitulo('');
      setDisciplina('');
      setCurso('');
      setProfessor('');
      setTurma('');
      setPeriodoAcademico('');
      setDescricao('');
      setFile(null);
      setShowNewForm(false);
      setIsEditing(false);
      await onRefreshAll();
      setSelectedId((inserted as Cronograma).id);
      setMobileView('details');
      showToast(
        'success',
        'Cronograma salvo no banco',
        convertedFromWord ? 'Ficheiro Word convertido automaticamente para PDF para visualização inline.' : undefined
      );
    } catch (err) {
      showToast('error', 'Erro ao enviar cronograma', err instanceof Error ? err.message : '');
    } finally {
      setUploading(false);
    }
  };

  const handleStartEdit = (crono: Cronograma) => {
    setEditTitulo(crono.titulo || '');
    setEditSectorId(crono.sector_id || sectors[0]?.id || 'anatomia');
    setEditDisciplina(crono.disciplina || '');
    setEditCurso(crono.curso || '');
    setEditProfessor(crono.professor || '');
    setEditTurma(crono.turma || '');
    setEditPeriodoAcademico(crono.periodo_academico || '');
    setEditDescricao(crono.descricao || '');
    setEditFile(null);
    setEditRemoveFile(false);
    setSyncLinkedBookings(true);
    if (editFileInputRef.current) {
      editFileInputRef.current.value = '';
    }
    setIsEditing(true);
    setShowNewForm(false);
    setMobileView('details');
  };

  const handleUpdateCronograma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !canEdit || !activeCronograma || !editTitulo.trim()) return;

    setSavingEdit(true);
    let uploadedPath: string | null = null;
    let fileToUpload: File | null = null;
    let convertedFromWord = false;
    try {
      if (editFile) {
        const prepared = await ensurePdfForWordUpload(editFile, supabase);
        fileToUpload = prepared.file;
        convertedFromWord = prepared.convertedFromWord;

        const safeName = fileToUpload.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        uploadedPath = `${editSectorId}/${Date.now()}_${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from('cronogramas')
          .upload(uploadedPath, fileToUpload, {
            contentType: getContentType(fileToUpload),
            upsert: false,
          });
        if (uploadErr) throw new Error(uploadErr.message);

        // Se já existia arquivo anterior no Storage, remove
        if (activeCronograma.arquivo_path) {
          try {
            await supabase.storage.from('cronogramas').remove([activeCronograma.arquivo_path]);
          } catch {
            // ignore
          }
        }
      } else if (editRemoveFile && activeCronograma.arquivo_path) {
        try {
          await supabase.storage.from('cronogramas').remove([activeCronograma.arquivo_path]);
        } catch {
          // ignore
        }
      }

      const updatePayload: Record<string, unknown> = {
        titulo: editTitulo.trim(),
        sector_id: editSectorId,
        disciplina: editDisciplina.trim(),
        curso: editCurso.trim(),
        professor: editProfessor.trim(),
        turma: editTurma.trim(),
        periodo_academico: editPeriodoAcademico.trim(),
        descricao: editDescricao.trim(),
        updated_by: actorName,
        updated_at: new Date().toISOString(),
      };

      if (fileToUpload && uploadedPath) {
        updatePayload.arquivo_path = uploadedPath;
        updatePayload.arquivo_nome = fileToUpload.name;
        updatePayload.arquivo_tipo = getContentType(fileToUpload);
        updatePayload.arquivo_tamanho = fileToUpload.size;
      } else if (editRemoveFile) {
        updatePayload.arquivo_path = null;
        updatePayload.arquivo_nome = null;
        updatePayload.arquivo_tipo = null;
        updatePayload.arquivo_tamanho = null;
      }

      const { error: updateErr } = await supabase
        .from('cronogramas')
        .update(updatePayload)
        .eq('id', activeCronograma.id);

      if (updateErr) throw new Error(updateErr.message);

      // Sincroniza agendamentos da grade vinculados a este cronograma
      if (syncLinkedBookings) {
        const bookingUpdates: Record<string, unknown> = {
          updated_by: actorName,
          updated_at: new Date().toISOString(),
        };
        if (editDisciplina.trim()) bookingUpdates.disciplina = editDisciplina.trim();
        if (editProfessor.trim()) bookingUpdates.professor = editProfessor.trim();
        if (editCurso.trim()) bookingUpdates.curso = editCurso.trim();
        if (editTurma.trim()) bookingUpdates.turma = editTurma.trim();
        if (editPeriodoAcademico.trim()) bookingUpdates.periodo_academico = editPeriodoAcademico.trim();
        if (editSectorId) bookingUpdates.sector_id = editSectorId;

        await supabase
          .from('bookings')
          .update(bookingUpdates)
          .eq('cronograma_id', activeCronograma.id);

        const lessonUpdates: Record<string, unknown> = {
          updated_by: actorName,
          updated_at: new Date().toISOString(),
        };
        if (editDisciplina.trim()) lessonUpdates.disciplina = editDisciplina.trim();
        if (editProfessor.trim()) lessonUpdates.professor = editProfessor.trim();
        if (editTurma.trim()) lessonUpdates.turma = editTurma.trim();

        await supabase
          .from('cronograma_lessons')
          .update(lessonUpdates)
          .eq('cronograma_id', activeCronograma.id);
      }

      setIsEditing(false);
      setEditFile(null);
      setEditRemoveFile(false);
      setMobileView('details');
      await onRefreshAll();
      showToast(
        'success',
        'Cronograma atualizado',
        convertedFromWord
          ? 'Ficheiro Word convertido para PDF e salvo com sucesso.'
          : 'As alterações foram salvas com sucesso.'
      );
    } catch (err) {
      if (uploadedPath) {
        try {
          await supabase.storage.from('cronogramas').remove([uploadedPath]);
        } catch {
          // ignore
        }
      }
      showToast('error', 'Erro ao atualizar cronograma', err instanceof Error ? err.message : '');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleStartEditLesson = (lesson: CronogramaLesson) => {
    setLessonModal({
      open: true,
      isNew: false,
      lessonId: lesson.id,
      ordem: lesson.ordem || 1,
      tema: lesson.tema || '',
      data: lesson.data || '',
      slot_id: lesson.slot_id || timeSlots[0]?.id || '',
      lab_id: lesson.lab_id || labs[0]?.id || '',
      professor: lesson.professor || activeCronograma?.professor || '',
      turma: lesson.turma || activeCronograma?.turma || '',
      disciplina: lesson.disciplina || activeCronograma?.disciplina || '',
      observacoes: lesson.observacoes || '',
    });
  };

  const handleStartAddLesson = () => {
    const nextOrdem =
      activeLessons.length > 0
        ? Math.max(...activeLessons.map((l) => l.ordem || 0)) + 1
        : 1;
    setLessonModal({
      open: true,
      isNew: true,
      ordem: nextOrdem,
      tema: '',
      data: '',
      slot_id: timeSlots[0]?.id || '',
      lab_id: labs[0]?.id || '',
      professor: activeCronograma?.professor || '',
      turma: activeCronograma?.turma || '',
      disciplina: activeCronograma?.disciplina || '',
      observacoes: '',
    });
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !canEdit || !lessonModal || !activeCronograma) return;
    setSavingLesson(true);
    try {
      if (lessonModal.isNew) {
        const { error } = await supabase.from('cronograma_lessons').insert({
          cronograma_id: activeCronograma.id,
          ordem: lessonModal.ordem,
          tema: lessonModal.tema.trim(),
          data: lessonModal.data || null,
          slot_id: lessonModal.slot_id || null,
          lab_id: lessonModal.lab_id || null,
          professor: lessonModal.professor.trim(),
          turma: lessonModal.turma.trim(),
          disciplina: lessonModal.disciplina.trim(),
          observacoes: lessonModal.observacoes.trim(),
          materiais: [],
          booking_id: null,
          updated_by: actorName,
        });
        if (error) throw new Error(error.message);
        showToast('success', 'Aula adicionada ao cronograma');
      } else if (lessonModal.lessonId) {
        const { error } = await supabase
          .from('cronograma_lessons')
          .update({
            ordem: lessonModal.ordem,
            tema: lessonModal.tema.trim(),
            data: lessonModal.data || null,
            slot_id: lessonModal.slot_id || null,
            lab_id: lessonModal.lab_id || null,
            professor: lessonModal.professor.trim(),
            turma: lessonModal.turma.trim(),
            disciplina: lessonModal.disciplina.trim(),
            observacoes: lessonModal.observacoes.trim(),
            updated_by: actorName,
            updated_at: new Date().toISOString(),
          })
          .eq('id', lessonModal.lessonId);
        if (error) throw new Error(error.message);
        showToast('success', 'Aula do cronograma atualizada');
      }
      setLessonModal(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', 'Erro ao salvar aula', err instanceof Error ? err.message : '');
    } finally {
      setSavingLesson(false);
    }
  };

  const handleConfirmDeleteLesson = async () => {
    if (!supabase || !canEdit || !deleteLessonTarget || deletingLesson) return;
    setDeletingLesson(true);
    try {
      const { error } = await supabase
        .from('cronograma_lessons')
        .delete()
        .eq('id', deleteLessonTarget.id);
      if (error) throw new Error(error.message);
      setDeleteLessonTarget(null);
      await onRefreshAll();
      showToast('success', 'Aula removida do cronograma');
    } catch (err) {
      showToast('error', 'Erro ao excluir aula', err instanceof Error ? err.message : '');
    } finally {
      setDeletingLesson(false);
    }
  };

  const toggleLessonSelection = (lessonId: string) => {
    setSelectedLessonIds((prev) =>
      prev.includes(lessonId) ? prev.filter((id) => id !== lessonId) : [...prev, lessonId]
    );
  };

  const handleBatchScheduleSelected = async () => {
    if (!canEdit || !activeCronograma || batchProgress) return;
    const targetLessons = activeLessons.filter(
      (l) => !l.booking_id && selectedLessonIds.includes(l.id)
    );
    if (targetLessons.length === 0) return;

    setBatchSummary(null);
    const total = targetLessons.length;
    let successCount = 0;
    const conflicts: Array<{ lesson: CronogramaLesson; reason: string }> = [];
    const errors: Array<{ lesson: CronogramaLesson; reason: string }> = [];
    const succeededIds = new Set<string>();

    for (let i = 0; i < targetLessons.length; i++) {
      const lesson = targetLessons[i];
      setBatchProgress({
        current: i + 1,
        total,
        label: `Aula ${lesson.ordem} · ${lesson.tema || 'Sem tema'}`,
      });

      try {
        await onScheduleLessonDirect(lesson, activeCronograma);
        successCount += 1;
        succeededIds.add(lesson.id);
      } catch (err) {
        if (err instanceof BookingConflictError) {
          conflicts.push({
            lesson,
            reason: err.message,
          });
        } else {
          errors.push({
            lesson,
            reason: err instanceof Error ? err.message : 'Erro ao agendar aula.',
          });
        }
      }
    }

    setBatchProgress(null);

    if (successCount > 0) {
      await onRefreshAll();
    }

    setSelectedLessonIds((prev) => prev.filter((id) => !succeededIds.has(id)));
    setBatchSummary({
      total,
      successCount,
      conflicts,
      errors,
    });

    const conflictCount = conflicts.length;
    const errorCount = errors.length;

    if (conflictCount === 0 && errorCount === 0) {
      showToast(
        'success',
        `${successCount} ${successCount === 1 ? 'aula agendada' : 'aulas agendadas'} com sucesso`
      );
    } else {
      const summaryParts = [
        `${successCount} ${successCount === 1 ? 'agendada' : 'agendadas'} com sucesso`,
      ];
      if (conflictCount > 0) {
        summaryParts.push(`${conflictCount} com conflito`);
      }
      if (errorCount > 0) {
        summaryParts.push(`${errorCount} com erro`);
      }
      showToast(
        successCount > 0 ? 'warning' : 'error',
        'Resumo do agendamento em lote',
        summaryParts.join(', ')
      );
    }
  };

  const handleOpenSignedFile = async (crono: Cronograma, download = false) => {
    setOpeningFileId(crono.id);
    try {
      await openCronogramaFile(supabase, crono, download, (title, msg) =>
        showToast('error', title, msg)
      );
    } finally {
      setOpeningFileId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!supabase || !deleteTarget || deletingCronograma) return;
    setDeletingCronograma(true);
    try {
      const { data, error } = await supabase.rpc('delete_cronograma_with_options', {
        p_cronograma_id: deleteTarget.id,
        p_delete_bookings: deleteLinkedBookings,
      });
      if (error) throw new Error(error.message);

      const result = data as { arquivo_path?: string | null; deleted_bookings?: number };
      if (result?.arquivo_path) {
        try {
          await supabase.storage.from('cronogramas').remove([result.arquivo_path]);
        } catch {
          // ignore if already deleted
        }
      }

      setSelectedId(null);
      setIsEditing(false);
      setMobileView('list');
      await onRefreshAll();
      showToast(
        'success',
        'Cronograma excluído',
        deleteLinkedBookings
          ? `${result.deleted_bookings ?? 0} agendamento(s) vinculados também removidos.`
          : 'Agendamentos vinculados foram preservados na grade.'
      );
    } catch (err) {
      showToast('error', 'Erro ao excluir cronograma', err instanceof Error ? err.message : '');
    } finally {
      setDeletingCronograma(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-2 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-[92vh] max-h-[92vh] w-full max-w-5xl flex-col rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xl">
        {/* Cabeçalho do Modal (Fixo/Congelado) */}
        <div className="shrink-0 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-3 border-b border-slate-200 px-3 py-3 sm:px-5 sm:py-4 bg-white z-20">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <FileSpreadsheet className="h-5 w-5 text-slate-800 shrink-0 mt-0.5 sm:mt-0" />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                  Banco de Cronogramas
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 break-words">
                  Arquivos armazenados no Supabase Storage (até 10 MB) com visualização e edição integrada.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="flex md:hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full md:w-auto md:justify-end shrink-0">
            <button
              type="button"
              onClick={async () => {
                try {
                  await onRefreshAll();
                  showToast('success', 'Cronogramas sincronizados', 'Dados atualizados do banco de dados.');
                } catch {
                  showToast('error', 'Falha ao sincronizar');
                }
              }}
              className="min-h-[34px] md:min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 md:px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              title="Sincronizar cronogramas e aulas com o Supabase"
            >
              <RefreshCw className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">Sincronizar</span>
            </button>
            {isAdmin && cronogramas.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={selectedCronogramaIds.length === 0}
                  onClick={() => setShowDeleteSelectedConfirm(true)}
                  className="flex-1 md:flex-initial min-h-[34px] md:min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1.5 md:px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-xs"
                  title="Excluir cronogramas selecionados"
                >
                  <Trash2 className="h-3.5 w-3.5 md:h-4 md:w-4 shrink-0" />
                  <span className="truncate">
                    Excluir Selecionados {selectedCronogramaIds.length > 0 ? `(${selectedCronogramaIds.length})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteAllConfirm(true)}
                  className="flex-1 md:flex-initial min-h-[34px] md:min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#D9162A] px-2 py-1.5 md:px-3 text-xs font-semibold text-white hover:bg-[#b81223] transition-colors cursor-pointer shadow-xs"
                  title="Excluir todos os cronogramas"
                >
                  <Trash2 className="h-3.5 w-3.5 md:h-4 md:w-4 shrink-0" />
                  <span className="truncate">Excluir Todos</span>
                </button>
              </>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setShowNewForm((v) => {
                    const next = !v;
                    if (next) {
                      setMobileView('form');
                    } else {
                      setMobileView(selectedId ? 'details' : 'list');
                    }
                    return next;
                  });
                }}
                className="w-full sm:w-auto min-h-[34px] md:min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 md:px-3 text-xs font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 md:h-4 md:w-4 shrink-0" />
                <span>{showNewForm ? 'Ver lista' : 'Enviar novo arquivo'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="hidden md:flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Lista lateral: 100% no mobile quando na lista, 1/3 no desktop */}
          <aside
            className={`w-full md:w-1/3 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 overflow-y-auto bg-slate-50/70 p-2.5 sm:p-3 space-y-2 flex-1 md:flex-initial md:max-h-none ${
              mobileView === 'list' ? 'block' : 'hidden md:block'
            }`}
          >
            {/* Indicador de Ordem Alfabética A-Z e Selecionar Todos */}
            <div className="flex items-center justify-between gap-2 px-1 pb-1.5 text-[11px] font-semibold text-slate-600 border-b border-slate-200/80">
              <label className="flex items-center gap-2 text-slate-700 min-w-0 cursor-pointer">
                {isAdmin && (
                  <input
                    type="checkbox"
                    checked={filteredCronogramas.length > 0 && filteredCronogramas.every((c) => selectedCronogramaIds.includes(c.id))}
                    onChange={(e) => {
                      if (e.target.checked) {
                        const allIds = filteredCronogramas.map((c) => c.id);
                        setSelectedCronogramaIds(Array.from(new Set([...selectedCronogramaIds, ...allIds])));
                      } else {
                        const filteredIdsSet = new Set(filteredCronogramas.map((c) => c.id));
                        setSelectedCronogramaIds(selectedCronogramaIds.filter((id) => !filteredIdsSet.has(id)));
                      }
                    }}
                    className="m-0 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    title="Selecionar todos os filtrados"
                  />
                )}
                <span className="flex items-center gap-1.5 text-slate-700 min-w-0">
                  <ArrowDownAZ className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                  <span className="truncate">Ordem Alfabética (A–Z)</span>
                </span>
              </label>
              <span className="text-[10px] text-slate-400 tabular-nums font-normal shrink-0">
                {selectedCronogramaIds.length > 0 ? `${selectedCronogramaIds.length} sel. / ` : ''}
                {filteredCronogramas.length} {filteredCronogramas.length === 1 ? 'item' : 'itens'}
              </span>
            </div>

            {/* Campo de Busca Rápida */}
            {cronogramas.length > 2 && (
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filtrar por nome ou arquivo..."
                  className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#003B6D] focus:outline-none"
                />
              </div>
            )}

            {cronogramas.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                Nenhum cronograma salvo ainda.
              </div>
            ) : filteredCronogramas.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                Nenhum cronograma encontrado para &quot;{filterText}&quot;.
              </div>
            ) : (
              filteredCronogramas.map((c, index) => {
                const isSelected = c.id === activeCronograma?.id && !showNewForm;
                const isChecked = selectedCronogramaIds.includes(c.id);
                const itemIsPdf = isCronogramaPdf(c);
                const itemIsDownloadOnly = isCronogramaDownloadOnly(c);
                const isOpeningItem = openingFileId === c.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setShowNewForm(false);
                      setIsEditing(false);
                      setSelectedId(c.id);
                      setMobileView('details');
                    }}
                    className={`w-full rounded-lg border p-3 text-left transition-colors cursor-pointer flex items-start gap-2.5 select-none ${
                      isSelected
                        ? 'border-[#003B6D] bg-blue-50/50 shadow-xs ring-1 ring-[#003B6D]/30'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    {isAdmin && (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          e.stopPropagation();
                          if (e.target.checked) {
                            setSelectedCronogramaIds([...selectedCronogramaIds, c.id]);
                          } else {
                            setSelectedCronogramaIds(selectedCronogramaIds.filter((id) => id !== c.id));
                          }
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        title="Selecionar cronograma"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-1.5">
                        <p className="text-xs font-bold text-slate-900 line-clamp-2">
                          <span className="text-slate-400 font-normal mr-1">{index + 1} -</span>
                          {c.titulo}
                        </p>
                        {c.arquivo_path && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleOpenSignedFile(c, false);
                            }}
                            className={`shrink-0 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              itemIsPdf
                                ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                                : itemIsDownloadOnly
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200'
                            } cursor-pointer transition-colors`}
                            title={
                              itemIsDownloadOnly
                                ? 'Clique para baixar o arquivo'
                                : 'Clique para abrir o arquivo em nova aba'
                            }
                          >
                            {isOpeningItem ? (
                              <Loader2 className="h-2.5 w-2.5 animate-spin" />
                            ) : itemIsDownloadOnly ? (
                              <Download className="h-2.5 w-2.5" />
                            ) : (
                              <ExternalLink className="h-2.5 w-2.5" />
                            )}
                            {itemIsPdf ? 'PDF' : itemIsDownloadOnly ? 'Word' : 'Arq.'}
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {sectorMap.get(c.sector_id) || c.sector_id}
                        {c.turma ? ` · ${c.turma}` : ''}
                      </p>
                      {c.arquivo_nome && (
                        <p className="mt-1 truncate font-mono text-[10px] text-blue-700">
                          {c.arquivo_nome}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </aside>

          {/* Conteúdo principal: 100% no mobile quando em detalhes/form, 2/3 no desktop */}
          <div
            className={`w-full md:w-2/3 md:flex-1 min-w-0 overflow-y-auto p-3 sm:p-5 flex-1 ${
              mobileView !== 'list' ? 'block' : 'hidden md:block'
            }`}
          >
            {showNewForm ? (
              /* Formulário de Novo Cronograma */
              <div className="space-y-4">
                <div className="flex md:hidden items-center pb-2 border-b border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewForm(false);
                      setMobileView(selectedId ? 'details' : 'list');
                    }}
                    className="min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-slate-100 hover:bg-slate-200 active:bg-slate-300 px-3 py-2 text-xs font-bold text-slate-800 transition-colors cursor-pointer shadow-2xs touch-manipulation"
                  >
                    <ArrowLeft className="h-4 w-4 shrink-0 text-slate-700" />
                    <span>Voltar à lista</span>
                  </button>
                </div>
                <form onSubmit={handleCreateCronograma} className="space-y-4">
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-base font-bold text-slate-900">
                    Novo Cronograma no Banco (Storage + PostgreSQL)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Envie um novo arquivo com metadados para salvar no banco.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Título *</label>
                    <input
                      type="text"
                      required
                      value={titulo}
                      onChange={(e) => setTitulo(e.target.value)}
                      placeholder="Ex.: Anatomia Humana I - MED 1A"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-[#003B6D] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Setor</label>
                    <div className="mt-1">
                      <SearchableSelect
                        size="lg"
                        ariaLabel="Setor"
                        value={sectorId}
                        onChange={setSectorId}
                        options={sectors.map((s) => ({ value: s.id, label: s.nome }))}
                        placeholder="Selecione o setor..."
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Disciplina</label>
                    <input
                      type="text"
                      value={disciplina}
                      onChange={(e) => setDisciplina(e.target.value)}
                      placeholder="Disciplina"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-[#003B6D] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Professor(a)</label>
                    <input
                      type="text"
                      value={professor}
                      onChange={(e) => setProfessor(e.target.value)}
                      placeholder="Professor(a)"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-[#003B6D] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Curso</label>
                    <input
                      type="text"
                      value={curso}
                      onChange={(e) => setCurso(e.target.value)}
                      placeholder="Curso"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-[#003B6D] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Turma</label>
                    <input
                      type="text"
                      value={turma}
                      onChange={(e) => setTurma(e.target.value)}
                      placeholder="Turma"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-[#003B6D] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Período acadêmico</label>
                  <input
                    type="text"
                    value={periodoAcademico}
                    onChange={(e) => setPeriodoAcademico(e.target.value)}
                    placeholder="Período acadêmico (ex.: 2026.2)"
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-[#003B6D] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Descrição ou observações</label>
                  <textarea
                    rows={2}
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                    placeholder="Descrição ou observações do cronograma"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#003B6D] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Arquivo (PDF, Word, Excel, CSV — máx. 10 MB)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                    onChange={handleFileChange}
                    className="mt-1.5 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-slate-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-100"
                  />
                  {file && (
                    <p className="mt-1 text-xs text-emerald-700 font-medium">
                      Selecionado: {file.name} ({formatBytes(file.size)})
                    </p>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewForm(false);
                      setMobileView(selectedId ? 'details' : 'list');
                    }}
                    className="min-h-[44px] rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={uploading}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {uploading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Enviando...
                      </>
                    ) : (
                      <>
                        <FileUp className="h-4 w-4" />
                        Salvar Cronograma
                      </>
                    )}
                  </button>
                </div>
              </form>
              </div>
            ) : isEditing && activeCronograma ? (
              /* Formulário de Edição de Cronograma Existente */
              <div className="space-y-4">
                <div className="flex md:hidden items-center pb-2 border-b border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditing(false);
                      setMobileView('details');
                    }}
                    className="min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-slate-100 hover:bg-slate-200 active:bg-slate-300 px-3 py-2 text-xs font-bold text-slate-800 transition-colors cursor-pointer shadow-2xs touch-manipulation"
                  >
                    <ArrowLeft className="h-4 w-4 shrink-0 text-slate-700" />
                    <span>Voltar às aulas</span>
                  </button>
                </div>
                <form onSubmit={handleUpdateCronograma} className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                      <Pencil className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">Editar Cronograma</h3>
                      <p className="text-xs text-slate-500">
                        Atualize os metadados, setor ou substitua o arquivo anexo no Storage.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditing(false);
                      setMobileView('details');
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-1 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Título do Cronograma *</label>
                    <input
                      type="text"
                      required
                      value={editTitulo}
                      onChange={(e) => setEditTitulo(e.target.value)}
                      placeholder="Ex.: Anatomia Humana I - MED 1A"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Setor</label>
                    <div className="mt-1">
                      <SearchableSelect
                        size="lg"
                        ariaLabel="Setor"
                        value={editSectorId}
                        onChange={setEditSectorId}
                        options={sectors.map((s) => ({ value: s.id, label: s.nome }))}
                        placeholder="Selecione o setor..."
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Disciplina</label>
                    <input
                      type="text"
                      value={editDisciplina}
                      onChange={(e) => setEditDisciplina(e.target.value)}
                      placeholder="Disciplina"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Professor(a)</label>
                    <input
                      type="text"
                      value={editProfessor}
                      onChange={(e) => setEditProfessor(e.target.value)}
                      placeholder="Professor(a)"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Curso</label>
                    <input
                      type="text"
                      value={editCurso}
                      onChange={(e) => setEditCurso(e.target.value)}
                      placeholder="Curso"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Turma</label>
                    <input
                      type="text"
                      value={editTurma}
                      onChange={(e) => setEditTurma(e.target.value)}
                      placeholder="Turma"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Período Acadêmico</label>
                  <input
                    type="text"
                    value={editPeriodoAcademico}
                    onChange={(e) => setEditPeriodoAcademico(e.target.value)}
                    placeholder="Período acadêmico (ex.: 2026.2)"
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Descrição / Observações</label>
                  <textarea
                    rows={2}
                    value={editDescricao}
                    onChange={(e) => setEditDescricao(e.target.value)}
                    placeholder="Descrição ou observações do cronograma"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>

                {/* Gerenciamento do Arquivo Anexo */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                  <label className="block text-xs font-bold text-slate-800">
                    Arquivo Anexo no Storage
                  </label>

                  {activeCronograma.arquivo_nome && !editRemoveFile ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileSpreadsheet className="h-4 w-4 text-slate-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">
                            {activeCronograma.arquivo_nome}
                          </p>
                          <p className="text-[10px] text-slate-500 font-mono">
                            {formatBytes(activeCronograma.arquivo_tamanho)} · Anexo atual
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditRemoveFile(true)}
                        className="text-xs font-semibold text-rose-600 hover:text-rose-800 px-2 py-1 rounded hover:bg-rose-50 cursor-pointer shrink-0"
                        title="Remover anexo do cronograma"
                      >
                        Remover anexo
                      </button>
                    </div>
                  ) : editRemoveFile ? (
                    <div className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                      <span>O arquivo anexo será removido ao salvar.</span>
                      <button
                        type="button"
                        onClick={() => setEditRemoveFile(false)}
                        className="text-xs font-semibold text-slate-700 hover:underline cursor-pointer"
                      >
                        Desfazer
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">Nenhum arquivo anexado atualmente.</p>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {activeCronograma.arquivo_nome && !editRemoveFile
                        ? 'Substituir por outro arquivo (PDF, Word, Excel, CSV — máx. 10 MB):'
                        : 'Anexar novo arquivo (PDF, Word, Excel, CSV — máx. 10 MB):'}
                    </label>
                    <input
                      ref={editFileInputRef}
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                      onChange={handleEditFileChange}
                      className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-100"
                    />
                    {editFile && (
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-md">
                        <span className="truncate">
                          Novo arquivo selecionado: <strong>{editFile.name}</strong> ({formatBytes(editFile.size)})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditFile(null);
                            if (editFileInputRef.current) editFileInputRef.current.value = '';
                          }}
                          className="text-slate-500 hover:text-slate-700 text-xs font-semibold cursor-pointer shrink-0"
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Sincronização inteligente com a grade */}
                <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3">
                  <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={syncLinkedBookings}
                      onChange={(e) => setSyncLinkedBookings(e.target.checked)}
                      className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span>
                      <strong>Sincronizar com a grade:</strong> atualizar também disciplina, professor, curso e turma nas aulas já agendadas na grade vinculadas a este cronograma.
                    </span>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditing(false);
                      setMobileView('details');
                    }}
                    disabled={savingEdit}
                    className="min-h-[44px] rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors shadow-xs cursor-pointer"
                  >
                    {savingEdit ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Salvando...
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4" />
                        Salvar Alterações
                      </>
                    )}
                  </button>
                </div>
              </form>
              </div>
            ) : activeCronograma ? (
              /* Visualização do Cronograma Selecionado e suas Aulas */
              <div className="space-y-4 sm:space-y-5 w-full">
                {/* Cabeçalho Fixo do Cronograma Selecionado (Congelado ao Rolar) */}
                <div className="sticky -top-3 sm:-top-5 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200 -mx-3 -mt-3 sm:-mx-5 sm:-mt-5 px-3 sm:px-5 pt-3 pb-3 sm:pb-3.5 space-y-2.5 shadow-2xs">
                  {/* Botão 'Voltar à lista' no mobile */}
                  <div className="flex md:hidden items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileView('list');
                      }}
                      className="min-h-[38px] inline-flex items-center gap-2 rounded-lg bg-slate-100 hover:bg-slate-200 active:bg-slate-300 px-3 py-1.5 text-xs font-bold text-slate-800 transition-colors cursor-pointer shadow-2xs touch-manipulation"
                    >
                      <ArrowLeft className="h-4 w-4 shrink-0 text-slate-700" />
                      <span>Voltar à lista</span>
                    </button>
                    <span className="text-[11px] font-semibold text-slate-500 truncate max-w-[160px]">
                      {activeCronograma.turma || sectorMap.get(activeCronograma.sector_id) || ''}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-start sm:justify-between gap-2.5">
                    <div className="w-full sm:w-auto sm:flex-1 min-w-0">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        {sectorMap.get(activeCronograma.sector_id) || activeCronograma.sector_id}
                      </span>
                      <h3 className="mt-0.5 text-base sm:text-lg font-bold text-slate-900 break-words leading-tight">
                        {activeCronograma.titulo}
                      </h3>
                      <p className="mt-1 text-xs text-slate-600 break-words">
                        {[
                          activeCronograma.disciplina,
                          activeCronograma.professor,
                          activeCronograma.curso,
                          activeCronograma.turma,
                          activeCronograma.periodo_academico,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Sem metadados adicionais'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleStartEdit(activeCronograma)}
                          className="min-h-[36px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 sm:px-3 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors cursor-pointer shadow-2xs"
                          title="Editar metadados e arquivo deste cronograma"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Editar
                        </button>
                      )}

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteLinkedBookings(false);
                            setDeleteTarget(activeCronograma);
                          }}
                          className="min-h-[36px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 sm:px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Excluir
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {activeCronograma.arquivo_path && (() => {
                  const isPdf = isCronogramaPdf(activeCronograma);
                  const isDownloadOnly = isCronogramaDownloadOnly(activeCronograma);
                  const hasValidUrl = Boolean(
                    filePreview &&
                      filePreview.cronogramaId === activeCronograma.id &&
                      filePreview.url &&
                      Date.now() - filePreview.fetchedAt < 25 * 60 * 1000
                  );
                  const readyUrl = hasValidUrl ? filePreview?.url || null : null;
                  const isOpening = openingFileId === activeCronograma.id;

                  return (
                    <div className="space-y-3">
                      {/* Painel de destaque para abrir / visualizar / baixar o arquivo */}
                      <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 sm:p-4">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white border border-blue-200 text-[#003B6D] shadow-2xs">
                              {isPdf ? (
                                <FileText className="h-5 w-5 text-rose-600" />
                              ) : (
                                <FileSpreadsheet className="h-5 w-5 text-[#003B6D]" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white border border-blue-200 text-[#003B6D]">
                                  {isPdf
                                    ? 'Arquivo PDF'
                                    : isDownloadOnly
                                      ? 'Documento Word / Planilha'
                                      : 'Arquivo Anexado'}
                                </span>
                                {activeCronograma.arquivo_tamanho ? (
                                  <span className="text-[11px] font-mono text-slate-500">
                                    {formatBytes(activeCronograma.arquivo_tamanho)}
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-1 text-xs sm:text-sm font-bold text-slate-900 break-all">
                                {activeCronograma.arquivo_nome || 'Cronograma anexado'}
                              </p>
                              {isDownloadOnly && (
                                <p className="mt-0.5 text-[11px] text-slate-600">
                                  Arquivos Word (.doc/.docx) são baixados diretamente para abertura no dispositivo.
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                            {readyUrl ? (
                              <a
                                href={readyUrl}
                                target={isDownloadOnly ? undefined : '_blank'}
                                rel={isDownloadOnly ? undefined : 'noopener noreferrer'}
                                download={
                                  isDownloadOnly
                                    ? activeCronograma.arquivo_nome || 'cronograma'
                                    : undefined
                                }
                                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#003B6D] px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#002a4f] active:bg-[#001f3b] transition-colors shadow-sm cursor-pointer touch-manipulation"
                              >
                                {isPdf ? (
                                  <Eye className="h-4 w-4 shrink-0" />
                                ) : isDownloadOnly ? (
                                  <Download className="h-4 w-4 shrink-0" />
                                ) : (
                                  <ExternalLink className="h-4 w-4 shrink-0" />
                                )}
                                <span>{isPdf ? 'Abrir arquivo / Visualizar' : 'Abrir arquivo'}</span>
                              </a>
                            ) : (
                              <button
                                type="button"
                                disabled={isOpening}
                                onClick={() => void handleOpenSignedFile(activeCronograma, false)}
                                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#003B6D] px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#002a4f] active:bg-[#001f3b] disabled:opacity-70 transition-colors shadow-sm cursor-pointer touch-manipulation"
                              >
                                {isOpening ? (
                                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                                ) : isPdf ? (
                                  <Eye className="h-4 w-4 shrink-0" />
                                ) : isDownloadOnly ? (
                                  <Download className="h-4 w-4 shrink-0" />
                                ) : (
                                  <ExternalLink className="h-4 w-4 shrink-0" />
                                )}
                                <span>
                                  {isOpening
                                    ? 'Abrindo...'
                                    : isPdf
                                      ? 'Abrir arquivo / Visualizar'
                                      : 'Abrir arquivo'}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isOpening}
                              onClick={() => void handleOpenSignedFile(activeCronograma, true)}
                              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer touch-manipulation"
                            >
                              <Download className="h-4 w-4 shrink-0" />
                              <span>Baixar</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Pré-visualização inline para PDF */}
                      {isPdf && (
                        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Eye className="h-4 w-4 text-[#003B6D] shrink-0" />
                              <span className="text-xs font-bold text-slate-800 truncate">
                                Pré-visualização do PDF
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {filePreview?.error && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewRefreshKey((k) => k + 1)}
                                  className="min-h-[32px] inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  <span>Recarregar</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setShowInlinePreview((v) => !v)}
                                className="min-h-[32px] inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                {showInlinePreview ? (
                                  <>
                                    <EyeOff className="h-3 w-3" />
                                    <span>Ocultar prévia</span>
                                  </>
                                ) : (
                                  <>
                                    <Eye className="h-3 w-3" />
                                    <span>Visualizar PDF</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          {showInlinePreview && (
                            <>
                              {filePreview?.loading || !filePreview ? (
                                <div className="flex h-48 flex-col items-center justify-center gap-2 bg-slate-50/70 text-xs text-slate-500">
                                  <Loader2 className="h-5 w-5 animate-spin text-[#003B6D]" />
                                  <span>Carregando pré-visualização do PDF...</span>
                                </div>
                              ) : filePreview.error ? (
                                <div className="flex flex-col items-center justify-center gap-2 p-5 text-center text-xs text-slate-600 bg-slate-50/70">
                                  <p className="font-semibold text-rose-700">
                                    Não foi possível carregar a pré-visualização inline.
                                  </p>
                                  <p className="text-[11px] text-slate-500">{filePreview.error}</p>
                                  <button
                                    type="button"
                                    onClick={() => void handleOpenSignedFile(activeCronograma, false)}
                                    className="mt-1 min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#003B6D] px-3.5 text-xs font-semibold text-white hover:bg-[#002a4f] cursor-pointer"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                    <span>Abrir arquivo</span>
                                  </button>
                                </div>
                              ) : filePreview.url ? (
                                <div>
                                  <iframe
                                    src={filePreview.url}
                                    title={`Pré-visualização de ${activeCronograma.arquivo_nome || activeCronograma.titulo}`}
                                    className="w-full h-[360px] sm:h-[460px] border-0 bg-white"
                                  />
                                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                                    <span>
                                      Caso o PDF não apareça completo no celular, toque em Abrir arquivo.
                                    </span>
                                    <a
                                      href={filePreview.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-bold text-[#003B6D] hover:underline"
                                    >
                                      <ExternalLink className="h-3 w-3" />
                                      <span>Visualizar em tela cheia</span>
                                    </a>
                                  </div>
                                </div>
                              ) : null}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {activeCronograma.descricao && (
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed break-words">
                    {activeCronograma.descricao}
                  </p>
                )}

                {/* Lista de Aulas Estruturadas do Cronograma */}
                <div className="w-full">
                  <div className="flex flex-col gap-2 mb-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {canEdit && schedulableLessons.length > 0 && (
                          <label
                            className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[32px] pr-2 -ml-1 pl-1.5 rounded-lg hover:bg-slate-100 cursor-pointer select-none"
                            title="Selecionar todas as aulas disponíveis para agendamento"
                          >
                            <input
                              type="checkbox"
                              disabled={Boolean(batchProgress)}
                              checked={
                                schedulableLessons.length > 0 &&
                                schedulableLessons.every((l) => selectedLessonIds.includes(l.id))
                              }
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedLessonIds(schedulableLessons.map((l) => l.id));
                                } else {
                                  setSelectedLessonIds([]);
                                }
                              }}
                              aria-label="Selecionar todas as aulas disponíveis"
                              className="h-5 w-5 sm:h-4 sm:w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer disabled:cursor-not-allowed"
                            />
                            <span className="text-xs font-semibold text-slate-600 sm:hidden">
                              Todas ({schedulableLessons.length})
                            </span>
                          </label>
                        )}
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                          Aulas registradas no cronograma ({activeLessons.length})
                        </h4>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                        {canEdit && selectedLessonIds.length > 0 && (
                          <button
                            type="button"
                            disabled={Boolean(batchProgress)}
                            onClick={() => void handleBatchScheduleSelected()}
                            className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-75 transition-colors cursor-pointer shadow-xs"
                          >
                            {batchProgress ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                                <span>
                                  Agendando {batchProgress.current} de {batchProgress.total}...
                                </span>
                              </>
                            ) : (
                              <>
                                <CalendarPlus className="h-4 w-4 shrink-0" />
                                <span>Agendar Selecionadas ({selectedLessonIds.length})</span>
                              </>
                            )}
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            disabled={Boolean(batchProgress)}
                            onClick={handleStartAddLesson}
                            className="min-h-[40px] sm:min-h-[34px] inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Nova Aula
                          </button>
                        )}
                      </div>
                    </div>

                    {batchProgress && (
                      <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-950 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-semibold min-w-0">
                            <Loader2 className="h-4 w-4 animate-spin text-blue-700 shrink-0" />
                            <span className="truncate">
                              Agendando {batchProgress.current} de {batchProgress.total}...
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-blue-700 shrink-0">
                            {Math.round((batchProgress.current / batchProgress.total) * 100)}%
                          </span>
                        </div>
                        {batchProgress.label && (
                          <p className="text-[11px] text-blue-800 truncate">{batchProgress.label}</p>
                        )}
                        <progress
                          value={batchProgress.current}
                          max={batchProgress.total}
                          className="w-full h-2 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-blue-200 [&::-webkit-progress-value]:bg-blue-700 [&::-moz-progress-bar]:bg-blue-700"
                        />
                      </div>
                    )}

                    {batchSummary && !batchProgress && (
                      <div
                        className={`rounded-xl border p-3 text-xs space-y-2 ${
                          batchSummary.conflicts.length === 0 && batchSummary.errors.length === 0
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                            : 'border-amber-300 bg-amber-50 text-amber-950'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            {batchSummary.conflicts.length === 0 && batchSummary.errors.length === 0 ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <p className="font-bold">
                                {batchSummary.conflicts.length === 0 && batchSummary.errors.length === 0
                                  ? `${batchSummary.successCount} ${batchSummary.successCount === 1 ? 'aula agendada' : 'aulas agendadas'} com sucesso.`
                                  : [
                                      `${batchSummary.successCount} ${batchSummary.successCount === 1 ? 'agendada' : 'agendadas'} com sucesso`,
                                      batchSummary.conflicts.length > 0
                                        ? `${batchSummary.conflicts.length} com conflito`
                                        : null,
                                      batchSummary.errors.length > 0
                                        ? `${batchSummary.errors.length} com erro`
                                        : null,
                                    ]
                                      .filter(Boolean)
                                      .join(', ')}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setBatchSummary(null)}
                            aria-label="Fechar resumo"
                            className="p-1 rounded hover:bg-black/5 cursor-pointer shrink-0"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {(batchSummary.conflicts.length > 0 || batchSummary.errors.length > 0) && (
                          <ul className="max-h-48 overflow-y-auto space-y-1.5 border-t border-amber-200/80 pt-2">
                            {batchSummary.conflicts.map(({ lesson, reason }) => (
                              <li
                                key={`conflict-${lesson.id}`}
                                className="rounded-lg border border-amber-200 bg-white/80 px-2.5 py-1.5 text-[11px]"
                              >
                                <p className="font-bold text-slate-900">
                                  Aula {lesson.ordem} · {lesson.tema || 'Sem tema'}
                                  <span className="ml-1.5 font-normal text-slate-500">
                                    ({lesson.data ? formatDateShortPT(lesson.data) : 'Sem data'}
                                    {lesson.slot_id ? ` · ${slotMap.get(lesson.slot_id) || ''}` : ''}
                                    {lesson.lab_id ? ` · ${labMap.get(lesson.lab_id) || ''}` : ''})
                                  </span>
                                </p>
                                <p className="text-amber-800 font-medium mt-0.5">{reason}</p>
                              </li>
                            ))}
                            {batchSummary.errors.map(({ lesson, reason }) => (
                              <li
                                key={`error-${lesson.id}`}
                                className="rounded-lg border border-rose-200 bg-white/80 px-2.5 py-1.5 text-[11px]"
                              >
                                <p className="font-bold text-slate-900">
                                  Aula {lesson.ordem} · {lesson.tema || 'Sem tema'}
                                </p>
                                <p className="text-rose-700 font-medium mt-0.5">{reason}</p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>

                  {activeLessons.length === 0 ? (
                    <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:p-4 text-xs text-slate-500">
                      Nenhuma aula estruturada vinculada a este cronograma. Clique em &quot;Nova Aula&quot; acima para cadastrar ou utilize a Importação com IA para extrair aulas em lote.
                    </p>
                  ) : (
                    <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden w-full">
                      {activeLessons.map((lesson) => {
                        const linkedBooking = getLinkedBooking(lesson);
                        const isScheduled = Boolean(lesson.booking_id || linkedBooking);
                        const isChecked = selectedLessonIds.includes(lesson.id);
                        const isBusy = Boolean(batchProgress);
                        return (
                          <div
                            key={lesson.id}
                            className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 p-2.5 sm:p-3 text-xs transition-colors ${
                              isChecked ? 'bg-blue-50/50' : 'hover:bg-slate-50/60'
                            }`}
                          >
                            <div className="flex items-start gap-2 sm:gap-2.5 w-full sm:w-auto sm:flex-1 min-w-0">
                              {canEdit && (
                                <label
                                  className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] -ml-2 -my-1.5 sm:min-w-[32px] sm:min-h-[32px] sm:ml-0 sm:my-0 shrink-0 rounded-lg ${
                                    isScheduled || isBusy
                                      ? 'cursor-not-allowed opacity-45'
                                      : 'cursor-pointer hover:bg-slate-100 active:bg-slate-200'
                                  }`}
                                  title={
                                    isScheduled
                                      ? 'Aula já agendada na grade'
                                      : isChecked
                                        ? 'Desmarcar aula'
                                        : 'Selecionar aula para agendamento'
                                  }
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    disabled={isScheduled || isBusy}
                                    onChange={() => toggleLessonSelection(lesson.id)}
                                    aria-label={`Selecionar Aula ${lesson.ordem}: ${lesson.tema || 'Sem tema'}`}
                                    className="h-5 w-5 sm:h-4 sm:w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer disabled:cursor-not-allowed"
                                  />
                                </label>
                              )}
                              <div
                                onClick={() => {
                                  if (canEdit && !isScheduled && !isBusy) {
                                    toggleLessonSelection(lesson.id);
                                  }
                                }}
                                className={`flex-1 min-w-0 break-words ${
                                  canEdit && !isScheduled && !isBusy ? 'cursor-pointer' : ''
                                }`}
                              >
                                 <p className="font-bold text-slate-900 break-words">
                                   Aula {lesson.ordem} · {lesson.tema || 'Sem tema'}
                                 </p>
                                 <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-slate-600 tabular-nums break-words">
                                   {isScheduled && (
                                     <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 shadow-2xs">
                                       <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                                       Agendada
                                     </span>
                                   )}
                                   <span>
                                     {lesson.data ? formatDateShortPT(lesson.data) : 'Sem data'}
                                     {lesson.slot_id ? ` · ${slotMap.get(lesson.slot_id) || ''}` : ''}
                                     {lesson.lab_id ? ` · ${labMap.get(lesson.lab_id) || ''}` : ''}
                                     {lesson.professor ? ` · ${lesson.professor}` : ''}
                                   </span>
                                 </div>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto sm:shrink-0 pl-10 sm:pl-0">
                              {canEdit && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleStartEditLesson(lesson)}
                                    className="min-h-[36px] sm:min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                                    title="Editar tema, data ou professor desta aula"
                                  >
                                    <Pencil className="h-3 w-3 text-slate-500" />
                                    <span>Editar</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setDeleteLessonTarget(lesson)}
                                    className="min-h-[36px] sm:min-h-[34px] inline-flex items-center justify-center rounded-lg border border-rose-100 bg-rose-50/60 p-2 text-rose-600 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                                    title="Remover aula deste cronograma"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                              {canEdit && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => onScheduleLesson(lesson, activeCronograma)}
                                  className="min-h-[36px] sm:min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                                >
                                  <CalendarPlus className="h-3.5 w-3.5" />
                                  {isScheduled ? 'Ver na grade' : 'Agendar'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                <div className="h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                  <FileSpreadsheet className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">Nenhum cronograma selecionado</p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs">
                  Selecione um cronograma na lista à esquerda para visualizar suas aulas e detalhes.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal de exclusão de cronograma */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Excluir cronograma?</h3>
            <p className="mt-1 text-sm text-slate-600">
              Tem certeza que deseja excluir este item? Esta ação não pode ser desfeita.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Você está prestes a excluir <strong>{deleteTarget.titulo}</strong> e seu arquivo no
              Storage.
            </p>
            <label className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={deleteLinkedBookings}
                onChange={(e) => setDeleteLinkedBookings(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Também excluir</strong> os agendamentos da grade vinculados a este
                cronograma (se desmarcado, os agendamentos permanecem na grade).
              </span>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingCronograma}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[44px] rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 cursor-pointer hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingCronograma}
                onClick={async () => {
                  await handleConfirmDelete();
                  setDeleteTarget(null);
                }}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 cursor-pointer disabled:opacity-60"
              >
                {deletingCronograma && <Loader2 className="h-4 w-4 animate-spin" />}
                {deletingCronograma ? 'Excluindo...' : 'Excluir cronograma'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmação para exclusão de aula individual */}
      {deleteLessonTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Excluir aula do cronograma?</h3>
            <p className="mt-1 text-xs text-slate-600">
              Tem certeza que deseja excluir este item? Esta ação não pode ser desfeita.
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Você está excluindo a <strong>Aula {deleteLessonTarget.ordem} ({deleteLessonTarget.tema || 'Sem tema'})</strong> deste cronograma.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingLesson}
                onClick={() => setDeleteLessonTarget(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingLesson}
                onClick={() => void handleConfirmDeleteLesson()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer disabled:opacity-60"
              >
                {deletingLesson && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {deletingLesson ? 'Excluindo...' : 'Excluir aula'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de criação / edição de aula do cronograma */}
      {lessonModal && lessonModal.open && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {lessonModal.isNew ? 'Adicionar Aula ao Cronograma' : `Editar Aula ${lessonModal.ordem}`}
              </h3>
              <button
                type="button"
                onClick={() => setLessonModal(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveLesson} className="mt-3 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700">Nº da Aula</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={lessonModal.ordem}
                    onChange={(e) =>
                      setLessonModal((prev) =>
                        prev ? { ...prev, ordem: parseInt(e.target.value, 10) || 1 } : null
                      )
                    }
                    className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700">Data (opcional)</label>
                  <input
                    type="date"
                    value={lessonModal.data}
                    onChange={(e) =>
                      setLessonModal((prev) => (prev ? { ...prev, data: e.target.value } : null))
                    }
                    className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700">Tema do Conteúdo *</label>
                <input
                  type="text"
                  required
                  value={lessonModal.tema}
                  onChange={(e) =>
                    setLessonModal((prev) => (prev ? { ...prev, tema: e.target.value } : null))
                  }
                  placeholder="Ex.: Ossos do Crânio e Face"
                  className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700">Horário / Turno</label>
                  <div className="mt-1">
                    <SearchableSelect
                      ariaLabel="Horário / Turno"
                      value={lessonModal.slot_id}
                      onChange={(val) =>
                        setLessonModal((prev) => (prev ? { ...prev, slot_id: val } : null))
                      }
                      options={[
                        { value: '', label: 'Não definido' },
                        ...timeSlots.map((s) => ({ value: s.id, label: `${s.rotulo} (${s.horario})` })),
                      ]}
                      placeholder="Não definido"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">Laboratório</label>
                  <div className="mt-1">
                    <SearchableSelect
                      ariaLabel="Laboratório"
                      value={lessonModal.lab_id}
                      onChange={(val) =>
                        setLessonModal((prev) => (prev ? { ...prev, lab_id: val } : null))
                      }
                      options={[
                        { value: '', label: 'Não definido' },
                        ...labs.map((l) => ({ value: l.id, label: l.nome })),
                      ]}
                      placeholder="Não definido"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700">Professor(a)</label>
                  <input
                    type="text"
                    value={lessonModal.professor}
                    onChange={(e) =>
                      setLessonModal((prev) => (prev ? { ...prev, professor: e.target.value } : null))
                    }
                    className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">Turma</label>
                  <input
                    type="text"
                    value={lessonModal.turma}
                    onChange={(e) =>
                      setLessonModal((prev) => (prev ? { ...prev, turma: e.target.value } : null))
                    }
                    className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700">Disciplina</label>
                <input
                  type="text"
                  value={lessonModal.disciplina}
                  onChange={(e) =>
                    setLessonModal((prev) => (prev ? { ...prev, disciplina: e.target.value } : null))
                  }
                  className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700">Observações da Aula</label>
                <textarea
                  rows={2}
                  value={lessonModal.observacoes}
                  onChange={(e) =>
                    setLessonModal((prev) => (prev ? { ...prev, observacoes: e.target.value } : null))
                  }
                  placeholder="Materiais ou observações..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="mt-4 flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setLessonModal(null)}
                  className="min-h-[38px] rounded-lg border border-slate-200 px-3 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingLesson}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingLesson ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    <>
                      <Save className="h-3.5 w-3.5" />
                      Salvar Aula
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDeleteAllConfirm && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">Excluir todos os cronogramas?</h3>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja excluir TODOS os cronogramas? Esta ação não pode ser desfeita.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setShowDeleteAllConfirm(false)}
                className="min-h-[44px] rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => void handleConfirmDeleteAll()}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-[#D9162A] px-4 text-sm font-semibold text-white hover:bg-[#b81223] disabled:opacity-60 cursor-pointer shadow-xs"
              >
                {deletingAll ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Excluindo...
                  </>
                ) : (
                  'Excluir Todos'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteSelectedConfirm && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">Excluir cronogramas selecionados?</h3>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja excluir os {selectedCronogramaIds.length} cronogramas selecionados? Esta ação não pode ser desfeita.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingSelected}
                onClick={() => setShowDeleteSelectedConfirm(false)}
                className="min-h-[44px] rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingSelected}
                onClick={() => void handleConfirmDeleteSelected()}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-[#D9162A] px-4 text-sm font-semibold text-white hover:bg-[#b81223] disabled:opacity-60 cursor-pointer shadow-xs"
              >
                {deletingSelected ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Excluindo...
                  </>
                ) : (
                  `Excluir ${selectedCronogramaIds.length} selecionados`
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={false}
        title=""
        description=""
        onConfirm={() => {}}
        onClose={() => {}}
      />
    </div>
  );
}
