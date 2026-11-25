const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEKDAYS_FULL_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];
const MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function toLocalISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISO(): string {
  return toLocalISODate(new Date());
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map((n) => Number(n));
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function addDaysISO(iso: string, delta: number): string {
  const dt = parseISODate(iso);
  dt.setDate(dt.getDate() + delta);
  return toLocalISODate(dt);
}

export function getWeekDatesISO(iso: string): string[] {
  const dt = parseISODate(iso);
  const day = dt.getDay(); // 0 = dom, 1 = seg
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(dt);
  monday.setDate(dt.getDate() + diffToMonday);

  // Segunda a Sábado (6 dias letivos)
  const days: string[] = [];
  for (let i = 0; i < 6; i++) {
    const next = new Date(monday);
    next.setDate(monday.getDate() + i);
    days.push(toLocalISODate(next));
  }
  return days;
}

export function formatDateShortPT(iso: string): string {
  if (!iso) return '—';
  const dt = parseISODate(iso);
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateLongPT(iso: string): string {
  const dt = parseISODate(iso);
  const weekday = WEEKDAYS_FULL_PT[dt.getDay()];
  const day = dt.getDate();
  const month = MONTHS_PT[dt.getMonth()];
  const year = dt.getFullYear();
  return `${weekday}, ${day} de ${month} de ${year}`;
}

export function formatWeekdayShortPT(iso: string): string {
  const dt = parseISODate(iso);
  return `${WEEKDAYS_PT[dt.getDay()]} ${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function getMonthLabelPT(year: number, monthIndex: number): string {
  return `${MONTHS_PT[monthIndex]} ${year}`;
}

export function getCalendarDaysGrid(year: number, monthIndex: number): (string | null)[] {
  const firstDay = new Date(year, monthIndex, 1, 12, 0, 0);
  const startWeekday = firstDay.getDay(); // 0..6 (Dom..Sáb)
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const cells: (string | null)[] = [];
  for (let i = 0; i < startWeekday; i++) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(toLocalISODate(new Date(year, monthIndex, d, 12, 0, 0)));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
