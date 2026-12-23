import type { Lab, TimeSlot } from '../types';

export interface PeriodPollutionResult {
  polluted: boolean;
  terms: string[];
  reason: string;
}

export interface HybridFileResult {
  fileName: string;
  method: 'regex' | 'gemini';
  reason: string;
  lessonsCount: number;
  pollutedTerms?: string[];
}

export interface HybridImportStats {
  totalFiles: number;
  regexCount: number;
  aiCount: number;
  files: HybridFileResult[];
}

export interface RegexParsedRow {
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

/**
 * Normaliza texto removendo acentuações para facilitar matching uniforme de strings em português.
 */
export function removeAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const NOISE_TURMA_WORDS = new Set([
  'tema',
  'turma',
  'turm',
  'a',
  'laboratorio',
  'semana',
  'data',
  'periodo',
  'disciplina',
  'curso',
  'professor',
  'professores',
  'semestre',
  'alunos',
  'no',
  'nº',
  'n°',
  'qtd',
  'observacoes',
  'matricula',
]);

const MEASUREMENT_UNIT_SUFFIXES = new Set(['ml', 'mg', 'kg', 'cm', 'mm', 'hz', 'bpm', 'rpm', 'mcg', 'ui']);

/**
 * Normaliza um código curto de turma (ex.: "35g" -> "35G", "(36B)" -> "36B", "Turma 35F" -> "35F"),
 * descartando rótulos acidentais de cabeçalho.
 */
export function normalizeTurmaToken(rawTurma: string): string {
  let t = (rawTurma || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  t = t.replace(/^turma\s*[:\-–—]?\s*/i, '').trim();
  t = t.replace(/^\(\s*([^)]+)\s*\)$/, '$1').trim();
  t = t.replace(/^[\s–—:;.,/|-]+|[\s–—:;.,/|-]+$/g, '').trim();
  if (!t) return '';

  const normalizedKey = removeAccents(t).toLowerCase();
  if (NOISE_TURMA_WORDS.has(normalizedKey)) return '';
  if (/^(?:n[º°o]\s*(?:de\s*)?alunos?|unidade\s*curricular)$/i.test(normalizedKey)) return '';

  // Se for código curto alfanumérico (ex.: 35g, 35F, 36B, 2A1, 2ºA), padroniza em maiúsculas
  if (/^[a-zA-Z0-9ºª°.\-\s]{1,12}$/.test(t) && /\d/.test(t)) {
    return t.replace(/\s+/g, '').toUpperCase();
  }

  return t;
}

/**
 * Detecta se o tema extraído por Regex contém palavras indicativas de turno ou período
 * (como 'Manhã', 'Tarde', 'Noite', '1º Período', '2º Período', '1º e 2º', etc.).
 *
 * Se contiver, significa que a leitura Regex misturou a coluna de período com o tema,
 * acionando a necessidade de chamada da IA Gemini para correção.
 */
export function detectPeriodPollution(tema: string): PeriodPollutionResult {
  if (!tema || !tema.trim()) {
    return {
      polluted: true,
      terms: ['Tema vazio'],
      reason: 'O tema da aula está vazio ou nulo.',
    };
  }

  const raw = tema.trim();

  // Verifica se é apenas o marcador padrão genérico de fallback do Regex
  if (/^aula\s+pr[áa]tica(?:\s*-\s*\d{1,2}\/\d{1,2})?$/i.test(raw)) {
    return {
      polluted: true,
      terms: ['Fallback genérico'],
      reason: 'Regex não conseguiu identificar o tema real (retornou apenas "Aula Prática").',
    };
  }

  const foundTerms: string[] = [];
  const normalized = removeAccents(raw).toLowerCase();

  // 1. Verificação de Turnos e Períodos: Manhã, Tarde, Noite, Matutino, Vespertino, Noturno, Diurno, Período, Módulo, Semestre
  const shiftPatterns: Array<{ regex: RegExp; label: string }> = [
    { regex: /(?:^|[\s.,;()/-])manha(?:$|[\s.,;()/-])/i, label: 'Manhã' },
    { regex: /(?:^|[\s.,;()/-])tarde(?:$|[\s.,;()/-])/i, label: 'Tarde' },
    { regex: /(?:^|[\s.,;()/-])noite(?:$|[\s.,;()/-])/i, label: 'Noite' },
    { regex: /(?:^|[\s.,;()/-])matutin[oa](?:$|[\s.,;()/-])/i, label: 'Matutino' },
    { regex: /(?:^|[\s.,;()/-])vespertin[oa](?:$|[\s.,;()/-])/i, label: 'Vespertino' },
    { regex: /(?:^|[\s.,;()/-])noturn[oa](?:$|[\s.,;()/-])/i, label: 'Noturno' },
    { regex: /(?:^|[\s.,;()/-])diurn[oa](?:$|[\s.,;()/-])/i, label: 'Diurno' },
    { regex: /(?:^|[\s.,;()/-])(?:mat|vesp|not)\.(?:$|[\s.,;()/-])/i, label: 'Turno abreviado' },
    { regex: /(?:^|[\s.,;()/-])periodo(?:s)?(?:$|[\s.,;()/-])/i, label: 'Período' },
    { regex: /(?:^|[\s.,;()/-])perido(?:s)?(?:$|[\s.,;()/-])/i, label: 'Período' },
    { regex: /(?:^|[\s.,;()/-])modulo(?:$|[\s.,;()/-])/i, label: 'Módulo' },
    { regex: /(?:^|[\s.,;()/-])semestre(?:$|[\s.,;()/-])/i, label: 'Semestre' },
  ];

  for (const item of shiftPatterns) {
    if (item.regex.test(normalized)) {
      foundTerms.push(item.label);
    }
  }

  // 2. Verificação de ordinais de período: "1º Período", "2º Período", "1o", "2o", "1ª", "1°", etc.
  const ordinalPeriodRegex =
    /(?:^|[\s.,;()/-])(\d+\s*[ºoªa°]\s*(?:e\s*\d+\s*[ºoªa°])?(?:\s*(?:periodo|modulo|turno))?)(?:$|[\s.,;()/-])/i;
  const matchOrdinal = raw.match(ordinalPeriodRegex);
  if (matchOrdinal && matchOrdinal[1]) {
    const termClean = matchOrdinal[1].trim();
    if (!foundTerms.includes(termClean)) {
      foundTerms.push(termClean);
    }
  }

  // 3. Verificação de combinações numéricas no formato "1º e 2º" ou "1o e 2o"
  const comboMatch = raw.match(/\b\d+\s*[ºoªa°]?\s*e\s*\d+\s*[ºoªa°]?\b/i);
  if (comboMatch && !foundTerms.includes(comboMatch[0])) {
    foundTerms.push(comboMatch[0]);
  }

  const uniqueTerms = Array.from(new Set(foundTerms));
  const isPolluted = uniqueTerms.length > 0;

  return {
    polluted: isPolluted,
    terms: uniqueTerms,
    reason: isPolluted
      ? `O tema contém indicadores de período/turno: ${uniqueTerms.join(', ')}`
      : 'Tema limpo e válido (sem indicadores de período).',
  };
}

const LEADING_TURMA_TOKEN_CORE =
  '(?:\\d{2,3}[a-zA-Z]{1,4}\\d{0,2}|\\d[a-zA-Z]\\d+[a-zA-Z0-9]*|\\d[a-zA-Z]{2,4}\\d{0,2}|[1-9][a-ce-gi-zA-CE-GI-Z]|\\d{1,2}[ºª°]\\s*[a-zA-Z](?![a-zA-ZÀ-ÿ]))';

/**
 * Extrai o token de turma do início do texto (ex.: "35F Cavidade...", "35g Anatomia...",
 * "(36B) Anatomia...", "Turma 36B - Anatomia...", ou colado pelo pdf-parse como "36BATIVIDADE..."),
 * retornando { turma, rest }.
 */
export function extractLeadingTurmaFromTema(raw: string): { turma: string; rest: string } {
  const trimmed = (raw || '').replace(/\s+/g, ' ').trim();
  if (!trimmed) return { turma: '', rest: '' };

  // 1. Prefixo explícito "Turma <código>"
  const explicitRx = /^turma\s*[:\-–—]?\s*([a-zA-Z0-9ºª°]{1,10})(?:\s*[-–—:|/•·,]\s*|\s+)(?=\S)/i;
  const mExplicit = trimmed.match(explicitRx);
  if (mExplicit && mExplicit[1]) {
    const code = normalizeTurmaToken(mExplicit[1]);
    if (code) {
      return {
        turma: code,
        rest: trimmed.slice(mExplicit[0].length).replace(/^[\s–—:;.,/|-]+(?=\S)/, '').trim(),
      };
    }
  }

  // 2. Código entre parênteses no início: "(35F) Anatomia..."
  const parenRx = new RegExp(`^\\(\\s*(${LEADING_TURMA_TOKEN_CORE})\\s*\\)\\s*[-–—:|/•·,]?\\s*(?=\\S)`);
  const mParen = trimmed.match(parenRx);
  if (mParen && mParen[1]) {
    const code = normalizeTurmaToken(mParen[1]);
    if (code) {
      return {
        turma: code,
        rest: trimmed.slice(mParen[0].length).replace(/^[\s–—:;.,/|-]+(?=\S)/, '').trim(),
      };
    }
  }

  // 3. Token curto alfanumérico seguido de espaço ou separador: "35F Cavidade...", "35g Anatomia..."
  const spacedRx = new RegExp(`^(${LEADING_TURMA_TOKEN_CORE})(?:\\s*[-–—:|/•·,]\\s*|\\s+)(?=\\S)`);
  const mSpaced = trimmed.match(spacedRx);
  if (mSpaced && mSpaced[1]) {
    const suffixMatch = mSpaced[1].match(/[a-zA-Z]+$/);
    const suffixLower = suffixMatch ? suffixMatch[0].toLowerCase() : '';
    if (!MEASUREMENT_UNIT_SUFFIXES.has(suffixLower)) {
      const code = normalizeTurmaToken(mSpaced[1]);
      if (code) {
        return {
          turma: code,
          rest: trimmed.slice(mSpaced[0].length).replace(/^[\s–—:;.,/|-]+(?=\S)/, '').trim(),
        };
      }
    }
  }

  // 4. Token colado pelo pdf-parse diretamente à primeira palavra em maiúsculas do tema
  //    (ex.: "36BATIVIDADE PRATICA...", "36AANATOMIA SISTEMA...")
  const gluedRx = /^(\d{2,3}[A-Z])(?=[A-ZÀ-Ý][A-ZÀ-Ýa-zà-ÿ]{2,})/;
  const mGlued = trimmed.match(gluedRx);
  if (mGlued && mGlued[1]) {
    const code = normalizeTurmaToken(mGlued[1]);
    if (code) {
      return {
        turma: code,
        rest: trimmed.slice(mGlued[0].length).trim(),
      };
    }
  }

  return { turma: '', rest: trimmed };
}

/**
 * Remove prefixos de turma do início do campo Tema (ex.: "35g ", "36B ", "36A ", "37C ", "2A1 ", "Turma 36B - ").
 * Exige que haja conteúdo restante após o prefixo para não apagar temas curtos válidos.
 */
export function stripTurmaPrefixFromTema(rawTema: string): string {
  let tema = (rawTema || '').replace(/\s+/g, ' ').trim();
  if (!tema) return '';

  let prev = '';
  while (prev !== tema) {
    prev = tema;
    const extracted = extractLeadingTurmaFromTema(tema);
    if (extracted.turma && extracted.rest) {
      tema = extracted.rest;
    }
    tema = tema.replace(/^[\s–—:;.,/|-]+(?=\S)/, '').trim();
  }

  return tema;
}

const LEADING_SHIFT_AND_PERIOD_PATTERNS: RegExp[] = [
  // Parênteses no início contendo apenas período/turno (ex: "(Matutino)", "(1º Período)", "(Not.)")
  /^\(\s*(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not|diur|manh)\.?|(?:\d+\s*[ºoªa°]?\s*(?:e\s*\d+\s*[ºoªa°]?\s*)?)?(?:per[íi]odos?|peridos?|m[óo]dulos?|semestres?|turnos?))\s*\)\s*/i,
  // Palavras de turno/período no início (seguidas por não-letra)
  /^(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite)(?![a-zA-ZÀ-ÿ])\s*/i,
  // Abreviações de turno no início (Mat., Vesp., Not., Diur., Manh.)
  /^(?:mat|vesp|not|diur|manh)\.?(?![a-zA-ZÀ-ÿ])\s*/i,
  // Palavras estruturais de período no início (Período, Módulo, Semestre, Turno, Horário)
  /^(?:per[íi]odos?|peridos?|per\.|m[óo]dulos?|semestres?|turnos?|hor[áa]rios?)(?![a-zA-ZÀ-ÿ])\s*/i,
  // Ordinais de período no início sem letra de turma colada (ex: "1º ", "1º e 2º ", "1o e 2o Período")
  // Exige símbolo ordinal (º/ª/°) ou sufixo minúsculo [oa] (1..12) seguido de contexto de período para não capturar turmas como "35A"/"36A"
  /^\d+\s*[ºª°](?:\s*(?:e|,|\/|-)\s*\d+\s*[ºª°]?)*(?![a-zA-ZÀ-ÿ])\s*/i,
  /^(?:[1-9]|1[0-2])[oa](?:\s*(?:e|,|\/|-)\s*(?:[1-9]|1[0-2])[oa]?)*(?=\s+(?:per[íiÍI]odos?|peridos?|m[óoÓO]dulos?|semestres?|turnos?)(?![a-zA-ZÀ-ÿ])|\s+e\s+(?:[1-9]|1[0-2])[ºª°oa])(?![a-zA-ZÀ-ÿ])\s*/,
  // Horários no início (ex: "08:00", "8:00 - 10:00", "08h00", "08h", "19h") — exige hora 00..23 e "h" minúsculo se sem minutos, preservando turmas como "35H"/"36H"
  /^(?:[01]?\d|2[0-3])(?:[:]\d{2}|[hH]\d{2}|h)(?:\s*[-–—aà]\s*(?:[01]?\d|2[0-3])(?:[:]\d{2}|[hH]\d{2}|h))?(?![a-zA-ZÀ-ÿ0-9])\s*/,
  // Conectivo "e" isolado no início apenas se seguido imediatamente por ordinal ou turno
  /^e\s+(?=(?:\d+\s*[ºoªa°]|matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not)\.?|per[íi]odo|m[óo]dulo|semestre)(?![a-zA-ZÀ-ÿ]))/i,
  // Separadores soltos no início
  /^[\s–—:;.,/|-]+/,
];

