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
import { supabase } from '../lib/supabase';
import type { Booking, Lab, LabCategory, Sector, TimeSlot } from '../types';
import { useToast } from './ToastProvider';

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

    // Limpar o Tema da Aula: remover data, dia da semana, período, laboratório e resíduos de cabeçalho
    let tema = blockText
      .replace(current.dateStr, '')
      .replace(/\b(segunda|terça|quarta|quinta|sexta|sábado|domingo)[-feira]*/gi, '')
      .replace(/\b(manhã|manha|tarde|noite)\b/gi, '')
      .replace(new RegExp(foundLabName, 'gi'), '')
      .replace(/anatomia/gi, '')
      .replace(/semestre:.*$/gi, '')
      .replace(/nº de alunos:.*$/gi, '')
      .replace(/professores?:.*$/gi, '')
      .replace(/telefones?:.*$/gi, '')
      .replace(/e-mail:.*$/gi, '')
      .replace(/matrícula:.*$/gi, '')
      .replace(/[-–—]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const leadingWordsRegex = /^(?:\b(?:manhã|manha|tarde|noite|1º|2º|3º|º|1o|2o|3o|período|perido|periodo|\d+º?)\b[\s–—-]*)+/gi;
    tema = tema.replace(leadingWordsRegex, '').trim();
    tema = tema.replace(/^(?:\d+º?\s*período|\bperíodo\b)\s*/gi, '').trim();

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
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; fileName: string } | null>(null);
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

    return await file.text();
  };

  // Leitura Rápida (Sem IA) - Extração direta no Frontend com pdfjs-dist e mammoth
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

    try {
      const filesToProcess = importMode === 'batch' ? batchFiles : file ? [file] : [];

      if (filesToProcess.length === 0 && pastedText.trim()) {
        console.log('[FastRead] Texto colado bruto:', pastedText);
        alert(`Texto Bruto Colado:\n\n${pastedText.slice(0, 1200)}...`);
        const rowsParsed = parseScheduleWithRegex(pastedText, sectorLabs, timeSlots);
        setRows(rowsParsed);
        setStep('preview');
        showToast('success', `${rowsParsed.length} aulas extraídas por Leitura Rápida.`);
        setAnalyzing(false);
        return;
      }

      for (let i = 0; i < filesToProcess.length; i++) {
        const curFile = filesToProcess[i];
        if (importMode === 'batch') {
          setBatchProgress({ current: i + 1, total: filesToProcess.length, fileName: curFile.name });
        }

        try {
          const rawText = await extractTextFromFileClient(curFile);
          console.log(`[FastRead] Texto bruto extraído do ficheiro ${curFile.name}:`);
          console.log(rawText);

          // Exibe o texto bruto num alert na tela conforme solicitado
          alert(`Texto Bruto Extraído (${curFile.name}):\n\n${rawText.slice(0, 1200)}...`);

          const parsedRows = parseScheduleWithRegex(rawText, sectorLabs, timeSlots);
          const prefixed = parsedRows.map((r, idx) => ({
            ...r,
            localId: `fast-${i}-${Date.now()}-${idx}`,
          }));
          allAggregatedRows.push(...prefixed);
        } catch (fileErr) {
          console.error(`[FastRead] Erro ao ler ficheiro ${curFile.name}:`, fileErr);
          showToast('error', `Erro no ficheiro ${curFile.name}`, fileErr instanceof Error ? fileErr.message : '');
        }
      }

      if (allAggregatedRows.length === 0) {
        setAiErrorNotice('Nenhuma aula foi detetada nos ficheiros através da Leitura Rápida. Verifique o texto bruto na consola ou alerta.');
        showToast('warning', 'Nenhuma aula extraída');
        return;
      }

      setRows(allAggregatedRows);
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

  const handleAnalyzeWithGemini = async () => {
    if (!supabase) return;
    if (!file && !pastedText.trim()) {
      showToast('warning', 'Envie um arquivo ou cole o texto', 'Nenhum conteúdo informado.');
      return;
    }

    setAnalyzing(true);
    setAiErrorNotice(null);

    try {
      const token = await getAccessToken();

      const fileBase64 = file ? await readFileAsBase64(file) : undefined;
      const sectorName = sectors.find((s) => s.id === sectorId)?.nome || sectorId;

      const res = await fetch('/api/parse-schedule', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fileName: file?.name,
          mimeType: file?.type,
          fileBase64,
          pastedText: pastedText.trim(),
          sectorName,
          availableLabs: sectorLabs.map((l) => l.nome),
          availableTimeSlots: timeSlots.map((t) => `${t.shift} ${t.rotulo}`),
        }),
      });

      const responseTextRaw = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(responseTextRaw);
      } catch (jsonErr) {
        console.error('[ImportScheduleModal] Resposta não JSON do servidor:', responseTextRaw);
        throw new Error(`O servidor retornou uma resposta inválida (não JSON). Detalhe: ${responseTextRaw.slice(0, 120)}...`);
      }

      if (!res.ok) {
        if (data.extractedText && !pastedText.trim()) {
          setPastedText(data.extractedText);
        }
        setAiErrorNotice(data.error || 'Falha ao processar com IA.');
        showToast('warning', 'Atenção na extração IA', data.error || '');
        return;
      }

      if (!titulo.trim() && data.metadata?.titulo) {
        setTitulo(data.metadata.titulo);
      }

      const mapped: EditableImportRow[] = (data.aulas || []).map((a: any, idx: number) => ({
        localId: `${Date.now()}-${idx}`,
        data: normalizeDateToISO(a.data),
        time_slot_id: matchTimeSlot(a.turno, a.horario, timeSlots),
        lab_id: matchLab(a.laboratorio, sectorLabs),
        disciplina: a.disciplina || '',
        curso: a.curso || '',
        turma: a.turma || '',
        professor: a.professor || '',
        tema: a.tema || '',
        materiaisText: (a.materiais || []).join(', '),
        observacoes: a.observacoes || '',
      }));

      if (mapped.length === 0) {
        setAiErrorNotice('Nenhuma aula foi identificada automaticamente.');
        return;
      }

      setRows(mapped);
      setStep('preview');
      showToast('success', `${mapped.length} aula(s) extraída(s)`, 'Revise antes de gravar.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido.';
      setAiErrorNotice(msg);
      showToast('error', 'Erro na importação por IA', msg);
    } finally {
      setAnalyzing(false);
    }
  };

  // Mass Import / Batch processing of multiple files with Gemini sequentially with 3s setTimeout between requests
  const handleBatchAnalyze = async () => {
    if (!supabase || batchFiles.length === 0) return;

    setAnalyzing(true);
    setAiErrorNotice(null);
    const allAggregatedRows: EditableImportRow[] = [];

    try {
      const token = await getAccessToken();

      const sectorName = sectors.find((s) => s.id === sectorId)?.nome || sectorId;

      for (let i = 0; i < batchFiles.length; i++) {
        const curFile = batchFiles[i];
        setBatchProgress({ current: i + 1, total: batchFiles.length, fileName: curFile.name });

        try {
          const fileBase64 = await readFileAsBase64(curFile);
          const res = await fetch('/api/parse-schedule', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              fileName: curFile.name,
              mimeType: curFile.type,
              fileBase64,
              sectorName,
              availableLabs: sectorLabs.map((l) => l.nome),
              availableTimeSlots: timeSlots.map((t) => `${t.shift} ${t.rotulo}`),
            }),
          });

          const responseTextRaw = await res.text();
          let data: any = {};
          try {
            data = JSON.parse(responseTextRaw);
          } catch {
            console.error(`[MassImport] Resposta não JSON para ${curFile.name}:`, responseTextRaw);
            continue;
          }

          if (res.ok && data.aulas) {
            const mapped: EditableImportRow[] = data.aulas.map((a: any, idx: number) => ({
              localId: `batch-${i}-${Date.now()}-${idx}`,
              data: normalizeDateToISO(a.data),
              time_slot_id: matchTimeSlot(a.turno, a.horario, timeSlots),
              lab_id: matchLab(a.laboratorio, sectorLabs),
              disciplina: a.disciplina || '',
              curso: a.curso || '',
              turma: a.turma || '',
              professor: a.professor || '',
              tema: a.tema || '',
              materiaisText: (a.materiais || []).join(', '),
              observacoes: a.observacoes || '',
            }));
            allAggregatedRows.push(...mapped);
          }
        } catch (fileErr) {
          console.error(`[MassImport] Erro no ficheiro ${curFile.name}:`, fileErr);
        }

        if (i < batchFiles.length - 1) {
          await sleep(3000);
        }
      }

      if (allAggregatedRows.length === 0) {
        setAiErrorNotice('Nenhuma aula foi extraída pelo Gemini nos ficheiros do lote. Tente usar a "Leitura Rápida (Sem IA)" para cronogramas em massa.');
        showToast('warning', 'Lote sem aulas', 'Nenhum cronograma válido extraído pela IA.');
        return;
      }

      setRows(allAggregatedRows);
      setStep('preview');
      showToast('success', `Lote processado! ${allAggregatedRows.length} aulas extraídas.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro no lote.';
      setAiErrorNotice(msg);
      showToast('error', 'Erro na importação em massa', msg);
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

    try {
      const targetFile = file || (batchFiles.length > 0 ? batchFiles[0] : null);
      if (targetFile) {
        const safeName = targetFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        uploadedPath = `${sectorId}/${Date.now()}_${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from('cronogramas')
          .upload(uploadedPath, targetFile, {
            contentType: targetFile.type || 'application/octet-stream',
            upsert: false,
          });
        if (uploadErr) {
          throw new Error(`Falha no upload do arquivo: ${uploadErr.message}`);
        }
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
        `${result.inserted_count} aula(s) agendada(s) em transação única.`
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
                  <select
                    value={sectorId}
                    onChange={(e) => setSectorId(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    {sectors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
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

              {aiErrorNotice && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                  <p className="font-bold">Aviso:</p>
                  <p className="mt-1">{aiErrorNotice}</p>
                </div>
              )}

              {batchProgress && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                  <div className="flex items-center justify-between text-xs font-bold text-blue-900 mb-2">
                    <span>Processando ficheiro {batchProgress.current} de {batchProgress.total}</span>
                    <span className="font-mono">{Math.round((batchProgress.current / batchProgress.total) * 100)}%</span>
                  </div>
                  <div className="w-full bg-blue-200 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-blue-600 h-2.5 transition-all duration-300"
                      style={{ width: `${(batchProgress.current / batchProgress.total) * 100}%` }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] text-blue-700 font-mono truncate">
                    Ficheiro atual: {batchProgress.fileName}
                  </p>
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

                {/* Botão de Leitura Rápida (Sem IA) */}
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => void handleFastReadWithoutAI()}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
                  title="Extrai texto no servidor e analisa via Regex instantaneamente"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Lendo ficheiros...
                    </>
                  ) : (
                    <>
                      <Zap className="h-4 w-4 text-amber-300" />
                      Leitura Rápida (Sem IA)
                    </>
                  )}
                </button>

                {/* Botões de Gemini IA */}
                {importMode === 'single' ? (
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => void handleAnalyzeWithGemini()}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {analyzing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Analisando com Gemini...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4 text-amber-400" />
                        Extrair com Gemini
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={analyzing || batchFiles.length === 0}
                    onClick={() => void handleBatchAnalyze()}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-amber-600 px-5 text-xs sm:text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-60"
                  >
                    {analyzing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Processando lote com Gemini...
                      </>
                    ) : (
                      <>
                        <Layers className="h-4 w-4" />
                        Processar {batchFiles.length} Ficheiro(s) em Lote (IA)
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-4">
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
                      },
                    ])
                  }
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Plus className="h-4 w-4" />
                  Adicionar linha
                </button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[1000px] border-collapse text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                    <tr className="border-b border-slate-200">
                      <th className="p-2.5">Data</th>
                      <th className="p-2.5">Horário</th>
                      <th className="p-2.5">Laboratório</th>
                      <th className="p-2.5">Professor</th>
                      <th className="p-2.5">Disciplina / Turma</th>
                      <th className="p-2.5">Tema da Aula</th>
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
                          <td className="p-2">
                            <select
                              value={r.time_slot_id}
                              onChange={(e) =>
                                updateRow(r.localId, { time_slot_id: e.target.value })
                              }
                              className="min-h-[36px] rounded border border-slate-300 bg-white px-2 text-xs"
                            >
                              {timeSlots.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.shift} · {t.rotulo}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-2">
                            <select
                              value={r.lab_id}
                              onChange={(e) => updateRow(r.localId, { lab_id: e.target.value })}
                              className="min-h-[36px] rounded border border-slate-300 bg-white px-2 text-xs"
                            >
                              {sectorLabs.map((l) => (
                                <option key={l.id} value={l.id}>
                                  {l.nome}
                                </option>
                              ))}
                            </select>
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
                          <td className="p-2">
                            {invalid ? (
                              <span className="font-semibold text-rose-700">Incompleto</span>
                            ) : conflict ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                Ocupado
                              </span>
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
                                if (!window.confirm('Tem certeza que deseja excluir este item? Esta ação não pode ser desfeita.')) return;
                                setRows((prev) => prev.filter((item) => item.localId !== r.localId));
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
