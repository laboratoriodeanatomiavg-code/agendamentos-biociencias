import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  FileUp,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  Table2,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import * as XLSX from 'xlsx';
import { ensurePdfForWordUpload } from '../lib/convertDocxToPdf';
import { supabase } from '../lib/supabase';
import type { Booking, Lab, LabCategory, Sector, TimeSlot } from '../types';
import {
  detectPeriodPollution,
  type HybridImportStats,
} from '../utils/hybridScheduleParser';
import { useToast } from './ToastProvider';
import { SearchableSelect } from './SearchableSelect';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

interface ImportScheduleModalProps {
  open: boolean;
  sectors: Sector[];
  categories: LabCategory[];
  labs: Lab[];
  timeSlots: TimeSlot[];
  bookings: Booking[];
  onRefreshAll: () => Promise<void>;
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
  conflictAction?: 'ignore' | 'replace' | 'waitlist';
}

interface BatchProgressState {
  current: number;
  total: number;
  fileName: string;
  statusText?: string;
  regexCount?: number;
  aiCount?: number;
  waitingSeconds?: number;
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

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function normalizeDateToISO(raw: string): string {
  const s = raw.trim();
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
  const h = horario.toLowerCase();
  const t = turno.toLowerCase();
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
  const q = rawLab.trim().toLowerCase();
  if (!q) return sectorLabs[0]?.id || '';
  const exact = sectorLabs.find((l) => l.nome.toLowerCase() === q);
  if (exact) return exact.id;
  const partial = sectorLabs.find(
    (l) => l.nome.toLowerCase().includes(q) || q.includes(l.nome.toLowerCase())
  );
  return partial?.id || sectorLabs[0]?.id || '';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Extrator via Regex para Leitura Rápida (Padrão UNINOVE)
function parseScheduleWithRegex(rawText: string, sectorLabs: Lab[], timeSlots: TimeSlot[]): EditableImportRow[] {
  console.log('=== [parseScheduleWithRegex] TEXTO BRUTO RECEBIDO ===');
  console.log(rawText.slice(0, 4000));
  console.log('==================================================');

  let cleanText = rawText || '';

  // Extrair metadados do cabeçalho com limpeza rigorosa (.split e .replace)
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

  // 1. Ignorar todo o texto que vier depois da palavra 'ATENÇÃO!' (normas do rodapé / páginas 2, 3, 4)
  const atencaoIndex = cleanText.toUpperCase().indexOf('ATENÇÃO!');
  if (atencaoIndex !== -1) {
    cleanText = cleanText.slice(0, atencaoIndex);
  }

  // 2. Encontrar o bloco de texto que começa depois de 'DataData' e 'PeríodoPeríodo' (o cabeçalho da tabela)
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

  // 3. Expressão regular para capturar o padrão exato de cada linha:
  // Data (ex: 17/08), Dia da Semana (ex: Segunda), Período (ex: Noite), Tema, Laboratório
  const dateRegex = /\b(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/g;
  const matches: Array<{ dateStr: string; index: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = dateRegex.exec(cleanText)) !== null) {
    matches.push({
      dateStr: match[1],
      index: match.index,
    });
  }

  console.log(`[parseScheduleWithRegex] Total de datas encontradas: ${matches.length}`);

  // 4. Iterar sobre os blocos delimitados por cada data encontrada
  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const startIndex = current.index;
    const endIndex = i < matches.length - 1 ? matches[i + 1].index : cleanText.length;
    const blockText = cleanText.slice(startIndex, endIndex).trim();

    const isoDate = normalizeDateToISO(current.dateStr);
    if (!isoDate) continue;

    const lowerBlock = blockText.toLowerCase();

    // Período (Manhã, Tarde, Noite)
    let turno: 'manha' | 'tarde' | 'noite' = 'manha';
    if (lowerBlock.includes('noite') || lowerBlock.includes('19:') || lowerBlock.includes('20:')) {
      turno = 'noite';
    } else if (lowerBlock.includes('tarde') || lowerBlock.includes('14:') || lowerBlock.includes('15:')) {
      turno = 'tarde';
    } else if (lowerBlock.includes('manhã') || lowerBlock.includes('manha') || lowerBlock.includes('07:') || lowerBlock.includes('08:')) {
      turno = 'manha';
    }

    // Laboratório (ex: 'Anatomia', 'Morfofisiologia', etc.)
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
          const matchedLab = sectorLabs.find(l => l.nome.toLowerCase().includes(kw));
          foundLabName = matchedLab ? matchedLab.nome : kw.charAt(0).toUpperCase() + kw.slice(1);
          break;
        }
      }
    }
    if (!foundLabName) {
      foundLabName = sectorLabs[0]?.nome || 'Anatomia';
    }

    // Limpar o Tema da Aula: capturar apenas o texto entre o período e o laboratório (o tema real)
    let tema = blockText;

    // 1. Remover a data no início do bloco
    tema = tema.replace(new RegExp(`^\\s*${current.dateStr.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}\\s*`, 'i'), '');
    tema = tema.replace(current.dateStr, '');

    // 2. Remover dia da semana no início (Segunda, Terça, Quarta, Quinta, Sexta, Sábado, Domingo)
    tema = tema.replace(/^\s*(?:segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)(?:-feira)?\s*/i, '');

    // 3. Remover o laboratório que fica no FINAL do bloco
    const labEndPatterns = [
      new RegExp(`(?:${foundLabName})\\s*$`, 'i'),
      /(?:anatomia(?:\s*\d+)?|bioci[êe]ncias(?:\s*\d+)?|morfofisiologia|odontologia|ed\.?\s*f[íi]sica|habilidades|simula[çc][ãa]o|laborat[óo]rio(?:\s*\d+)?)\s*$/i,
      /\b(?:anatomia|bioci[êe]ncias|morfofisiologia)\b\s*$/i,
    ];
    for (const pat of labEndPatterns) {
      tema = tema.replace(pat, '').trim();
    }

    // 4. Remover cabeçalhos residuais
    tema = tema
      .replace(/semestre:.*$/gi, '')
      .replace(/nº de alunos:.*$/gi, '')
      .replace(/professores?:.*$/gi, '')
      .replace(/telefones?:.*$/gi, '')
      .replace(/e-mail:.*$/gi, '')
      .replace(/matrícula:.*$/gi, '');

    // 5. CRÍTICO: Remover do INÍCIO do tema qualquer indicador de período/turno:
    // "Manhã", "Tarde", "Noite", "1º", "2º", "3º", "1o", "2o", "1ª", "2ª", "e", "Período", "Módulo", etc.
    const periodStartRegex = /^\s*(?:manh[ãa]|tarde|noite|\d+[ºoªa]?|e|per[íi]odo|perido|m[óo]dulo|semestre|[\s–—./-])+/i;
    let prevTema = '';
    while (prevTema !== tema && periodStartRegex.test(tema)) {
      prevTema = tema;
      tema = tema.replace(periodStartRegex, '').trim();
    }

    // Limpeza final de resíduo de laboratório no final se sobrou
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

  console.log(`[parseScheduleWithRegex] Total de aulas extraídas: ${rows.length}`);
  return rows;
}

