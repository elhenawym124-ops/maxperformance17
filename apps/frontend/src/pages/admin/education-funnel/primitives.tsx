import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { asNumber } from "./labels";

/** Single continuous chassis: one bordered surface, hairline-divided bands. */
export const SURFACE = "overflow-hidden rounded-xl border border-border/70 bg-card";

export const BAND = "border-t border-border/70 first:border-t-0";

/** Direction-agnostic hairline grid: 1px gaps read as dividers in LTR and RTL. */
export const HAIRLINE_GRID = "grid gap-px bg-border/70";

export function BandHeader({
  title,
  trailing,
  className,
}: {
  title: ReactNode;
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border/70 px-3 py-2.5 sm:px-4",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-foreground">{title}</div>
      {trailing ? <div className="flex shrink-0 items-center gap-2">{trailing}</div> : null}
    </div>
  );
}

export function StatCell({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("bg-card px-3 py-3 sm:px-4", className)}>
      <div className="text-[11px] leading-4 text-muted-foreground">{label}</div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="font-mono text-lg font-bold tabular-nums leading-6 text-foreground">{value}</span>
        {hint ? <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{hint}</span> : null}
      </div>
    </div>
  );
}

/** Money keeps the Arabic unit out of the monospace face (digits only are telemetry). */
export function Money({ value, isEn }: { value: unknown; isEn: boolean }) {
  return (
    <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
      <span className="font-mono tabular-nums">{asNumber(value).toLocaleString("en-US")}</span>
      <span className="font-sans text-[11px] font-medium text-muted-foreground">{isEn ? "EGP" : "ج.م"}</span>
    </span>
  );
}

export function EmptyState({ title, hint, className }: { title: string; hint?: string; className?: string }) {
  return (
    <div className={cn("px-4 py-10 text-center", className)}>
      <p className="text-xs font-medium text-foreground">{title}</p>
      {hint ? <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
