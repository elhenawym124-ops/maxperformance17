import type { SidebarLayoutType } from "../types/layout";

export type SelectableSidebarLayout =
  | "polaris"
  | "three-tier"
  | "classic"
  | "app-dashboard"
  | "floating"
  | "minimal";

export interface SidebarLayoutOptionMeta {
  id: SelectableSidebarLayout;
  nameKey: string;
  fallbackNameAr: string;
  fallbackNameEn: string;
  descriptionKey: string;
  fallbackDescAr: string;
  fallbackDescEn: string;
  recommended?: boolean;
}

/**
 * Single source of truth for all active, selectable sidebar layouts across:
 * - /settings/sidebar (personal user layout override)
 * - /settings/company?tab=appearance (company default layout)
 * - /super-admin/default-sidebar (platform default for new companies)
 *
 * Note: "horizontal" is intentionally omitted from pickers per NAV-1
 * (desktop enforces vertical navigation and maps legacy "horizontal" -> "classic").
 */
export const UNIFIED_SIDEBAR_LAYOUT_OPTIONS: SidebarLayoutOptionMeta[] = [
  {
    id: "polaris",
    nameKey: "appDashboard.layoutOptions.polaris.name",
    fallbackNameAr: "Polaris (الموصى به)",
    fallbackNameEn: "Polaris (Recommended)",
    descriptionKey: "appDashboard.layoutOptions.polaris.description",
    fallbackDescAr: "قائمة سريعة مدمجة بفواصل دقيقة وبحث فوري Command ⌘K",
    fallbackDescEn: "Fast compact admin sidebar with hairline dividers and ⌘K search",
    recommended: true,
  },
  {
    id: "three-tier",
    nameKey: "appDashboard.layoutOptions.threeTier.name",
    fallbackNameAr: "القائمة ثلاثية المستويات",
    fallbackNameEn: "Three-Tier Dual Rail",
    descriptionKey: "appDashboard.layoutOptions.threeTier.description",
    fallbackDescAr: "شريط أيقونات رئيسي + قائمة فرعية جانبية قابلة للطي",
    fallbackDescEn: "Primary icon rail paired with a collapsible section panel",
  },
  {
    id: "classic",
    nameKey: "appDashboard.layoutOptions.classic.name",
    fallbackNameAr: "القائمة الكلاسيكية",
    fallbackNameEn: "Classic Sidebar",
    descriptionKey: "appDashboard.layoutOptions.classic.description",
    fallbackDescAr: "قائمة جانبية تقليدية بأقسام قابلة للطي والتوسيع",
    fallbackDescEn: "Traditional full-height sidebar with collapsible groups",
  },
  {
    id: "app-dashboard",
    nameKey: "appDashboard.layoutOptions.appDashboard.name",
    fallbackNameAr: "لوحة التطبيقات (Launchpad)",
    fallbackNameEn: "App Launchpad",
    descriptionKey: "appDashboard.layoutOptions.appDashboard.description",
    fallbackDescAr: "شبكة تطبيقات مجمعة مع قائمة مخصصة داخل كل تطبيق",
    fallbackDescEn: "App launcher grid with a focused sidebar inside each app",
  },
  {
    id: "floating",
    nameKey: "appDashboard.layoutOptions.floating.name",
    fallbackNameAr: "القائمة العائمة",
    fallbackNameEn: "Floating Sidebar",
    descriptionKey: "appDashboard.layoutOptions.floating.description",
    fallbackDescAr: "قائمة جانبية مؤطرة بحواف ناعمة ومفصولة عن الحافة",
    fallbackDescEn: "Framed rounded sidebar floating softly off the viewport edge",
  },
  {
    id: "minimal",
    nameKey: "appDashboard.layoutOptions.minimal.name",
    fallbackNameAr: "الشريط المصغر (أيقونات)",
    fallbackNameEn: "Minimal Icon Rail",
    descriptionKey: "appDashboard.layoutOptions.minimal.description",
    fallbackDescAr: "شريط أيقونات مدمج مع قوائم منبثقة لأقصى مساحة عمل",
    fallbackDescEn: "Compact icon strip with flyout menus for maximum workspace width",
  },
];

export const isSelectableSidebarLayout = (
  value: unknown,
): value is SelectableSidebarLayout =>
  UNIFIED_SIDEBAR_LAYOUT_OPTIONS.some((opt) => opt.id === value);

export const normalizeSelectableSidebarLayout = (
  value: unknown,
  fallback: SelectableSidebarLayout = "three-tier",
): SelectableSidebarLayout =>
  isSelectableSidebarLayout(value) ? value : fallback;

export const resolveLayoutLabel = (
  option: SidebarLayoutOptionMeta,
  t: (key: string) => string,
  isEn: boolean,
): string => {
  const translated = t(option.nameKey);
  if (translated && translated !== option.nameKey) return translated;
  return isEn ? option.fallbackNameEn : option.fallbackNameAr;
};

export const resolveLayoutDescription = (
  option: SidebarLayoutOptionMeta,
  t: (key: string) => string,
  isEn: boolean,
): string => {
  const translated = t(option.descriptionKey);
  if (translated && translated !== option.descriptionKey) return translated;
  return isEn ? option.fallbackDescEn : option.fallbackDescAr;
};

export const normalizeAnySidebarLayout = (
  value: unknown,
  fallback: SidebarLayoutType = "three-tier",
): SidebarLayoutType => {
  if (value === "horizontal" || value === "affiliate-demo") return value;
  return isSelectableSidebarLayout(value) ? value : fallback;
};
