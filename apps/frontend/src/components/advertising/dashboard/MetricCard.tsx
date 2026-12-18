import React from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MetricCardProps {
  label: string;
  value: string;
  icon?: React.ComponentType<{ className?: string }>;
  embedded?: boolean;
  featured?: boolean;
  delta?: { text: string; isPositive?: boolean };
  badge?: { text: string; isPositive?: boolean };
  subtitle?: string;
  subtitleDir?: "ltr" | "rtl" | "auto";
  subtitleClassName?: string;
}

export default function MetricCard({
  label,
  value,
  icon: Icon,
  embedded = false,
  featured = false,
  delta,
  badge,
  subtitle,
  subtitleDir,
  subtitleClassName,
}: MetricCardProps) {
  const showDelta = Boolean(delta);
  const tag = delta || badge;

  return (
    <div
      className={cn(
        "group relative min-w-0 bg-card p-3 sm:p-3.5 transition-colors",
        embedded ? "" : "overflow-hidden rounded-xl border border-border/70 hover:border-border",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">{label}</span>
        {Icon && (
          <Icon
            className={cn(
              "size-4 shrink-0",
              featured ? "text-primary" : "text-muted-foreground",
            )}
          />
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-1.5 min-w-0">
        <p
          dir="auto"
          className="min-w-0 max-w-full truncate text-base sm:text-lg font-bold font-mono tracking-tight tabular-nums text-foreground"
          title={value}
        >
          {value}
        </p>

        {tag && (
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold font-mono tabular-nums px-1.5 py-0.5 rounded-md",
              showDelta
                ? tag.isPositive
                  ? "bg-success/15 text-success border border-success/25"
                  : "bg-destructive/15 text-destructive border border-destructive/25"
                : "bg-muted/70 text-foreground border border-border/70",
            )}
          >
            {showDelta && (tag.isPositive ? (
              <ArrowUpRight className="size-3 shrink-0" />
            ) : (
              <ArrowDownRight className="size-3 shrink-0" />
            ))}
            <span>{tag.text}</span>
          </span>
        )}
      </div>

      {subtitle && (
        <p
          dir={subtitleDir}
          className={cn(
            "mt-1 text-[11px] leading-snug text-muted-foreground/85 break-words",
            subtitleClassName,
          )}
          title={subtitle}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}
