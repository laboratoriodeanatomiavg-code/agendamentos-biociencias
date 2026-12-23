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
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Table2,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import * as XLSX from 'xlsx';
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
  LabCategory,
  Sector,
  TimeSlot,
} from '../types';
import { formatBytes, formatDateShortPT } from '../utils/dateUtils';
import {
  detectPeriodPollution,
  type HybridFileResult,
  type HybridImportStats,
} from '../utils/hybridScheduleParser';
import { ConfirmDialog } from './ConfirmDialog';
import { useToast } from './ToastProvider';
import { SearchableSelect } from './SearchableSelect';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

type ImportReadMode = 'hybrid' | 'fast' | 'ai';

interface CronogramasModalProps {
  open: boolean;
  canEdit: boolean;
  isAdmin?: boolean;
  actorName: string;
  initialCronogramaId?: string | null;
  initialMode?: 'list' | 'selector' | 'hybrid' | 'fast' | 'ai';
  sectors: Sector[];
  categories?: LabCategory[];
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

interface EditableImportRow {
  localId: string;
  data: string;
  time_slot_id: string;
  lab_id: string;
  disciplina: string;
  curso: string;
  turma: string;
  professor: string;
  tema: string;
  materiaisText: string;
  observacoes: string;
  source?: 'regex' | 'gemini' | 'manual';
  fileName?: string;
  sourceKey?: string;
  conflictAction?: 'ignore' | 'replace' | 'waitlist';
}

interface BatchReport {
  inserted_count: number;
  conflicted_count: number;
  ignored_count: number;
  inserted_items?: {
    data?: string;
    lab_nome?: string;
    lab_id?: string;
    time_slot_id?: string;
    tema?: string;
    professor?: string;
    disciplina?: string;
    turma?: string;
  }[];
  conflicted_items?: {
    data?: string;
    lab_nome?: string;
    tema?: string;
    professor?: string;
    ocupado_por?: string;
    motivo?: string;
  }[];
  ignored_items?: {
    data?: string;
    tema?: string;
    motivo?: string;
  }[];
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

function normalizeDateToISO(raw: string): string {
  const s = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const brMatch = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
  if (brMatch) {
    const dd = brMatch[1].padStart(2, '0');
    const mm = brMatch[2].padStart(2, '0');
    let yyyy = brMatch[3] || String(new Date().getFullYear());
    if (yyyy.length === 2) yyyy = `20${yyyy}`;
    return `${yyyy}-${mm}-${dd}`;
  }
  return '';
}

function matchTimeSlot(turno: string, horario: string, timeSlots: TimeSlot[]): string {
  const h = (horario || '').toLowerCase();
  const t = (turno || '').toLowerCase();
  const byExactHour = timeSlots.find(
    (slot) => h.includes(slot.horario.toLowerCase()) || slot.rotulo.toLowerCase().includes(h)
  );
  if (byExactHour) return byExactHour.id;
  if (h.includes('12')) return timeSlots.find((s) => s.horario.includes('12'))?.id || timeSlots[0]?.id || '';
  if (h.includes('18')) return timeSlots.find((s) => s.horario.includes('18'))?.id || timeSlots[0]?.id || '';
  if (h.includes('19') || h.includes('noite')) return timeSlots.find((s) => s.shift === 'noite' && !s.extra)?.id || timeSlots[0]?.id || '';
  if (h.includes('14') || t.includes('tarde')) {
    return timeSlots.find((s) => s.shift === 'tarde')?.id || timeSlots[0]?.id || '';
  }
  if (t.includes('noite')) {
    return timeSlots.find((s) => s.shift === 'noite' && !s.extra)?.id || timeSlots[0]?.id || '';
  }
  return timeSlots.find((s) => s.shift === 'manha' && !s.extra)?.id || timeSlots[0]?.id || '';
}

function matchLab(rawLab: string, sectorLabs: Lab[]): string {
  const q = (rawLab || '').trim().toLowerCase();
  if (!q) return sectorLabs[0]?.id || '';
  const exact = sectorLabs.find((l) => l.nome.toLowerCase() === q);
  if (exact) return exact.id;
  const partial = sectorLabs.find(
    (l) => l.nome.toLowerCase().includes(q) || q.includes(l.nome.toLowerCase())
  );
  return partial?.id || sectorLabs[0]?.id || '';
}

function parseScheduleWithRegex(rawText: string, sectorLabs: Lab[], timeSlots: TimeSlot[]): EditableImportRow[] {
  let cleanText = rawText || '';

  let currentDisciplina = '';
  const ucMatch = rawText.match(/unidade\s*curricular[:\s]+([^\n\r]+)/i) || rawText.match(/disciplina[:\s]+([^\n\r]+)/i);
  if (ucMatch) {
    let d = ucMatch[1].trim();
    d = d.split(/professores?:|professor:|telefones?:|telefone:|e-mail:|email:|matrícula:|matricula:|curso:|turma:|semestre:/i)[0].trim();
    if (d.toLowerCase().includes('aula prática de saúde') || d.toLowerCase() === 'aula prática' || !d) {
      d = 'ANATOMIA GERAL';
    }
    currentDisciplina = d.toUpperCase();
  } else {
    currentDisciplina = 'ANATOMIA GERAL';
  }

  let currentProfessor = '';
  const profMatch = rawText.match(/professores?[:\s]+([^\n\r]+)/i);
  if (profMatch) {
    let p = profMatch[1].trim();
    p = p.split(/telefones?:|telefone:|e-mail:|email:|matrícula:|matricula:|curso:|turma:|semestre:/i)[0].trim();
    currentProfessor = p;
  }

  let currentCurso = '';
  const cursoMatch = rawText.match(/curso[:\s]+([^\n\r]+)/i);
  if (cursoMatch) {
    let c = cursoMatch[1].trim();
    c = c.split(/professores?:|professor:|telefones?:|telefone:|e-mail:|email:|matrícula:|matricula:|turma:|semestre:|nº de alunos/i)[0].trim();
    currentCurso = c;
  }

  let currentTurma = '';
  const turmaMatch = rawText.match(/turma[:\s]+([^\n\r]+)/i);
  if (turmaMatch) {
    let t = turmaMatch[1].trim();
    t = t.split(/professores?:|professor:|telefones?:|telefone:|e-mail:|email:|matrícula:|matricula:|curso:|semestre:|nº de alunos/i)[0].trim();
    currentTurma = t.split(/\s+/)[0];
  }

  const atencaoIndex = cleanText.toUpperCase().indexOf('ATENÇÃO!');
  if (atencaoIndex !== -1) {
    cleanText = cleanText.slice(0, atencaoIndex);
  }

  const headerMarkers = ['datadata', 'data data', 'períodoperíodo', 'periodoperiodo', 'período período', 'data período'];
  let headerIndex = -1;
  const lowerRaw = cleanText.toLowerCase();
  for (const marker of headerMarkers) {
    const idx = lowerRaw.indexOf(marker);
    if (idx !== -1) {
      headerIndex = Math.max(headerIndex, idx + marker.length);
    }
  }

  if (headerIndex !== -1) {
    cleanText = cleanText.slice(headerIndex);
  }

  const rows: EditableImportRow[] = [];
  const dateRegex = /\b(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/g;
  const matches: Array<{ dateStr: string; index: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = dateRegex.exec(cleanText)) !== null) {
    matches.push({
      dateStr: match[1],
      index: match.index,
    });
  }

  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const startIndex = current.index;
    const endIndex = i < matches.length - 1 ? matches[i + 1].index : cleanText.length;
    const blockText = cleanText.slice(startIndex, endIndex).trim();

    const isoDate = normalizeDateToISO(current.dateStr);
    if (!isoDate) continue;

    const lowerBlock = blockText.toLowerCase();

    let turno: 'manha' | 'tarde' | 'noite' = 'manha';
    if (lowerBlock.includes('noite') || lowerBlock.includes('19:') || lowerBlock.includes('20:')) {
      turno = 'noite';
    } else if (lowerBlock.includes('tarde') || lowerBlock.includes('14:') || lowerBlock.includes('15:')) {
      turno = 'tarde';
    } else if (lowerBlock.includes('manhã') || lowerBlock.includes('manha') || lowerBlock.includes('07:') || lowerBlock.includes('08:')) {
      turno = 'manha';
    }

    let foundLabName = '';
    for (const l of sectorLabs) {
      if (lowerBlock.includes(l.nome.toLowerCase())) {
        foundLabName = l.nome;
        break;
      }
    }
    if (!foundLabName) {
      const labKeywords = ['anatomia', 'morfofisiologia', 'habilidades', 'simulação', 'laboratório', 'lab'];
      for (const kw of labKeywords) {
        if (lowerBlock.includes(kw)) {
          const matchedLab = sectorLabs.find((l) => l.nome.toLowerCase().includes(kw));
          foundLabName = matchedLab ? matchedLab.nome : kw.charAt(0).toUpperCase() + kw.slice(1);
          break;
        }
      }
    }
    if (!foundLabName) {
      foundLabName = sectorLabs[0]?.nome || 'Anatomia';
    }

    let tema = blockText;
    tema = tema.replace(new RegExp(`^\\s*${current.dateStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '');
    tema = tema.replace(current.dateStr, '');
    tema = tema.replace(/^\s*(?:segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)(?:-feira)?\s*/i, '');

    const labEndPatterns = [
      new RegExp(`(?:${foundLabName})\\s*$`, 'i'),
      /(?:anatomia(?:\s*\d+)?|bioci[êe]ncias(?:\s*\d+)?|morfofisiologia|odontologia|ed\.?\s*f[íi]sica|habilidades|simula[çc][ãa]o|laborat[óo]rio(?:\s*\d+)?)\s*$/i,
      /\b(?:anatomia|bioci[êe]ncias|morfofisiologia)\b\s*$/i,
    ];
    for (const pat of labEndPatterns) {
      tema = tema.replace(pat, '').trim();
    }

    tema = tema
      .replace(/semestre:.*$/gi, '')
      .replace(/nº de alunos:.*$/gi, '')
      .replace(/professores?:.*$/gi, '')
      .replace(/telefones?:.*$/gi, '')
      .replace(/e-mail:.*$/gi, '')
      .replace(/matrícula:.*$/gi, '');

    const periodStartRegex = /^\s*(?:manh[ãa]|tarde|noite|\d+[ºoªa]?|e|per[íi]odo|perido|m[óo]dulo|semestre|[\s–—./-])+/i;
    let prevTema = '';
    while (prevTema !== tema && periodStartRegex.test(tema)) {
      prevTema = tema;
      tema = tema.replace(periodStartRegex, '').trim();
    }

    if (foundLabName) {
      tema = tema.replace(new RegExp(`\\s*${foundLabName}\\s*$`, 'i'), '').trim();
    }
    tema = tema.replace(/\s*anatomia(?:\s*\d+)?\s*$/i, '').trim();
    tema = tema.replace(/\s+/g, ' ').trim();

    if (!tema || tema.length < 2) {
      tema = `Aula Prática - ${current.dateStr}`;
    }

    const timeSlotId = matchTimeSlot(turno, turno, timeSlots);
    const labId = matchLab(foundLabName, sectorLabs);

    rows.push({
      localId: `regex-block-${Date.now()}-${i}`,
      data: isoDate,
      time_slot_id: timeSlotId,
      lab_id: labId,
      disciplina: currentDisciplina || 'Aula Prática de Saúde',
      curso: currentCurso || '',
      turma: currentTurma || '',
      professor: currentProfessor || '',
      tema: tema,
      materiaisText: '',
      observacoes: 'Extraído por Leitura Rápida (UNINOVE)',
    });
  }

  return rows;
}

export function CronogramasModal({
  open,
  canEdit,
  isAdmin,
  actorName,
  initialCronogramaId,
  initialMode = 'list',
  sectors,
  categories = [],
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

  // Estados do fluxo unificado de importação de cronogramas
  const [importStep, setImportStep] = useState<'none' | 'selector' | 'preview' | 'report'>('none');
  const [importModeType, setImportModeType] = useState<ImportReadMode>('hybrid');
  const [importSectorId, setImportSectorId] = useState(sectors[0]?.id || 'anatomia');
  const [importTitulo, setImportTitulo] = useState('');
  const [importFiles, setImportFiles] = useState<File[]>([]);
  const [importPastedText, setImportPastedText] = useState('');
  const [convertedWordPdfMap, setConvertedWordPdfMap] = useState<Record<string, File>>({});
  const [analyzing, setAnalyzing] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; fileName: string; statusText?: string } | null>(null);
  const [hybridStats, setHybridStats] = useState<HybridImportStats | null>(null);
  const [aiErrorNotice, setAiErrorNotice] = useState<string | null>(null);
  const [rows, setRows] = useState<EditableImportRow[]>([]);
  const [bulkScheduleEnabled, setBulkScheduleEnabled] = useState(true);
  const [bulkConflictAction, setBulkConflictAction] = useState<'ignore' | 'replace' | 'waitlist'>('ignore');
  const [bulkFill, setBulkFill] = useState({
    professor: '',
    lab_id: '',
    time_slot_id: '',
    curso: '',
    disciplina: '',
    turma: '',
    tema: '',
  });
  const [report, setReport] = useState<BatchReport | null>(null);
  const [savingBatch, setSavingBatch] = useState(false);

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
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0);
  const [showInlinePreview, setShowInlinePreview] = useState(true);
  const [showDeleteAllConfirm, setShowDeleteAllConfirm] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [selectedCronogramaIds, setSelectedCronogramaIds] = useState<string[]>([]);
  const [showDeleteSelectedConfirm, setShowDeleteSelectedConfirm] = useState(false);
  const [deletingSelected, setDeletingSelected] = useState(false);

  // Seleção múltipla e agendamento em lote de aulas do cronograma
  const [selectedLessonIds, setSelectedLessonIds] = useState<string[]>([]);
  const [batchProgressSchedule, setBatchProgressSchedule] = useState<{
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

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const sectorLabs = useMemo(() => {
    return labs.filter((l) => {
      if (!l.ativo) return false;
      const cat = categoryById.get(l.category_id);
      return cat?.sector_id === importSectorId;
    });
  }, [labs, categoryById, importSectorId]);

  const effectiveSectorLabs = useMemo(
    () => (sectorLabs.length > 0 ? sectorLabs : labs.filter((l) => l.ativo)),
    [sectorLabs, labs]
  );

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

  const [filterText, setFilterText] = useState('');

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
      setImportStep('none');
      setImportModeType('hybrid');
      setImportFiles([]);
      setImportPastedText('');
      setImportTitulo('');
      setConvertedWordPdfMap({});
      setHybridStats(null);
      setAiErrorNotice(null);
      setRows([]);
      setReport(null);
      setBulkScheduleEnabled(true);
      setBulkConflictAction('ignore');
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (
        initialMode === 'selector' ||
        initialMode === 'hybrid' ||
        initialMode === 'fast' ||
        initialMode === 'ai'
      ) {
        setImportStep('selector');
        setImportModeType(
          initialMode === 'fast' || initialMode === 'ai' ? initialMode : 'hybrid'
        );
        setMobileView('form');
      } else if (initialCronogramaId) {
        setSelectedId(initialCronogramaId);
      } else {
        setSelectedId(null);
      }
    }
  }, [open, initialCronogramaId, initialMode]);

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

  React.useEffect(() => {
    setSelectedLessonIds([]);
    setBatchSummary(null);
  }, [selectedId, open]);

  React.useEffect(() => {
    if (!open || importStep !== 'none' || isEditing || !activeCronograma || !activeCronograma.arquivo_path) {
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
    importStep,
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

  const extractTextFromFileClient = async (file: File): Promise<string> => {
    const name = file.name.toLowerCase();
    const isPdf = name.endsWith('.pdf') || file.type === 'application/pdf';
    const isDocx =
      name.endsWith('.docx') ||
      file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const isExcel =
      name.endsWith('.xlsx') ||
      name.endsWith('.xls') ||
      name.endsWith('.csv') ||
      file.type.includes('sheet') ||
      file.type.includes('excel') ||
      file.type === 'text/csv';

    if (isPdf) {
      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const pdfDoc = await loadingTask.promise;
      let fullText = '';
      for (let i = 1; i <= pdfDoc.numPages; i++) {
        const page = await pdfDoc.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items.map((item: any) => item.str).join(' ');
        fullText += `\n=== Página ${i} ===\n` + pageText;
      }
      return fullText;
    }

    if (isDocx) {
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.extractRawText({ arrayBuffer });
      return result.value || '';
    }

    if (isExcel) {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
      const parts: string[] = [];
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
        if (csv.trim()) {
          parts.push(`=== Aba: ${sheetName} ===\n${csv}`);
        }
      }
      return parts.join('\n\n');
    }

    return await file.text();
  };

  const readFileAsBase64 = (targetFile: File): Promise<string> =>
    new Promise((resolve, reject) => {
      if (targetFile.size > MAX_UPLOAD_BYTES) {
        reject(new Error(`O ficheiro excede o limite máximo de 10 MB.`));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = (evt) => reject(new Error(JSON.stringify(reader.error || evt)));
      reader.readAsDataURL(targetFile);
    });

  const getAccessToken = async (): Promise<string> => {
    if (!supabase) throw new Error('Cliente Supabase não configurado.');
    const { data: sessionData } = await supabase.auth.getSession();
    let token = sessionData.session?.access_token;
    if (!token) {
      const { data: refreshData } = await supabase.auth.refreshSession();
      token = refreshData.session?.access_token;
    }
    if (!token) {
      throw new Error('Sessão expirada ou token de acesso ausente. Faça login novamente.');
    }
    return token;
  };

  const getFileSourceKey = (file: File) =>
    `${file.name}:${file.size}:${file.lastModified}`;

  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  const extractRawTextForFile = async (
    file: File,
    sourceKey: string,
    wordPdfCache: Record<string, File>
  ): Promise<string> => {
    const lowerName = file.name.toLowerCase();
    const isLegacyDoc =
      (lowerName.endsWith('.doc') && !lowerName.endsWith('.docx')) ||
      file.type === 'application/msword';

    if (isLegacyDoc) {
      const cachedPdf = wordPdfCache[sourceKey];
      if (cachedPdf) {
        return await extractTextFromFileClient(cachedPdf);
      }
      if (!supabase) {
        throw new Error('Cliente Supabase não configurado para converter ficheiro .doc.');
      }
      const token = await getAccessToken();
      const prepared = await ensurePdfForWordUpload(file, supabase, token);
      wordPdfCache[sourceKey] = prepared.file;
      return await extractTextFromFileClient(prepared.file);
    }

    return await extractTextFromFileClient(file);
  };

  const callGeminiParse = async (params: {
    file?: File;
    sourceKey: string;
    pastedText?: string;
    token: string;
    sectorName: string;
    wordPdfCache: Record<string, File>;
  }): Promise<{ rows: EditableImportRow[]; metadata?: { titulo?: string } }> => {
    const { file, sourceKey, pastedText, token, sectorName, wordPdfCache } = params;
    let fileForParse = file;

    if (file) {
      const lowerName = file.name.toLowerCase();
      const isLegacyDoc =
        (lowerName.endsWith('.doc') && !lowerName.endsWith('.docx')) ||
        file.type === 'application/msword';

      if (isLegacyDoc) {
        if (wordPdfCache[sourceKey]) {
          fileForParse = wordPdfCache[sourceKey];
        } else if (supabase) {
          const prepared = await ensurePdfForWordUpload(file, supabase, token);
          wordPdfCache[sourceKey] = prepared.file;
          fileForParse = prepared.file;
        }
      }
    }

    let fileBase64: string | undefined;
    if (fileForParse) {
      fileBase64 = await readFileAsBase64(fileForParse);
    }

    const payloadBody = JSON.stringify({
      fileName: fileForParse?.name || file?.name || 'Texto Colado',
      mimeType: fileForParse?.type || file?.type,
      fileBase64,
      pastedText: pastedText?.trim() || undefined,
      sectorName,
      availableLabs: effectiveSectorLabs.map((l) => l.nome),
      availableTimeSlots: timeSlots.map((t) => `${t.shift} ${t.rotulo}`),
    });

    const res = await fetch('/api/parse-schedule', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: payloadBody,
    });

    const data = await res.json();
    if (!res.ok || !data.aulas || data.aulas.length === 0) {
      throw new Error(data.error || 'A IA não retornou aulas válidas.');
    }

    const mapped: EditableImportRow[] = data.aulas.map((a: any, idx: number) => ({
      localId: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${idx}`,
      data: normalizeDateToISO(a.data),
      time_slot_id: matchTimeSlot(a.turno, a.horario, timeSlots),
      lab_id: matchLab(a.laboratorio, effectiveSectorLabs),
      disciplina: a.disciplina || '',
      curso: a.curso || '',
      turma: a.turma || '',
      professor: a.professor || '',
      tema: a.tema || '',
      materiaisText: (a.materiais || []).join(', '),
      observacoes: 'Extraído e refinado via IA Gemini',
      source: 'gemini' as const,
      fileName: file?.name || 'Texto Colado',
      sourceKey,
    }));

