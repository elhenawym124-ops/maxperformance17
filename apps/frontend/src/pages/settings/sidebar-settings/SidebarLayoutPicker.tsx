import React from "react";
import { useTranslation } from "react-i18next";
import { PaintBrushIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import type { SidebarLayoutType } from "../../../types/layout";
import {
  UNIFIED_SIDEBAR_LAYOUT_OPTIONS,
  resolveLayoutDescription,
  resolveLayoutLabel,
} from "../../../config/sidebarLayoutOptions";

export interface SidebarLayoutPickerProps {
  userLayout: SidebarLayoutType | null;
  onSelectLayout: (layout: SidebarLayoutType | null) => void;
}

export function SidebarLayoutPicker({
  userLayout,
  onSelectLayout,
}: SidebarLayoutPickerProps) {
  const { t, i18n } = useTranslation();
  const isEn = i18n?.language?.startsWith("en") ?? false;

  return (
    <div className="mb-6 rounded-xl border border-border/70 bg-card p-4 shadow-xs">
      <div className="mb-3 flex items-center justify-between gap-2 flex-wrap">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <PaintBrushIcon className="h-4 w-4 text-primary shrink-0" />
          <span>{t("sidebar.sidebarLayout", isEn ? "Sidebar Layout" : "نمط القائمة الجانبية")}</span>
        </h3>
        {userLayout && (
          <button
            type="button"
            onClick={() => onSelectLayout(null)}
            className="text-xs font-medium text-muted-foreground hover:text-foreground underline-offset-2 hover:underline transition-colors cursor-pointer"
          >
            {t("sidebar.sidebarResetLayout", isEn ? "Use company default" : "استعادة افتراضي الشركة")}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {UNIFIED_SIDEBAR_LAYOUT_OPTIONS.map((opt) => {
          const isSelected = userLayout === opt.id;
          const label = resolveLayoutLabel(opt, t, isEn);
          const desc = resolveLayoutDescription(opt, t, isEn);

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectLayout(isSelected ? null : opt.id)}
              aria-pressed={isSelected}
              className={`relative rounded-xl border p-3.5 text-start transition-all duration-150 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isSelected
                  ? "border-primary bg-primary/10 ring-1 ring-primary/30 shadow-2xs"
                  : "border-border/70 bg-background/40 hover:bg-muted/50 hover:border-border"
              }`}
            >
              <div className="flex items-start justify-between gap-2 pe-5">
                <div
                  className={`text-xs font-semibold leading-snug ${
                    isSelected ? "text-primary" : "text-foreground"
                  }`}
                >
                  {label}
                </div>
              </div>
              <div className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                {desc}
              </div>
              {isSelected && (
                <CheckCircleIcon
                  aria-hidden="true"
                  className="absolute end-2.5 top-2.5 h-4 w-4 text-primary"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
