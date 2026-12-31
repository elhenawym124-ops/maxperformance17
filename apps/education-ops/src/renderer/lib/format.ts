const intFmt = new Intl.NumberFormat('en-EG', { maximumFractionDigits: 0 });
const decFmt = new Intl.NumberFormat('en-EG', { maximumFractionDigits: 2 });

export function fmtNum(value: unknown): string {
  const n = Number(value) || 0;
  return (Number.isInteger(n) ? intFmt : decFmt).format(n);
}

export function fmtMoney(value: unknown): string {
  return `${fmtNum(value)} ج.م`;
}

export function fmtTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  // 24h Latin digits only — safe inside IBM Plex Mono spans (no Arabic glyphs in mono).
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function fmtDate(value?: string | Date | null): string {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' });
}

export function fmtDateTime(value?: string | null): string {
  if (!value) return '—';
  return `${fmtDate(value)} · ${fmtTime(value)}`;
}

export function fmtDayLabel(d: Date): string {
  return d.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function personName(first?: string | null, last?: string | null): string {
  return [first, last].filter(Boolean).join(' ').trim();
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateInput(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayStr(): string {
  return toDateInput(new Date());
}

export function dayRange(value: string): { from: string; to: string } {
  const [y, m, d] = value.split('-').map(Number);
  const start = new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
  const end = new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);
  return { from: start.toISOString(), to: end.toISOString() };
}

export function monthRange(): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return { from: start.toISOString(), to: end.toISOString() };
}
