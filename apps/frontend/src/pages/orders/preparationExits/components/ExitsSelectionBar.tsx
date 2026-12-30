import React from "react";
import type { TFunction } from "i18next";
import { Copy, RotateCcw, X } from "lucide-react";

interface ExitsSelectionBarProps {
  t: TFunction;
  selectedCount: number;
  onReturnSelected: () => void;
  onCopyNumbers: () => void;
  onClear: () => void;
}

export const ExitsSelectionBar: React.FC<ExitsSelectionBarProps> = ({
  t,
  selectedCount,
  onReturnSelected,
  onCopyNumbers,
  onClear,
}) => {
  if (selectedCount === 0) return null;

  return (
    <div className="sticky -bottom-4 z-20 md:-bottom-6 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-card/95 px-3 py-2.5 backdrop-blur-xs sm:px-5">
      <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
        <span className="font-mono tabular-nums font-semibold text-petrol">
          {selectedCount}
        </span>
        <span>{t("preparationExits.selection.selectedLabel")}</span>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none no-scrollbar">
        <button
          type="button"
          onClick={onReturnSelected}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-petrol px-3 text-xs sm:text-sm font-medium text-on-petrol transition-transform hover:bg-petrol-hover active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
        >
          <RotateCcw className="size-4" />
          <span>{t("preparationExits.selection.returnSelected")}</span>
        </button>

        <button
          type="button"
          onClick={onCopyNumbers}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 text-xs sm:text-sm font-medium text-foreground transition-transform hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
        >
          <Copy className="size-4" />
          <span>{t("preparationExits.selection.copyNumbers")}</span>
        </button>

        <button
          type="button"
          onClick={onClear}
          className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs sm:text-sm font-medium text-muted-foreground transition-transform hover:bg-muted hover:text-foreground active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
        >
          <X className="size-4" />
          <span>{t("preparationExits.selection.clear")}</span>
        </button>
      </div>
    </div>
  );
};
