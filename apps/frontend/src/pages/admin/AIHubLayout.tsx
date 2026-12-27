import React, { useLayoutEffect, useState, useEffect } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Bot, Building2 } from "lucide-react";
import { useAuth } from "../../hooks/useAuthSimple";
import { apiClient } from "../../services/apiClient";

import ChannelRoutingPage from "./ChannelRoutingPage";
import AgentSkillsPage from "./AgentSkillsPage";
import AgentToolsPage from "./AgentToolsPage";
import AIIgnoreListPage from "./AIIgnoreListPage";
const HandoverSettingsPage = React.lazy(() => import("./HandoverSettingsPage"));
const SuperAdminAiIncidentsPage = React.lazy(() => import("../super-admin/ai-incidents/SuperAdminAiIncidentsPage"));
const CapabilityCoveragePage = React.lazy(() => import("./CapabilityCoveragePage"));

const TABS = [
  { key: "coverage", labelKey: "aiHub.tabs.coverage" },
  { key: "skills", labelKey: "aiHub.tabs.skills" },
  { key: "tools", labelKey: "aiHub.tabs.tools" },
  { key: "incidents", labelKey: "aiHub.tabs.incidents" },
  { key: "routing", labelKey: "aiHub.tabs.routing" },
  { key: "handover", labelKey: "aiHub.tabs.handover" },
  { key: "ignoreList", labelKey: "aiHub.tabs.ignoreList" },
] as const;

interface Company { id: string; name: string }

/** The platform team works on these from its own hub, on any company. */
const PLATFORM_PAGES: Record<string, string> = {
  coverage: "/super-admin/ai-hub?tab=review",
  skills: "/super-admin/ai-hub?tab=skills",
  tools: "/super-admin/ai-hub?tab=tools",
  test: "/super-admin/ai-hub?tab=test",
  rag: "/super-admin/ai-hub?tab=rag",
  incidents: "/super-admin/ai-incidents",
};

export default function AIHubLayout() {
  const [searchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") || "coverage";
  const { t } = useTranslation();
  const { user } = useAuth();
  const isSuper = user?.role === "SUPER_ADMIN";

  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");

  useEffect(() => {
    if (!isSuper) return;
    (async () => {
      try {
        const { data }: { data: { success: boolean; companies?: Company[] } } =
          await apiClient.get("/super-admin/companies/quick-list");
        if (data.success) setCompanies(data.companies || []);
      } catch {
        // Company quick-list is only needed for super-admin scoping.
      }
    })();
  }, [isSuper]);

  const currentTab = TABS.some((t) => t.key === activeTab) ? activeTab : "coverage";
  const platformPage = isSuper ? PLATFORM_PAGES[activeTab] || PLATFORM_PAGES[currentTab] : undefined;

  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>(".app-shell-content");
    if (el) { el.style.overflow = "hidden"; el.style.padding = "0"; el.style.display = "flex"; el.style.flexDirection = "column"; }
    const w = document.querySelector<HTMLElement>(".motion-safe\\:animate-fade-in");
    if (w) { w.style.display = "flex"; w.style.flex = "1"; w.style.minHeight = "0"; }
    const saMain = document.querySelector<HTMLElement>("main.flex-1");
    if (saMain && !el) { saMain.style.overflow = "hidden"; }
    const saWrap = saMain?.querySelector<HTMLElement>("div.w-full");
    if (saWrap && !el) { saWrap.style.padding = "0"; saWrap.style.display = "flex"; saWrap.style.flex = "1"; saWrap.style.minHeight = "0"; }
    return () => {
      if (el) { el.style.overflow = ""; el.style.padding = ""; el.style.display = ""; el.style.flexDirection = ""; }
      if (w) { w.style.display = ""; w.style.flex = ""; w.style.minHeight = ""; }
      if (saMain && !el) { saMain.style.overflow = ""; }
      if (saWrap && !el) { saWrap.style.padding = ""; saWrap.style.display = ""; saWrap.style.flex = ""; saWrap.style.minHeight = ""; }
    };
  }, []);

  if (platformPage) return <Navigate to={platformPage} replace />;

  return (
    <div className="w-full flex flex-col flex-1 min-h-0 overflow-hidden pb-16 lg:pb-0 bg-background text-foreground font-sans">
      {/* Top Cockpit Control Bar */}
      <div className="border-b border-border/80 bg-card sticky top-0 z-40 shadow-xs">
        <div className="px-3 pt-2.5 sm:px-6 sm:pt-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center border border-primary/20 shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-foreground">
                منظومة وكلاء الذكاء الاصطناعي
              </h1>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-muted/30 text-muted-foreground border border-border/70">
                AI Hub
              </span>
              {isSuper && (
                <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-warning/10 text-warning dark:text-warning border border-warning/20">
                  Super Admin
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Routing and handover always act on the signed-in company, so they show no picker. */}
        {isSuper && currentTab === "ignoreList" && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border/70 px-3 py-2 sm:gap-3 sm:px-6">
            <div className="flex items-center gap-1.5 shrink-0">
              <Building2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="text-xs font-medium text-foreground">{t("aiHub.company", "الشركة:")}:</span>
            </div>
            <select
              value={selectedCompanyId}
              onChange={(e) => setSelectedCompanyId(e.target.value)}
              className="h-8 rounded-lg border border-border/80 bg-background px-2.5 text-xs min-w-[180px] sm:min-w-[220px] text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
            >
              <option value="">{t("aiHub.selectCompany", "-- اختر شركة للتدقيق --")}</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Surface Canvas */}
      <div className="flex-1 bg-background overflow-hidden flex flex-col min-h-0">
        <React.Suspense fallback={
          <div className="flex h-[400px] items-center justify-center text-muted-foreground text-xs font-mono">
            <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin me-2" />
            جاري تهيئة مساحة العمل...
          </div>
        }>
          {currentTab === "coverage" && <div className="h-full overflow-y-auto"><CapabilityCoveragePage /></div>}
          {currentTab === "skills" && <div className="h-full overflow-y-auto"><AgentSkillsPage /></div>}
          {currentTab === "tools" && <div className="h-full overflow-y-auto"><AgentToolsPage /></div>}
          {currentTab === "incidents" && <SuperAdminAiIncidentsPage />}
          {currentTab === "routing" && <div className="h-full overflow-y-auto"><ChannelRoutingPage /></div>}
          {currentTab === "handover" && (
            <div className="h-full overflow-y-auto">
              <HandoverSettingsPage />
            </div>
          )}
          {currentTab === "ignoreList" && (
            <div className="h-full overflow-y-auto">
              <AIIgnoreListPage companyId={isSuper ? selectedCompanyId || undefined : undefined} />
            </div>
          )}
        </React.Suspense>
      </div>
    </div>
  );
}
