import React from "react";

/**
 * Agency OS surface primitives.
 * One continuous surface + hairline dividers (never nested card islands),
 * logical-property spacing only, and semantic tokens only.
 */

export type Tone = "neutral" | "primary" | "success" | "warning" | "danger";

const TONE_CHIP: Record<Tone, string> = {
  neutral: "bg-muted/50 text-muted-foreground",
  primary: "bg-primary/10 text-primary",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-destructive/10 text-destructive",
};

const TONE_DOT: Record<Tone, string> = {
  neutral: "bg-muted-foreground/60",
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
};

const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-foreground",
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
};

export const toneText = (tone: Tone) => TONE_TEXT[tone];

/** Row rhythm shared by every list surface. */
export const ROW =
  "flex items-start gap-3 px-3.5 sm:px-5 py-3.5 transition-colors hover:bg-muted/25 focus-within:bg-muted/25";

export const AgencySurface: React.FC<{
  children: React.ReactNode;
  className?: string;
  "aria-label"?: string;
}> = ({ children, className = "", ...rest }) => (
  <section
    {...rest}
    className={`rounded-2xl border border-border/70 bg-card overflow-hidden ${className}`}
  >
    {children}
  </section>
);

export const AgencySurfaceHeader: React.FC<{
  icon?: React.ReactNode;
  title: React.ReactNode;
  count?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ icon, title, count, actions, children }) => (
  <div className="border-b border-border/60">
    <div className="flex items-center justify-between gap-2 px-3.5 sm:px-5 py-3 min-h-[52px]">
      <div className="flex items-center gap-2 min-w-0">
        {icon && <span className="text-primary shrink-0">{icon}</span>}
        <h2 className="text-sm sm:text-base font-black text-foreground truncate">{title}</h2>
        {count !== undefined && count !== null && (
          <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded-md bg-muted/60 text-muted-foreground shrink-0">
            {count}
          </span>
        )}
      </div>
      {actions && <div className="flex items-center gap-1.5 shrink-0">{actions}</div>}
    </div>
    {children}
  </div>
);

export const AgencyToneChip: React.FC<{
  tone?: Tone;
  children: React.ReactNode;
  dot?: boolean;
  className?: string;
}> = ({ tone = "neutral", children, dot = true, className = "" }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${TONE_CHIP[tone]} ${className}`}
  >
    {dot && <span aria-hidden="true" className={`size-1.5 rounded-full ${TONE_DOT[tone]}`} />}
    {children}
  </span>
);

export const AgencyStatStrip: React.FC<{
  items: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: Tone }[];
}> = ({ items }) => (
  <div
    className={`grid grid-cols-2 ${items.length >= 4 ? "sm:grid-cols-4" : "sm:grid-cols-3"} divide-x divide-border/60 rtl:divide-x-reverse border-b border-border/60 bg-muted/15`}
  >
    {items.map((item) => (
      <div key={item.label} className="px-3.5 sm:px-5 py-3 min-w-0">
        <p className="text-[11px] font-bold text-muted-foreground truncate">{item.label}</p>
        <p
          className={`mt-0.5 text-base sm:text-lg font-black font-mono tabular-nums truncate ${toneText(item.tone || "neutral")}`}
        >
          {item.value}
        </p>
        {item.hint && <p className="text-[10px] text-muted-foreground truncate">{item.hint}</p>}
      </div>
    ))}
  </div>
);

export const AgencyFilterBar: React.FC<{
  options: { value: string; label: string; count?: number }[];
  value: string;
  onChange: (value: string) => void;
  variant?: "bar" | "inline";
  "aria-label": string;
}> = ({ options, value, onChange, variant = "bar", ...rest }) => (
  <div
    {...rest}
    role="tablist"
    className={`flex items-center gap-1 overflow-x-auto no-scrollbar ${
      variant === "bar"
        ? "px-3.5 sm:px-5 py-2 border-b border-border/60"
        : "flex-1 min-w-0"
    }`}
  >
    {options.map((option) => {
      const active = option.value === value;
      return (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={active}
          onClick={() => onChange(option.value)}
          className={`shrink-0 inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg text-[11px] sm:text-xs font-bold transition-colors ${
            active
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
          }`}
        >
          {option.label}
          {option.count !== undefined && (
            <span className="font-mono tabular-nums opacity-70">{option.count}</span>
          )}
        </button>
      );
    })}
  </div>
);

export const AgencyList: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ul role="list" className="divide-y divide-border/60">
    {children}
  </ul>
);

export const AgencyEmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  action?: React.ReactNode;
}> = ({ icon, title, action }) => (
  <div className="px-5 py-12 text-center space-y-3">
    <div className="mx-auto w-fit text-muted-foreground/50">{icon}</div>
    <p className="text-sm font-bold text-foreground">{title}</p>
    {action}
  </div>
);

export const AgencyIconBadge: React.FC<{
  tone?: Tone;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = "primary", children, className = "" }) => (
  <span
    aria-hidden="true"
    className={`inline-flex items-center justify-center size-9 rounded-xl shrink-0 ${TONE_CHIP[tone]} ${className}`}
  >
    {children}
  </span>
);

/** Shared small-numeral helper for money in rows. */
export const AgencyMoney: React.FC<{ value: number; currency: string; tone?: Tone; className?: string }> = ({
  value,
  currency,
  tone = "neutral",
  className = "",
}) => (
  <span className={`font-mono tabular-nums font-black whitespace-nowrap ${toneText(tone)} ${className}`}>
    {value.toLocaleString("en-US")} <span className="text-[10px] font-bold opacity-70">{currency}</span>
  </span>
);
