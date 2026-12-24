import React from "react";

export type RelationBadgeTone = "blue" | "green" | "amber" | "neutral";

export interface RelationBadgeProps {
  label: string;
  tone?: RelationBadgeTone;
}

export function RelationBadge({ label, tone = "blue" }: RelationBadgeProps) {
  const styles =
    tone === "green"
      ? "bg-success/10 text-success dark:bg-success/15 dark:text-success"
      : tone === "amber"
        ? "bg-warning/10 text-warning dark:bg-warning/15 dark:text-warning"
        : tone === "neutral"
          ? "bg-muted text-foreground dark:bg-muted dark:text-muted-foreground"
          : "bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary";

  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] ${styles}`}
    >
      {label}
    </span>
  );
}