    return { rows: mapped, metadata: data.metadata };
  };

  // Processar importação unificada (Híbrida [Recomendado], Rápida [Sem IA], ou IA [Gemini])
  const handleProcessImport = async () => {
    const hasFiles = importFiles.length > 0;
    const hasPasted = Boolean(importPastedText.trim());
    if (!hasFiles && !hasPasted) {
      showToast('warning', 'Envie um arquivo ou cole o texto', 'Nenhum conteúdo informado.');
      return;
    }

    type ImportSourceItem =
      | { kind: 'file'; file: File; fileName: string; sourceKey: string }
      | { kind: 'text'; pastedText: string; fileName: string; sourceKey: string };

    const itemsToProcess: ImportSourceItem[] = [
      ...importFiles.map((file) => ({
        kind: 'file' as const,
        file,
        fileName: file.name,
        sourceKey: getFileSourceKey(file),
      })),
      ...(hasPasted
        ? [
            {
              kind: 'text' as const,
              pastedText: importPastedText.trim(),
              fileName: 'Texto Colado',
              sourceKey: 'pasted-text',
            },
          ]
        : []),
    ];

    setAnalyzing(true);
    setAiErrorNotice(null);
    setHybridStats(null);
    const wordPdfCache: Record<string, File> = { ...convertedWordPdfMap };
    const allRows: EditableImportRow[] = [];
    const fileResults: HybridFileResult[] = [];
    const warnings: string[] = [];
    let geminiCallsMade = 0;
    let cachedToken: string | null = null;
    const sectorName = sectors.find((s) => s.id === importSectorId)?.nome || importSectorId;
    let suggestedTitulo = importTitulo.trim();

    try {
      for (let idx = 0; idx < itemsToProcess.length; idx++) {
        const item = itemsToProcess[idx];
        setBatchProgress({
          current: idx + 1,
          total: itemsToProcess.length,
          fileName: item.fileName,
          statusText:
            importModeType === 'ai'
              ? 'Preparando leitura com IA Gemini...'
              : 'Extraindo texto do cronograma...',
        });

        if (importModeType === 'fast') {
          const rawText =
            item.kind === 'file'
              ? await extractRawTextForFile(item.file, item.sourceKey, wordPdfCache)
              : item.pastedText;
          const regexRows = parseScheduleWithRegex(rawText, effectiveSectorLabs, timeSlots).map(
            (r, rIdx) => ({
              ...r,
              localId: `fast-${Date.now()}-${idx}-${rIdx}`,
              source: 'regex' as const,
              fileName: item.fileName,
              sourceKey: item.sourceKey,
              observacoes: 'Extraído por Leitura Rápida (100% sem IA)',
            })
          );
          allRows.push(...regexRows);
          fileResults.push({
            fileName: item.fileName,
            method: 'regex',
            reason:
              regexRows.length > 0
                ? 'Leitura Rápida via Regex (sem uso de IA)'
                : 'Nenhuma aula detectada pelo Regex',
            lessonsCount: regexRows.length,
          });
          continue;
        }

        if (importModeType === 'ai') {
          if (geminiCallsMade > 0) {
            setBatchProgress({
              current: idx + 1,
              total: itemsToProcess.length,
              fileName: item.fileName,
              statusText: 'Pausa de 3s entre chamadas ao Gemini para preservar cota...',
            });
            await sleep(3000);
          }

          setBatchProgress({
            current: idx + 1,
            total: itemsToProcess.length,
            fileName: item.fileName,
            statusText: 'Extraindo aulas com IA Gemini...',
          });

          if (!cachedToken) cachedToken = await getAccessToken();
          try {
            const aiResult = await callGeminiParse({
              file: item.kind === 'file' ? item.file : undefined,
              sourceKey: item.sourceKey,
              pastedText: item.kind === 'text' ? item.pastedText : undefined,
              token: cachedToken,
              sectorName,
              wordPdfCache,
            });
            geminiCallsMade += 1;
            allRows.push(...aiResult.rows);
            if (!suggestedTitulo && itemsToProcess.length === 1 && aiResult.metadata?.titulo) {
              suggestedTitulo = aiResult.metadata.titulo;
            }
            fileResults.push({
              fileName: item.fileName,
              method: 'gemini',
              reason: 'Leitura direta com IA Gemini',
              lessonsCount: aiResult.rows.length,
            });
          } catch (aiErr) {
            const msg = aiErr instanceof Error ? aiErr.message : String(aiErr);
            warnings.push(`${item.fileName}: ${msg}`);
            if (itemsToProcess.length === 1) {
              throw aiErr;
            }
          }
          continue;
        }

        // Modo Híbrido (Recomendado): Regex primeiro, Gemini apenas se misturar período com tema (ou não encontrar aulas)
        let rawText = '';
        let regexRows: EditableImportRow[] = [];
        try {
          rawText =
            item.kind === 'file'
              ? await extractRawTextForFile(item.file, item.sourceKey, wordPdfCache)
              : item.pastedText;
          regexRows = parseScheduleWithRegex(rawText, effectiveSectorLabs, timeSlots).map(
            (r, rIdx) => ({
              ...r,
              localId: `hybrid-regex-${Date.now()}-${idx}-${rIdx}`,
              source: 'regex' as const,
              fileName: item.fileName,
              sourceKey: item.sourceKey,
              observacoes: 'Extraído por Leitura Híbrida (Regex sem uso de IA)',
            })
          );
        } catch (extractErr) {
          console.warn(`[Leitura Híbrida] Falha na extração local de ${item.fileName}:`, extractErr);
        }

        const pollutedTermsSet = new Set<string>();
        for (const r of regexRows) {
          const check = detectPeriodPollution(r.tema);
          if (check.polluted) {
            check.terms.forEach((t) => pollutedTermsSet.add(t));
          }
        }

        const needsGemini = regexRows.length === 0 || pollutedTermsSet.size > 0;

        if (!needsGemini) {
          allRows.push(...regexRows);
          fileResults.push({
            fileName: item.fileName,
            method: 'regex',
            reason: 'Tema limpo pelo Regex (cota da IA economizada)',
            lessonsCount: regexRows.length,
          });
        } else {
          const fallbackReason =
            regexRows.length === 0
              ? 'Regex não identificou aulas — acionado Gemini'
              : `Regex misturou período com tema (${Array.from(pollutedTermsSet).join(', ')}) — refinado com Gemini`;

          if (geminiCallsMade > 0) {
            setBatchProgress({
              current: idx + 1,
              total: itemsToProcess.length,
              fileName: item.fileName,
              statusText: 'Pausa de 3s entre chamadas ao Gemini...',
            });
            await sleep(3000);
          }

          setBatchProgress({
            current: idx + 1,
            total: itemsToProcess.length,
            fileName: item.fileName,
            statusText:
              regexRows.length === 0
                ? 'Acionando Gemini (Regex sem resultados)...'
                : 'Mistura período/tema detectada — acionando Gemini...',
          });

          try {
            if (!cachedToken) cachedToken = await getAccessToken();
            const aiResult = await callGeminiParse({
              file: item.kind === 'file' ? item.file : undefined,
              sourceKey: item.sourceKey,
              pastedText: item.kind === 'text' ? item.pastedText : undefined,
              token: cachedToken,
              sectorName,
              wordPdfCache,
            });
            geminiCallsMade += 1;
            allRows.push(...aiResult.rows);
            if (!suggestedTitulo && itemsToProcess.length === 1 && aiResult.metadata?.titulo) {
              suggestedTitulo = aiResult.metadata.titulo;
            }
            fileResults.push({
              fileName: item.fileName,
              method: 'gemini',
              reason: fallbackReason,
              lessonsCount: aiResult.rows.length,
              pollutedTerms: Array.from(pollutedTermsSet),
            });
          } catch (aiErr) {
            const msg = aiErr instanceof Error ? aiErr.message : String(aiErr);
            if (regexRows.length > 0) {
              warnings.push(
                `${item.fileName}: Gemini indisponível (${msg}); mantidas ${regexRows.length} aula(s) do Regex para revisão manual.`
              );
              allRows.push(...regexRows);
              fileResults.push({
                fileName: item.fileName,
                method: 'regex',
                reason: `Fallback para Regex após erro na IA (${msg})`,
                lessonsCount: regexRows.length,
                pollutedTerms: Array.from(pollutedTermsSet),
              });
            } else {
              warnings.push(`${item.fileName}: ${msg}`);
              if (itemsToProcess.length === 1) {
                throw aiErr;
              }
            }
          }
        }
      }

      setConvertedWordPdfMap(wordPdfCache);

      const stats: HybridImportStats = {
        totalFiles: fileResults.length,
        regexCount: fileResults.filter((f) => f.method === 'regex').length,
        aiCount: fileResults.filter((f) => f.method === 'gemini').length,
        files: fileResults,
      };
      setHybridStats(stats);

      if (warnings.length > 0) {
        setAiErrorNotice(warnings.join(' | '));
      }

      if (allRows.length === 0) {
        showToast(
          'warning',
          'Nenhuma aula detectada',
          importModeType === 'fast'
            ? 'Não foi possível extrair aulas com a Leitura Rápida. Tente a Leitura Híbrida ou com IA.'
            : 'Nenhuma aula foi encontrada nos arquivos enviados.'
        );
        return;
      }

      setRows(allRows);
      setBulkFill({
        professor: allRows.find((r) => r.professor)?.professor || '',
        lab_id: allRows.find((r) => r.lab_id)?.lab_id || effectiveSectorLabs[0]?.id || labs[0]?.id || '',
        time_slot_id: allRows.find((r) => r.time_slot_id)?.time_slot_id || timeSlots[0]?.id || '',
        curso: allRows.find((r) => r.curso)?.curso || '',
        disciplina: allRows.find((r) => r.disciplina)?.disciplina || '',
        turma: allRows.find((r) => r.turma)?.turma || '',
        tema: allRows.find((r) => r.tema)?.tema || '',
      });

      if (!suggestedTitulo && importFiles.length === 1) {
        suggestedTitulo = importFiles[0].name.replace(/\.[^.]+$/, '');
      }
      if (suggestedTitulo) {
        setImportTitulo(suggestedTitulo);
      }

      setImportStep('preview');
      if (importModeType === 'hybrid') {
        showToast(
          'success',
          `${allRows.length} aula(s) extraída(s) (Leitura Híbrida)`,
          `${stats.regexCount} arquivo(s) via Regex · ${stats.aiCount} via IA Gemini.`
        );
      } else if (importModeType === 'fast') {
        showToast('success', `${allRows.length} aula(s) extraída(s) por Leitura Rápida (sem IA).`);
      } else {
        showToast('success', `${allRows.length} aula(s) extraída(s) com IA Gemini!`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao processar cronograma.';
      setAiErrorNotice(msg);
      showToast('error', 'Erro na leitura do cronograma', msg);
    } finally {
      setAnalyzing(false);
      setBatchProgress(null);
    }
  };

  const updateRow = (localId: string, patch: Partial<EditableImportRow>) => {
    setRows((prev) => prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r)));
  };

