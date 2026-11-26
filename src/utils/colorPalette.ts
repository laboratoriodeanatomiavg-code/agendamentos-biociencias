import type { BookingStatus, ShiftId } from '../types';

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
    id: 'purple',
    label: 'Roxo / Anatomia',
    dot: 'bg-purple-600',
    headerBg: 'bg-purple-50',
    headerText: 'text-purple-950',
    badgeBg: 'bg-purple-100',
    badgeText: 'text-purple-900',
    border: 'border-purple-300',
    softBg: 'bg-purple-50/50',
  },
  {
    id: 'slate',
    label: 'Grafite / Biociências',
    dot: 'bg-slate-700',
    headerBg: 'bg-slate-100',
    headerText: 'text-slate-900',
    badgeBg: 'bg-slate-200',
    badgeText: 'text-slate-800',
    border: 'border-slate-300',
    softBg: 'bg-slate-50',
  },
  {
    id: 'fuchsia',
    label: 'Fúcsia / Odonto',
    dot: 'bg-fuchsia-600',
    headerBg: 'bg-fuchsia-50',
    headerText: 'text-fuchsia-950',
    badgeBg: 'bg-fuchsia-100',
    badgeText: 'text-fuchsia-900',
    border: 'border-fuchsia-300',
    softBg: 'bg-fuchsia-50/50',
  },
  {
    id: 'stone',
    label: 'Pedra / Ed. Física',
    dot: 'bg-stone-600',
    headerBg: 'bg-stone-100',
    headerText: 'text-stone-900',
    badgeBg: 'bg-stone-200',
    badgeText: 'text-stone-800',
    border: 'border-stone-300',
    softBg: 'bg-stone-50',
  },
  {
    id: 'zinc',
    label: 'Zinco Metálico',
    dot: 'bg-zinc-600',
    headerBg: 'bg-zinc-100',
    headerText: 'text-zinc-900',
    badgeBg: 'bg-zinc-200',
    badgeText: 'text-zinc-800',
    border: 'border-zinc-300',
    softBg: 'bg-zinc-50',
  },
  {
    id: 'violet',
    label: 'Violeta / Ametista',
    dot: 'bg-violet-600',
    headerBg: 'bg-violet-50',
    headerText: 'text-violet-950',
    badgeBg: 'bg-violet-100',
    badgeText: 'text-violet-900',
    border: 'border-violet-300',
    softBg: 'bg-violet-50/50',
  },
  {
    id: 'indigo',
    label: 'Índigo Noturno',
    dot: 'bg-indigo-700',
    headerBg: 'bg-indigo-50',
    headerText: 'text-indigo-950',
    badgeBg: 'bg-indigo-100',
    badgeText: 'text-indigo-900',
    border: 'border-indigo-300',
    softBg: 'bg-indigo-50/50',
  },
  {
    id: 'neutral',
    label: 'Neutro Clínico',
    dot: 'bg-neutral-600',
    headerBg: 'bg-neutral-100',
    headerText: 'text-neutral-900',
    badgeBg: 'bg-neutral-200',
    badgeText: 'text-neutral-800',
    border: 'border-neutral-300',
    softBg: 'bg-neutral-50',
  },
];

/**
 * Mapeamento seguro para desvincular as cores dos laboratórios das cores dos 4 status:
 * - Confirmada = Verde (emerald)
 * - Agendada = Azul (blue)
 * - Em verificação / Atenção = Âmbar (amber/orange/yellow)
 * - Cancelada = Vermelho / Rosa (rose/red)
 */
const STATUS_CONFLICT_COLOR_MAP: Record<string, string> = {
  amber: 'purple',
  orange: 'purple',
  yellow: 'purple',
  blue: 'slate',
  emerald: 'stone',
  green: 'stone',
  rose: 'fuchsia',
  red: 'fuchsia',
  teal: 'zinc',
};

const SECTOR_DEFAULT_COLOR_MAP: Record<string, string> = {
  anatomia: 'purple',
  biociencias: 'slate',
  odonto: 'fuchsia',
  edfisica: 'stone',
};

