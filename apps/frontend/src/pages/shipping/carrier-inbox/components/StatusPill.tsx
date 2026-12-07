import { statusMeta } from '../format';

export function StatusPill({ status }: { status: string }) {
  const meta = statusMeta(status);
  return (
    <span
      data-testid="status-pill"
      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-5 ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}
