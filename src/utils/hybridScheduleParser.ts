/**
 * Utilitários para detecção e limpeza de termos de turno e período no tema da aula,
 * permitindo a Leitura Híbrida Inteligente para economia da cota do Gemini (IA).
 */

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

/**
 * Normaliza texto removendo acentuações para facilitar matching uniforme de strings em português.
 */
export function removeAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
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
  // Utiliza delimitadores seguros (início/fim ou pontuações/espaços) para evitar falsos positivos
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
  const ordinalPeriodRegex = /(?:^|[\s.,;()/-])(\d+\s*[ºoªa°]\s*(?:e\s*\d+\s*[ºoªa°])?(?:\s*(?:periodo|modulo|turno))?)(?:$|[\s.,;()/-])/i;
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

/**
 * Remove prefixos de turma do início do campo Tema (ex.: "35g ", "36B ", "36A ", "37C ", "2A1 ", "Turma 36B - ").
 * Exige que haja conteúdo restante após o prefixo para não apagar temas curtos válidos.
 */
export function stripTurmaPrefixFromTema(rawTema: string): string {
  let tema = (rawTema || '').replace(/\s+/g, ' ').trim();
  if (!tema) return '';

  const turmaPrefixPatterns: RegExp[] = [
    // Prefixo explícito "Turma <código>" no início (ex.: "Turma 36B - Anatomia", "Turma 2A1: Osteologia")
    /^turma\s*[:\-–—]?\s*[a-zA-Z0-9ºª°]{1,10}(?:\s*[-–—:|/•·]\s*|\s+)(?=\S)/i,
    // Prefixo de turma entre parênteses no início (ex.: "(36B) Anatomia", "(35g) - Anatomia")
    /^\(\s*(?:\d{2,3}[a-zA-Z]{1,4}\d{0,2}|\d[a-zA-Z]\d+[a-zA-Z0-9]*|\d[a-zA-Z]{2,4}\d{0,2}|[1-9][a-ce-gi-zA-CE-GI-Z])\s*\)\s*[-–—:|/•·]?\s*(?=\S)/,
    // Código de turma direto no início seguido de espaço ou separador (ex.: "35g ", "36B ", "36A ", "37C ", "2A1 ", "3FM ")
    // Evita falsos positivos com 1 dígito + D/H (ex.: "3D ", "2h ") e ordinais ("1º ")
    /^(?:\d{2,3}[a-zA-Z]{1,4}\d{0,2}|\d[a-zA-Z]\d+[a-zA-Z0-9]*|\d[a-zA-Z]{2,4}\d{0,2}|[1-9][a-ce-gi-zA-CE-GI-Z])(?:\s*[-–—:|/•·]\s*|\s+)(?=\S)/,
  ];

  let prev = '';
  while (prev !== tema) {
    prev = tema;
    for (const rx of turmaPrefixPatterns) {
      tema = tema.replace(rx, '').trim();
    }
    tema = tema.replace(/^[\s–—:;.,/|-]+(?=\S)/, '').trim();
  }

  return tema;
}

/**
 * Remove indicadores de período/turno (MATUTINO, VESPERTINO, NOTURNO, MANHÃ, TARDE, NOITE, DIURNO,
 * Mat., Vesp., Not., 1º Período, etc.) e prefixos de turma do tema da aula, preservando apenas o conteúdo real.
 */
export function cleanTemaField(rawTema: string): string {
  let tema = (rawTema || '').replace(/\s+/g, ' ').trim();
  if (!tema) return '';

  const leadingPatterns: RegExp[] = [
    // Parênteses no início contendo apenas período/turno (ex: "(Matutino)", "(1º Período)", "(Not.)")
    /^\(\s*(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not|diur|manh)\.?|(?:\d+\s*[ºoªa°]?\s*(?:e\s*\d+\s*[ºoªa°]?\s*)?)?(?:per[íi]odos?|peridos?|m[óo]dulos?|semestres?|turnos?))\s*\)\s*/i,
    // Palavras de turno/período no início (seguidas por não-letra)
    /^(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite)(?![a-zA-ZÀ-ÿ])\s*/i,
    // Abreviações de turno no início (Mat., Vesp., Not., Diur., Manh.)
    /^(?:mat|vesp|not|diur|manh)\.?(?![a-zA-ZÀ-ÿ])\s*/i,
    // Palavras estruturais de período no início (Período, Módulo, Semestre, Turno, Horário)
    /^(?:per[íi]odos?|peridos?|per\.|m[óo]dulos?|semestres?|turnos?|hor[áa]rios?)(?![a-zA-ZÀ-ÿ])\s*/i,
    // Ordinais de período no início (ex: "1º", "1º e 2º", "1o e 2o", "1º/2º")
    /^\d+\s*[ºoªa°](?:\s*(?:e|,|\/|-)\s*\d+\s*[ºoªa°]?)*(?![a-zA-ZÀ-ÿ])\s*/i,
    // Horários no início (ex: "08:00", "8:00 - 10:00", "08h00", "19h")
    /^\d{1,2}(?:[:h]\d{2}|h)(?:\s*[-–—aà]\s*\d{1,2}(?:[:h]\d{2}|h))?(?![a-zA-ZÀ-ÿ0-9])\s*/i,
    // Conectivo "e" isolado no início apenas se seguido imediatamente por ordinal ou turno
    /^e\s+(?=(?:\d+\s*[ºoªa°]|matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not)\.?|per[íi]odo|m[óo]dulo|semestre)(?![a-zA-ZÀ-ÿ]))/i,
    // Separadores soltos no início
    /^[\s–—:;.,/|-]+/,
  ];

  let prev = '';
  while (prev !== tema) {
    prev = tema;
    for (const rx of leadingPatterns) {
      tema = tema.replace(rx, '').trim();
    }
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
