import type { Tone } from '../lib/labels';

const TONES: Record<Tone, string> = {
  success: 'border-success/20 bg-success/10 text-success',
  warn: 'border-warning/20 bg-warning/10 text-warning',
  danger: 'border-danger/20 bg-danger/10 text-danger',
  info: 'border-petrol/15 bg-petrol-tint text-petrol',
  accent: 'border-accent/25 bg-accent-tint text-accent-ink',
  neutral: 'border-line bg-canvas text-muted',
};

export function StatusChip({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TONES[tone]}`}
    >
      {label}
    </span>
  );
}
