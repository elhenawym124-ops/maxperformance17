import React from "react";

export interface SelectFilterProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  compact?: boolean;
}

export default function SelectFilter({
  icon: Icon,
  label,
  value,
  onChange,
  options,
  compact = false,
}: SelectFilterProps) {
  if (compact) {
    return (
      <div className="relative flex h-9 min-w-0 items-center">
        <Icon className="pointer-events-none absolute start-2.5 size-3.5 text-muted-foreground" />
        <select
          aria-label={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-9 w-full whitespace-nowrap rounded-lg border border-border/70 bg-card ps-8 pe-2.5 text-xs font-semibold text-foreground transition-colors focus:border-primary focus:ring-1 focus:ring-primary/20 outline-none cursor-pointer"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value} className="bg-card text-foreground">
              {option.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <label className="block min-w-0 select-none">
      <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
        <Icon className="size-3 text-muted-foreground" />
        {label}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full whitespace-nowrap rounded-lg border border-border/70 bg-card px-2.5 text-xs font-medium text-foreground transition-colors focus:border-primary focus:ring-1 focus:ring-primary/20 outline-none cursor-pointer"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} className="bg-card text-foreground">
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