  const applyBulkField = (
    field: 'professor' | 'lab_id' | 'time_slot_id' | 'curso' | 'disciplina' | 'turma' | 'tema',
    value: string,
    label: string
  ) => {
    setRows((prev) => prev.map((r) => ({ ...r, [field]: value })));
    showToast('success', `"${label}" preenchido em todas as ${rows.length} aula(s).`);
  };

  const handleAddBlankImportRow = () => {
    const newRow: EditableImportRow = {
      localId: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      data: rows[rows.length - 1]?.data || '',
      time_slot_id: bulkFill.time_slot_id || timeSlots[0]?.id || '',
      lab_id: bulkFill.lab_id || effectiveSectorLabs[0]?.id || labs[0]?.id || '',
      disciplina: bulkFill.disciplina || rows[0]?.disciplina || '',
      curso: bulkFill.curso || rows[0]?.curso || '',
      turma: bulkFill.turma || rows[0]?.turma || '',
      professor: bulkFill.professor || rows[0]?.professor || '',
      tema: '',
      materiaisText: '',
      observacoes: '',
      source: 'manual',
      fileName: importFiles[0]?.name || 'Manual',
      sourceKey: importFiles[0] ? getFileSourceKey(importFiles[0]) : 'pasted-text',
    };
    setRows((prev) => [...prev, newRow]);
  };

