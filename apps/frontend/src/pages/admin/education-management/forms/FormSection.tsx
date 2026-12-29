import React, { useState } from "react";
import { ChevronDown } from "lucide-react";

export interface FormSectionProps {
  label: string;
  value?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

export const FormSection: React.FC<FormSectionProps> = ({
  label,
  value,
  defaultOpen = false,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <details open={open} className="border-t border-border/70">
      <summary
        onClick={(e) => {
          e.preventDefault();
          setOpen((prev) => !prev);
        }}
        className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-2.5 text-xs font-semibold text-foreground select-none sm:min-h-10"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
              open ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
          <span className="truncate">{label}</span>
        </span>
        {value ? (
          <span className="max-w-[55%] truncate text-xs font-normal text-muted-foreground tabular-nums">
            {value}
          </span>
        ) : null}
      </summary>
      <div className="space-y-3 pt-1 pb-3">{children}</div>
    </details>
  );
};
