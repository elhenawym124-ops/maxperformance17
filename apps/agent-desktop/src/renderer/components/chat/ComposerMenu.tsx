import React from "react";
import { cn } from "@/lib/cn";

export interface ComposerMenuItem {
  key: string;
  icon?: React.ReactNode;
  title: string;
  detail: string;
}

/** The list over the composer: quick commands after "/", and the company's own things after "@". */
export const ComposerMenu: React.FC<{
  label: string;
  items: ComposerMenuItem[];
  /** Said in place of the list when there is nothing to pick. */
  note?: string;
  cursor: number;
  onCursor: (index: number) => void;
  onPick: (index: number) => void;
}> = ({ label, items, note, cursor, onCursor, onPick }) => (
  <div
    role="listbox"
    aria-label={label}
    className="absolute inset-x-0 bottom-full z-10 mb-2 max-h-72 overflow-y-auto rounded-xl border border-border/70 bg-popover p-1.5 shadow-lg shadow-foreground/10"
  >
    {items.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">{note}</p>}
    {items.map((item, index) => (
      <button
        key={item.key}
        type="button"
        role="option"
        aria-selected={index === cursor}
        // Keeps the caret where the text will go.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onPick(index)}
        onMouseEnter={() => onCursor(index)}
        className={cn(
          "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm cursor-pointer",
          index === cursor && "bg-petrol-tint",
        )}
      >
        {item.icon}
        <span className="max-w-[60%] shrink-0 truncate font-medium text-petrol">{item.title}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{item.detail}</span>
      </button>
    ))}
  </div>
);