  // Confirmar e Importar Lote (com conversão de Word para PDF via api/convert-docx em todos os 3 modos)
  const handleConfirmBatchImport = async () => {
    if (!supabase || rows.length === 0) return;

    setSavingBatch(true);
    const uploadedPaths: string[] = [];

    try {
      const token = await getAccessToken();

      // Agrupar linhas por arquivo de origem para salvar cada arquivo convertido (Word -> PDF) no Storage
      const fileByKey = new Map<string, File>();
      for (const f of importFiles) {
        fileByKey.set(getFileSourceKey(f), f);
      }

      const groupsMap = new Map<string, { file?: File; label: string; rows: EditableImportRow[] }>();
      for (const row of rows) {
        const key = row.sourceKey || (importFiles[0] ? getFileSourceKey(importFiles[0]) : 'pasted-text');
        const existing = groupsMap.get(key);
        if (existing) {
          existing.rows.push(row);
        } else {
          groupsMap.set(key, {
            file: fileByKey.get(key),
            label: row.fileName || fileByKey.get(key)?.name || 'Texto Colado',
            rows: [row],
          });
        }
      }

      const groups = Array.from(groupsMap.entries());
      const aggregated: BatchReport = {
        inserted_count: 0,
        conflicted_count: 0,
        ignored_count: 0,
        inserted_items: [],
        conflicted_items: [],
        ignored_items: [],
      };
      let anyConvertedFromWord = false;

      for (let gIdx = 0; gIdx < groups.length; gIdx++) {
        const [sourceKey, group] = groups[gIdx];
        let uploadedPath: string | null = null;
        let uploadName: string | null = group.file?.name || null;
        let uploadType: string | null = group.file?.type || null;
        let uploadSize: number | null = group.file?.size || null;

        if (group.file) {
          const cachedPdf = convertedWordPdfMap[sourceKey];
          let fileToUpload: File;
          if (cachedPdf) {
            fileToUpload = cachedPdf;
            anyConvertedFromWord = true;
          } else {
            const prepared = await ensurePdfForWordUpload(group.file, supabase, token);
            fileToUpload = prepared.file;
            if (prepared.convertedFromWord) anyConvertedFromWord = true;
          }

          const safeName = fileToUpload.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          uploadedPath = `${importSectorId}/${Date.now()}_${gIdx}_${safeName}`;
          const contentType =
            fileToUpload.type ||
            (fileToUpload.name.toLowerCase().endsWith('.pdf')
              ? 'application/pdf'
              : 'application/octet-stream');

          const { error: uploadErr } = await supabase.storage
            .from('cronogramas')
            .upload(uploadedPath, fileToUpload, {
              contentType,
              upsert: false,
            });
          if (uploadErr) throw new Error(`Falha no upload (${group.label}): ${uploadErr.message}`);

          uploadedPaths.push(uploadedPath);
          uploadName = fileToUpload.name;
          uploadType = contentType;
          uploadSize = fileToUpload.size;
        }

        const fallbackFileTitle = group.file
          ? group.file.name.replace(/\.[^.]+$/, '')
          : `Cronograma ${new Date().toLocaleDateString('pt-BR')}`;
        const resolvedTitulo =
          groups.length === 1
            ? importTitulo.trim() || uploadName || fallbackFileTitle
            : importTitulo.trim()
              ? `${importTitulo.trim()} — ${fallbackFileTitle}`
              : fallbackFileTitle;

        const payload = {
          titulo: resolvedTitulo,
          sector_id: importSectorId,
          disciplina: group.rows.find((r) => r.disciplina)?.disciplina || '',
          curso: group.rows.find((r) => r.curso)?.curso || '',
          professor: group.rows.find((r) => r.professor)?.professor || '',
          turma: group.rows.find((r) => r.turma)?.turma || '',
          arquivo_path: uploadedPath,
          arquivo_nome: uploadName,
          arquivo_tipo: uploadType,
          arquivo_tamanho: uploadSize,
          create_cronograma: true,
          create_bookings: bulkScheduleEnabled,
          items: group.rows.map((r, idx) => ({
            ordem: idx + 1,
            data: r.data,
            time_slot_id: r.time_slot_id,
            lab_id: r.lab_id,
            disciplina: r.disciplina,
            curso: r.curso,
            turma: r.turma,
            professor: r.professor,
            tema: r.tema,
            aula: r.tema,
            materiais: r.materiaisText
              .split(/[,;\n]/)
              .map((m) => m.trim())
              .filter(Boolean),
            observacoes: r.observacoes,
            status: 'agendada',
            conflict_action: r.conflictAction || bulkConflictAction,
          })),
        };

        const { data, error } = await supabase.rpc('import_schedule_batch', {
          p_payload: payload,
        });

        if (error) {
          throw new Error(error.message);
        }

        const res = data as BatchReport;
        aggregated.inserted_count += res.inserted_count || 0;
        aggregated.conflicted_count += res.conflicted_count || 0;
        aggregated.ignored_count += res.ignored_count || 0;
        if (Array.isArray(res.inserted_items)) {
          aggregated.inserted_items!.push(...res.inserted_items);
        }
        if (Array.isArray(res.conflicted_items)) {
          aggregated.conflicted_items!.push(...res.conflicted_items);
        }
        if (Array.isArray(res.ignored_items)) {
          aggregated.ignored_items!.push(...res.ignored_items);
        }
      }

      setReport(aggregated);
      setImportStep('report');
      await onRefreshAll();
      showToast(
        'success',
        'Importação concluída com sucesso!',
        anyConvertedFromWord
          ? `${aggregated.inserted_count} aula(s) agendada(s) e documento Word convertido para PDF.`
          : bulkScheduleEnabled
            ? `${aggregated.inserted_count} aula(s) agendada(s) no Banco de Cronogramas.`
            : 'Cronograma salvo no Banco de Cronogramas.'
      );
    } catch (err) {
      if (uploadedPaths.length > 0 && supabase) {
        try {
          await supabase.storage.from('cronogramas').remove(uploadedPaths);
        } catch {}
      }
      showToast('error', 'Erro ao gravar importação', err instanceof Error ? err.message : '');
    } finally {
      setSavingBatch(false);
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
    setImportStep('none');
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
            contentType: fileToUpload.type || 'application/pdf',
            upsert: false,
          });
        if (uploadErr) throw new Error(uploadErr.message);

