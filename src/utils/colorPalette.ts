import type { BookingStatus, ShiftId } from '../types';

export interface LabFixedColor {
  id: 'anatomia' | 'biociencias' | 'odonto' | 'edfisica';
  name: string;
  borderLeft: string; // Tailwind border-l class
  dot: string;        // Tailwind bg dot class
  headerBg: string;   // Tailwind header background class
  headerText: string; // Tailwind header text class
  badgeBg: string;    // Tailwind badge background
  badgeText: string;   // Tailwind badge text
  border: string;     // Tailwind border class
  softBg: string;     // Tailwind soft background
  hex: string;        // Hex color for high-priority inline border
}

/**
 * Paleta Fixa do Sistema por Setor / Laboratório:
 * - Anatomia: Laranja (border-l-orange-500, ponto bg-orange-500)
 * - Biociências: Azul Petróleo / Teal (border-l-teal-500, ponto bg-teal-500)
 * - Odontologia: Fúcsia / Rosa Escuro (border-l-fuchsia-600, ponto bg-fuchsia-600)
 * - Educação Física: Verde Musgo / Lime (border-l-lime-600, ponto bg-lime-600)
 */
export const LAB_COLORS: Record<'anatomia' | 'biociencias' | 'odonto' | 'edfisica', LabFixedColor> = {
  anatomia: {
    id: 'anatomia',
    name: 'Anatomia',
    borderLeft: 'border-l-orange-500',
    dot: 'bg-orange-500',
    headerBg: 'bg-orange-100/90',
    headerText: 'text-orange-950',
    badgeBg: 'bg-orange-200',
    badgeText: 'text-orange-950',
    border: 'border-orange-300',
    softBg: 'bg-orange-50',
    hex: '#f97316',
  },
  biociencias: {
    id: 'biociencias',
    name: 'Biociências',
    borderLeft: 'border-l-teal-500',
    dot: 'bg-teal-500',
    headerBg: 'bg-teal-100/90',
    headerText: 'text-teal-950',
    badgeBg: 'bg-teal-200',
    badgeText: 'text-teal-950',
    border: 'border-teal-300',
    softBg: 'bg-teal-50',
    hex: '#14b8a6',
  },
  odonto: {
    id: 'odonto',
    name: 'Odontologia',
    borderLeft: 'border-l-fuchsia-600',
    dot: 'bg-fuchsia-600',
    headerBg: 'bg-fuchsia-100/90',
    headerText: 'text-fuchsia-950',
    badgeBg: 'bg-fuchsia-200',
    badgeText: 'text-fuchsia-950',
    border: 'border-fuchsia-300',
    softBg: 'bg-fuchsia-50',
    hex: '#c026d3',
  },
  edfisica: {
    id: 'edfisica',
    name: 'Educação Física',
    borderLeft: 'border-l-lime-600',
    dot: 'bg-lime-600',
    headerBg: 'bg-lime-100/90',
    headerText: 'text-lime-950',
    badgeBg: 'bg-lime-200',
    badgeText: 'text-lime-950',
    border: 'border-lime-300',
    softBg: 'bg-lime-50',
    hex: '#65a30d',
  },
};

/**
 * Obtém a configuração de cor fixa do laboratório pelo sector_id ou nome do laboratório.
 */
