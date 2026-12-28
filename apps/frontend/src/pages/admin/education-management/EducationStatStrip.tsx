import type { ReactNode } from "react";

export interface EducationStat {
  key: string;
  /** One or two words: four cells share a phone's width. */
  label: string;
  value: ReactNode;
  unit?: string;
  tone?: "success" | "warning" | "danger";
}

const TONE = { success: "text-success", warning: "text-warning", danger: "text-destructive" } as const;

/** Figures of a page in one row on every screen, with hairlines instead of separate cards. */
export function EducationStatStrip({ items }: { items: EducationStat[] }) {
  return (
    <dl
      className="grid divide-x divide-border/70 rtl:divide-x-reverse"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => (
        <div key={item.key} className="min-w-0 px-2 py-2.5 sm:px-4 sm:py-3">
          <dt className="truncate text-[11px] font-medium text-muted-foreground sm:text-xs">{item.label}</dt>
          <dd className="mt-0.5 flex min-w-0 items-baseline gap-1">
            <span
              className={`truncate font-mono text-base font-bold tabular-nums sm:text-xl ${item.tone ? TONE[item.tone] : "text-foreground"}`}
            >
              {item.value}
            </span>
            {item.unit ? <span className="shrink-0 text-[10px] text-muted-foreground sm:text-xs">{item.unit}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
