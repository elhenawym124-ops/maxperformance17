import React from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";

export interface DashboardAction {
  key: string;
  label: string;
  /** Count or amount shown before the label, in tabular figures. */
  value: string;
  unit?: string;
  to: string;
  tone?: "danger" | "warning";
}

export interface DashboardActionListProps {
  isEn: boolean;
  actions: DashboardAction[];
}

const TONE: Record<NonNullable<DashboardAction["tone"]>, string> = {
  danger: "text-destructive",
  warning: "text-amber-600 dark:text-amber-500",
};

export const DashboardActionList: React.FC<DashboardActionListProps> = ({ isEn, actions }) => {
  const Chevron = isEn ? ChevronRight : ChevronLeft;
  return (
    <section className="min-w-0">
      <header className="px-4 pb-2 pt-3">
        <h2 className="text-sm font-semibold text-foreground">{isEn ? "Needs your attention" : "مطلوب منك"}</h2>
      </header>

      {actions.length === 0 ? (
        <p className="flex items-center gap-2 px-4 pb-4 pt-1 text-sm text-muted-foreground">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-500" aria-hidden="true" />
          {isEn ? "Nothing is waiting for you." : "مفيش حاجة مستنياك."}
        </p>
      ) : (
        <ul className="pb-1">
          {actions.map((a) => (
            <li key={a.key}>
              <Link
                to={a.to}
                className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              >
                <span className="flex w-20 shrink-0 items-baseline justify-end gap-1">
                  <span className={`font-mono text-sm font-bold tabular-nums ${a.tone ? TONE[a.tone] : "text-foreground"}`}>
                    {a.value}
                  </span>
                  {a.unit ? <span className="text-[11px] text-muted-foreground">{a.unit}</span> : null}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">{a.label}</span>
                <Chevron className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