export function getLabFixedColor(
  sectorIdOrName?: string | null,
  labName?: string | null,
  categoryId?: string | null
): LabFixedColor {
  const norm = (str?: string | null) =>
    (str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

  const sec = norm(sectorIdOrName);
  const lab = norm(labName);
  const cat = norm(categoryId);

  // 1. Anatomia (Laranja: border-l-orange-500, ponto bg-orange-500)
  if (
    sec === 'anatomia' ||
    sec === 'orange' ||
    sec.includes('anat') ||
    cat.includes('anatomia') ||
    cat.includes('anat') ||
    cat.includes('cat-anatomia') ||
    lab.includes('anat') ||
    lab.includes('morfofisiologia') ||
    lab.includes('cadaver') ||
    lab.includes('peca')
  ) {
    return LAB_COLORS.anatomia;
  }

  // 2. Biociências (Azul Petróleo / Teal: border-l-teal-500, ponto bg-teal-500)
  if (
    sec === 'biociencias' ||
    sec === 'teal' ||
    sec === 'cyan' ||
    sec.includes('bioc') ||
    cat.includes('biociencias') ||
    cat.includes('bioc') ||
    lab.includes('bioc') ||
    lab.includes('micro') ||
    lab.includes('quim') ||
    lab.includes('parasit')
  ) {
    return LAB_COLORS.biociencias;
  }

  // 3. Odontologia (Fúcsia / Rosa Escuro: border-l-fuchsia-600, ponto bg-fuchsia-600)
  if (
    sec === 'odonto' ||
    sec === 'fuchsia' ||
    sec === 'pink' ||
    sec === 'purple' ||
    sec.includes('odont') ||
    cat.includes('odonto') ||
    cat.includes('odont') ||
    lab.includes('odont') ||
    lab.includes('dent') ||
    lab.includes('protese') ||
    lab.includes('clinica')
  ) {
    return LAB_COLORS.odonto;
  }

  // 4. Educação Física (Verde Musgo / Lime: border-l-lime-600, ponto bg-lime-600)
  if (
    sec === 'edfisica' ||
    sec === 'lime' ||
    sec === 'green' ||
    sec.includes('edfis') ||
    sec.includes('educ') ||
    cat.includes('edfisica') ||
    cat.includes('ed.fis') ||
    lab.includes('ed. fis') ||
    lab.includes('ed fis') ||
    lab.includes('fisic') ||
    lab.includes('ginas') ||
    lab.includes('quadra') ||
    lab.includes('muscula') ||
    lab.includes('nata')
  ) {
    return LAB_COLORS.edfisica;
  }

  // Padrão do sistema: Anatomia
  return LAB_COLORS.anatomia;
}

export function getLabBorderLeftClass(colorOrSectorId?: string | null): string {
  const norm = (colorOrSectorId || '').toLowerCase().trim();
  switch (norm) {
    case 'orange':
    case 'anatomia':
      return 'border-l-orange-500';
    case 'teal':
    case 'biociencias':
      return 'border-l-teal-500';
    case 'fuchsia':
    case 'odonto':
    case 'odontologia':
      return 'border-l-fuchsia-600';
    case 'lime':
    case 'edfisica':
    case 'educacaofisica':
      return 'border-l-lime-600';
    case 'cyan':
    case 'blue':
      return 'border-l-teal-500';
    case 'violet':
    case 'purple':
      return 'border-l-fuchsia-600';
    default:
      return 'border-l-orange-500';
  }
}

export interface ColorTheme {
  id: string;
  label: string;
  dot: string;
  headerBg: string;
  headerText: string;
  badgeBg: string;
  badgeText: string;
  border: string;
  softBg: string;
}

export const LAB_COLOR_PALETTE: ColorTheme[] = [
  {
    id: 'orange',
    label: 'Laranja (Anatomia)',
    dot: 'bg-orange-500',
    headerBg: 'bg-orange-100/90',
    headerText: 'text-orange-950',
    badgeBg: 'bg-orange-200',
    badgeText: 'text-orange-950',
    border: 'border-orange-300',
    softBg: 'bg-orange-50',
  },
  {
    id: 'teal',
    label: 'Azul Petróleo / Teal (Biociências)',
    dot: 'bg-teal-500',
    headerBg: 'bg-teal-100/90',
    headerText: 'text-teal-950',
    badgeBg: 'bg-teal-200',
    badgeText: 'text-teal-950',
    border: 'border-teal-300',
    softBg: 'bg-teal-50',
  },
  {
    id: 'fuchsia',
    label: 'Fúcsia / Rosa Escuro (Odontologia)',
    dot: 'bg-fuchsia-600',
    headerBg: 'bg-fuchsia-100/90',
    headerText: 'text-fuchsia-950',
    badgeBg: 'bg-fuchsia-200',
    badgeText: 'text-fuchsia-950',
    border: 'border-fuchsia-300',
    softBg: 'bg-fuchsia-50',
  },
  {
    id: 'lime',
    label: 'Verde Musgo / Lime (Educação Física)',
    dot: 'bg-lime-600',
    headerBg: 'bg-lime-100/90',
    headerText: 'text-lime-950',
    badgeBg: 'bg-lime-200',
    badgeText: 'text-lime-950',
    border: 'border-lime-300',
    softBg: 'bg-lime-50',
  },
];

export const SECTOR_DEFAULT_COLOR_MAP: Record<string, string> = {
  anatomia: 'orange',
  biociencias: 'teal',
  odonto: 'fuchsia',
  edfisica: 'lime',
};

export const CATEGORY_DEFAULT_COLOR_MAP: Record<string, string> = {
  'cat-anatomia': 'orange',
  'cat-biociencias-subsolo': 'teal',
  'cat-biociencias-3andar': 'teal',
  'cat-odonto-subsolo': 'fuchsia',
  'cat-odonto-4andar': 'fuchsia',
  'cat-edfisica-11andar': 'lime',
};

export function getColorTheme(
  colorId: string | undefined | null,
  categoryIdOrSectorId?: string,
  sectorId?: string
): ColorTheme {
  const fixed = getLabFixedColor(sectorId || categoryIdOrSectorId, undefined, categoryIdOrSectorId);
  return {
    id: fixed.id,
    label: fixed.name,
    dot: fixed.dot,
    headerBg: fixed.headerBg,
    headerText: fixed.headerText,
    badgeBg: fixed.badgeBg,
    badgeText: fixed.badgeText,
    border: fixed.border,
    softBg: fixed.softBg,
  };
}

export interface StatusStyle {
  id: BookingStatus;
  label: string;
  shortLabel: string;
  dotClass: string;
  ringClass: string;
  cardClass: string;
  textClass: string;
}

/**
 * Status do Agendamento com cores fortes:
 * - Agendada: Fundo bg-blue-100, Borda border-blue-300, Texto text-blue-950
 * - Confirmada: Fundo bg-emerald-100, Borda border-emerald-300, Texto text-emerald-950
 * - Cancelada: Fundo bg-rose-100, Borda border-rose-300, Texto text-rose-950 (com line-through)
 * - Atenção: Fundo bg-amber-100, Borda border-amber-300, Texto text-amber-950
 */
export const BOOKING_STATUS_OPTIONS: StatusStyle[] = [
  {
    id: 'agendada',
    label: 'Agendada',
    shortLabel: 'Agendada',
    dotClass: 'bg-blue-600',
    ringClass: 'ring-blue-600',
    cardClass: 'bg-blue-200 border-blue-400',
    textClass: 'text-blue-950',
  },
  {
    id: 'confirmada',
    label: 'Confirmada',
    shortLabel: 'Confirmada',
    dotClass: 'bg-emerald-600',
    ringClass: 'ring-emerald-600',
    cardClass: 'bg-emerald-200 border-emerald-400',
    textClass: 'text-emerald-950',
  },
  {
    id: 'em_verificacao',
    label: 'Atenção / Em verificação',
    shortLabel: 'Atenção',
    dotClass: 'bg-amber-500',
    ringClass: 'ring-amber-600',
    cardClass: 'bg-amber-200 border-amber-400',
    textClass: 'text-amber-950',
  },
  {
    id: 'cancelada',
    label: 'Cancelada',
    shortLabel: 'Cancelada',
    dotClass: 'bg-rose-600',
    ringClass: 'ring-rose-600',
    cardClass: 'bg-rose-200 border-rose-400',
    textClass: 'text-rose-950',
  },
];

export function getStatusStyle(status: BookingStatus): StatusStyle {
  return BOOKING_STATUS_OPTIONS.find((s) => s.id === status) || BOOKING_STATUS_OPTIONS[0];
}

export const SHIFT_LABELS: Record<ShiftId, { label: string; headerClass: string }> = {
  manha: { label: 'Manhã', headerClass: 'bg-amber-600 text-white' },
  tarde: { label: 'Tarde', headerClass: 'bg-orange-600 text-white' },
  noite: { label: 'Noite', headerClass: 'bg-indigo-600 text-white' },
};
