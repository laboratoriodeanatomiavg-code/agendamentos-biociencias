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

  // 1. Verificação de Turnos e Períodos: Manhã, Tarde, Noite, Período, Módulo, Semestre
  // Utiliza delimitadores seguros (início/fim ou pontuações/espaços) para evitar falsos positivos
  const shiftPatterns: Array<{ regex: RegExp; label: string }> = [
    { regex: /(?:^|[\s.,;()/-])manha(?:$|[\s.,;()/-])/i, label: 'Manhã' },
    { regex: /(?:^|[\s.,;()/-])tarde(?:$|[\s.,;()/-])/i, label: 'Tarde' },
    { regex: /(?:^|[\s.,;()/-])noite(?:$|[\s.,;()/-])/i, label: 'Noite' },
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
 * Função de conveniência que retorna true se o tema estiver poluído com termos de período.
 */
export function isTemaPollutedWithPeriod(tema: string): boolean {
  return detectPeriodPollution(tema).polluted;
}
