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
      // Preserva siglas ou acrônimos curtos se forem maiúsculas (ex: USP, RNA, PCR) ou formata com maiúscula inicial
      if (word.length <= 3 && word === word.toUpperCase() && /^[A-Z]+$/.test(word)) {
        return word;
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

