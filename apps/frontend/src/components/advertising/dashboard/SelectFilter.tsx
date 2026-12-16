import React from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../ui/select";

export interface SelectFilterProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  compact?: boolean;
  triggerClassName?: string;
}

export default function SelectFilter({
  icon: Icon,
  label,
  value,
  onChange,
  options,
  compact = false,
  triggerClassName,
}: SelectFilterProps) {
  const handleValueChange = (next: string | null) => {
    if (next !== null) {
      onChange(String(next));
    }
  };

  if (compact) {
    return (
      <div className="min-w-0">
        <Select value={value} onValueChange={handleValueChange} items={options}>
          <SelectTrigger
            aria-label={label}
            className={`${triggerClassName ?? "h-9"} w-full min-w-0 gap-1.5 px-2.5 text-xs font-semibold shadow-none`}
          >
            <Icon className="size-3.5 shrink-0 text-muted-foreground" />
            <SelectValue className="truncate font-semibold" />
          </SelectTrigger>
          <SelectContent align="start">
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} className="text-xs">
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }

  return (
    <div className="block min-w-0 select-none">
      <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
        <Icon className="size-3 text-muted-foreground" />
        {label}
      </span>
      <Select value={value} onValueChange={handleValueChange} items={options}>
        <SelectTrigger
          aria-label={label}
          className={`${triggerClassName ?? "h-9"} w-full min-w-0 px-2.5 text-xs font-medium shadow-none`}
        >
          <SelectValue className="truncate" />
        </SelectTrigger>
        <SelectContent align="start">
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} className="text-xs">
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
