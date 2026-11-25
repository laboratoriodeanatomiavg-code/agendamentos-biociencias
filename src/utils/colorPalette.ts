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
    id: 'amber',
    label: 'Âmbar',
    dot: 'bg-amber-500',
    headerBg: 'bg-amber-50',
    headerText: 'text-amber-950',
    badgeBg: 'bg-amber-100',
    badgeText: 'text-amber-900',
    border: 'border-amber-300',
    softBg: 'bg-amber-50/50',
  },
  {
    id: 'orange',
    label: 'Laranja',
    dot: 'bg-orange-500',
    headerBg: 'bg-orange-50',
    headerText: 'text-orange-950',
    badgeBg: 'bg-orange-100',
    badgeText: 'text-orange-900',
    border: 'border-orange-300',
    softBg: 'bg-orange-50/50',
  },
  {
    id: 'blue',
    label: 'Azul',
    dot: 'bg-blue-600',
    headerBg: 'bg-blue-50',
    headerText: 'text-blue-950',
    badgeBg: 'bg-blue-100',
    badgeText: 'text-blue-900',
    border: 'border-blue-300',
    softBg: 'bg-blue-50/50',
  },
  {
    id: 'indigo',
    label: 'Índigo',
    dot: 'bg-indigo-600',
    headerBg: 'bg-indigo-50',
    headerText: 'text-indigo-950',
    badgeBg: 'bg-indigo-100',
    badgeText: 'text-indigo-900',
    border: 'border-indigo-300',
    softBg: 'bg-indigo-50/50',
  },
  {
    id: 'rose',
    label: 'Rosa',
    dot: 'bg-rose-500',
    headerBg: 'bg-rose-50',
    headerText: 'text-rose-950',
    badgeBg: 'bg-rose-100',
    badgeText: 'text-rose-900',
    border: 'border-rose-300',
    softBg: 'bg-rose-50/50',
  },
  {
    id: 'purple',
    label: 'Roxo',
    dot: 'bg-purple-600',
    headerBg: 'bg-purple-50',
    headerText: 'text-purple-950',
    badgeBg: 'bg-purple-100',
    badgeText: 'text-purple-900',
    border: 'border-purple-300',
    softBg: 'bg-purple-50/50',
  },
  {
    id: 'emerald',
    label: 'Verde',
    dot: 'bg-emerald-600',
    headerBg: 'bg-emerald-50',
    headerText: 'text-emerald-950',
    badgeBg: 'bg-emerald-100',
    badgeText: 'text-emerald-900',
    border: 'border-emerald-300',
    softBg: 'bg-emerald-50/50',
  },
  {
    id: 'teal',
    label: 'Turquesa',
    dot: 'bg-teal-600',
    headerBg: 'bg-teal-50',
    headerText: 'text-teal-950',
    badgeBg: 'bg-teal-100',
    badgeText: 'text-teal-900',
    border: 'border-teal-300',
    softBg: 'bg-teal-50/50',
  },
  {
    id: 'slate',
    label: 'Ardósia',
    dot: 'bg-slate-600',
    headerBg: 'bg-slate-100',
    headerText: 'text-slate-900',
    badgeBg: 'bg-slate-200',
    badgeText: 'text-slate-800',
    border: 'border-slate-300',
    softBg: 'bg-slate-50',
  },
];

export function getColorTheme(colorId: string | undefined | null): ColorTheme {
  const clean = (colorId || '').toLowerCase();
  return LAB_COLOR_PALETTE.find((c) => c.id === clean) || LAB_COLOR_PALETTE[8];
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
