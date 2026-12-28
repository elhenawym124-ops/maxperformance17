import type { ReactNode } from "react";
import { useEducationTabLabel } from "./useEducationTabLabel";

export interface EducationPageHeaderProps {
  /** Menu entry this page belongs to; the title is then the name shown in the menu. */
  tab?: string;
  /** Only for pages without a menu entry. */
  title?: ReactNode;
  /** Short figure shown after the title, such as a record count. */
  count?: number | string;
  /** Page-level buttons; beside the title when they fit, under it when they do not. */
  actions?: ReactNode;
}

/** One header for every education page: title, optional count, actions. */
export function EducationPageHeader({ tab, title, count, actions }: EducationPageHeaderProps) {
  const label = useEducationTabLabel(tab ?? "");
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border/70 pb-3">
      <h1 className="flex min-w-0 items-baseline gap-2 text-lg font-bold tracking-tight text-foreground sm:text-xl">
        <span className="truncate">{title ?? label}</span>
        {count !== undefined && count !== null && count !== "" ? (
          <span className="font-mono text-sm font-medium tabular-nums text-muted-foreground">{count}</span>
        ) : null}
      </h1>
      {actions ? (
        <div className="flex max-w-full items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0 sm:overflow-visible">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
