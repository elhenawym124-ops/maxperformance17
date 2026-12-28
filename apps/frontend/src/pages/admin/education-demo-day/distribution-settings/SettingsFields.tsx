import React from "react";
import { Switch } from "../../../../components/ui/switch";

export function SwitchRow({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex min-h-8 items-center gap-2.5">
      <Switch
        size="sm"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next: boolean) => onChange(Boolean(next))}
        aria-label={label}
      />
      <span className="text-xs font-medium text-foreground">{label}</span>
    </div>
  );
}

export function FieldError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <span role="alert" className="text-[11px] text-destructive">
      {message}
    </span>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  unit,
  zeroLabel,
  error,
  min = 0,
  step = 1,
  ariaLabel,
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  unit: string;
  zeroLabel?: string;
  error?: string | null;
  min?: number;
  step?: number;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  const zeroMode = value === 0 && Boolean(zeroLabel);
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      <span>{label}</span>
      <span className="flex flex-wrap items-center gap-1.5">
        <input
          type="number"
          min={min}
          step={step}
          disabled={disabled}
          aria-label={ariaLabel || label}
          value={zeroMode ? "" : String(value)}
          onChange={(event) => {
            const raw = event.target.value.trim();
            if (raw === "") {
              onChange(0);
              return;
            }
            const parsed = Number(raw);
            if (!Number.isFinite(parsed) || parsed < min) return;
            onChange(parsed);
          }}
          className="h-8 w-24 rounded-lg border border-border/70 bg-card px-2 text-xs font-mono tabular-nums text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        />
        <span className={`text-xs ${error ? "text-destructive" : "text-muted-foreground"}`}>
          {zeroMode ? zeroLabel : unit}
        </span>
      </span>
      <FieldError message={error} />
    </label>
  );
}

export function TextField({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  error,
  dir,
  mono = false,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  type?: "text" | "time" | "date";
  placeholder?: string;
  error?: string | null;
  dir?: "ltr" | "rtl";
  mono?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      <span>{label}</span>
      <input
        type={type}
        value={value}
        dir={dir}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        className={`h-8 rounded-lg border border-border/70 bg-card px-2 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
          mono ? "font-mono tabular-nums" : ""
        }`}
      />
      <FieldError message={error} />
    </label>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  error,
  ariaLabel,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  options: Array<{ value: string; label: string }>;
  error?: string | null;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      <span>{label}</span>
      <select
        value={value}
        disabled={disabled}
        aria-label={ariaLabel || label}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 rounded-lg border border-border/70 bg-card px-2 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FieldError message={error} />
    </label>
  );
}

export function CheckLine({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] text-foreground ${
        checked ? "border-primary bg-primary/10" : "border-border/70 bg-card"
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-3.5 accent-primary"
      />
      <span>{children}</span>
    </label>
  );
}
