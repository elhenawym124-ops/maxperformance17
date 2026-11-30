import React from "react";
import { cn } from "@/lib/utils";

export interface StatusPillProps {
  active: boolean;
  activeLabel: string;
  inactiveLabel: string;
  warn?: boolean;
}

export function StatusPill({
  active,
  activeLabel,
  inactiveLabel,
  warn = false,
}: StatusPillProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
        active
          ? warn
            ? "bg-warning text-warning dark:bg-warning/60 dark:text-warning"
            : "bg-success text-success dark:bg-success/60 dark:text-success"
          : "/80/80bg-muted text-foreground dark:bg-muted dark:text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          active ? (warn ? "bg-warning" : "bg-success") : "bg-muted",
        )}
      />
      {active ? activeLabel : inactiveLabel}
    </span>
  );
}
