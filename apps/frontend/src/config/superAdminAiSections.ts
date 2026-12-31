import type React from "react";
import { BarChart3, Bot, Database, Key, LayoutDashboard, ShieldAlert } from "lucide-react";

export interface AiSectionTab {
  path: string;
  label: string;
}

export interface AiSection {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** The menu opens the first tab. */
  tabs: [AiSectionTab, ...AiSectionTab[]];
}

/** The platform AI menu: one entry per section, its pages as tabs on top of the page. */
export const AI_SECTIONS: AiSection[] = [
  {
    label: "نظرة عامة",
    icon: LayoutDashboard,
    tabs: [{ path: "/super-admin/ai-overview", label: "نظرة عامة" }],
  },
  {
    label: "المفاتيح والموديلات",
    icon: Key,
    tabs: [
      { path: "/super-admin/ai-key-manager", label: "المفاتيح" },
      { path: "/super-admin/ai-key-logs", label: "سجل الاستخدام" },
      { path: "/super-admin/ai-playground", label: "تجربة الموديلات" },
      { path: "/super-admin/ai-image-generator-settings", label: "مولد الصور" },
      { path: "/super-admin/video-studio", label: "استوديو الفيديو" },
    ],
  },
  {
    label: "الوكلاء والأدوات",
    icon: Bot,
    tabs: [
      { path: "/super-admin/ai-templates", label: "القوالب" },
      { path: "/super-admin/ai-hub?tab=tools", label: "الأدوات" },
      { path: "/super-admin/ai-hub?tab=skills", label: "المهارات" },
      { path: "/super-admin/ai-hub?tab=review", label: "مراجعة الأدوات الجديدة" },
      { path: "/super-admin/ai-hub?tab=test", label: "تجربة وكيل" },
      { path: "/super-admin/ai-chat", label: "شات المساعد" },
      { path: "/super-admin/team-room", label: "غرفة الفريق" },
    ],
  },
  {
    label: "الجودة والأعطال",
    icon: ShieldAlert,
    tabs: [
      { path: "/super-admin/ai-incidents", label: "أعطال الوكلاء" },
      { path: "/super-admin/ai-hub?tab=platform-requests", label: "طلبات المنصة" },
    ],
  },
  {
    label: "المعرفة",
    icon: Database,
    tabs: [
      { path: "/super-admin/product-embeddings", label: "تضمين المنتجات" },
      { path: "/super-admin/ai-hub?tab=rag", label: "مختبر RAG" },
      { path: "/super-admin/visual-search-logs", label: "البحث البصري" },
    ],
  },
  {
    label: "التكلفة والتسعير",
    icon: BarChart3,
    tabs: [
      { path: "/super-admin/ai-consumption", label: "استهلاك الشركات" },
      { path: "/super-admin/ai-pricing", label: "التسعير والكريدت" },
    ],
  },
];

const HUB = "/super-admin/ai-hub";

/** The section and tab a page belongs to; pages under a tab (one template, one skill) count as that tab. */
export const findAiSection = (pathname: string, search = "") => {
  const path = pathname.replace(/\/+$/, "");
  const hubTab = path.startsWith(`${HUB}/skills/`) ? "skills" : new URLSearchParams(search).get("tab") || "tools";
  const target = path === HUB || path.startsWith(`${HUB}/`) ? `${HUB}?tab=${hubTab}` : path;

  for (const section of AI_SECTIONS) {
    const tab = section.tabs.find((item) => target === item.path || target.startsWith(`${item.path}/`));
    if (tab) return { section, tab };
  }
  return null;
};

/** Where the shared tools and skills pages lead, for the platform team and for a company. */
export const aiHubPaths = (pathname: string) =>
  pathname.startsWith("/super-admin/")
    ? { hub: HUB, tryAgent: `${HUB}?tab=test` }
    : { hub: "/admin/ai-hub", tryAgent: "/admin/agent-profiles?tab=chat" };
