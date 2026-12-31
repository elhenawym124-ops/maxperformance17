import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function Kpi({
  label,
  value,
  hint,
  icon: Icon,
  valueClassName = '',
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: LucideIcon;
  valueClassName?: string;
}) {
  return (
    <div className="px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-muted">{label}</p>
        {Icon && <Icon size={14} className="shrink-0 text-muted/60" />}
      </div>
      <p className={`mt-1 text-2xl font-semibold leading-9 ${valueClassName}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-muted">{hint}</p>}
    </div>
  );
}

export function MonoNumber({ children }: { children: ReactNode }) {
  return <span className="font-mono tabular-nums">{children}</span>;
}
