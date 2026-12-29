import { useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp } from "lucide-react";

export type Kpi = {
  id: string;
  label: string;
  value: string;
  /** Percent change against the period before; null hides it. */
  change?: number | null;
  /** A figure that already is a percentage moves in points, not percent. */
  changeInPoints?: boolean;
  note?: string;
  href?: string;
};

const COLUMNS: Record<number, string> = {
  1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3",
  4: "lg:grid-cols-4", 5: "lg:grid-cols-5", 6: "lg:grid-cols-6",
};

function Change({ value, inPoints }: { value: number; inPoints?: boolean }) {
  const rounded = Math.abs(value) >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  if (rounded === 0) return null;
  const Icon = rounded > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium tabular-nums ${rounded > 0 ? "text-success" : "text-destructive"}`} dir="ltr">
      <Icon className="size-3" aria-hidden />
      {Math.abs(rounded).toLocaleString("en-US")}{inPoints ? "" : "%"}
    </span>
  );
}

/** One surface split by hairlines, not a row of separate cards. */
export function KpiStrip({ items }: { items: Kpi[] }) {
  const navigate = useNavigate();
  if (items.length === 0) return null;

  return (
    <div className={`grid grid-cols-2 gap-px bg-border/70 ${COLUMNS[items.length] ?? "lg:grid-cols-6"}`}>
      {items.map((item, index) => {
        const isLoneLast = items.length % 2 === 1 && index === items.length - 1;
        const className = `flex min-w-0 flex-col items-start bg-card p-4 text-start ${isLoneLast ? "col-span-2 lg:col-span-1" : ""}`;
        const body = (
          <>
            <span className="text-xs text-muted-foreground">{item.label}</span>
            <span className="mt-1.5 flex max-w-full flex-wrap items-baseline gap-x-2">
              <span className="truncate text-xl font-bold tabular-nums tracking-tight text-foreground sm:text-2xl">{item.value}</span>
              {item.change != null && <Change value={item.change} inPoints={item.changeInPoints} />}
            </span>
            {item.note && <span className="mt-1 text-[11px] text-muted-foreground">{item.note}</span>}
          </>
        );
        return item.href ? (
          <button
            key={item.id}
            type="button"
            onClick={() => navigate(item.href!)}
            className={`${className} transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
          >
            {body}
          </button>
        ) : (
          <div key={item.id} className={className}>{body}</div>
        );
      })}
    </div>
  );
}
