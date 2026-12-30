import type { ReactNode } from 'react';

export function Kpi({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="px-4 py-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold leading-7">{value}</p>
      {hint && <p className="mt-0.5 text-[10px] text-muted">{hint}</p>}
    </div>
  );
}

export function MonoNumber({ children }: { children: ReactNode }) {
  return <span className="font-mono tabular-nums">{children}</span>;
}
