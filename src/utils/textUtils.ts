const SMALL_WORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'por', 'para', 'com', 'sem', 'sob', 'sobre', 'a', 'o', 'as', 'os',
  'e', 'ou', 'um', 'uma', 'uns', 'umas', 'à', 'às', 'ao', 'aos'
]);

export function toTitleCase(str: string | null | undefined): string {
  if (!str) return '';
  const trimmed = String(str).trim();
  if (!trimmed) return '';

  if (trimmed.toLowerCase().startsWith('id:')) {
    const rest = trimmed.slice(3).trim();
    return `ID: ${rest.toLowerCase()}`;
  }
  if (trimmed.toLowerCase().startsWith('categoria:')) {
    const rest = trimmed.slice(10).trim();
    return `Categoria: ${toTitleCase(rest)}`;
  }

  const words = trimmed.split(/\s+/);
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && SMALL_WORDS.has(lower)) {
        return lower;
      }

      // Preserva numerais romanos (ex: I, II, III, IV, V, VI, VII, VIII, IX, X, XI, XII)
      if (/^(?:i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/i.test(word)) {
        return word.toUpperCase();
      }

      // Preserva siglas ou acrônimos curtos (ex: USP, RNA, PCR, BMF, BMF4, UTI)
      if (
        (word.length <= 3 && word === word.toUpperCase() && /^[A-Z]+$/.test(word)) ||
        (word.length <= 5 && /^[A-Z]{2,}\d+$/i.test(word))
      ) {
        return word.toUpperCase();
      }

      // Palavras compostas com hífen (ex: músculo-esquelético -> Músculo-Esquelético)
      if (word.includes('-') && word.length > 1) {
        return word
          .split('-')
          .map((part, pIdx) => {
            const pLower = part.toLowerCase();
            if ((index > 0 || pIdx > 0) && SMALL_WORDS.has(pLower)) {
              return pLower;
            }
            if (/^(?:i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/i.test(part)) {
              return part.toUpperCase();
            }
            if (
              (part.length <= 3 && part === part.toUpperCase() && /^[A-Z]+$/.test(part)) ||
              (part.length <= 5 && /^[A-Z]{2,}\d+$/i.test(part))
            ) {
              return part.toUpperCase();
            }
            return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
          })
          .join('-');
      }

      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

export function toUppercaseTitle(str: string | null | undefined): string {
  if (!str) return '';
  return String(str).trim().toUpperCase();
}

export function normalizeSearchText(str: string | null | undefined): string {
  if (!str) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

