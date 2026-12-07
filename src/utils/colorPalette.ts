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
    id: 'orange',
    label: 'Laranja / Ed. Física',
    dot: 'bg-orange-500',
    headerBg: 'bg-orange-100/85',
    headerText: 'text-orange-950',
    badgeBg: 'bg-orange-200',
    badgeText: 'text-orange-950',
    border: 'border-orange-300',
    softBg: 'bg-orange-50',
  },
  {
    id: 'cyan',
    label: 'Ciano / Biociências Subsolo',
    dot: 'bg-cyan-600',
    headerBg: 'bg-cyan-100/85',
    headerText: 'text-cyan-950',
    badgeBg: 'bg-cyan-200',
    badgeText: 'text-cyan-950',
    border: 'border-cyan-300',
    softBg: 'bg-cyan-50',
  },
  {
    id: 'blue',
    label: 'Azul / Biociências 3º Andar',
    dot: 'bg-blue-600',
    headerBg: 'bg-blue-100/85',
    headerText: 'text-blue-950',
    badgeBg: 'bg-blue-200',
    badgeText: 'text-blue-950',
    border: 'border-blue-300',
    softBg: 'bg-blue-50',
  },
  {
    id: 'fuchsia',
    label: 'Fúcsia / Odonto Subsolo',
    dot: 'bg-fuchsia-600',
    headerBg: 'bg-fuchsia-100/85',
    headerText: 'text-fuchsia-950',
    badgeBg: 'bg-fuchsia-200',
    badgeText: 'text-fuchsia-950',
    border: 'border-fuchsia-300',
    softBg: 'bg-fuchsia-50',
  },
  {
    id: 'violet',
    label: 'Violeta / Odonto 4º Andar',
    dot: 'bg-violet-600',
    headerBg: 'bg-violet-100/85',
    headerText: 'text-violet-950',
    badgeBg: 'bg-violet-200',
    badgeText: 'text-violet-950',
    border: 'border-violet-300',
    softBg: 'bg-violet-50',
  },
  {
    id: 'purple',
    label: 'Roxo / Anatomia Humana',
    dot: 'bg-purple-600',
    headerBg: 'bg-purple-100/85',
    headerText: 'text-purple-950',
    badgeBg: 'bg-purple-200',
    badgeText: 'text-purple-950',
    border: 'border-purple-300',
    softBg: 'bg-purple-50',
  },
  {
    id: 'indigo',
    label: 'Índigo Noturno',
    dot: 'bg-indigo-600',
    headerBg: 'bg-indigo-100/85',
    headerText: 'text-indigo-950',
    badgeBg: 'bg-indigo-200',
    badgeText: 'text-indigo-950',
    border: 'border-indigo-300',
    softBg: 'bg-indigo-50',
  },
  {
    id: 'slate',
    label: 'Grafite / Chumbo',
    dot: 'bg-slate-700',
    headerBg: 'bg-slate-200/85',
    headerText: 'text-slate-950',
    badgeBg: 'bg-slate-300',
    badgeText: 'text-slate-900',
    border: 'border-slate-300',
    softBg: 'bg-slate-100',
  },
  {
    id: 'stone',
    label: 'Pedra / Titânio',
    dot: 'bg-stone-600',
    headerBg: 'bg-stone-200/85',
    headerText: 'text-stone-950',
    badgeBg: 'bg-stone-300',
    badgeText: 'text-stone-900',
    border: 'border-stone-300',
    softBg: 'bg-stone-100',
  },
  {
    id: 'zinc',
    label: 'Cinza Prateada',
    dot: 'bg-zinc-600',
    headerBg: 'bg-zinc-200/85',
    headerText: 'text-zinc-950',
    badgeBg: 'bg-zinc-300',
    badgeText: 'text-zinc-900',
    border: 'border-zinc-300',
    softBg: 'bg-zinc-100',
  },
  {
    id: 'rose',
    label: 'Rosé / Coral Suave',
    dot: 'bg-rose-500',
    headerBg: 'bg-rose-100/85',
    headerText: 'text-rose-950',
    badgeBg: 'bg-rose-200',
    badgeText: 'text-rose-950',
    border: 'border-rose-300',
    softBg: 'bg-rose-50',
  },
];

export function getLabBorderLeftClass(colorId: string): string {
  switch (colorId) {
    case 'orange': return 'border-l-orange-500';
    case 'cyan': return 'border-l-cyan-600';
    case 'blue': return 'border-l-blue-600';
    case 'fuchsia': return 'border-l-fuchsia-600';
    case 'violet': return 'border-l-violet-600';
    case 'purple': return 'border-l-purple-600';
    case 'indigo': return 'border-l-indigo-600';
    case 'slate': return 'border-l-slate-700';
    case 'stone': return 'border-l-stone-600';
    case 'zinc': return 'border-l-zinc-600';
    case 'rose': return 'border-l-rose-500';
    // Conversões de legado verde:
    case 'emerald':
    case 'green':
      return 'border-l-orange-500';
    case 'teal':
    case 'mint':
      return 'border-l-cyan-600';
    default:
      return 'border-l-slate-500';
  }
}

