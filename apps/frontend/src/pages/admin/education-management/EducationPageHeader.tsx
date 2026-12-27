import type { ReactNode } from "react";

export interface EducationPageHeaderProps {
  title: ReactNode;
  /** Short figure shown after the title, such as a record count. */
  count?: number | string;
  /** Page-level buttons; they scroll sideways on narrow screens. */
  actions?: ReactNode;
}

/** One header for every education page: title, optional count, actions. */
export function EducationPageHeader({ title, count, actions }: EducationPageHeaderProps) {
  return (
    <header className="flex flex-col gap-3 border-b border-border/70 pb-3 sm:flex-row sm:items-center sm:justify-between">
      <h1 className="flex min-w-0 items-baseline gap-2 text-lg font-bold tracking-tight text-foreground sm:text-xl">
        <span className="truncate">{title}</span>
        {count !== undefined && count !== null && count !== "" ? (
          <span className="font-mono text-sm font-medium tabular-nums text-muted-foreground">{count}</span>
        ) : null}
      </h1>
      {actions ? (
        <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:shrink-0 sm:overflow-visible">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
