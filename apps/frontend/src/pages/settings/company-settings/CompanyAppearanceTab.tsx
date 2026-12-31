import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { PaintBrushIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import { Type } from "lucide-react";
import i18n from "../../../i18n";
import {
  resolveLayoutDescription,
  resolveLayoutLabel,
} from "../../../config/sidebarLayoutOptions";
import {
  DASHBOARD_FONT_OPTIONS,
  DEFAULT_DASHBOARD_FONT,
  SIDEBAR_LAYOUT_OPTIONS,
  SidebarLayout,
  type DashboardFontFamily,
} from "./types";

interface CompanyAppearanceTabProps {
  sidebarLayout: SidebarLayout;
  savingLayout: boolean;
  handleLayoutChange: (layout: SidebarLayout) => void;
  dashboardFont: DashboardFontFamily;
  savingFont: boolean;
  canManageFont: boolean;
  handleFontChange: (fontId: DashboardFontFamily) => void;
}

export const CompanyAppearanceTab: React.FC<CompanyAppearanceTabProps> = ({
  sidebarLayout,
  savingLayout,
  handleLayoutChange,
  dashboardFont,
  savingFont,
  canManageFont,
  handleFontChange,
}) => {
  const { i18n: activeI18n } = useTranslation();
  const isEn = activeI18n?.language?.startsWith("en") ?? false;

  const activeFont = useMemo(
    () =>
      DASHBOARD_FONT_OPTIONS.find((f) => f.id === dashboardFont) ??
      DASHBOARD_FONT_OPTIONS.find((f) => f.id === DEFAULT_DASHBOARD_FONT)!,
    [dashboardFont],
  );

  const arabicFonts = useMemo(
    () => DASHBOARD_FONT_OPTIONS.filter((f) => f.group === "ar"),
    [],
  );
  const englishFonts = useMemo(
    () => DASHBOARD_FONT_OPTIONS.filter((f) => f.group === "en"),
    [],
  );

  return (
    <>
      {/* Sidebar Layout Section */}
      <div className="bg-card border border-border/70 shadow-xs rounded-xl p-3 sm:p-6 mb-4 sm:mb-6">
        <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
          <PaintBrushIcon className="h-5 w-5 text-primary shrink-0" />
          <span>{isEn ? "Sidebar Layout" : "نظام القائمة الجانبية"}</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {SIDEBAR_LAYOUT_OPTIONS.map((option) => {
            const label = resolveLayoutLabel(option, i18n.t.bind(i18n), isEn);
            const description = resolveLayoutDescription(option, i18n.t.bind(i18n), isEn);
            const isSelected = sidebarLayout === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => handleLayoutChange(option.id)}
                disabled={savingLayout}
                aria-pressed={isSelected}
                className={`relative p-4 rounded-xl border text-start transition-all duration-150 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isSelected
                    ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                    : "border-border/70 bg-background/40 hover:bg-muted/50 hover:border-border"
                }`}
              >
                <h3
                  className={`text-sm font-semibold pe-6 ${
                    isSelected ? "text-primary" : "text-foreground"
                  }`}
                >
                  {label}
                </h3>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  {description}
                </p>
                {isSelected && (
                  <div className="absolute top-3.5 end-3.5 h-5 w-5 bg-primary rounded-full flex items-center justify-center">
                    <CheckCircleIcon className="h-3.5 w-3.5 text-primary-foreground" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Dashboard Font Section */}
      <div className="bg-card border border-border/70 shadow-xs rounded-xl p-3 sm:p-6 mb-4 sm:mb-6">
        <h2 className="text-xl font-semibold text-foreground mb-4 flex items-center">
          <Type className="h-5 w-5 text-primary me-2" />
          {isEn ? "Interface Font" : "خط الواجهة"}
        </h2>
        <div className="max-w-md space-y-3">
          <select
            aria-label={isEn ? "Interface Font" : "خط الواجهة"}
            value={dashboardFont}
            onChange={(e) => handleFontChange(e.target.value as DashboardFontFamily)}
            disabled={savingFont || !canManageFont}
            className="w-full px-3.5 py-2.5 bg-card border border-border/70 text-foreground rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all shadow-2xs cursor-pointer disabled:cursor-wait disabled:opacity-70"
          >
            <optgroup label={isEn ? "Arabic Fonts (Most Used 2026)" : "الخطوط العربية (الأكثر استخداماً 2026)"}>
              {arabicFonts.map((font) => (
                <option key={font.id} value={font.id}>
                  {font.label}
                </option>
              ))}
            </optgroup>
            <optgroup
              label={
                isEn
                  ? "English Fonts (Most Used 2026)"
                  : "الخطوط اللاتينية (تغيّر الأرقام والنص الإنجليزي فقط)"
              }
            >
              {englishFonts.map((font) => (
                <option key={font.id} value={font.id}>
                  {font.label}
                </option>
              ))}
            </optgroup>
          </select>

          <div
            className="rounded-xl border border-border/70 bg-muted/30 px-4 py-3 text-sm text-foreground"
            style={{ fontFamily: activeFont.cssStack }}
          >
            <p className="font-semibold">
              {isEn
                ? "Welcome to your dashboard - 12,450 EGP"
                : "أهلاً بك في لوحة التحكم - 12,450 ج.م"}
            </p>
            <p className="text-xs text-muted-foreground mt-1" dir={isEn ? "rtl" : "ltr"}>
              {isEn
                ? "أهلاً بك في لوحة التحكم - 0123456789"
                : "Dashboard typography preview - 0123456789"}
            </p>
          </div>
        </div>
      </div>
    </>
  );
};
