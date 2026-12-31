const intFmt = new Intl.NumberFormat('en-EG', { maximumFractionDigits: 0 });
const decFmt = new Intl.NumberFormat('en-EG', { maximumFractionDigits: 2 });

/** Currency amount: digits in IBM Plex Mono, Arabic currency suffix in IBM Plex Sans Arabic. */
export function Money({ value, className = '' }: { value: unknown; className?: string }) {
  const n = Number(value) || 0;
  const text = (Number.isInteger(n) ? intFmt : decFmt).format(n);
  return (
    <span className={`whitespace-nowrap ${className}`}>
      <span className="font-mono tabular-nums">{text}</span>
      <span className="ms-1 font-sans text-[0.9em] text-muted">ج.م</span>
    </span>
  );
}