        if (activeCronograma.arquivo_path) {
          try {
            await supabase.storage.from('cronogramas').remove([activeCronograma.arquivo_path]);
          } catch {}
        }
      } else if (editRemoveFile && activeCronograma.arquivo_path) {
        try {
          await supabase.storage.from('cronogramas').remove([activeCronograma.arquivo_path]);
        } catch {}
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
        updatePayload.arquivo_tipo = fileToUpload.type || 'application/pdf';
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
      }

      setIsEditing(false);
      setEditFile(null);
      setEditRemoveFile(false);
      setMobileView('details');
      await onRefreshAll();
      showToast(
        'success',
        'Cronograma atualizado',
        convertedFromWord ? 'Ficheiro Word convertido para PDF com sucesso.' : undefined
      );
    } catch (err) {
      if (uploadedPath) {
        try {
          await supabase.storage.from('cronogramas').remove([uploadedPath]);
        } catch {}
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
    if (!canEdit || !activeCronograma || batchProgressSchedule) return;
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
      setBatchProgressSchedule({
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

    setBatchProgressSchedule(null);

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

    if (conflicts.length === 0 && errors.length === 0) {
      showToast('success', `${successCount} aula(s) agendada(s) com sucesso`);
    } else {
      showToast('warning', 'Resumo do agendamento em lote', `${successCount} agendada(s), ${conflicts.length} conflito(s).`);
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
        } catch {}
      }

      setSelectedId(null);
      setIsEditing(false);
      setMobileView('list');
      await onRefreshAll();
      showToast('success', 'Cronograma excluído com sucesso.');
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
        {/* Cabeçalho do Modal */}
        <div className="shrink-0 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-3 border-b border-slate-200 px-3 py-3 sm:px-5 sm:py-4 bg-white z-20">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <FileSpreadsheet className="h-5 w-5 text-slate-800 shrink-0 mt-0.5 sm:mt-0" />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                  Banco de Cronogramas
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 break-words">
                  Arquivos armazenados no Supabase Storage (até 10 MB) com visualização e importação inteligente unificada.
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
                  if (importStep !== 'none') {
                    setImportStep('none');
                    setMobileView(selectedId ? 'details' : 'list');
                  } else {
                    setIsEditing(false);
                    setImportModeType('hybrid');
                    setAiErrorNotice(null);
                    setImportStep('selector');
                    setMobileView('form');
                  }
                }}
                className="w-full sm:w-auto min-h-[34px] md:min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 md:px-4 text-xs font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 md:h-4 md:w-4 shrink-0" />
                <span>{importStep !== 'none' ? 'Ver lista de cronogramas' : 'Enviar novo arquivo'}</span>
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
          {/* Lista lateral */}
          <aside
            className={`w-full md:w-1/3 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 overflow-y-auto bg-slate-50/70 p-2.5 sm:p-3 space-y-2 flex-1 md:flex-initial md:max-h-none ${
              mobileView === 'list' ? 'block' : 'hidden md:block'
            }`}
          >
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
                const isSelected = c.id === activeCronograma?.id && importStep === 'none';
                const isChecked = selectedCronogramaIds.includes(c.id);
                const itemIsPdf = isCronogramaPdf(c);
                const itemIsDownloadOnly = isCronogramaDownloadOnly(c);
                const isOpeningItem = openingFileId === c.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setImportStep('none');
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

          {/* Conteúdo principal / Painel de Importação Unificada */}
          <div
            className={`w-full md:w-2/3 md:flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 flex-1 bg-white ${
              mobileView !== 'list' ? 'block' : 'hidden md:block'
            }`}
          >
            {mobileView !== 'list' && (
              <div className="mb-3 md:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setImportStep('none');
                    setIsEditing(false);
                    setMobileView('list');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Voltar à lista
                </button>
              </div>
            )}

            {importStep === 'selector' && (
              <div className="space-y-5 max-w-4xl mx-auto py-2">
                <div className="flex items-start gap-3 pb-3 border-b border-slate-200">
                  <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#003B6D]">
                    <FileUp className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Importar Cronograma — Selecione o Método de Leitura
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Escolha como extrair as aulas (Word .doc/.docx são convertidos automaticamente para PDF).
                    </p>
                  </div>
                </div>

                {/* Seletor com 3 opções, sendo a Leitura Híbrida a primeira e pré-selecionada */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                  {/* 1. Leitura Híbrida (Recomendado) — pré-selecionada */}
                  <button
                    type="button"
                    onClick={() => setImportModeType('hybrid')}
                    aria-pressed={importModeType === 'hybrid'}
                    className={`flex flex-col items-start rounded-xl border-2 p-4 text-left transition-all cursor-pointer ${
                      importModeType === 'hybrid'
                        ? 'border-[#003B6D] bg-blue-50/40 ring-2 ring-[#003B6D]/20 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2 mb-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#003B6D] text-white">
                        <Layers className="h-4 w-4" />
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        {importModeType === 'hybrid' && <CheckCircle2 className="h-3 w-3" />}
                        Recomendado
                      </span>
                    </div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                      Leitura Híbrida (Recomendado)
                    </h4>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      Regex primeiro, aciona o Gemini apenas se o Regex misturar período com tema (economiza cota da IA).
                    </p>
                  </button>

                  {/* 2. Leitura Rápida (100% sem IA) */}
                  <button
                    type="button"
                    onClick={() => setImportModeType('fast')}
                    aria-pressed={importModeType === 'fast'}
                    className={`flex flex-col items-start rounded-xl border-2 p-4 text-left transition-all cursor-pointer ${
                      importModeType === 'fast'
                        ? 'border-emerald-600 bg-emerald-50/40 ring-2 ring-emerald-500/20 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2 mb-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                        <Zap className="h-4 w-4" />
                      </div>
                      {importModeType === 'fast' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Selecionado
                        </span>
                      )}
                    </div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                      Leitura Rápida (100% sem IA)
                    </h4>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      Usa apenas Regex, sem chamar o Gemini.
                    </p>
                  </button>

                  {/* 3. Leitura com IA (Gemini) */}
                  <button
                    type="button"
                    onClick={() => setImportModeType('ai')}
                    aria-pressed={importModeType === 'ai'}
                    className={`flex flex-col items-start rounded-xl border-2 p-4 text-left transition-all cursor-pointer ${
                      importModeType === 'ai'
                        ? 'border-amber-600 bg-amber-50/40 ring-2 ring-amber-500/20 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2 mb-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                        <Sparkles className="h-4 w-4" />
                      </div>
                      {importModeType === 'ai' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Selecionado
                        </span>
                      )}
                    </div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                      Leitura com IA (Gemini)
                    </h4>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      Usa o Gemini para extrair as aulas.
                    </p>
                  </button>
                </div>

                {/* Campos de setor, título e envio de arquivos */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Setor de destino *</label>
                    <div className="mt-1">
                      <SearchableSelect
                        size="lg"
                        ariaLabel="Setor de destino"
                        value={importSectorId}
                        onChange={setImportSectorId}
                        options={sectors.map((s) => ({ value: s.id, label: s.nome }))}
                        placeholder="Selecione o setor..."
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Título do Cronograma / Lote</label>
                    <input
                      type="text"
                      value={importTitulo}
                      onChange={(e) => setImportTitulo(e.target.value)}
                      placeholder="Ex.: Cronograma Anatomia Humana - 2026"
                      className="mt-1 w-full min-h-[42px] rounded-lg border border-slate-300 px-3 text-xs focus:border-[#003B6D] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Enviar arquivo(s) (PDF, .doc, .docx, .xlsx, .xls, .csv, .txt — máx. 10 MB cada)
                    </label>
                    {importFiles.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setImportFiles([]);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        Limpar seleção ({importFiles.length})
                      </button>
                    )}
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                    onChange={(e) => {
                      const picked: File[] = e.target.files ? Array.from(e.target.files) : [];
                      if (picked.length === 0) return;
                      const valid: File[] = [];
                      for (const f of picked) {
                        if (f.size > MAX_UPLOAD_BYTES) {
                          showToast('error', `Arquivo muito grande: ${f.name}`, 'O tamanho máximo por arquivo é 10 MB.');
                        } else {
                          valid.push(f);
                        }
                      }
                      if (valid.length === 0) return;
                      setImportFiles((prev) => {
                        const existingKeys = new Set(prev.map(getFileSourceKey));
                        const merged = [...prev];
                        for (const f of valid) {
                          if (!existingKeys.has(getFileSourceKey(f))) {
                            merged.push(f);
                          }
                        }
                        return merged;
                      });
                      if (!importTitulo.trim() && valid.length === 1 && importFiles.length === 0) {
                        setImportTitulo(valid[0].name.replace(/\.[^.]+$/, ''));
                      }
                    }}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-100 cursor-pointer"
                  />

                  {importFiles.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {importFiles.map((f) => {
                        const key = getFileSourceKey(f);
                        const isWord = /\.(docx?|DOCX?)$/i.test(f.name);
                        return (
                          <div
                            key={key}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                              <span className="font-medium text-slate-800 truncate">{f.name}</span>
                              <span className="text-[11px] text-slate-500 shrink-0">
                                ({formatBytes(f.size)})
                              </span>
                              {isWord && (
                                <span className="rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 shrink-0">
                                  Word → PDF
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setImportFiles((prev) => prev.filter((item) => getFileSourceKey(item) !== key))
                              }
                              className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                              title="Remover arquivo"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Ou cole o texto / tabela do cronograma aqui:
                  </label>
                  <textarea
                    rows={4}
                    value={importPastedText}
                    onChange={(e) => setImportPastedText(e.target.value)}
                    placeholder="Cole o conteúdo do PDF ou linhas de tabela..."
                    className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-xs focus:border-[#003B6D] focus:outline-none font-mono"
                  />
                </div>

                {batchProgress && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 space-y-1.5 text-xs text-blue-900">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="flex items-center gap-2 truncate">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700 shrink-0" />
                        Processando {batchProgress.current}/{batchProgress.total}: {batchProgress.fileName}
                      </span>
                      <span className="tabular-nums shrink-0">
                        {Math.round((batchProgress.current / batchProgress.total) * 100)}%
                      </span>
                    </div>
                    {batchProgress.statusText && (
                      <p className="text-[11px] text-blue-700">{batchProgress.statusText}</p>
                    )}
                    <div className="h-1.5 w-full rounded-full bg-blue-200 overflow-hidden">
                      <div
                        className="h-full bg-[#003B6D] transition-all duration-300"
                        style={{ width: `${Math.round((batchProgress.current / batchProgress.total) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}

                {aiErrorNotice && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                    {aiErrorNotice}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <span className="text-[11px] text-slate-500">
                    Modo ativo:{' '}
                    <strong className="text-slate-800">
                      {importModeType === 'hybrid'
                        ? 'Leitura Híbrida (Recomendado)'
                        : importModeType === 'fast'
                          ? 'Leitura Rápida (100% sem IA)'
                          : 'Leitura com IA (Gemini)'}
                    </strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setImportStep('none');
                        setMobileView(selectedId ? 'details' : 'list');
                      }}
                      className="min-h-[40px] rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => void handleProcessImport()}
                      className="min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-[#003B6D] px-5 text-xs font-semibold text-white hover:bg-[#002d54] disabled:opacity-60 cursor-pointer shadow-xs"
                    >
                      {analyzing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Extraindo Aulas...
                        </>
                      ) : (
                        <>
                          {importModeType === 'hybrid' ? (
                            <Layers className="h-4 w-4 text-emerald-300" />
                          ) : importModeType === 'fast' ? (
                            <Zap className="h-4 w-4 text-emerald-300" />
                          ) : (
                            <Sparkles className="h-4 w-4 text-amber-300" />
                          )}
                          Processar e Pré-visualizar Aulas
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {importStep === 'preview' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Pré-visualização do Lote Extraído ({rows.length} {rows.length === 1 ? 'aula' : 'aulas'})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Edite os campos por aula ou utilize &quot;Preencher todos&quot; por coluna antes de agendar em massa.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setImportStep('selector')}
                      className="min-h-[36px] rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Voltar / Reenviar
                    </button>
                    <button
                      type="button"
                      onClick={handleAddBlankImportRow}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Nova linha
                    </button>
                    <button
                      type="button"
                      disabled={savingBatch || rows.length === 0}
                      onClick={() => void handleConfirmBatchImport()}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer shadow-xs"
                    >
                      {savingBatch ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Salvando e Agendando...
                        </>
                      ) : (
                        <>
                          <Save className="h-3.5 w-3.5" />
                          {bulkScheduleEnabled ? 'Confirmar e Agendar em Massa' : 'Salvar no Banco (Sem Agendar)'}
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Resumo da Leitura Híbrida / Extração */}
                {hybridStats && hybridStats.files.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 flex items-center gap-1.5">
                        <Layers className="h-3.5 w-3.5 text-[#003B6D]" />
                        Resumo da Extração ({hybridStats.totalFiles} {hybridStats.totalFiles === 1 ? 'fonte' : 'fontes'})
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                          Regex (sem IA): {hybridStats.regexCount}
                        </span>
                        <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                          IA Gemini: {hybridStats.aiCount}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      {hybridStats.files.map((f, idx) => (
                        <div key={`${f.fileName}-${idx}`} className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-600">
                          <span className="font-medium text-slate-800 truncate max-w-[220px]">{f.fileName}</span>
                          <span className="text-slate-500">
                            {f.method === 'regex' ? '⚡ Regex' : '✨ Gemini'} · {f.lessonsCount} aula(s) — {f.reason}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {aiErrorNotice && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{aiErrorNotice}</span>
                  </div>
                )}

                {/* Opções de Agendamento em Massa */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3 text-xs">
                  <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkScheduleEnabled}
                      onChange={(e) => setBulkScheduleEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#003B6D] focus:ring-[#003B6D] cursor-pointer"
                    />
                    <span>Agendar todas as aulas em massa na grade automaticamente</span>
                  </label>

                  {bulkScheduleEnabled && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-slate-600">Se houver conflito:</span>
                      <select
                        value={bulkConflictAction}
                        onChange={(e) => setBulkConflictAction(e.target.value as 'ignore' | 'replace' | 'waitlist')}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
                      >
                        <option value="ignore">Ignorar conflito (manter existente)</option>
                        <option value="replace">Substituir aula existente</option>
                        <option value="waitlist">Enviar para lista de espera</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Barra "Preencher todos" por coluna (Professor, Laboratório, Horário, Curso, Disciplina, Turma, Tema) */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Table2 className="h-3.5 w-3.5 text-[#003B6D]" />
                      Preencher todos por coluna
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Aplica o valor escolhido a todas as {rows.length} aulas do lote
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                    {/* Professor */}
                    <div className="rounded-lg border border-slate-200 bg-white p-2 space-y-1">
                      <label className="block text-[10px] font-bold text-slate-600 uppercase">Professor</label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={bulkFill.professor}
                          onChange={(e) => setBulkFill((prev) => ({ ...prev, professor: e.target.value }))}
                          placeholder="Nome do professor"
                          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => applyBulkField('professor', bulkFill.professor, 'Professor')}
                          className="shrink-0 rounded bg-slate-800 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-700 cursor-pointer"
                        >
                          Preencher todos
                        </button>
                      </div>
                    </div>

                    {/* Laboratório */}
                    <div className="rounded-lg border border-slate-200 bg-white p-2 space-y-1">
                      <label className="block text-[10px] font-bold text-slate-600 uppercase">Laboratório</label>
                      <div className="flex gap-1">
                        <select
                          value={bulkFill.lab_id}
                          onChange={(e) => setBulkFill((prev) => ({ ...prev, lab_id: e.target.value }))}
                          className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
                        >
                          {labs.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.nome}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => applyBulkField('lab_id', bulkFill.lab_id, 'Laboratório')}
                          className="shrink-0 rounded bg-slate-800 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-700 cursor-pointer"
                        >
                          Preencher todos
                        </button>
                      </div>
                    </div>

                    {/* Horário */}
                    <div className="rounded-lg border border-slate-200 bg-white p-2 space-y-1">
                      <label className="block text-[10px] font-bold text-slate-600 uppercase">Horário</label>
                      <div className="flex gap-1">
                        <select
                          value={bulkFill.time_slot_id}
                          onChange={(e) => setBulkFill((prev) => ({ ...prev, time_slot_id: e.target.value }))}
                          className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
                        >
                          {timeSlots.map((slot) => (
                            <option key={slot.id} value={slot.id}>
                              {slot.rotulo} ({slot.horario})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => applyBulkField('time_slot_id', bulkFill.time_slot_id, 'Horário')}
                          className="shrink-0 rounded bg-slate-800 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-700 cursor-pointer"
                        >
                          Preencher todos
                        </button>
                      </div>
                    </div>

                    {/* Curso */}
                    <div className="rounded-lg border border-slate-200 bg-white p-2 space-y-1">
                      <label className="block text-[10px] font-bold text-slate-600 uppercase">Curso</label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={bulkFill.curso}
                          onChange={(e) => setBulkFill((prev) => ({ ...prev, curso: e.target.value }))}
                          placeholder="Ex.: Medicina"
                          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => applyBulkField('curso', bulkFill.curso, 'Curso')}
                          className="shrink-0 rounded bg-slate-800 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-700 cursor-pointer"
                        >
                          Preencher todos
                        </button>
                      </div>
                    </div>

                    {/* Disciplina */}
                    <div className="rounded-lg border border-slate-200 bg-white p-2 space-y-1">
                      <label className="block text-[10px] font-bold text-slate-600 uppercase">Disciplina</label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={bulkFill.disciplina}
                          onChange={(e) => setBulkFill((prev) => ({ ...prev, disciplina: e.target.value }))}
                          placeholder="Nome da disciplina"
                          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => applyBulkField('disciplina', bulkFill.disciplina, 'Disciplina')}
                          className="shrink-0 rounded bg-slate-800 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-700 cursor-pointer"
                        >
                          Preencher todos
                        </button>
                      </div>
                    </div>

                    {/* Turma */}
                    <div className="rounded-lg border border-slate-200 bg-white p-2 space-y-1">
                      <label className="block text-[10px] font-bold text-slate-600 uppercase">Turma</label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={bulkFill.turma}
                          onChange={(e) => setBulkFill((prev) => ({ ...prev, turma: e.target.value }))}
                          placeholder="Ex.: 2ºA"
                          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => applyBulkField('turma', bulkFill.turma, 'Turma')}
                          className="shrink-0 rounded bg-slate-800 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-700 cursor-pointer"
                        >
                          Preencher todos
                        </button>
                      </div>
                    </div>

                    {/* Tema */}
                    <div className="rounded-lg border border-slate-200 bg-white p-2 space-y-1 sm:col-span-2">
                      <label className="block text-[10px] font-bold text-slate-600 uppercase">Tema</label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={bulkFill.tema}
                          onChange={(e) => setBulkFill((prev) => ({ ...prev, tema: e.target.value }))}
                          placeholder="Tema padrão da aula"
                          className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => applyBulkField('tema', bulkFill.tema, 'Tema')}
                          className="shrink-0 rounded bg-slate-800 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-700 cursor-pointer"
                        >
                          Preencher todos
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Lista editável de aulas extraídas */}
                <div className="max-h-[55vh] overflow-y-auto space-y-2.5 pr-1">
                  {rows.map((row, idx) => (
                    <div
                      key={row.localId}
                      className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 text-xs shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-slate-800">
                            Aula {idx + 1}
                          </span>
                          {row.fileName && (
                            <span className="text-[11px] text-slate-500 truncate max-w-[200px]">
                              · {row.fileName}
                            </span>
                          )}
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              row.source === 'gemini'
                                ? 'bg-amber-100 text-amber-800'
                                : row.source === 'manual'
                                  ? 'bg-slate-100 text-slate-700'
                                  : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {row.source === 'gemini' ? 'IA Gemini' : row.source === 'manual' ? 'Manual' : 'Regex'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((r) => r.localId !== row.localId))}
                          className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                          title="Remover esta aula do lote"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">Data *</label>
                          <input
                            type="date"
                            value={row.data}
                            onChange={(e) => updateRow(row.localId, { data: e.target.value })}
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">Horário *</label>
                          <select
                            value={row.time_slot_id}
                            onChange={(e) => updateRow(row.localId, { time_slot_id: e.target.value })}
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          >
                            {timeSlots.map((slot) => (
                              <option key={slot.id} value={slot.id}>
                                {slot.rotulo} ({slot.horario})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">Laboratório *</label>
                          <select
                            value={row.lab_id}
                            onChange={(e) => updateRow(row.localId, { lab_id: e.target.value })}
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          >
                            {labs.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.nome}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">Professor</label>
                          <input
                            type="text"
                            value={row.professor}
                            onChange={(e) => updateRow(row.localId, { professor: e.target.value })}
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">Curso</label>
                          <input
                            type="text"
                            value={row.curso}
                            onChange={(e) => updateRow(row.localId, { curso: e.target.value })}
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">Disciplina</label>
                          <input
                            type="text"
                            value={row.disciplina}
                            onChange={(e) => updateRow(row.localId, { disciplina: e.target.value })}
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">Turma</label>
                          <input
                            type="text"
                            value={row.turma}
                            onChange={(e) => updateRow(row.localId, { turma: e.target.value })}
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600">Tema *</label>
                          <input
                            type="text"
                            value={row.tema}
                            onChange={(e) => updateRow(row.localId, { tema: e.target.value })}
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {importStep === 'report' && report && (
              <div className="space-y-5 max-w-2xl mx-auto py-6">
                <div className="text-center">
                  <div className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 mb-2">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">Importação Realizada com Sucesso!</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    O cronograma foi registrado no Banco de Cronogramas.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                    <p className="text-lg font-bold text-emerald-800">{report.inserted_count}</p>
                    <p className="text-[11px] font-semibold text-emerald-700">Agendadas</p>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <p className="text-lg font-bold text-amber-800">{report.conflicted_count}</p>
                    <p className="text-[11px] font-semibold text-amber-700">Conflitos</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-lg font-bold text-slate-800">{report.ignored_count}</p>
                    <p className="text-[11px] font-semibold text-slate-600">Ignoradas</p>
                  </div>
                </div>

                {report.conflicted_items && report.conflicted_items.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs space-y-1.5">
                    <p className="font-bold text-amber-900">Aulas com conflito de horário:</p>
                    <ul className="space-y-1 text-[11px] text-amber-800 max-h-36 overflow-y-auto">
                      {report.conflicted_items.map((c, idx) => (
                        <li key={idx}>
                          • {c.data ? formatDateShortPT(c.data) : 'Sem data'} · {c.lab_nome || ''} · {c.tema || ''}
                          {c.ocupado_por ? ` (ocupado por ${c.ocupado_por})` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {report.ignored_items && report.ignored_items.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                    <p className="font-bold text-slate-800">Itens ignorados (dados incompletos):</p>
                    <ul className="space-y-1 text-[11px] text-slate-600 max-h-36 overflow-y-auto">
                      {report.ignored_items.map((ig, idx) => (
                        <li key={idx}>
                          • {ig.data || 'Sem data'} · {ig.tema || 'Sem tema'} — {ig.motivo || 'Inválido'}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setImportStep('none');
                      setMobileView('list');
                      void onRefreshAll();
                    }}
                    className="min-h-[40px] rounded-lg bg-[#003B6D] px-6 text-xs font-semibold text-white hover:bg-[#002d54] cursor-pointer shadow-xs"
                  >
                    Ver Banco de Cronogramas
                  </button>
                </div>
              </div>
            )}

            {importStep === 'none' && activeCronograma && isEditing ? (
              <form onSubmit={handleUpdateCronograma} className="space-y-4 max-w-2xl">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h3 className="text-base font-bold text-slate-900">Editar Cronograma</h3>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700">Título *</label>
                    <input
                      type="text"
                      required
                      value={editTitulo}
                      onChange={(e) => setEditTitulo(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Setor</label>
                    <select
                      value={editSectorId}
                      onChange={(e) => setEditSectorId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
                    >
                      {sectors.map((s) => (
                        <option key={s.id} value={s.id}>{s.nome}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Disciplina</label>
                    <input
                      type="text"
                      value={editDisciplina}
                      onChange={(e) => setEditDisciplina(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Curso</label>
                    <input
                      type="text"
                      value={editCurso}
                      onChange={(e) => setEditCurso(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Professor(a)</label>
                    <input
                      type="text"
                      value={editProfessor}
                      onChange={(e) => setEditProfessor(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Turma</label>
                    <input
                      type="text"
                      value={editTurma}
                      onChange={(e) => setEditTurma(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Período Acadêmico</label>
                    <input
                      type="text"
                      value={editPeriodoAcademico}
                      onChange={(e) => setEditPeriodoAcademico(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700">Substituir Arquivo (PDF ou Word → PDF)</label>
                    <input
                      ref={editFileInputRef}
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.csv"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        if (f && f.size > MAX_UPLOAD_BYTES) {
                          showToast('error', 'Arquivo muito grande', 'O limite máximo é 10 MB.');
                          return;
                        }
                        setEditFile(f);
                        if (f) setEditRemoveFile(false);
                      }}
                      className="mt-1 block w-full text-xs text-slate-600"
                    />
                  </div>
                </div>

                <div className="text-xs">
                  <label className="block font-semibold text-slate-700">Descrição / Observações</label>
                  <textarea
                    rows={3}
                    value={editDescricao}
                    onChange={(e) => setEditDescricao(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>

                {activeCronograma.arquivo_path && !editFile && (
                  <label className="flex items-center gap-2 text-xs text-rose-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editRemoveFile}
                      onChange={(e) => setEditRemoveFile(e.target.checked)}
                    />
                    <span>Remover arquivo anexado ({activeCronograma.arquivo_nome})</span>
                  </label>
                )}

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncLinkedBookings}
                    onChange={(e) => setSyncLinkedBookings(e.target.checked)}
                  />
                  <span>Sincronizar alterações de disciplina/professor/curso/turma nos agendamentos vinculados</span>
                </label>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="min-h-[38px] rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#003B6D] px-5 text-xs font-semibold text-white hover:bg-[#002d54] disabled:opacity-60 cursor-pointer"
                  >
                    {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Salvar Alterações
                  </button>
                </div>
              </form>
            ) : importStep === 'none' && activeCronograma ? (
              /* Detalhes do Cronograma Selecionado (mantido intacto conforme requisito 6) */
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 truncate">
                        {activeCronograma.titulo}
                      </h3>
                      {activeCronograma.arquivo_path && (
                        <button
                          type="button"
                          onClick={() => void handleOpenSignedFile(activeCronograma, false)}
                          className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700 border border-blue-200 hover:bg-blue-100 cursor-pointer transition-colors"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Abrir Arquivo
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Setor: <strong>{sectorMap.get(activeCronograma.sector_id) || activeCronograma.sector_id}</strong>
                      {activeCronograma.disciplina ? ` · Disciplina: ${activeCronograma.disciplina}` : ''}
                      {activeCronograma.professor ? ` · Prof.: ${activeCronograma.professor}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleStartEdit(activeCronograma)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        title="Editar metadados ou substituir arquivo"
                      >
                        <Pencil className="h-3.5 w-3.5 text-slate-500" />
                        <span>Editar</span>
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(activeCronograma)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                        title="Excluir cronograma"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                        <span>Excluir</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Visualização Inline do PDF / Arquivo */}
                {activeCronograma.arquivo_path && filePreview && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700 flex items-center gap-1.5">
                        <FileText className="h-4 w-4 text-rose-600" />
                        Pré-visualização do PDF ({activeCronograma.arquivo_nome || 'Documento'})
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowInlinePreview((v) => !v)}
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                      >
                        {showInlinePreview ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        {showInlinePreview ? 'Ocultar prévia' : 'Mostrar prévia'}
                      </button>
                    </div>

                    {showInlinePreview && (
                      <div className="mt-2 h-96 w-full rounded-lg border border-slate-200 bg-white overflow-hidden relative">
                        {filePreview.loading ? (
                          <div className="flex h-full w-full items-center justify-center gap-2 text-xs text-slate-500">
                            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                            Carregando visualizador do arquivo...
                          </div>
                        ) : filePreview.error ? (
                          <div className="flex flex-col items-center justify-center h-full p-4 text-center text-xs text-rose-600">
                            <p>{filePreview.error}</p>
                            <button
                              type="button"
                              onClick={() => void handleOpenSignedFile(activeCronograma, false)}
                              className="mt-2 inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-white font-semibold"
                            >
                              Abrir em nova aba
                            </button>
                          </div>
                        ) : filePreview.url ? (
                          <iframe
                            src={filePreview.url}
                            title={activeCronograma.titulo}
                            className="h-full w-full border-0"
                          />
                        ) : null}
                      </div>
                    )}
                  </div>
                )}

                {/* Aulas registradas no cronograma */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Aulas Registradas no Cronograma ({activeLessons.length})
                    </h4>
                    {canEdit && (
                      <div className="flex items-center gap-2">
                        {activeLessons.filter((l) => !isLessonScheduled(l)).length > 0 && (
                          <button
                            type="button"
                            disabled={selectedLessonIds.length === 0 || Boolean(batchProgressSchedule)}
                            onClick={() => void handleBatchScheduleSelected()}
                            className="min-h-[32px] inline-flex items-center gap-1.5 rounded-lg bg-[#003B6D] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#002d54] disabled:opacity-40 cursor-pointer shadow-xs"
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                            <span>Agendar Selecionadas ({selectedLessonIds.length})</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleStartAddLesson}
                          className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Nova Aula</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {batchProgressSchedule && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50 p-2.5 text-xs text-blue-900 flex items-center gap-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700 shrink-0" />
                      <span>
                        Agendando {batchProgressSchedule.current}/{batchProgressSchedule.total}: {batchProgressSchedule.label}
                      </span>
                    </div>
                  )}

                  {batchSummary && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                      <p className="font-bold text-slate-800">
                        Resumo do agendamento: {batchSummary.successCount}/{batchSummary.total} agendada(s)
                        {batchSummary.conflicts.length > 0 ? ` · ${batchSummary.conflicts.length} conflito(s)` : ''}
                        {batchSummary.errors.length > 0 ? ` · ${batchSummary.errors.length} erro(s)` : ''}
                      </p>
                      {batchSummary.conflicts.map((c, idx) => (
                        <p key={idx} className="text-[11px] text-amber-800">
                          • Aula {c.lesson.ordem}: {c.reason}
                        </p>
                      ))}
                      {batchSummary.errors.map((e, idx) => (
                        <p key={idx} className="text-[11px] text-rose-700">
                          • Aula {e.lesson.ordem}: {e.reason}
                        </p>
                      ))}
                    </div>
                  )}

                  {activeLessons.length === 0 ? (
                    <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500 text-center">
                      Nenhuma aula estruturada vinculada a este cronograma. Clique em &quot;Nova Aula&quot; acima ou utilize a importação inteligente.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                      {activeLessons.map((lesson) => {
                        const isScheduled = isLessonScheduled(lesson);
                        const isChecked = selectedLessonIds.includes(lesson.id);
                        return (
                          <div
                            key={lesson.id}
                            className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-3 text-xs ${
                              isChecked ? 'bg-blue-50/50' : 'hover:bg-slate-50/50'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 flex-1 min-w-0">
                              {canEdit && !isScheduled && (
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleLessonSelection(lesson.id)}
                                  className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900">
                                  Aula {lesson.ordem} · {lesson.tema || 'Sem tema'}
                                </p>
                                <p className="mt-0.5 text-slate-600">
                                  {isScheduled && (
                                    <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 mr-2">
                                      <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                      Agendada
                                    </span>
                                  )}
                                  {lesson.data ? formatDateShortPT(lesson.data) : 'Sem data'}
                                  {lesson.slot_id ? ` · ${slotMap.get(lesson.slot_id) || ''}` : ''}
                                  {lesson.lab_id ? ` · ${labMap.get(lesson.lab_id) || ''}` : ''}
                                  {lesson.professor ? ` · ${lesson.professor}` : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {canEdit && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditLesson(lesson)}
                                    className="min-h-[32px] inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                  >
                                    <Pencil className="h-3 w-3 text-slate-500" />
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteLessonTarget(lesson)}
                                    className="min-h-[32px] inline-flex items-center justify-center rounded border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => onScheduleLesson(lesson, activeCronograma)}
                                className="min-h-[32px] inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                              >
                                <CalendarPlus className="h-3.5 w-3.5" />
                                {isScheduled ? 'Ver na grade' : 'Agendar'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : importStep === 'none' && !activeCronograma ? (
              <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                <div className="h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                  <FileSpreadsheet className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">Nenhum cronograma selecionado</p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs">
                  Selecione um cronograma na lista à esquerda para visualizar suas aulas ou clique em &quot;Enviar novo arquivo&quot;.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Modais de Exclusão e Edição de Aula (mantidos intactos) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Excluir cronograma?</h3>
            <p className="mt-1 text-sm text-slate-600">Tem certeza que deseja excluir <strong>{deleteTarget.titulo}</strong>?</p>
            <label className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={deleteLinkedBookings}
                onChange={(e) => setDeleteLinkedBookings(e.target.checked)}
                className="mt-0.5"
              />
              <span><strong>Também excluir</strong> os agendamentos da grade vinculados a este cronograma.</span>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingCronograma}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingCronograma}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                {deletingCronograma && <Loader2 className="h-4 w-4 animate-spin" />}
                Excluir cronograma
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteLessonTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Excluir aula do cronograma?</h3>
            <p className="mt-1 text-xs text-slate-600">Tem certeza que deseja excluir a Aula {deleteLessonTarget.ordem}?</p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteLessonTarget(null)}
                className="min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingLesson}
                onClick={() => void handleConfirmDeleteLesson()}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                {deletingLesson && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Excluir aula
              </button>
            </div>
          </div>
        </div>
      )}

      {lessonModal && lessonModal.open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {lessonModal.isNew ? 'Adicionar Aula ao Cronograma' : `Editar Aula ${lessonModal.ordem}`}
              </h3>
              <button type="button" onClick={() => setLessonModal(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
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
                    onChange={(e) => setLessonModal((prev) => prev ? { ...prev, ordem: parseInt(e.target.value, 10) || 1 } : null)}
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700">Data (opcional)</label>
                  <input
                    type="date"
                    value={lessonModal.data}
                    onChange={(e) => setLessonModal((prev) => prev ? { ...prev, data: e.target.value } : null)}
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700">Tema do Conteúdo *</label>
                <input
                  type="text"
                  required
                  value={lessonModal.tema}
                  onChange={(e) => setLessonModal((prev) => prev ? { ...prev, tema: e.target.value } : null)}
                  className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700">Horário / Turno</label>
                  <select
                    value={lessonModal.slot_id}
                    onChange={(e) => setLessonModal((prev) => prev ? { ...prev, slot_id: e.target.value } : null)}
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs bg-white"
                  >
                    <option value="">Não definido</option>
                    {timeSlots.map((s) => (
                      <option key={s.id} value={s.id}>{s.rotulo} ({s.horario})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">Laboratório</label>
                  <select
                    value={lessonModal.lab_id}
                    onChange={(e) => setLessonModal((prev) => prev ? { ...prev, lab_id: e.target.value } : null)}
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs bg-white"
                  >
                    <option value="">Não definido</option>
                    {labs.map((l) => (
                      <option key={l.id} value={l.id}>{l.nome}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700">Professor(a)</label>
                  <input
                    type="text"
                    value={lessonModal.professor}
                    onChange={(e) => setLessonModal((prev) => prev ? { ...prev, professor: e.target.value } : null)}
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700">Turma</label>
                  <input
                    type="text"
                    value={lessonModal.turma}
                    onChange={(e) => setLessonModal((prev) => prev ? { ...prev, turma: e.target.value } : null)}
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>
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
                  {savingLesson && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Salvar Aula
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDeleteAllConfirm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">Excluir todos os cronogramas?</h3>
            <p className="text-sm text-slate-600">Tem certeza que deseja excluir TODOS os cronogramas?</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setShowDeleteAllConfirm(false)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => void handleConfirmDeleteAll()}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-[#D9162A] px-4 text-xs font-semibold text-white hover:bg-[#b81223] cursor-pointer"
              >
                {deletingAll && <Loader2 className="h-4 w-4 animate-spin" />}
                Excluir Todos
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteSelectedConfirm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">Excluir cronogramas selecionados?</h3>
            <p className="text-sm text-slate-600">Tem certeza que deseja excluir os {selectedCronogramaIds.length} cronogramas selecionados?</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingSelected}
                onClick={() => setShowDeleteSelectedConfirm(false)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingSelected}
                onClick={() => void handleConfirmDeleteSelected()}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-lg bg-[#D9162A] px-4 text-xs font-semibold text-white hover:bg-[#b81223] cursor-pointer"
              >
                {deletingSelected && <Loader2 className="h-4 w-4 animate-spin" />}
                Excluir Selecionados
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog open={false} title="" description="" onConfirm={() => {}} onClose={() => {}} />
    </div>
  );
}