const CATEGORY_DEFAULT_COLOR_MAP: Record<string, string> = {
  'cat-anatomia': 'purple',
  'cat-biociencias-subsolo': 'zinc',
  'cat-biociencias-3andar': 'slate',
  'cat-odonto-subsolo': 'fuchsia',
  'cat-odonto-4andar': 'violet',
  'cat-edfisica-11andar': 'stone',
};

export function getColorTheme(
  colorId: string | undefined | null,
  categoryIdOrSectorId?: string,
  sectorId?: string
): ColorTheme {
  const clean = (colorId || '').toLowerCase().trim();

  // 1. Prioriza mapeamento por categoria se for conflitante ou não definida
  if (categoryIdOrSectorId && CATEGORY_DEFAULT_COLOR_MAP[categoryIdOrSectorId]) {
    const defaultCatColor = CATEGORY_DEFAULT_COLOR_MAP[categoryIdOrSectorId];
    if (!clean || STATUS_CONFLICT_COLOR_MAP[clean]) {
      return LAB_COLOR_PALETTE.find((c) => c.id === defaultCatColor) || LAB_COLOR_PALETTE[0];
    }
  }

  // 2. Prioriza mapeamento por setor se for conflitante ou não definida
  const sec = sectorId || categoryIdOrSectorId;
  if (sec && SECTOR_DEFAULT_COLOR_MAP[sec]) {
    const defaultSecColor = SECTOR_DEFAULT_COLOR_MAP[sec];
    if (!clean || STATUS_CONFLICT_COLOR_MAP[clean]) {
      return LAB_COLOR_PALETTE.find((c) => c.id === defaultSecColor) || LAB_COLOR_PALETTE[0];
    }
  }

  // 3. Se a cor fornecida conflita com status (verde, azul, amarelo, rosa), remapeia
  const safeColorId = STATUS_CONFLICT_COLOR_MAP[clean] || clean;

  const found = LAB_COLOR_PALETTE.find((c) => c.id === safeColorId);
  return found || LAB_COLOR_PALETTE[1]; // fallback padrão para 'slate'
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

export const BOOKING_STATUS_OPTIONS: StatusStyle[] = [
  {
    id: 'confirmada',
    label: 'Confirmada',
    shortLabel: 'Confirmada',
    dotClass: 'bg-emerald-500',
    ringClass: 'ring-emerald-500',
    cardClass: 'bg-emerald-50/70 border-emerald-200',
    textClass: 'text-emerald-800',
  },
  {
    id: 'agendada',
    label: 'Agendada',
    shortLabel: 'Agendada',
    dotClass: 'bg-blue-600',
    ringClass: 'ring-blue-600',
    cardClass: 'bg-blue-50/70 border-blue-200',
    textClass: 'text-blue-800',
  },
  {
    id: 'em_verificacao',
    label: 'Atenção / Em verificação',
    shortLabel: 'Atenção',
    dotClass: 'bg-amber-400',
    ringClass: 'ring-amber-500',
    cardClass: 'bg-amber-50/80 border-amber-300',
    textClass: 'text-amber-900',
  },
  {
    id: 'cancelada',
    label: 'Cancelada',
    shortLabel: 'Cancelada',
    dotClass: 'bg-rose-500',
    ringClass: 'ring-rose-500',
    cardClass: 'bg-rose-50/60 border-rose-200 opacity-75',
    textClass: 'text-rose-800',
  },
];

export function getStatusStyle(status: BookingStatus): StatusStyle {
  return BOOKING_STATUS_OPTIONS.find((s) => s.id === status) || BOOKING_STATUS_OPTIONS[1];
}

export const SHIFT_LABELS: Record<ShiftId, { label: string; headerClass: string }> = {
  manha: { label: 'Manhã', headerClass: 'bg-amber-600 text-white' },
  tarde: { label: 'Tarde', headerClass: 'bg-orange-600 text-white' },
  noite: { label: 'Noite', headerClass: 'bg-indigo-600 text-white' },
};