/**
 * Remove indicadores de turno/período/horário e separadores apenas do início da string,
 * preservando eventuais códigos de turma logo após o período para extração separada.
 */
export function stripLeadingShiftAndPeriodTokens(raw: string): string {
  let text = (raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';

  let prev = '';
  while (prev !== text) {
    prev = text;
    for (const rx of LEADING_SHIFT_AND_PERIOD_PATTERNS) {
      text = text.replace(rx, '').trim();
    }
  }
  return text;
}

/**
 * Remove indicadores de período/turno (MATUTINO, VESPERTINO, NOTURNO, MANHÃ, TARDE, NOITE, DIURNO,
 * Mat., Vesp., Not., 1º Período, etc.) e prefixos de turma do tema da aula, preservando apenas o conteúdo real.
 */
export function cleanTemaField(rawTema: string): string {
  let tema = (rawTema || '').replace(/\s+/g, ' ').trim();
  if (!tema) return '';

  let prev = '';
  while (prev !== tema) {
    prev = tema;
    tema = stripLeadingShiftAndPeriodTokens(tema);
    tema = stripTurmaPrefixFromTema(tema);
  }

  // Remove tags de turno entre parênteses em qualquer posição (ex: "OSTEOLOGIA (MATUTINO)")
  tema = tema.replace(
    /\(\s*(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not|diur|manh)\.?)\s*\)/gi,
    ' '
  );

  // Remove palavras de turno/período isoladas ou após separador no meio/fim (ex: "AV1 - Matutino - PRÁTICA")
  tema = tema.replace(
    /(?:^|\s)(?:[-–—/|]\s*)?(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not)\.)(?=$|[\s–—:;.,/|)-])/gi,
    ' '
  );

  // Remove qualquer indicador de turno que tenha restado no final (ex: "OSTEOLOGIA - NOT")
  const trailingShiftRx =
    /(?:\s*[-–—:;.,/|]\s*|\s+)(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not)\.?)(?![a-zA-ZÀ-ÿ])\s*$/i;
  prev = '';
  while (prev !== tema) {
    prev = tema;
    tema = tema.replace(trailingShiftRx, '').trim();
  }

  // Normaliza separadores soltos nas pontas e espaços duplicados e garante remoção final de prefixo de turma
  tema = tema
    .replace(/\s*[-–—]\s*[-–—]\s*/g, ' - ')
    .replace(/^[\s–—:;.,/|-]+/, '')
    .replace(/[\s–—:;.,/|-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  tema = stripTurmaPrefixFromTema(tema);

  return tema;
}

/**
 * Remove informações extras do campo Professor após '/' ou contendo 'Turma', 'Disciplina', 'Curso', etc.
 */
export function cleanProfessorField(rawProfessor: string): string {
  let p = (rawProfessor || '').replace(/\s+/g, ' ').trim();
  if (!p) return '';

  p = p.replace(/^(?:professor(?:\(a\)|es)?|docente)\s*:\s*/i, '').trim();

  // Remove qualquer informação após uma barra ('/')
  const slashIdx = p.indexOf('/');
  if (slashIdx !== -1) {
    p = p.slice(0, slashIdx).trim();
  }

  // Corta antes de palavras-chave de outros campos (Turma, Disciplina, Curso, Unidade Curricular, etc.)
  const stopKeywordRegex =
    /(?:^|[\s|;,–—(-]+)(?:turmas?|disciplinas?|cursos?|unidades?\s*curriculares?|telefones?|e-?mails?|matr[íi]culas?|semestres?|m[óo]dulos?|per[íi]odos?|hor[áa]rios?|laborat[óo]rios?|datas?|n[º°o]\s*de\s*alunos?|observa[çc][õo]es?)(?=$|[\s:;|,.\-–—/()])/i;
  const stopMatch = stopKeywordRegex.exec(p);
  if (stopMatch) {
    p = p.slice(0, stopMatch.index).trim();
  }

  if (/^(?:turmas?|disciplinas?|cursos?|unidades?\s*curriculares?)(?=$|[\s:;|,.\-–—/()])/i.test(p)) {
    return '';
  }

  return p.replace(/[\s:;.,/|-]+$/, '').trim();
}

/**
 * Função de conveniência que retorna true se o tema estiver poluído com termos de período.
 */
export function isTemaPollutedWithPeriod(tema: string): boolean {
  return detectPeriodPollution(tema).polluted;
}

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
  const h = (horario || '').trim().toLowerCase();
  const t = (turno || '').trim().toLowerCase();
  const byExactHour = h
    ? timeSlots.find(
        (slot) => h.includes(slot.horario.toLowerCase()) || slot.rotulo.toLowerCase().includes(h)
      )
    : undefined;
  if (byExactHour) return byExactHour.id;
  if (h.includes('12')) return timeSlots.find((s) => s.horario.includes('12'))?.id || timeSlots[0]?.id || '';
  if (h.includes('18')) return timeSlots.find((s) => s.horario.includes('18'))?.id || timeSlots[0]?.id || '';
  if (h.includes('19') || h.includes('noite') || h.includes('noturn') || t.includes('noite') || t.includes('noturn')) {
    return timeSlots.find((s) => s.shift === 'noite' && !s.extra)?.id || timeSlots[0]?.id || '';
  }
  if (h.includes('14') || t.includes('tarde') || t.includes('vespertin')) {
    return timeSlots.find((s) => s.shift === 'tarde')?.id || timeSlots[0]?.id || '';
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

/**
 * Extrai aulas de cronogramas UNINOVE por Regex, suportando tabelas com ou sem coluna TURMA
 * (inclusive cabeçalho quebrado como "TURM / A" ou "TURM A"), preservando a turma linha a linha
 * sem sobrescrever com o campo geral em branco e limpando prefixos de turma colados ao tema.
 */
export function parseScheduleWithRegex(
  rawText: string,
  sectorLabs: Lab[],
  timeSlots: TimeSlot[]
): RegexParsedRow[] {
  let cleanText = rawText || '';

  const atencaoIndex = cleanText.toUpperCase().indexOf('ATENÇÃO!');
  const headerSearchText = atencaoIndex !== -1 ? cleanText.slice(0, atencaoIndex) : cleanText;

  let currentDisciplina = '';
  const ucMatch =
    headerSearchText.match(/unidade\s*curricular\s*:\s*([^\n\r]+)/i) ||
    headerSearchText.match(/disciplina\s*:\s*([^\n\r]+)/i);
  if (ucMatch) {
    let d = ucMatch[1].trim();
    d = d
      .split(/professores?:|professor:|telefones?:|telefone:|e-mail:|email:|matrícula:|matricula:|curso:|turma:|semestre:|===/i)[0]
      .trim();
    if (d.toLowerCase().includes('aula prática de saúde') || d.toLowerCase() === 'aula prática' || !d) {
      d = 'ANATOMIA GERAL';
    }
    currentDisciplina = d.toUpperCase();
  } else {
    currentDisciplina = 'ANATOMIA GERAL';
  }

  let currentProfessor = '';
  const profMatch =
    headerSearchText.match(/professor(?:\(a\)|es)?\s*:\s*([^\n\r]+)/i) ||
    headerSearchText.match(/professor(?:\(a\)|es)?[:\s]+([^\n\r]+)/i);
  if (profMatch) {
    currentProfessor = cleanProfessorField(profMatch[1]);
  }

  let currentCurso = '';
  const cursoMatch = headerSearchText.match(/\bcurso\s*:\s*([^\n\r]+)/i);
  if (cursoMatch) {
    let c = cursoMatch[1].trim();
    c = c
      .split(/professores?:|professor:|telefones?:|telefone:|e-mail:|email:|matrícula:|matricula:|turma:|semestre:|n[º°o]\s*de\s*alunos|===/i)[0]
      .trim();
    currentCurso = c;
  }

  // Cabeçalho geral "Turma:": exige dois-pontos para nunca capturar a coluna "TURMA" / "TURM A" da tabela
  let generalTurma = '';
  const turmaHeaderMatch = headerSearchText.match(/\bturma\s*:\s*([^\n\r]*)/i);
  if (turmaHeaderMatch) {
    let t = (turmaHeaderMatch[1] || '').trim();
    t = t
      .split(/professores?:|professor:|telefones?:|telefone:|e-mail:|email:|matrícula:|matricula:|curso:|semestre:|unidade\s*curricular:|disciplina:|n[º°o]\s*de\s*alunos|===/i)[0]
      .trim();
    generalTurma = normalizeTurmaToken(t);
  }

  if (atencaoIndex !== -1) {
    cleanText = cleanText.slice(0, atencaoIndex);
  }

  // Detecta cabeçalho da tabela UNINOVE mesmo quando TURMA vem quebrado como "TURM / A" ou "TURM A"
  const tableHeaderRegex =
    /\bdata\b[\s|,]*(?:\bsemana\b[\s|,]*)?\bper[íi]odo(?:[\s|,]*turm\s*\/?\s*a)?\b[\s|,]*\btema(?:\s+da\s+aula)?\b(?:[\s|,]*\blaborat[óo]rio\b)?/i;
  const tableHeaderMatch = tableHeaderRegex.exec(cleanText);
  const hasTurmaColumn = /\bturm\s*\/?\s*a\b/i.test(cleanText);

  let headerIndex = -1;
  if (tableHeaderMatch) {
    headerIndex = tableHeaderMatch.index + tableHeaderMatch[0].length;
  }

  const headerMarkers = ['datadata', 'data data', 'períodoperíodo', 'periodoperiodo', 'período período', 'data período'];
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

  const rows: RegexParsedRow[] = [];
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
    let blockText = cleanText.slice(startIndex, endIndex).trim();

    const isoDate = normalizeDateToISO(current.dateStr);
    if (!isoDate) continue;

    // Remove marcadores de página, normaliza quebras de linha e remove metadados institucionais embutidos no fim da página 1
    blockText = blockText
      .replace(/===\s*p[áa]gina\s*\d+\s*===/gi, ' ')
      .replace(/--\s*\d+\s+of\s+\d+\s*--/gi, ' ')
      .replace(/\s+/g, ' ')
      .replace(
        /(?:^|\s)(?:curso|semestre|turma|n[º°o]\s*de\s*alunos|unidade\s*curricular|disciplina|professores?|telefones?|e-?mail|matr[íi]cula)\s*:[\s\S]*$/i,
        ''
      )
      .trim();

    const lowerBlock = blockText.toLowerCase();
    const timeMatch = blockText.match(/\b(\d{1,2}:\d{2})\b/);
    const extractedHorario = timeMatch ? timeMatch[1] : '';

    let turno: 'manha' | 'tarde' | 'noite' = 'manha';
    if (
      /(?:^|[\s.,;()/-])(?:noite|noturn[oa]|not\.?)(?:$|[\s.,;()/-])/i.test(lowerBlock) ||
      /\b(?:18|19|20|21)[:h]\d{0,2}/.test(lowerBlock)
    ) {
      turno = 'noite';
    } else if (
      /(?:^|[\s.,;()/-])(?:tarde|vespertin[oa]|vesp\.?)(?:$|[\s.,;()/-])/i.test(lowerBlock) ||
      /\b(?:13|14|15|16|17)[:h]\d{0,2}/.test(lowerBlock)
    ) {
      turno = 'tarde';
    } else if (
      /(?:^|[\s.,;()/-])(?:manh[ãa]|matutin[oa]|mat\.?|diurn[oa])(?:$|[\s.,;()/-])/i.test(lowerBlock) ||
      /\b(?:0?7|0?8|0?9|10|11)[:h]\d{0,2}/.test(lowerBlock)
    ) {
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
      const labKeywords = ['anatomia', 'anotomia', 'morfofisiologia', 'habilidades', 'simulação', 'laboratório', 'lab'];
      for (const kw of labKeywords) {
        if (lowerBlock.includes(kw)) {
          const matchedLab = sectorLabs.find((l) =>
            kw === 'anotomia' ? l.nome.toLowerCase().includes('anatomia') : l.nome.toLowerCase().includes(kw)
          );
          const normalizedKw = kw === 'anotomia' ? 'Anatomia' : kw.charAt(0).toUpperCase() + kw.slice(1);
          foundLabName = matchedLab ? matchedLab.nome : normalizedKw;
          break;
        }
      }
    }
    if (!foundLabName) {
      foundLabName = sectorLabs[0]?.nome || 'Anatomia';
    }

    let workText = blockText;
    // 1. Remove a data do início
    workText = workText.replace(
      new RegExp(`^\\s*${current.dateStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'),
      ''
    );
    workText = workText.replace(/^[\s–—:;.,/|-]+/, '').trim();

    // 2. Remove dia da semana no início (SEMANA)
    workText = workText.replace(
      /^\s*(?:segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)(?:-feira)?(?![a-zA-ZÀ-ÿ])\s*/i,
      ''
    );
    workText = workText.replace(/^[\s–—:;.,/|-]+/, '').trim();

    // 3. Remove apenas UMA ocorrência do nome do laboratório no final (coluna LABORATÓRIO)
    const labEndPatterns = [
      new RegExp(`\\s+${foundLabName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'),
      /\s+(?:an[ao]tomia(?:\s*\d+)?|bioci[êe]ncias(?:\s*\d+)?|morfofisiologia|odontologia|ed\.?\s*f[íi]sica|habilidades|simula[çc][ãa]o|laborat[óo]rio(?:\s*\d+)?)\s*$/i,
      /\s+\b(?:an[ao]tomia|bioci[êe]ncias|morfofisiologia)\b\s*$/i,
    ];
    for (const pat of labEndPatterns) {
      if (pat.test(workText)) {
        workText = workText.replace(pat, '').replace(/[\s–—:;.,/|-]+$/, '').trim();
        break;
      }
    }

    // 4. Remove turno/período do início, deixando o token de TURMA imediatamente exposto antes do TEMA
    workText = stripLeadingShiftAndPeriodTokens(workText);

    // 5. Extrai a turma (token curto alfanumérico entre período e tema, ou colado ao início do tema)
    let rowTurma = '';
    const extracted = extractLeadingTurmaFromTema(workText);
    if (extracted.turma) {
      rowTurma = extracted.turma;
      workText = extracted.rest;
    } else if (hasTurmaColumn) {
      // Fallback para turmas puramente numéricas (ex.: "101") quando a coluna TURMA existe explicitamente
      const numericTurmaMatch = workText.match(/^(\d{2,4})(?:\s*[-–—:|/•·,]\s*|\s+)(?=\S)/);
      if (numericTurmaMatch && numericTurmaMatch[1]) {
        rowTurma = numericTurmaMatch[1].trim();
        workText = workText.slice(numericTurmaMatch[0].length).trim();
      }
    }

    // 6. Limpa o tema restante (removendo períodos residuais ou segundos prefixos de turma)
    let tema = cleanTemaField(workText);

    if (foundLabName) {
      const trailingLabAfterClean = new RegExp(
        `\\s+${foundLabName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`,
        'i'
      );
      if (trailingLabAfterClean.test(tema) && tema.toLowerCase() !== foundLabName.toLowerCase()) {
        // Só remove se step 3 não tiver removido (ex.: caso haja separador extra antes do lab)
        // Mantém caso o tema já tenha tido o lab removido em step 3
      }
    }

    if (!tema || tema.length < 2) {
      tema = `Aula Prática - ${current.dateStr}`;
    }

    const timeSlotId = matchTimeSlot(turno, extractedHorario || turno, timeSlots);
    const labId = matchLab(foundLabName, sectorLabs);

    rows.push({
      localId: `regex-block-${Date.now()}-${i}`,
      data: isoDate,
      time_slot_id: timeSlotId,
      lab_id: labId,
      disciplina: currentDisciplina || 'Aula Prática de Saúde',
      curso: currentCurso || '',
      turma: rowTurma || generalTurma || '',
      professor: currentProfessor || '',
      tema,
      materiaisText: '',
      observacoes: 'Extraído por Leitura Rápida (UNINOVE)',
    });
  }

  return rows;
}

