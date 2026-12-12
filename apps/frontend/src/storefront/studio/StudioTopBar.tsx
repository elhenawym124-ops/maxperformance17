import React, { useState } from "react";
import {
  ArrowLeftIcon,
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  ComputerDesktopIcon,
  DevicePhoneMobileIcon,
  DeviceTabletIcon,
  EyeIcon,
  CheckCircleIcon,
  ArrowPathIcon,
  AdjustmentsHorizontalIcon,
  SparklesIcon,
  MinusIcon,
  PlusIcon,
  ChevronDownIcon,
  CheckIcon,
  ClockIcon,
  Cog6ToothIcon,
  ArrowDownTrayIcon,
  EllipsisHorizontalIcon,
} from "@heroicons/react/24/outline";
import type { StudioDeviceMode, StudioZoomLevel, StudioPageDefinition, PageStyleScope } from "./StudioTypes";
import { StudioPageSelector } from "./StudioPageSelector";
import { StudioPageStylePopover } from "./StudioPageStylePopover";

interface StudioTopBarProps {
  storeName?: string;
  themeName: string;
  activePageKey: string;
  customPages?: StudioPageDefinition[];
  onOpenCreatePageModal?: () => void;
  onDeletePage?: (pageKey: string) => void;
  onDuplicatePage?: (pageKey: string) => void;
  onRenamePage?: (pageKey: string, newTitle: string, newSlug?: string) => void;
  existingSlugs?: string[];
  pageStyle?: PageStyleScope;
  onApplyPageStylePreset?: (presetId: string) => void;
  onUpdatePageStyle?: (partial: Partial<PageStyleScope>) => void;
  onResetPageStyle?: () => void;
  pageStatus?: "published" | "draft";
  onOpenPageSettings?: () => void;
  deviceMode: StudioDeviceMode;
  hasPendingChanges: boolean;
  canUndo: boolean;
  canRedo: boolean;
  saving: boolean;
  previewUrl?: string;
  zoomLevel?: StudioZoomLevel;
  onZoomChange?: (zoom: StudioZoomLevel) => void;
  onFitWidth?: () => void;
  showSpacingOverlay?: boolean;
  onToggleSpacingOverlay?: () => void;
  isInspectorOpen?: boolean;
  onToggleInspector?: () => void;
  isLeftDrawerOpen?: boolean;
  onToggleLeftDrawer?: () => void;
  onBack: () => void;
  onPageChange: (pageKey: string) => void;
  onDeviceChange: (mode: StudioDeviceMode) => void;
  onUndo: () => void;
  onRedo: () => void;
  onDiscard?: () => void;
  onSave: () => void;
  onOpenPreview: () => void;
  isHistoryOpen?: boolean;
  onToggleHistory?: () => void;
  onPublish?: () => void;
  onOpenExportImport?: () => void;
  onOpenThemeBuilder?: () => void;
  canEdit?: boolean;
  canPublish?: boolean;
  readOnly?: boolean;
  /** Visible label of the primary (blue) action. Defaults to "حفظ". */
  primaryActionLabel?: string;
  activeEditors?: Array<{ sessionId: string; userName: string; pageKey: string }>;
}