/**
 * Mapeamento seguro: a cor VERDE é estritamente reservada aos cards de agendamento confirmados.
 * Qualquer cor verde associada a laboratório/setor/categoria é automaticamente convertida.
 */
const GREEN_CONFLICT_CONVERSION: Record<string, string> = {
  emerald: 'orange',
  green: 'orange',
  teal: 'cyan',
  mint: 'cyan',
  lime: 'orange',
  sage: 'slate',
};

export const SECTOR_DEFAULT_COLOR_MAP: Record<string, string> = {
  anatomia: 'purple',
  biociencias: 'blue',
  odonto: 'fuchsia',
  edfisica: 'orange',
};

export const CATEGORY_DEFAULT_COLOR_MAP: Record<string, string> = {
  'cat-anatomia': 'purple',
  'cat-biociencias-subsolo': 'cyan',
  'cat-biociencias-3andar': 'blue',
  'cat-odonto-subsolo': 'fuchsia',
  'cat-odonto-4andar': 'violet',
  'cat-edfisica-11andar': 'orange',
};

export function getColorTheme(
  colorId: string | undefined | null,
  categoryIdOrSectorId?: string,
  sectorId?: string
): ColorTheme {
  const clean = (colorId || '').toLowerCase().trim();
  const sec = sectorId || categoryIdOrSectorId;
  const cat = categoryIdOrSectorId;

  // 1. Regras estritas por Setor/Categoria para garantir coerência visual e eliminar qualquer verde
  if (sec === 'edfisica' || cat === 'cat-edfisica-11andar') {
    // Educação Física é Laranja esportivo (nunca verde nem cinza acidental)
    if (!clean || clean === 'emerald' || clean === 'green' || clean === 'teal' || clean === 'stone' || clean === 'slate' || clean === 'zinc') {
      return LAB_COLOR_PALETTE.find((c) => c.id === 'orange') || LAB_COLOR_PALETTE[0];
    }
  }

  if (sec === 'biociencias' || cat?.startsWith('cat-biociencias')) {
    // Biociências: Subsolo é Ciano (não verde), 3º Andar é Azul Royal
    const isSubsolo = cat === 'cat-biociencias-subsolo';
    const expected = isSubsolo ? 'cyan' : 'blue';
    if (!clean || clean === 'teal' || clean === 'emerald' || clean === 'green' || clean === 'slate' || clean === 'zinc') {
      return LAB_COLOR_PALETTE.find((c) => c.id === expected) || LAB_COLOR_PALETTE[0];
    }
  }

  if (sec === 'odonto' || cat?.startsWith('cat-odonto')) {
    const is4Andar = cat === 'cat-odonto-4andar';
    const expected = is4Andar ? 'violet' : 'fuchsia';
    if (!clean || clean === 'emerald' || clean === 'green' || clean === 'teal' || clean === 'purple') {
      return LAB_COLOR_PALETTE.find((c) => c.id === expected) || LAB_COLOR_PALETTE[0];
    }
  }

  if (sec === 'anatomia' || cat === 'cat-anatomia') {
    if (!clean || clean === 'emerald' || clean === 'green' || clean === 'teal' || clean === 'zinc' || clean === 'stone' || clean === 'orange') {
      return LAB_COLOR_PALETTE.find((c) => c.id === 'purple') || LAB_COLOR_PALETTE[0];
    }
  }

  // 2. Se a categoria tiver cor padrão mapeada e a cor atual for verde ou inválida
  if (cat && CATEGORY_DEFAULT_COLOR_MAP[cat]) {
    const defaultCatColor = CATEGORY_DEFAULT_COLOR_MAP[cat];
    if (!clean || GREEN_CONFLICT_CONVERSION[clean]) {
      return LAB_COLOR_PALETTE.find((c) => c.id === defaultCatColor) || LAB_COLOR_PALETTE[0];
    }
  }

  // 3. Se o setor tiver cor padrão mapeada e a cor atual for verde ou inválida
  if (sec && SECTOR_DEFAULT_COLOR_MAP[sec]) {
    const defaultSecColor = SECTOR_DEFAULT_COLOR_MAP[sec];
    if (!clean || GREEN_CONFLICT_CONVERSION[clean]) {
      return LAB_COLOR_PALETTE.find((c) => c.id === defaultSecColor) || LAB_COLOR_PALETTE[0];
    }
  }

  // 4. Qualquer cor verde restante é forçadamente convertida para cor segura (não-verde)
  const safeColorId = GREEN_CONFLICT_CONVERSION[clean] || clean;

  const found = LAB_COLOR_PALETTE.find((c) => c.id === safeColorId);
  return found || LAB_COLOR_PALETTE[0];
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