export function ImportScheduleModal({
  open,
  sectors,
  categories,
  labs,
  timeSlots,
  bookings,
  onRefreshAll,
  onClose,
}: ImportScheduleModalProps) {
  const { showToast } = useToast();

  const [step, setStep] = useState<'input' | 'preview' | 'report'>('input');
  const [importMode, setImportMode] = useState<'single' | 'batch'>('single');
  const [sectorId, setSectorId] = useState(sectors[0]?.id || 'anatomia');
  const [titulo, setTitulo] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [saveOriginalFile, setSaveOriginalFile] = useState(true);

  const [analyzing, setAnalyzing] = useState(false);
  const [batchProgress, setBatchProgress] = useState<BatchProgressState | null>(null);
  const [hybridStats, setHybridStats] = useState<HybridImportStats | null>(null);
  const [savingBatch, setSavingBatch] = useState(false);
  const [aiErrorNotice, setAiErrorNotice] = useState<string | null>(null);
  const [rows, setRows] = useState<EditableImportRow[]>([]);
  const [report, setReport] = useState<BatchReport | null>(null);
  const [selectedReportTab, setSelectedReportTab] = useState<'inserted' | 'conflicted' | 'ignored'>('inserted');

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const sectorLabs = useMemo(() => {
    return labs.filter((l) => {
      if (!l.ativo) return false;
      const cat = categoryById.get(l.category_id);
      return cat?.sector_id === sectorId;
    });
  }, [labs, categoryById, sectorId]);

  const activeBookingsMap = useMemo(() => {
    const map = new Map<string, Booking>();
    for (const b of bookings) {
      if (b.status !== 'cancelada') {
        map.set(`${b.data}__${b.time_slot_id}__${b.lab_id}`, b);
      }
    }
    return map;
  }, [bookings]);

  if (!open) return null;

  const readFileAsBase64 = (targetFile: File): Promise<string> =>
    new Promise((resolve, reject) => {
      console.log(`[ImportScheduleModal] Iniciando leitura do ficheiro: ${targetFile.name} (Tamanho: ${targetFile.size} bytes, Tipo: ${targetFile.type})`);
      if (targetFile.size > MAX_UPLOAD_BYTES) {
        const errMsg = `O ficheiro ${targetFile.name} excede o limite máximo de 10 MB (tamanho: ${(targetFile.size / (1024 * 1024)).toFixed(2)} MB).`;
        console.error('[ImportScheduleModal] Erro de tamanho do ficheiro:', errMsg);
        showToast('error', 'Ficheiro acima do limite', errMsg);
        reject(new Error(errMsg));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const resStr = String(reader.result || '');
        console.log(`[ImportScheduleModal] Ficheiro lido com sucesso: ${targetFile.name}, tamanho base64: ${resStr.length}`);
        resolve(resStr);
      };
      reader.onerror = (evt) => {
        const errObj = reader.error || evt;
        const errMsg = `Falha na leitura do buffer do ficheiro ${targetFile.name}: ${JSON.stringify(errObj)}`;
        console.error('[ImportScheduleModal] FileReader onerror detalhado:', errMsg, evt);
        showToast('error', 'Erro na leitura do buffer', errMsg);
        reject(new Error(errMsg));
      };
      reader.readAsDataURL(targetFile);
    });

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) {
      showToast('error', 'Arquivo acima do limite', 'Limite máximo de 10 MB por arquivo.');
      e.target.value = '';
      return;
    }
    setFile(f);
    if (!titulo.trim()) {
      setTitulo(f.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleBatchFilesPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const filesList = e.target.files;
    if (!filesList || filesList.length === 0) return;
    const validFiles: File[] = [];
    for (let i = 0; i < filesList.length; i++) {
      const f = filesList[i];
      if (f.size <= MAX_UPLOAD_BYTES) {
        validFiles.push(f);
      }
    }
    setBatchFiles(validFiles);
    if (validFiles.length > 0 && !titulo.trim()) {
      setTitulo(`Lote Uninove (${validFiles.length} ficheiros)`);
    }
  };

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

  // Leitura Rápida (100% Sem IA) - Extração puramente Regex no cliente
  const handleFastReadWithoutAI = async () => {
    if (importMode === 'single') {
      if (!file && !pastedText.trim()) {
        showToast('warning', 'Envie um arquivo ou cole o texto', 'Nenhum conteúdo informado.');
        return;
      }
    } else {
      if (batchFiles.length === 0) {
        showToast('warning', 'Selecione pelo menos um ficheiro', 'Nenhum ficheiro em lote selecionado.');
        return;
      }
    }

    setAnalyzing(true);
    setAiErrorNotice(null);
    const allAggregatedRows: EditableImportRow[] = [];
    const filesToProcess = importMode === 'batch' ? batchFiles : file ? [file] : [];

    try {
      if (filesToProcess.length === 0 && pastedText.trim()) {
        console.log('[FastRead] Processando texto colado...');
        const rowsParsed = parseScheduleWithRegex(pastedText, sectorLabs, timeSlots);
        const tagged = rowsParsed.map((r, idx) => ({
          ...r,
          localId: `fast-${Date.now()}-${idx}`,
          source: 'regex' as const,
        }));
        setRows(tagged);
        setHybridStats({
          totalFiles: 1,
          regexCount: 1,
          aiCount: 0,
          files: [
            {
              fileName: 'Texto Colado',
              method: 'regex',
              reason: 'Leitura Rápida via Regex (Sem IA)',
              lessonsCount: tagged.length,
            },
          ],
        });
        setStep('preview');
        showToast('success', `${tagged.length} aulas extraídas por Leitura Rápida.`);
        setAnalyzing(false);
        return;
      }

      for (let i = 0; i < filesToProcess.length; i++) {
        const curFile = filesToProcess[i];
        if (importMode === 'batch') {
          setBatchProgress({
            current: i + 1,
            total: filesToProcess.length,
            fileName: curFile.name,
            statusText: 'Extraindo via Regex...',
            regexCount: i + 1,
            aiCount: 0,
          });
        }

        try {
          const rawText = await extractTextFromFileClient(curFile);
          const parsedRows = parseScheduleWithRegex(rawText, sectorLabs, timeSlots);
          const prefixed = parsedRows.map((r, idx) => ({
            ...r,
            localId: `fast-${i}-${Date.now()}-${idx}`,
            source: 'regex' as const,
            fileName: curFile.name,
          }));
          allAggregatedRows.push(...prefixed);
        } catch (fileErr) {
          console.error(`[FastRead] Erro ao ler ficheiro ${curFile.name}:`, fileErr);
          showToast('error', `Erro no ficheiro ${curFile.name}`, fileErr instanceof Error ? fileErr.message : '');
        }
      }

      if (allAggregatedRows.length === 0) {
        setAiErrorNotice('Nenhuma aula foi detectada nos ficheiros através da Leitura Rápida.');
        showToast('warning', 'Nenhuma aula extraída');
        return;
      }

      setRows(allAggregatedRows);
      setHybridStats({
        totalFiles: filesToProcess.length,
        regexCount: filesToProcess.length,
        aiCount: 0,
        files: filesToProcess.map((f) => ({
          fileName: f.name,
          method: 'regex',
          reason: 'Leitura Rápida direta via Regex (100% Sem IA)',
          lessonsCount: allAggregatedRows.filter((r) => r.fileName === f.name).length,
        })),
      });
      setStep('preview');
      showToast('success', `Leitura Rápida concluída! ${allAggregatedRows.length} aulas encontradas.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro na leitura rápida.';
      setAiErrorNotice(msg);
      showToast('error', 'Erro na Leitura Rápida', msg);
    } finally {
      setAnalyzing(false);
      setBatchProgress(null);
    }
  };

  // Leitura Híbrida Inteligente:
  // 1. Primeiro, tenta a leitura com Regex (sem IA). Se o tema não contiver 'Manhã', 'Tarde', 'Noite', '1º Período', etc., usa esse resultado.
  // 2. Se o tema contiver essas palavras (Regex misturou o período com o tema), chama a IA (Gemini) APENAS para esse arquivo.
  // 3. Mostra o indicador de quantos arquivos foram lidos por Regex e quantos precisaram de IA.
  // 4. Mantém a pausa de 3 segundos entre as chamadas à IA para evitar erro 429.
  const handleHybridImport = async () => {
    if (!supabase) return;

    if (importMode === 'single') {
      if (!file && !pastedText.trim()) {
        showToast('warning', 'Envie um arquivo ou cole o texto', 'Nenhum conteúdo informado.');
        return;
      }
    } else {
      if (batchFiles.length === 0) {
        showToast('warning', 'Selecione pelo menos um ficheiro', 'Nenhum ficheiro em lote selecionado.');
        return;
      }
    }

    setAnalyzing(true);
    setAiErrorNotice(null);

    const itemsToProcess: Array<{ file?: File; pastedText?: string; name: string }> =
      importMode === 'batch'
        ? batchFiles.map((f) => ({ file: f, name: f.name }))
        : file
          ? [{ file, name: file.name }]
          : [{ pastedText: pastedText.trim(), name: 'Texto Colado' }];

    const stats: HybridImportStats = {
      totalFiles: itemsToProcess.length,
      regexCount: 0,
      aiCount: 0,
      files: [],
    };

    const allAggregatedRows: EditableImportRow[] = [];
    let lastAiCallTimestamp = 0;

    try {
      let token: string | null = null;
      try {
        token = await getAccessToken();
      } catch (authErr) {
        console.warn('[Hybrid] Não autenticado antecipadamente para IA:', authErr);
      }

      const sectorName = sectors.find((s) => s.id === sectorId)?.nome || sectorId;

      for (let i = 0; i < itemsToProcess.length; i++) {
        const item = itemsToProcess[i];

        setBatchProgress({
          current: i + 1,
          total: itemsToProcess.length,
          fileName: item.name,
          statusText: 'Etapa 1: Testando leitura com Regex (Sem IA)...',
          regexCount: stats.regexCount,
          aiCount: stats.aiCount,
        });

        // 1. Extração de texto do documento
        let rawText = '';
        if (item.file) {
          try {
            rawText = await extractTextFromFileClient(item.file);
          } catch (extractClientErr) {
            console.warn(`[Hybrid] Falha na extração de texto local para ${item.name}:`, extractClientErr);
          }

          // Se o cliente não conseguiu ler texto ou retornou vazio, tenta extractOnly no backend (Sem IA)
          if (!rawText.trim() && token) {
            try {
              const fileBase64 = await readFileAsBase64(item.file);
              const resExtract = await fetch('/api/parse-schedule', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  fileName: item.name,
                  mimeType: item.file.type,
                  fileBase64,
                  extractOnly: true,
                }),
              });
              if (resExtract.ok) {
                const dataExtract = await resExtract.json();
                rawText = dataExtract.text || '';
              }
            } catch (serverExtractErr) {
              console.error(`[Hybrid] Falha no servidor extractOnly para ${item.name}:`, serverExtractErr);
            }
          }
        } else if (item.pastedText) {
          rawText = item.pastedText;
        }

        if (!rawText.trim()) {
          console.warn(`[Hybrid] Nenhum texto extraído para o ficheiro ${item.name}`);
          continue;
        }

        // 2. Tentar leitura com Regex (sem IA)
        const regexParsed = parseScheduleWithRegex(rawText, sectorLabs, timeSlots);

        // 3. Verificar se o Regex extraiu o tema sem conter palavras como 'Manhã', 'Tarde', 'Noite', '1º Período', etc.
        let isPolluted = false;
        const detectedPollutionTerms: string[] = [];

        if (regexParsed.length === 0) {
          isPolluted = true;
          detectedPollutionTerms.push('Nenhuma aula identificada via Regex');
        } else {
          for (const r of regexParsed) {
            const pollution = detectPeriodPollution(r.tema);
            if (pollution.polluted) {
              isPolluted = true;
              detectedPollutionTerms.push(`${pollution.terms.join(', ')} (no tema: "${r.tema}")`);
              break;
            }
          }
        }

        // 4. Se o Regex conseguiu extrair o tema da aula sem conter essas palavras, USE ESSE RESULTADO
        if (!isPolluted) {
          stats.regexCount += 1;
          stats.files.push({
            fileName: item.name,
            method: 'regex',
            reason: 'Tema limpo extraído com precisão pelo Regex (sem termos de período)',
            lessonsCount: regexParsed.length,
          });

          if (!titulo.trim() && itemsToProcess.length === 1 && regexParsed[0]?.disciplina) {
            setTitulo(`${regexParsed[0].disciplina} - ${regexParsed[0].turma || regexParsed[0].curso || 'UNINOVE'}`);
          }

          const prefixed = regexParsed.map((r, idx) => ({
            ...r,
            localId: `regex-${i}-${Date.now()}-${idx}`,
            source: 'regex' as const,
            fileName: item.name,
            observacoes: r.observacoes || 'Extraído via Regex (Sem IA)',
          }));
          allAggregatedRows.push(...prefixed);

          setBatchProgress({
            current: i + 1,
            total: itemsToProcess.length,
            fileName: item.name,
            statusText: '✓ Tema limpo extraído por Regex! (Cota de IA economizada)',
            regexCount: stats.regexCount,
            aiCount: stats.aiCount,
          });

          // Concluído para este arquivo sem chamar a IA!
          continue;
        }

        // 5. Se o tema extraído contiver essas palavras (Regex misturou o período com o tema),
        // chamar a IA (Gemini) APENAS para esse arquivo específico, para corrigir a extração.
        console.log(`[Hybrid] Arquivo ${item.name} precisa de IA Gemini. Motivo: ${detectedPollutionTerms[0]}`);

        if (!token) {
          token = await getAccessToken();
        }

        // 4. Mantenha a pausa de 3 segundos entre as chamadas à IA para evitar erro 429
        const now = Date.now();
        const elapsedSinceLastAi = now - lastAiCallTimestamp;
        if (lastAiCallTimestamp > 0 && elapsedSinceLastAi < 3000) {
          const waitMs = 3000 - elapsedSinceLastAi;
          for (let s = Math.ceil(waitMs / 1000); s > 0; s--) {
            setBatchProgress({
              current: i + 1,
              total: itemsToProcess.length,
              fileName: item.name,
              statusText: `Pausa preventiva de 3s da IA contra erro 429 (${s}s)...`,
              regexCount: stats.regexCount,
              aiCount: stats.aiCount,
              waitingSeconds: s,
            });
            await sleep(1000);
          }
        }

        setBatchProgress({
          current: i + 1,
          total: itemsToProcess.length,
          fileName: item.name,
          statusText: 'Etapa 2: Período misturado no tema. Acionando IA Gemini para corrigir...',
          regexCount: stats.regexCount,
          aiCount: stats.aiCount,
        });

        const textForAi = (item.pastedText || rawText || '').trim();
        let fileBase64: string | undefined;
        if (!textForAi && item.file) {
          fileBase64 = await readFileAsBase64(item.file);
        }

        let aiSuccess = false;
        const payloadBody = JSON.stringify({
          fileName: item.name,
          mimeType: item.file?.type,
          fileBase64,
          pastedText: textForAi || undefined,
          sectorName,
          availableLabs: sectorLabs.map((l) => l.nome),
          availableTimeSlots: timeSlots.map((t) => `${t.shift} ${t.rotulo}`),
        });

        for (let attempt = 0; attempt < 2; attempt++) {
          const controller = new AbortController();
          const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
          try {
            const res = await fetch('/api/parse-schedule', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: payloadBody,
              signal: controller.signal,
            });

            lastAiCallTimestamp = Date.now();

            const responseTextRaw = await res.text();
            let data: any = {};
            try {
              data = JSON.parse(responseTextRaw);
            } catch {
              console.error(`[Hybrid] Resposta não JSON do servidor para ${item.name}:`, responseTextRaw);
            }

            if (res.ok && data.aulas && data.aulas.length > 0) {
              aiSuccess = true;
              stats.aiCount += 1;
              stats.files.push({
                fileName: item.name,
                method: 'gemini',
                reason: `Corrigido via IA Gemini: ${detectedPollutionTerms[0] || 'Período desmembrado'}`,
                lessonsCount: data.aulas.length,
                pollutedTerms: detectedPollutionTerms,
              });

              if (!titulo.trim() && data.metadata?.titulo && itemsToProcess.length === 1) {
                setTitulo(data.metadata.titulo);
              }

              const mapped: EditableImportRow[] = data.aulas.map((a: any, idx: number) => ({
                localId: `gemini-${i}-${Date.now()}-${idx}`,
                data: normalizeDateToISO(a.data),
                time_slot_id: matchTimeSlot(a.turno, a.horario, timeSlots),
                lab_id: matchLab(a.laboratorio, sectorLabs),
                disciplina: a.disciplina || '',
                curso: a.curso || '',
                turma: a.turma || '',
                professor: a.professor || '',
                tema: a.tema || '',
                materiaisText: (a.materiais || []).join(', '),
                observacoes: 'Tema e período refinados via IA Gemini',
                source: 'gemini' as const,
                fileName: item.name,
              }));
              allAggregatedRows.push(...mapped);
            } else {
              console.warn(`[Hybrid] Gemini retornou falha para ${item.name}:`, data.error || res.status);
            }
            break;
          } catch (callErr) {
            const isNetworkErr =
              callErr instanceof TypeError ||
              (callErr instanceof Error && callErr.name === 'AbortError');
            if (isNetworkErr && attempt === 0) {
              console.warn(`[Hybrid] Tentativa 1 falhou por rede/timeout para ${item.name}, tentando novamente...`);
              await sleep(1200);
              continue;
            }
            console.warn(`[Hybrid] Chamada ao Gemini indisponível para ${item.name}, usando contingência Regex:`, callErr);
          } finally {
            window.clearTimeout(timeoutId);
          }
        }

        // Fallback de segurança se a IA não conseguir responder
        if (!aiSuccess && regexParsed.length > 0) {
          stats.regexCount += 1;
          stats.files.push({
            fileName: item.name,
            method: 'regex',
            reason: 'IA temporariamente indisponível. Utilizado resultado do Regex como contingência',
            lessonsCount: regexParsed.length,
          });
          const fallbackPrefixed = regexParsed.map((r, idx) => ({
            ...r,
            localId: `regex-fallback-${i}-${Date.now()}-${idx}`,
            source: 'regex' as const,
            fileName: item.name,
            observacoes: 'Extraído via Regex (Contingência por indisponibilidade da IA)',
          }));
          allAggregatedRows.push(...fallbackPrefixed);
        }
      }

      if (allAggregatedRows.length === 0) {
        setAiErrorNotice('Nenhuma aula foi detectada nos arquivos fornecidos.');
        showToast('warning', 'Nenhuma aula extraída', 'Verifique o conteúdo do arquivo.');
        return;
      }

      setRows(allAggregatedRows);
      setHybridStats(stats);
      setStep('preview');

      if (stats.aiCount === 0) {
        showToast(
          'success',
          'Leitura Híbrida 100% Regex!',
          `Todos os ${stats.regexCount} arquivo(s) foram lidos com sucesso por Regex. Cota de IA totalmente economizada!`
        );
      } else {
        showToast(
          'success',
          'Leitura Híbrida Concluída!',
          `${stats.regexCount} arquivo(s) lido(s) por Regex e ${stats.aiCount} corrigido(s) via IA Gemini.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro na leitura híbrida.';
      setAiErrorNotice(msg);
      showToast('error', 'Erro na importação híbrida', msg);
    } finally {
      setAnalyzing(false);
      setBatchProgress(null);
    }
  };

  const handleManualTableParse = () => {
    const lines = pastedText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      showToast('warning', 'Cole os dados da tabela primeiro');
      return;
    }

    const parsed: EditableImportRow[] = [];
    lines.forEach((line, idx) => {
      const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : '|';
      const cols = line.split(sep).map((c) => c.trim());
      if (cols.length < 2) return;
      const iso = normalizeDateToISO(cols[0]);
      if (!iso && idx === 0 && /data|dia|date/i.test(cols[0])) return;

      parsed.push({
        localId: `manual-${Date.now()}-${idx}`,
        data: iso,
        time_slot_id: matchTimeSlot('', cols[1] || '', timeSlots),
        lab_id: matchLab(cols[2] || '', sectorLabs),
        disciplina: cols[3] || '',
        professor: cols[4] || '',
        turma: cols[5] || '',
        curso: cols[6] || '',
        tema: cols[7] || cols[3] || line,
        materiaisText: cols[8] || '',
        observacoes: '',
      });
    });

    if (parsed.length === 0) {
      showToast('warning', 'Formato não reconhecido');
      return;
    }

    setRows(parsed);
    setStep('preview');
  };

  const updateRow = (localId: string, patch: Partial<EditableImportRow>) => {
    setRows((prev) => prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r)));
  };

  const handleConfirmBatch = async () => {
    if (!supabase || rows.length === 0) return;

    setSavingBatch(true);
    let uploadedPath: string | null = null;
    let uploadName: string | null = file?.name || (batchFiles.length > 0 ? batchFiles.map(f => f.name).join(', ') : null);
    let uploadType: string | null = file?.type || (batchFiles.length > 0 ? batchFiles[0]?.type : null);
    let uploadSize: number | null = file?.size || (batchFiles.length > 0 ? batchFiles.reduce((acc, f) => acc + f.size, 0) : null);

    let convertedFromWord = false;

    try {
      const targetFile = file || (batchFiles.length > 0 ? batchFiles[0] : null);
      if (targetFile) {
        const prepared = await ensurePdfForWordUpload(targetFile, supabase);
        const fileToUpload = prepared.file;
        convertedFromWord = prepared.convertedFromWord;

        const safeName = fileToUpload.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        uploadedPath = `${sectorId}/${Date.now()}_${safeName}`;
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
        if (uploadErr) {
          throw new Error(`Falha no upload do arquivo: ${uploadErr.message}`);
        }

        // Garante que arquivo_nome, arquivo_tipo e arquivo_tamanho reflitam o PDF salvo no bucket
        uploadName = fileToUpload.name;
        uploadType = contentType;
        uploadSize = fileToUpload.size;
      }

      const payload = {
        titulo: titulo.trim() || uploadName || `Cronograma ${new Date().toLocaleDateString('pt-BR')}`,
        sector_id: sectorId,
        disciplina: rows.find((r) => r.disciplina)?.disciplina || '',
        curso: rows.find((r) => r.curso)?.curso || '',
        professor: rows.find((r) => r.professor)?.professor || '',
        turma: rows.find((r) => r.turma)?.turma || '',
        arquivo_path: uploadedPath,
        arquivo_nome: uploadName,
        arquivo_tipo: uploadType,
        arquivo_tamanho: uploadSize,
        create_cronograma: true,
        create_bookings: true,
        items: rows.map((r, idx) => ({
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
          conflict_action: r.conflictAction || 'ignore',
        })),
      };

      const { data, error } = await supabase.rpc('import_schedule_batch', {
        p_payload: payload,
      });

      if (error) {
        if (uploadedPath) {
          await supabase.storage.from('cronogramas').remove([uploadedPath]);
        }
        throw new Error(error.message);
      }

      const result = data as BatchReport;
      setReport(result);
      setStep('report');
      await onRefreshAll();
      showToast(
        'success',
        'Importação concluída',
        convertedFromWord
          ? `${result.inserted_count} aula(s) agendada(s) e documento Word salvo em PDF.`
          : `${result.inserted_count} aula(s) agendada(s) em transação única.`
      );
    } catch (err) {
      showToast('error', 'Erro ao gravar lote', err instanceof Error ? err.message : '');
    } finally {
      setSavingBatch(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-amber-600" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Importação Inteligente de Cronograma (UNINOVE)
              </h2>
              <p className="text-xs text-slate-500">
                Suporte otimizado para centenas de cronogramas via Leitura Rápida (Sem IA) ou Gemini IA.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {step === 'input' && (
            <div className="space-y-5">
              <div className="flex gap-2 border-b border-slate-200 pb-3">
                <button
                  type="button"
                  onClick={() => setImportMode('single')}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    importMode === 'single'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Arquivo Único / Texto
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('batch')}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                    importMode === 'batch'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Importação em Massa (Múltiplos Ficheiros)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Setor de destino
                  </label>
                  <div className="mt-1">
                    <SearchableSelect
                      size="lg"
                      ariaLabel="Setor de destino"
                      value={sectorId}
                      onChange={setSectorId}
                      options={sectors.map((s) => ({ value: s.id, label: s.nome }))}
                      placeholder="Selecione o setor..."
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Título do cronograma / lote
                  </label>
                  <input
                    type="text"
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    placeholder="Ex.: Cronograma Medicina - UNINOVE"
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              {importMode === 'single' ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                  <label className="block text-xs font-semibold text-slate-700">
                    Enviar ficheiro único (PDF, .docx, .xlsx, .csv, .txt — máx. 10 MB)
                  </label>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                    onChange={handleFilePick}
                    className="mt-2 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-100"
                  />
                  {file && (
                    <label className="mt-3 inline-flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={saveOriginalFile}
                        onChange={(e) => setSaveOriginalFile(e.target.checked)}
                      />
                      Guardar arquivo original no Supabase Storage
                    </label>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/50 p-4">
                  <label className="block text-xs font-semibold text-amber-900">
                    Selecionar múltiplos ficheiros (PDF ou .docx) para Importação em Massa
                  </label>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.docx"
                    onChange={handleBatchFilesPick}
                    className="mt-2 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-amber-300 file:bg-white file:px-3 file:py-2 file:text-xs file:font-semibold file:text-amber-900 hover:file:bg-amber-100"
                  />
                  {batchFiles.length > 0 && (
                    <div className="mt-3 text-xs text-amber-950 font-medium">
                      {batchFiles.length} ficheiro(s) selecionado(s): {batchFiles.map((f) => f.name).join(', ')}
                    </div>
                  )}
                  <p className="mt-2 text-[11px] text-amber-800">
                    Ideal para processar centenas de ficheiros em lote de forma rápida e sem limites de cota da IA.
                  </p>
                </div>
              )}

              {importMode === 'single' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Ou cole o texto / tabela do cronograma
                  </label>
                  <textarea
                    rows={6}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Cole aqui o texto do PDF ou linhas de planilha..."
                    className="mt-1.5 w-full rounded-lg border border-slate-300 p-3 font-mono text-xs leading-relaxed"
                  />
                </div>
              )}

              {/* Card explicativo da Leitura Híbrida */}
              <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/80 via-blue-50/40 to-purple-50/80 p-4 text-xs text-slate-800">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 rounded-lg bg-indigo-600 p-1.5 text-white shrink-0">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-bold text-slate-900 flex items-center gap-2">
                      <span>Leitura Híbrida Inteligente</span>
                      <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-semibold">
                        Economiza Cota & Anti-429
                      </span>
                    </p>
                    <p className="text-slate-600 text-[11px] leading-relaxed">
                      1. <strong>Tenta Leitura com Regex (sem IA)</strong>: se o tema estiver limpo (sem palavras como &quot;Manhã&quot;, &quot;Tarde&quot;, &quot;Noite&quot;, &quot;1º Período&quot;), utiliza esse resultado sem gastar cota.<br />
                      2. <strong>Aciona o Gemini apenas se necessário</strong>: se o Regex misturar o período com o tema, a IA é acionada estritamente para esse arquivo com pausa de 3s para correção.
                    </p>
                  </div>
                </div>
              </div>

              {aiErrorNotice && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                  <p className="font-bold">Aviso:</p>
                  <p className="mt-1">{aiErrorNotice}</p>
                </div>
              )}

              {batchProgress && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-indigo-950">
                    <span>Processando ficheiro {batchProgress.current} de {batchProgress.total}</span>
                    <span className="font-mono">{Math.round((batchProgress.current / batchProgress.total) * 100)}%</span>
                  </div>
                  <div className="w-full bg-indigo-200 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-indigo-600 h-2.5 transition-all duration-300"
                      style={{ width: `${(batchProgress.current / batchProgress.total) * 100}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <p className="text-slate-700 font-mono truncate max-w-sm">
                      Ficheiro: <strong className="text-slate-900">{batchProgress.fileName}</strong>
                    </p>
                    {/* Contadores ao vivo de Regex vs IA */}
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                        <Zap className="h-3 w-3" /> Regex: {batchProgress.regexCount ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded bg-purple-100 px-2 py-0.5 font-bold text-purple-800">
                        <Sparkles className="h-3 w-3" /> IA Gemini: {batchProgress.aiCount ?? 0}
                      </span>
                    </div>
                  </div>
                  {batchProgress.statusText && (
                    <div className="flex items-center gap-2 rounded-lg bg-white/90 border border-indigo-100 px-3 py-1.5 text-xs text-indigo-900">
                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-indigo-600" />
                      <span className="truncate">{batchProgress.statusText}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                {importMode === 'single' && (
                  <button
                    type="button"
                    onClick={handleManualTableParse}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Table2 className="h-4 w-4" />
                    Processar tabela colada (manual)
                  </button>
                )}

                {/* Botão de Leitura Rápida (100% Sem IA) */}
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => void handleFastReadWithoutAI()}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                  title="Extrai texto puramente via Regex estruturado (100% Sem IA)"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Lendo ficheiros...
                    </>
                  ) : (
                    <>
                      <Zap className="h-4 w-4 text-emerald-600" />
                      Leitura Rápida (100% Sem IA)
                    </>
                  )}
                </button>

                {/* Botão Principal: Leitura Híbrida Inteligente */}
                <button
                  type="button"
                  disabled={analyzing || (importMode === 'batch' && batchFiles.length === 0)}
                  onClick={() => void handleHybridImport()}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 shadow-xs disabled:opacity-60"
                  title="Tenta Regex primeiro; se o tema contiver períodos ('Manhã', 'Tarde', '1º Período'), aciona Gemini com pausa de 3s"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Processando com Leitura Híbrida...
                    </>
                  ) : importMode === 'single' ? (
                    <>
                      <Sparkles className="h-4 w-4 text-amber-400" />
                      <Zap className="h-3.5 w-3.5 text-emerald-400 -ml-1" />
                      Leitura Híbrida (Recomendado)
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 text-amber-400" />
                      <Zap className="h-3.5 w-3.5 text-emerald-400 -ml-1" />
                      Leitura Híbrida em Lote ({batchFiles.length} arquivos)
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-4">
              {/* Indicador de Leitura Híbrida: Quantos por Regex e quantos por IA */}
              {hybridStats && (
                <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/80 via-white to-purple-50/80 p-4 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-bold text-white shadow-xs">
                          <Zap className="h-3.5 w-3.5 text-amber-300" />
                          Resultado da Leitura Híbrida
                        </span>
                        <span className="text-xs font-semibold text-slate-500">
                          {hybridStats.totalFiles} {hybridStats.totalFiles === 1 ? 'arquivo' : 'arquivos'} processado(s) · {rows.length} aula(s) extraída(s)
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {hybridStats.aiCount === 0 ? (
                          <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="h-4 w-4" />
                            100% dos cronogramas foram lidos com sucesso por Regex! Cota de IA totalmente economizada.
                          </span>
                        ) : (
                          <span>
                            Economia inteligente de IA ativa: <strong>{hybridStats.regexCount}</strong> lido(s) via Regex e <strong>{hybridStats.aiCount}</strong> {hybridStats.aiCount === 1 ? 'precisou' : 'precisaram'} da IA Gemini para desmembrar período do tema.
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {/* Indicador Regex */}
                      <div className="flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 shadow-xs">
                        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-emerald-100 text-emerald-700">
                          <Zap className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Lidos por Regex</div>
                          <div className="text-sm font-extrabold text-emerald-950">
                            {hybridStats.regexCount} <span className="text-xs font-normal text-emerald-700">{hybridStats.regexCount === 1 ? 'arquivo' : 'arquivos'} (Sem IA)</span>
                          </div>
                        </div>
                      </div>

                      {/* Indicador IA Gemini */}
                      <div className="flex items-center gap-2.5 rounded-lg border border-purple-200 bg-purple-50 px-3.5 py-2 shadow-xs">
                        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-purple-100 text-purple-700">
                          <Sparkles className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-purple-700">Precisaram de IA</div>
                          <div className="text-sm font-extrabold text-purple-950">
                            {hybridStats.aiCount} <span className="text-xs font-normal text-purple-700">{hybridStats.aiCount === 1 ? 'arquivo' : 'arquivos'} (Gemini)</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Pré-visualização do Lote ({rows.length} aulas extraídas)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Revise as datas, horários e laboratórios antes de gravar o lote no banco de dados.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRows((prev) => [
                      ...prev,
                      {
                        localId: `new-${Date.now()}`,
                        data: new Date().toISOString().slice(0, 10),
                        time_slot_id: timeSlots[0]?.id || '',
                        lab_id: sectorLabs[0]?.id || '',
                        disciplina: '',
                        curso: '',
                        turma: '',
                        professor: '',
                        tema: '',
                        materiaisText: '',
                        observacoes: '',
                        source: 'manual',
                      },
                    ])
                  }
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Plus className="h-4 w-4" />
                  Adicionar linha
                </button>
              </div>

              {rows.some(r => r.data && r.time_slot_id && r.lab_id && activeBookingsMap.get(`${r.data}__${r.time_slot_id}__${r.lab_id}`)) && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-amber-950 font-bold">
                    <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                    <span>Conflitos detetados. Escolha a ação para resolver em lote:</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRows(prev => prev.map(r => {
                          const hasConflict = r.data && r.time_slot_id && r.lab_id && activeBookingsMap.get(`${r.data}__${r.time_slot_id}__${r.lab_id}`);
                          return hasConflict ? { ...r, conflictAction: 'replace' } : r;
                        }));
                        showToast('info', 'Ação em lote aplicada: Substituir');
                      }}
                      className="px-2.5 py-1 rounded bg-amber-600 font-bold text-white hover:bg-amber-700 text-xs shadow-xs"
                    >
                      Substituir Todos
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRows(prev => prev.map(r => {
                          const hasConflict = r.data && r.time_slot_id && r.lab_id && activeBookingsMap.get(`${r.data}__${r.time_slot_id}__${r.lab_id}`);
                          return hasConflict ? { ...r, conflictAction: 'waitlist' } : r;
                        }));
                        showToast('info', 'Ação em lote aplicada: Lista de Espera');
                      }}
                      className="px-2.5 py-1 rounded bg-indigo-600 font-bold text-white hover:bg-indigo-700 text-xs shadow-xs"
                    >
                      Todos para Lista de Espera
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRows(prev => prev.map(r => {
                          const hasConflict = r.data && r.time_slot_id && r.lab_id && activeBookingsMap.get(`${r.data}__${r.time_slot_id}__${r.lab_id}`);
                          return hasConflict ? { ...r, conflictAction: 'ignore' } : r;
                        }));
                        showToast('info', 'Ação em lote aplicada: Ignorar');
                      }}
                      className="px-2.5 py-1 rounded bg-slate-700 font-bold text-white hover:bg-slate-800 text-xs shadow-xs"
                    >
                      Ignorar Todos
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[1060px] border-collapse text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                    <tr className="border-b border-slate-200">
                      <th className="p-2.5">Data</th>
                      <th className="p-2.5">Horário</th>
                      <th className="p-2.5">Laboratório</th>
                      <th className="p-2.5">Professor</th>
                      <th className="p-2.5">Disciplina / Turma</th>
                      <th className="p-2.5">Tema da Aula</th>
                      <th className="p-2.5">Origem</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => {
                      const conflict =
                        r.data && r.time_slot_id && r.lab_id
                          ? activeBookingsMap.get(`${r.data}__${r.time_slot_id}__${r.lab_id}`)
                          : undefined;
                      const invalid = !r.data || !r.time_slot_id || !r.lab_id;

                      return (
                        <tr
                          key={r.localId}
                          className={
                            conflict
                              ? 'bg-amber-50/70'
                              : invalid
                                ? 'bg-rose-50/60'
                                : 'bg-white'
                          }
                        >
                          <td className="p-2">
                            <input
                              type="date"
                              value={r.data}
                              onChange={(e) => updateRow(r.localId, { data: e.target.value })}
                              className="min-h-[36px] rounded border border-slate-300 px-2 font-mono text-xs"
                            />
                          </td>
                          <td className="p-2 min-w-[160px]">
                            <SearchableSelect
                              size="sm"
                              ariaLabel="Horário"
                              value={r.time_slot_id}
                              onChange={(val) => updateRow(r.localId, { time_slot_id: val })}
                              options={timeSlots.map((t) => ({
                                value: t.id,
                                label: `${t.shift} · ${t.rotulo}`,
                              }))}
                              placeholder="Horário..."
                            />
                          </td>
                          <td className="p-2 min-w-[170px]">
                            <SearchableSelect
                              size="sm"
                              ariaLabel="Laboratório"
                              value={r.lab_id}
                              onChange={(val) => updateRow(r.localId, { lab_id: val })}
                              options={sectorLabs.map((l) => ({
                                value: l.id,
                                label: l.nome,
                              }))}
                              placeholder="Laboratório..."
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={r.professor}
                              onChange={(e) => updateRow(r.localId, { professor: e.target.value })}
                              placeholder="Professor"
                              className="w-36 min-h-[36px] rounded border border-slate-300 px-2 text-xs"
                            />
                          </td>
                          <td className="p-2 space-y-1">
                            <input
                              type="text"
                              value={r.disciplina}
                              onChange={(e) => updateRow(r.localId, { disciplina: e.target.value })}
                              placeholder="Disciplina"
                              className="w-40 min-h-[34px] rounded border border-slate-300 px-2 text-xs block"
                            />
                            <input
                              type="text"
                              value={r.turma}
                              onChange={(e) => updateRow(r.localId, { turma: e.target.value })}
                              placeholder="Turma"
                              className="w-40 min-h-[34px] rounded border border-slate-300 px-2 text-xs block"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={r.tema}
                              onChange={(e) => updateRow(r.localId, { tema: e.target.value })}
                              placeholder="Tema da aula"
                              className="w-52 min-h-[36px] rounded border border-slate-300 px-2 text-xs"
                            />
                          </td>
                          <td className="p-2 whitespace-nowrap">
                            {r.source === 'gemini' ? (
                              <span
                                className="inline-flex items-center gap-1 rounded-md bg-purple-100/90 border border-purple-200 px-2 py-0.5 text-[11px] font-semibold text-purple-800"
                                title="Tema corrigido e isolado de períodos com IA Gemini"
                              >
                                <Sparkles className="h-3 w-3 text-purple-600" />
                                IA Gemini
                              </span>
                            ) : r.source === 'regex' ? (
                              <span
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-100/90 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800"
                                title="Extraído diretamente via Regex sem uso de IA"
                              >
                                <Zap className="h-3 w-3 text-emerald-600" />
                                Regex
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                                title="Inserido ou editado manualmente"
                              >
                                <Table2 className="h-3 w-3 text-slate-500" />
                                Manual
                              </span>
                            )}
                          </td>
                          <td className="p-2">
                            {invalid ? (
                              <span className="font-semibold text-rose-700">Incompleto</span>
                            ) : conflict ? (
                              <div className="space-y-1.5 py-1">
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-800 text-[11px]">
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                  Ocupado
                                </span>
                                <div className="flex flex-wrap gap-1">
                                  <button
                                    type="button"
                                    onClick={() => updateRow(r.localId, { conflictAction: 'replace' })}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                      r.conflictAction === 'replace'
                                        ? 'bg-amber-700 text-white'
                                        : 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                                    }`}
                                    title="Substituir o agendamento existente"
                                  >
                                    Substituir
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateRow(r.localId, { conflictAction: 'waitlist' })}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                      r.conflictAction === 'waitlist'
                                        ? 'bg-indigo-700 text-white'
                                        : 'bg-indigo-100 text-indigo-900 hover:bg-indigo-200'
                                    }`}
                                    title="Inserir na Lista de Espera"
                                  >
                                    Lista de Espera
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateRow(r.localId, { conflictAction: 'ignore' })}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                      (!r.conflictAction || r.conflictAction === 'ignore')
                                        ? 'bg-slate-700 text-white'
                                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    }`}
                                    title="Ignorar conflito"
                                  >
                                    Ignorar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                Livre
                              </span>
                            )}
                          </td>
                          <td className="p-2 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setRows((prev) => prev.filter((item) => item.localId !== r.localId));
                                showToast('info', 'Linha removida da pré-visualização');
                              }}
                              className="inline-flex h-8 w-8 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                              title="Remover linha da importação"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setStep('input')}
                  className="min-h-[44px] rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={savingBatch || rows.length === 0}
                  onClick={() => void handleConfirmBatch()}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingBatch ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Gravando em transação única...
                    </>
                  ) : (
                    <>
                      <FileUp className="h-4 w-4" />
                      Confirmar e Agendar Lote
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {step === 'report' && report && (() => {
            const insertedList = report.inserted_items || [];
            const conflictedList = report.conflicted_items || [];
            const ignoredList = report.ignored_items || [];

            const formatDatePtBR = (rawDate?: string) => {
              if (!rawDate) return '-';
              try {
                const parts = rawDate.split('T')[0].split('-');
                if (parts.length === 3) {
                  return `${parts[2]}/${parts[1]}/${parts[0]}`;
                }
                return new Date(rawDate).toLocaleDateString('pt-BR');
              } catch {
                return rawDate;
              }
            };

            const getTimeSlotLabel = (slotId?: string) => {
              if (!slotId) return '-';
              const slot = timeSlots.find(s => s.id === slotId);
              if (slot) {
                return `${slot.shift} (${slot.horario || slot.rotulo})`;
              }
              return slotId;
            };

            return (
              <div className="space-y-5">
                {hybridStats && (
                  <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/60 via-slate-50 to-purple-50/60 p-3.5 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">Leitura Híbrida:</span>
                      <span className="text-slate-600">{hybridStats.totalFiles} ficheiro(s) processado(s)</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 text-emerald-800 px-2.5 py-1 font-bold">
                        <Zap className="h-3.5 w-3.5 text-emerald-600" />
                        {hybridStats.regexCount} via Regex (Sem IA)
                      </span>
                      <span className="inline-flex items-center gap-1 rounded bg-purple-100 text-purple-800 px-2.5 py-1 font-bold">
                        <Sparkles className="h-3.5 w-3.5 text-purple-600" />
                        {hybridStats.aiCount} via IA Gemini
                      </span>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                  <div
                    onClick={() => setSelectedReportTab('inserted')}
                    className={`rounded-xl border p-4 cursor-pointer transition-all hover:shadow-md flex items-center justify-between ${
                      selectedReportTab === 'inserted'
                        ? 'border-emerald-500 bg-emerald-100/70 ring-2 ring-emerald-400/50'
                        : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100/50'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold uppercase text-emerald-700">Inseridos</p>
                      <p className="mt-1 text-2xl font-bold text-emerald-950">
                        {report.inserted_count}
                      </p>
                    </div>
                    <ChevronRight className={`h-5 w-5 text-emerald-700 transition-transform ${selectedReportTab === 'inserted' ? 'translate-x-0.5' : ''}`} />
                  </div>

                  <div
                    onClick={() => setSelectedReportTab('conflicted')}
                    className={`rounded-xl border p-4 cursor-pointer transition-all hover:shadow-md flex items-center justify-between ${
                      selectedReportTab === 'conflicted'
                        ? 'border-amber-500 bg-amber-100/70 ring-2 ring-amber-400/50'
                        : 'border-amber-200 bg-amber-50 hover:bg-amber-100/50'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold uppercase text-amber-800">Conflitos</p>
                      <p className="mt-1 text-2xl font-bold text-amber-950">
                        {report.conflicted_count}
                      </p>
                    </div>
                    <ChevronRight className={`h-5 w-5 text-amber-800 transition-transform ${selectedReportTab === 'conflicted' ? 'translate-x-0.5' : ''}`} />
                  </div>

                  <div
                    onClick={() => setSelectedReportTab('ignored')}
                    className={`rounded-xl border p-4 cursor-pointer transition-all hover:shadow-md flex items-center justify-between ${
                      selectedReportTab === 'ignored'
                        ? 'border-slate-500 bg-slate-200/80 ring-2 ring-slate-400/50'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold uppercase text-slate-600">Ignorados</p>
                      <p className="mt-1 text-2xl font-bold text-slate-900">{report.ignored_count}</p>
                    </div>
                    <ChevronRight className={`h-5 w-5 text-slate-600 transition-transform ${selectedReportTab === 'ignored' ? 'translate-x-0.5' : ''}`} />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      {selectedReportTab === 'inserted' && (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          Lista Detalhada de Aulas Inseridas ({insertedList.length})
                        </>
                      )}
                      {selectedReportTab === 'conflicted' && (
                        <>
                          <AlertTriangle className="h-4 w-4 text-amber-600" />
                          Lista de Conflitos de Horário ({conflictedList.length})
                        </>
                      )}
                      {selectedReportTab === 'ignored' && (
                        <>
                          <X className="h-4 w-4 text-slate-600" />
                          Lista de Aulas Ignoradas ({ignoredList.length})
                        </>
                      )}
                    </h4>
                  </div>

                  {selectedReportTab === 'inserted' && (
                    insertedList.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500">
                        Nenhuma aula inserida
                      </div>
                    ) : (
                      <div className="overflow-x-auto max-h-72 overflow-y-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 sticky top-0 font-semibold text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="p-2.5">Data</th>
                              <th className="p-2.5">Horário</th>
                              <th className="p-2.5">Laboratório</th>
                              <th className="p-2.5">Tema</th>
                              <th className="p-2.5">Professor</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {insertedList.map((item, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="p-2.5 font-mono">{formatDatePtBR(item.data)}</td>
                                <td className="p-2.5">{getTimeSlotLabel(item.time_slot_id)}</td>
                                <td className="p-2.5 font-medium">{item.lab_nome || labs.find(l => l.id === item.lab_id)?.nome || '-'}</td>
                                <td className="p-2.5 font-medium text-slate-900">{item.tema || 'Sem tema'}</td>
                                <td className="p-2.5 text-slate-700">{item.professor || 'Não informado'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  )}

                  {selectedReportTab === 'conflicted' && (
                    conflictedList.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500">
                        Nenhum conflito detetado
                      </div>
                    ) : (
                      <div className="overflow-x-auto max-h-72 overflow-y-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-amber-50 sticky top-0 font-semibold text-amber-900 border-b border-amber-200">
                            <tr>
                              <th className="p-2.5">Data</th>
                              <th className="p-2.5">Laboratório</th>
                              <th className="p-2.5">Tema</th>
                              <th className="p-2.5">Motivo / Conflito</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-amber-100">
                            {conflictedList.map((c, idx) => (
                              <tr key={idx} className="hover:bg-amber-50/50">
                                <td className="p-2.5 font-mono">{formatDatePtBR(c.data)}</td>
                                <td className="p-2.5 font-medium">{c.lab_nome || '-'}</td>
                                <td className="p-2.5 font-medium text-slate-900">{c.tema || 'Sem tema'}</td>
                                <td className="p-2.5 text-amber-900 font-medium">
                                  {c.ocupado_por ? `Laboratório ocupado por ${c.ocupado_por}` : c.motivo || 'Horário já ocupado'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  )}

                  {selectedReportTab === 'ignored' && (
                    ignoredList.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500">
                        Nenhum item ignorado
                      </div>
                    ) : (
                      <div className="overflow-x-auto max-h-72 overflow-y-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 sticky top-0 font-semibold text-slate-700 border-b border-slate-200">
                            <tr>
                              <th className="p-2.5">Data</th>
                              <th className="p-2.5">Tema</th>
                              <th className="p-2.5">Motivo</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {ignoredList.map((ig, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="p-2.5 font-mono">{formatDatePtBR(ig.data)}</td>
                                <td className="p-2.5 font-medium text-slate-900">{ig.tema || 'Sem tema'}</td>
                                <td className="p-2.5 text-slate-700">{ig.motivo || 'Dados incompletos ou inválidos'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  )}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setStep('input');
                      setRows([]);
                      setReport(null);
                      setBatchFiles([]);
                      onClose();
                    }}
                    className="min-h-[44px] rounded-lg bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
                  >
                    Concluir
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