export const StudioTopBar: React.FC<StudioTopBarProps> = ({
  activePageKey,
  customPages,
  onOpenCreatePageModal,
  onDeletePage,
  onDuplicatePage,
  onRenamePage,
  existingSlugs,
  pageStyle,
  onApplyPageStylePreset,
  onUpdatePageStyle,
  onResetPageStyle,
  pageStatus = "published",
  onOpenPageSettings,
  deviceMode,
  hasPendingChanges,
  canUndo,
  canRedo,
  saving,
  zoomLevel = 1,
  onZoomChange,
  onFitWidth,
  showSpacingOverlay = true,
  onToggleSpacingOverlay,
  isInspectorOpen = false,
  onToggleInspector,
  isLeftDrawerOpen = false,
  onToggleLeftDrawer,
  onBack,
  onPageChange,
  onDeviceChange,
  onUndo,
  onRedo,
  onSave,
  onOpenPreview,
  onToggleHistory,
  onPublish,
  onOpenExportImport,
  onOpenThemeBuilder,
  canEdit = true,
  canPublish = true,
  readOnly = false,
  primaryActionLabel = "حفظ",
  activeEditors = [],
}) => {  const [isZoomMenuOpen, setIsZoomMenuOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);

  const hasSecondaryActions = Boolean(
    onToggleHistory || onOpenExportImport || onOpenPreview || onOpenThemeBuilder,
  );
  const primaryDisabled = saving || canPublish === false || canEdit === false || readOnly === true;
  const primaryTitle =
    canPublish === false
      ? "ليس لديك صلاحية حفظ التعديلات"
      : canEdit === false || readOnly === true
        ? "وضع المشاهدة فقط"
        : "حفظ التعديلات على المتجر الآن (الحفظ التلقائي مفعّل أيضًا)";

  const secondaryBtnClass =
    "flex h-7 sm:h-8 items-center gap-1 rounded-lg border border-[#32353b] bg-[#202226] px-2 sm:px-2.5 text-xs font-semibold text-[#e8eaee] hover:bg-[#282b30] hover:text-white transition-colors";

  const closeMoreMenu = () => setIsMoreMenuOpen(false);

  return (
    <header className="sticky top-0 z-50 flex h-[50px] sm:h-[52px] w-full shrink-0 items-center gap-1 border-b border-[#0c0d0f] bg-[#17181c] px-1.5 sm:px-2 text-[#e8eaee] select-none sm:gap-1.5">
      {/* 1. Start cluster (RTL: right edge) — identity, page context, zoom */}
      <div className="flex min-w-0 shrink-0 items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg p-1.5 text-[#9ba0a8] hover:bg-[#202226] hover:text-white transition-colors"
          title="العودة لإعدادات المتجر"
        >
          <ArrowLeftIcon className="h-4 w-4 rtl:rotate-180" />
        </button>

        {/* Brand mark — only where there is room */}
        <div className="hidden 2xl:flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8] text-[13px] font-black text-white shadow-sm font-sans">
          م
        </div>

        <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
          <StudioPageSelector
            activePageKey={activePageKey}
            onPageChange={onPageChange}
            customPages={customPages}
            onOpenCreatePageModal={onOpenCreatePageModal}
            onDeletePage={onDeletePage}
            onDuplicatePage={onDuplicatePage}
            onRenamePage={onRenamePage}
            existingSlugs={existingSlugs}
          />
          {onApplyPageStylePreset && (
            <div className="hidden xl:flex">
              <StudioPageStylePopover
                activePageKey={activePageKey}
                pageStyle={pageStyle}
                onApplyPreset={onApplyPageStylePreset}
                onUpdateStyle={onUpdatePageStyle || (() => {})}
                onResetStyle={onResetPageStyle || (() => {})}
              />
            </div>
          )}
          {onOpenPageSettings && (
            <button
              type="button"
              data-testid="studio-page-settings-button"
              onClick={onOpenPageSettings}
              className="flex h-7 sm:h-8 items-center gap-1 rounded-lg border border-[#32353b] bg-[#202226] px-2 text-xs font-semibold text-[#e8eaee] hover:bg-[#282b30] hover:text-white transition-colors"
              title="إعدادات الصفحة (SEO والنشر)"
            >
              <Cog6ToothIcon className="h-3.5 w-3.5 text-[#9ba0a8]" />
              <span className="hidden xl:inline">إعدادات الصفحة</span>
            </button>
          )}
          <span
            data-testid="studio-page-status-badge"
            className={`hidden xl:flex items-center gap-1 rounded-md px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold transition-all ${
              pageStatus === "draft"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
            }`}
            title={pageStatus === "draft" ? "الصفحة مخفية من قوائم المتجر" : "الصفحة ظاهرة في قوائم المتجر"}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                pageStatus === "draft" ? "bg-amber-400" : "bg-emerald-400"
              }`}
            />
            <span>{pageStatus === "draft" ? "مخفية" : "ظاهرة"}</span>
          </span>
        </div>

        {/* Mobile panels trigger — the only entry to panels below md */}
        {onToggleLeftDrawer && (
          <button
            type="button"
            onClick={onToggleLeftDrawer}
            aria-label="إضافة عناصر وأقسام"
            className={`flex md:hidden h-7 items-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold transition-all ${
              isLeftDrawerOpen
                ? "bg-[#2b6cf6] text-white"
                : "bg-[#202226] text-[#9ba0a8] hover:text-white"
            }`}
            title="إضافة عناصر وأقسام"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">عناصر</span>
          </button>
        )}

        {/* Zoom (large screens only) */}
        {onZoomChange && (
          <div className="relative hidden lg:flex items-center gap-0.5 rounded-lg bg-[#202226] p-0.5 border border-[#2c2f35] shrink-0">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(0.25, Math.round((zoomLevel - 0.1) * 10) / 10))}
              disabled={zoomLevel <= 0.25}
              className="flex h-6 w-6 items-center justify-center rounded-md text-[#9ba0a8] hover:bg-[#2a2d33] hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors"
              title="تصغير الزوم (Ctrl+-)"
            >
              <MinusIcon className="h-3 w-3" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setIsZoomMenuOpen((prev) => !prev)}
                onDoubleClick={() => onZoomChange(1)}
                aria-haspopup="menu"
                aria-expanded={isZoomMenuOpen}
                className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[10.5px] font-mono tabular-nums text-[#c3c7cd] hover:bg-[#2a2d33] hover:text-white transition-colors"
                title="خيارات الزوم (اضغط لعرض القائمة، أو انقر مزدوجاً لإعادة 100%)"
              >
                <span>{Math.round(zoomLevel * 100)}%</span>
                <ChevronDownIcon className="h-2.5 w-2.5 text-[#7e848d]" />
              </button>

              {isZoomMenuOpen && (
                <>
                  <div className="fixed inset-0 z-50" onClick={() => setIsZoomMenuOpen(false)} />
                  <div
                    className="absolute top-full start-0 mt-1 z-50 w-36 rounded-lg border border-[#32353b] bg-[#1d1f24] p-1 shadow-xl text-[11px]"
                    dir="rtl"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onZoomChange(1);
                        setIsZoomMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-md px-2 py-1 text-start text-[#e8eaee] hover:bg-[#2b6cf6] hover:text-white transition-colors font-medium"
                    >
                      <span>إعادة 100%</span>
                      <span className="text-[9.5px] text-[#7e848d] font-mono">Ctrl+0</span>
                    </button>
                    {onFitWidth && (
                      <button
                        type="button"
                        onClick={() => {
                          onFitWidth();
                          setIsZoomMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-md px-2 py-1 text-start text-[#e8eaee] hover:bg-[#2b6cf6] hover:text-white transition-colors"
                      >
                        <span>ملاءمة العرض</span>
                        <span className="text-[9.5px] text-[#7e848d]">Fit</span>
                      </button>
                    )}
                    <div className="my-1 border-t border-[#2a2d33]" />
                    {[2, 1.5, 1.25, 1, 0.75, 0.5, 0.25].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          onZoomChange(preset);
                          setIsZoomMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-start transition-colors ${
                          Math.round(zoomLevel * 100) === Math.round(preset * 100)
                            ? "bg-[#2b6cf6]/20 text-[#60a5fa] font-bold"
                            : "text-[#c3c7cd] hover:bg-[#2a2d33] hover:text-white"
                        }`}
                      >
                        <span className="font-mono tabular-nums">{Math.round(preset * 100)}%</span>
                        {Math.round(zoomLevel * 100) === Math.round(preset * 100) && (
                          <CheckIcon className="h-3 w-3 text-[#60a5fa]" />
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => onZoomChange(Math.min(2.0, Math.round((zoomLevel + 0.1) * 10) / 10))}
              disabled={zoomLevel >= 2.0}
              className="flex h-6 w-6 items-center justify-center rounded-md text-[#9ba0a8] hover:bg-[#2a2d33] hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors"
              title="تكبير الزوم (Ctrl+=)"
            >
              <PlusIcon className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* 2. Middle cluster — tools that never hide the primary action; scrolls on narrow screens */}
      <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overflow-y-hidden pb-0.5 sm:gap-1.5">
        {/* Active editors (other tabs/sessions only; your own session is filtered out) */}
        {activeEditors && activeEditors.length > 0 && (
          <div
            data-testid="studio-active-editors-indicator"
            className="flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-950/40 px-2 sm:px-2.5 py-0.5 text-[10.5px] text-emerald-300"
            title={`محررون نشطون على هذه الصفحة: ${activeEditors.map((e) => e.userName).join(", ")}`}
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-[10px] text-emerald-400/80">بيعدّل الآن:</span>
            <span className="font-bold truncate max-w-[120px] sm:max-w-[200px]">
              {activeEditors.map((e) => e.userName).join("، ")}
            </span>
          </div>
        )}

        {/* Save state (announced to assistive tech) */}
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="flex shrink-0 items-center gap-1 sm:gap-1.5 rounded-lg bg-[#1e2430] px-1.5 sm:px-2.5 py-1 text-[11px] font-medium text-[#8fa4c8]"
          title={
            saving
              ? "جارٍ الحفظ…"
              : hasPendingChanges
                ? "تعديلات لم تُحفظ بعد"
                : "محفوظ تلقائيًا"
          }
        >
          {saving ? (
            <>
              <ArrowPathIcon className="h-3.5 w-3.5 animate-spin text-[#3b82f6]" />
              <span className="hidden xl:inline">جارٍ الحفظ…</span>
            </>
          ) : hasPendingChanges ? (
            <>
              <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
              <span className="hidden xl:inline text-amber-300">تعديلات غير محفوظة</span>
            </>
          ) : (
            <>
              <CheckCircleIcon className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden xl:inline text-emerald-300">محفوظ تلقائيًا</span>
            </>
          )}
          <span className="sr-only">
            {saving
              ? "جارٍ حفظ التعديلات"
              : hasPendingChanges
                ? "توجد تعديلات غير محفوظة"
                : "جميع التعديلات محفوظة"}
          </span>
        </div>

        {/* Responsive breakpoints */}
        <div className="flex shrink-0 items-center gap-0.5 rounded-xl border border-[#2a2d33] bg-[#1d1f24] p-0.5 sm:gap-1 sm:p-1">
          <button
            type="button"
            onClick={() => onDeviceChange("desktop")}
            className={`flex h-6 sm:h-7 items-center gap-1 rounded-lg px-1.5 sm:px-2 text-xs font-semibold transition-all ${
              deviceMode === "desktop"
                ? "bg-[#34383f] text-white shadow-xs"
                : "text-[#9ba0a8] hover:text-[#e8eaee]"
            }`}
            aria-pressed={deviceMode === "desktop"}
            title="سطح المكتب (1200px)"
          >
            <ComputerDesktopIcon className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">سطح المكتب</span>
            <span
              className={`hidden 2xl:inline rounded px-1.5 py-0.5 text-[9.5px] font-mono tabular-nums ${
                deviceMode === "desktop" ? "bg-[#464b54] text-[#d5d9df]" : "bg-[#2a2d33] text-[#808791]"
              }`}
            >
              1200
            </span>
          </button>

          <button
            type="button"
            onClick={() => onDeviceChange("tablet")}
            className={`flex h-6 sm:h-7 items-center gap-1 rounded-lg px-1.5 sm:px-2 text-xs font-semibold transition-all ${
              deviceMode === "tablet"
                ? "bg-[#34383f] text-white shadow-xs"
                : "text-[#9ba0a8] hover:text-[#e8eaee]"
            }`}
            aria-pressed={deviceMode === "tablet"}
            title="شاشة تابلت (768px)"
          >
            <DeviceTabletIcon className="h-3.5 w-3.5" />
            <span
              className={`hidden 2xl:inline rounded px-1.5 py-0.5 text-[9.5px] font-mono tabular-nums ${
                deviceMode === "tablet" ? "bg-[#464b54] text-[#d5d9df]" : "bg-[#2a2d33] text-[#808791]"
              }`}
            >
              768
            </span>
          </button>

          <button
            type="button"
            onClick={() => onDeviceChange("mobile")}
            className={`flex h-6 sm:h-7 items-center gap-1 rounded-lg px-1.5 sm:px-2 text-xs font-semibold transition-all ${
              deviceMode === "mobile"
                ? "bg-[#34383f] text-white shadow-xs"
                : "text-[#9ba0a8] hover:text-[#e8eaee]"
            }`}
            aria-pressed={deviceMode === "mobile"}
            title="هاتف جوال (375px)"
          >
            <DevicePhoneMobileIcon className="h-3.5 w-3.5" />
            <span
              className={`hidden 2xl:inline rounded px-1.5 py-0.5 text-[9.5px] font-mono tabular-nums ${
                deviceMode === "mobile" ? "bg-[#464b54] text-[#d5d9df]" : "bg-[#2a2d33] text-[#808791]"
              }`}
            >
              375
            </span>
          </button>
        </div>

        {/* Spacing overlay toggle */}
        {onToggleSpacingOverlay && (
          <button
            type="button"
            data-testid="toggle-spacing-overlay-btn"
            onClick={onToggleSpacingOverlay}
            aria-pressed={showSpacingOverlay}
            className={`hidden sm:flex shrink-0 h-7 sm:h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors ${
              showSpacingOverlay
                ? "bg-[#26312a] text-[#3faa6f] border border-[#3faa6f]/30"
                : "text-[#9ba0a8] hover:bg-[#202226] hover:text-white"
            }`}
            title={showSpacingOverlay ? "إخفاء محدد المسافات الملوّن" : "إظهار محدد المسافات الملوّن"}
          >
            <span className="h-2 w-2 rounded-full bg-[#3faa6f]" />
            <span className="hidden xl:inline">المسافات</span>
          </button>
        )}

        {/* Undo / Redo */}
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo || canEdit === false || readOnly === true}
          className="hidden sm:flex shrink-0 h-7 sm:h-8 w-7 sm:w-8 items-center justify-center rounded-lg text-[#c3c7cd] hover:bg-[#202226] disabled:opacity-30 disabled:cursor-not-allowed"
          title="تراجع (Ctrl+Z)"
        >
          <ArrowUturnLeftIcon className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo || canEdit === false || readOnly === true}
          className="hidden sm:flex shrink-0 h-7 sm:h-8 w-7 sm:w-8 items-center justify-center rounded-lg text-[#c3c7cd] hover:bg-[#202226] disabled:opacity-30 disabled:cursor-not-allowed"
          title="إعادة (Ctrl+Y)"
        >
          <ArrowUturnRightIcon className="h-3.5 w-3.5" />
        </button>

        {/* Inspector toggle */}
        {onToggleInspector && (
          <button
            type="button"
            onClick={onToggleInspector}
            aria-pressed={isInspectorOpen}
            className={`flex shrink-0 h-7 sm:h-8 items-center gap-1 rounded-lg px-1.5 sm:px-2 text-[11px] font-medium transition-colors ${
              isInspectorOpen
                ? "bg-[#2b6cf6]/20 text-[#60a5fa] border border-[#2b6cf6]/40"
                : "text-[#9ba0a8] hover:bg-[#202226] hover:text-white"
            }`}
            title={isInspectorOpen ? "إخفاء لوحة الفاحص" : "إظهار لوحة الفاحص"}
          >
            <AdjustmentsHorizontalIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">الفاحص</span>
          </button>
        )}

        {/* Secondary actions stay inline only when the viewport can afford them */}
        {hasSecondaryActions && (
          <div className="hidden min-[1800px]:flex shrink-0 items-center gap-1 sm:gap-1.5">
            {onToggleHistory && (
              <button
                type="button"
                data-testid="studio-history-button"
                onClick={onToggleHistory}
                className={secondaryBtnClass}
                title="سجل الإصدارات والاسترجاع"
              >
                <ClockIcon className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">السجل</span>
              </button>
            )}
            {onOpenThemeBuilder && (
              <button
                type="button"
                data-testid="studio-theme-builder-button"
                onClick={onOpenThemeBuilder}
                className={secondaryBtnClass}
                title="محرر الهوية البصرية المتقدم"
              >
                <SparklesIcon className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">الهوية</span>
              </button>
            )}
            {onOpenExportImport && (
              <button
                type="button"
                data-testid="studio-export-import-button"
                onClick={onOpenExportImport}
                className={secondaryBtnClass}
                title="تصدير واستيراد الصفحة"
              >
                <ArrowDownTrayIcon className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">تصدير/استيراد</span>
              </button>
            )}
            {onOpenPreview && (
              <button
                type="button"
                onClick={onOpenPreview}
                className={secondaryBtnClass}
                title="معاينة المتجر في تبويب مستقل"
              >
                <EyeIcon className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">معاينة</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 3. End cluster — overflow menu + primary action (never clipped) */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        {hasSecondaryActions && (
          <div className="relative min-[1800px]:hidden">
            <button
              type="button"
              data-testid="studio-more-actions"
              onClick={() => setIsMoreMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={isMoreMenuOpen}
              className="flex h-7 sm:h-8 w-7 sm:w-8 items-center justify-center rounded-lg border border-[#32353b] bg-[#202226] text-[#c3c7cd] hover:bg-[#282b30] hover:text-white transition-colors"
              title="أدوات إضافية"
              aria-label="أدوات إضافية"
            >
              <EllipsisHorizontalIcon className="h-4 w-4" />
            </button>
            {isMoreMenuOpen && (
              <>
                <div className="fixed inset-0 z-[55]" onClick={closeMoreMenu} />
                <div
                  role="menu"
                  dir="rtl"
                  className="absolute top-full end-0 mt-1 z-[60] w-56 rounded-lg border border-[#32353b] bg-[#1d1f24] p-1 shadow-2xl text-[11px]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMoreMenu();
                      onUndo();
                    }}
                    disabled={!canUndo || canEdit === false || readOnly === true}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[#e8eaee] hover:bg-[#2a2d33] disabled:opacity-40 sm:hidden"
                  >
                    <ArrowUturnLeftIcon className="h-3.5 w-3.5" />
                    <span>تراجع</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMoreMenu();
                      onRedo();
                    }}
                    disabled={!canRedo || canEdit === false || readOnly === true}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[#e8eaee] hover:bg-[#2a2d33] disabled:opacity-40 sm:hidden"
                  >
                    <ArrowUturnRightIcon className="h-3.5 w-3.5" />
                    <span>إعادة</span>
                  </button>
                  {onToggleSpacingOverlay && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeMoreMenu();
                        onToggleSpacingOverlay();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[#e8eaee] hover:bg-[#2a2d33] sm:hidden"
                    >
                      <AdjustmentsHorizontalIcon className="h-3.5 w-3.5" />
                      <span>{showSpacingOverlay ? "إخفاء المسافات" : "إظهار المسافات"}</span>
                    </button>
                  )}
                  {onToggleHistory && (
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="studio-more-history"
                      onClick={() => {
                        closeMoreMenu();
                        onToggleHistory();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[#e8eaee] hover:bg-[#2a2d33]"
                    >
                      <ClockIcon className="h-3.5 w-3.5" />
                      <span>سجل الإصدارات</span>
                    </button>
                  )}
                  {onOpenThemeBuilder && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeMoreMenu();
                        onOpenThemeBuilder();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[#e8eaee] hover:bg-[#2a2d33]"
                    >
                      <SparklesIcon className="h-3.5 w-3.5" />
                      <span>الهوية البصرية المتقدمة</span>
                    </button>
                  )}
                  {onOpenExportImport && (
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="studio-more-export-import"
                      onClick={() => {
                        closeMoreMenu();
                        onOpenExportImport();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[#e8eaee] hover:bg-[#2a2d33]"
                    >
                      <ArrowDownTrayIcon className="h-3.5 w-3.5" />
                      <span>تصدير / استيراد</span>
                    </button>
                  )}
                  {onOpenPreview && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeMoreMenu();
                        onOpenPreview();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[#e8eaee] hover:bg-[#2a2d33]"
                    >
                      <EyeIcon className="h-3.5 w-3.5" />
                      <span>معاينة المتجر</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        <button
          type="button"
          data-testid="studio-publish-button"
          onClick={onPublish || onSave}
          disabled={primaryDisabled}
          aria-busy={saving}
          className="flex h-7 sm:h-8 shrink-0 items-center gap-1 rounded-lg bg-[#2b6cf6] px-2.5 sm:px-4 text-xs font-bold text-white shadow-md hover:bg-[#1d5ce6] active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          title={primaryTitle}
        >
          {saving ? (
            <>
              <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />
              <span className="hidden sm:inline">جارٍ الحفظ…</span>
            </>
          ) : (
            <span>{primaryActionLabel}</span>
          )}
        </button>
      </div>
    </header>
  );
};

export default StudioTopBar;
