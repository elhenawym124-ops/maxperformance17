/** Days as this machine's calendar has them. `to` is the first moment after the period. */
export interface Period {
  from: Date;
  to: Date;
}
const startOf = (date: Date, plusDays = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + plusDays);

export const PRESETS: { label: string; period: (now: Date) => Period }[] = [
  { label: 'اليوم', period: (now) => ({ from: startOf(now), to: startOf(now, 1) }) },
  { label: 'أمس', period: (now) => ({ from: startOf(now, -1), to: startOf(now) }) },
  { label: 'آخر 7 أيام', period: (now) => ({ from: startOf(now, -6), to: startOf(now, 1) }) },
  { label: 'الشهر ده', period: (now) => ({ from: new Date(now.getFullYear(), now.getMonth(), 1), to: startOf(now, 1) }) },
];

const two = (value: number) => String(value).padStart(2, '0');
export const toInput = (date: Date): string => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
/** From two date boxes, both days included. Null when they do not make a period. */
export function fromInputs(first: string, last: string): Period | null {
  const from = new Date(`${first}T00:00`);
  const end = new Date(`${last}T00:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(end.getTime()) || end < from) return null;
  return { from, to: startOf(end, 1) };
}
export const lastDay = ({ to }: Period): Date => startOf(to, -1);
