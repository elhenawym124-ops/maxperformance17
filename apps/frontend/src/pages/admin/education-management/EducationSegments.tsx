export interface EducationSegmentsProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string; count?: number }>;
  label: string;
}

/** Small switch between a few views; scrolls sideways when it does not fit. */
export function EducationSegments<T extends string>({ value, onChange, options, label }: EducationSegmentsProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex w-fit max-w-full shrink-0 items-center gap-0.5 overflow-x-auto rounded-lg border border-border/70 bg-muted/40 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] ${
            value === option.value ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {option.label}
          {option.count !== undefined ? <span className="ms-1 font-mono tabular-nums">{option.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
