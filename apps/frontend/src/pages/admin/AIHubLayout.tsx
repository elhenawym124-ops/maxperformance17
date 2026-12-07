import React, { useLayoutEffect, useRef, useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Bot, Building2, Send, Loader2, Sparkles, Layers } from "lucide-react";
import { useAuth } from "../../hooks/useAuthSimple";
import { apiClient } from "../../services/apiClient";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";

import ChannelRoutingPage from "./ChannelRoutingPage";
import AgentSkillsPage from "./AgentSkillsPage";
import AgentToolsPage from "./AgentToolsPage";
import AIIgnoreListPage from "./AIIgnoreListPage";
const AgenticRAGLab = React.lazy(() => import("./AgenticRAGLab"));
const WebChatWidgetPage = React.lazy(() => import("./WebChatWidgetPage"));
const AgentTrainingPage = React.lazy(() => import("./AgentTrainingPage"));
const HandoverSettingsPage = React.lazy(() => import("./HandoverSettingsPage"));
const SuperAdminAiIncidentsPage = React.lazy(() => import("../super-admin/ai-incidents/SuperAdminAiIncidentsPage"));
const CapabilityCoveragePage = React.lazy(() => import("./CapabilityCoveragePage"));

const TABS = [
  { key: "coverage", labelKey: "aiHub.tabs.coverage" },
  { key: "train", labelKey: "aiHub.tabs.train" },
  { key: "widget", labelKey: "aiHub.tabs.widget" },
  { key: "skills", labelKey: "aiHub.tabs.skills" },
  { key: "tools", labelKey: "aiHub.tabs.tools" },
  { key: "incidents", labelKey: "aiHub.tabs.incidents" },
  { key: "routing", labelKey: "aiHub.tabs.routing" },
  { key: "handover", labelKey: "aiHub.tabs.handover" },
  { key: "ignoreList", labelKey: "aiHub.tabs.ignoreList" },
  { key: "test", labelKey: "aiHub.tabs.test", superOnly: true },
  { key: "rag", labelKey: "aiHub.tabs.rag", superOnly: true },
] as const;

interface Company { id: string; name: string }

interface SandboxAgent {
  id?: string;
  agentId?: string;
  name?: string;
  label?: string;
}

function AgentTestTab({ companyId }: { companyId: string }) {
  const { t: t2 } = useTranslation();
  const [agents, setAgents] = useState<SandboxAgent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState("");
  const [message, setMessage] = useState("");
  const [response, setResponse] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!companyId) return;
    (async () => {
      try {
        const res = await fetch(buildApiUrl(`ai-sandbox/agents?companyId=${encodeURIComponent(companyId)}`), {
          headers: tokenManager.createAuthHeaders(),
        });
        const data = await res.json();
        if (data.success) setAgents(data.agents || []);
      } catch {
        // Sandbox agent list is optional; the tab still renders a manual selector.
      }
    })();
  }, [companyId]);

  const handleSend = async () => {
    if (!selectedAgent || !message.trim()) return;
    setLoading(true); setResponse("");
    try {
      const res = await fetch(buildApiUrl("ai-sandbox/chat"), {
        method: "POST",
        headers: { ...tokenManager.createAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: selectedAgent, message: message.trim(),
          sessionId: `super-admin-test-${companyId}-${Date.now()}`,
          companyId,
        }),
      });
      const data = await res.json();
      setResponse(data.response || data.message || JSON.stringify(data, null, 2));
    } catch (err) { setResponse("Error: " + (err instanceof Error ? err.message : String(err))); }
    finally { setLoading(false); }
  };

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-4xl" dir="rtl">
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-foreground">{t2("aiHub.test.agent", "الوكيل المستهدف:")}</label>
        <select value={selectedAgent} onChange={(e) => setSelectedAgent(e.target.value)}
          className="h-9 rounded-lg border border-border/80 bg-background px-3 text-xs min-w-[220px] text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary">
          <option value="">{t2("aiHub.test.selectAgent", "-- اختر الوكيل --")}</option>
          {agents.map((a) => (
            <option key={a.id || a.agentId} value={a.id || a.agentId}>
              {a.name || a.label || a.agentId}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-foreground">{t2("aiHub.test.message", "رسالة التجربة:")}</label>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)}
          className="w-full h-24 rounded-lg border border-border/80 bg-background p-3 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary leading-relaxed"
          placeholder={t2("aiHub.test.messagePlaceholder", "اكتب رسالة لمحاكاة رد الوكيل...")} />
      </div>
      <button onClick={handleSend} disabled={loading || !selectedAgent || !message.trim()}
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors shadow-xs active:scale-97 cursor-pointer">
        {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
        {t2("aiHub.test.send", "إرسال واستقبال الرد")}
      </button>
      {response && (
        <div className="rounded-xl border border-border/80 bg-card p-4 shadow-xs">
          <pre className="whitespace-pre-wrap text-xs font-mono text-foreground leading-relaxed" dir="ltr">{response}</pre>
        </div>
      )}
    </div>
  );
}

export default function AIHubLayout() {
  const [searchParams, setSearchParams] = useSearchParams();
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

  const availableTabs = TABS.filter((t) => !("superOnly" in t && t.superOnly) || isSuper);
  const currentTab = availableTabs.find((t) => t.key === activeTab) ? activeTab : availableTabs[0]?.key || "coverage";
  const tabsBarRef = useRef<HTMLDivElement | null>(null);
  const [tabEdges, setTabEdges] = useState({ start: false, end: false });

  // Reveal scroll fades only when the tab strip actually overflows.
  const updateTabEdges = useCallback(() => {
    const el = tabsBarRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 1) {
      setTabEdges((prev) => (prev.start || prev.end ? { start: false, end: false } : prev));
      return;
    }
    // RTL browsers report scrollLeft as 0 (inline start) down to -max (inline end).
    const pos = Math.abs(el.scrollLeft);
    const next = { start: pos > 2, end: pos < max - 2 };
    setTabEdges((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, []);

  useEffect(() => {
    const el = tabsBarRef.current;
    if (!el) return;
    updateTabEdges();
    el.addEventListener("scroll", updateTabEdges, { passive: true });
    const observer = new ResizeObserver(updateTabEdges);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", updateTabEdges);
      observer.disconnect();
    };
  }, [updateTabEdges, isSuper, availableTabs.length]);

  // Keep the active tab in view — the strip scrolls horizontally on narrow headers.
  // Scroll the strip itself (scrollIntoView also scrolls the page shell).
  useEffect(() => {
    const strip = tabsBarRef.current;
    if (!strip) return;
    const node = strip.querySelector<HTMLElement>(`[data-aihub-tab="${currentTab}"]`);
    if (!node) return;
    const stripRect = strip.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    const delta = nodeRect.left - stripRect.left - (stripRect.width - nodeRect.width) / 2;
    if (!Number.isFinite(delta) || Math.abs(delta) < 2) { updateTabEdges(); return; }
    strip.scrollLeft += delta;
    updateTabEdges();
  }, [currentTab, updateTabEdges]);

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

          {/* Phone: compact section switcher — 9 tabs cannot be read in a 390px strip */}
          <div className="mt-2 sm:hidden">
            <select
              value={currentTab}
              onChange={(e) => setSearchParams({ tab: e.target.value })}
              aria-label="القسم"
              className="h-9 w-full rounded-lg border border-border/70 bg-background px-2.5 text-[16px] font-medium text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary sm:text-xs"
            >
              {availableTabs.map((tab) => (
                <option key={tab.key} value={tab.key}>
                  {t(tab.labelKey)}
                </option>
              ))}
            </select>
          </div>

          {/* Desktop/tablet: full-width tab strip with overflow fades */}
          <div className="relative mt-2 hidden sm:block">
            <div
              ref={tabsBarRef}
              role="tablist"
              aria-label="أقسام منظومة الوكلاء"
              className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-1"
            >
              {availableTabs.map((tab) => (
                <button
                  key={tab.key}
                  data-aihub-tab={tab.key}
                  role="tab"
                  aria-selected={currentTab === tab.key}
                  onClick={() => setSearchParams({ tab: tab.key })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 active:scale-97 cursor-pointer ${
                    currentTab === tab.key
                      ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  }`}
                >
                  {t(tab.labelKey)}
                </button>
              ))}
            </div>
            {tabEdges.start && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 start-0 w-8 bg-gradient-to-l from-card to-transparent"
              />
            )}
            {tabEdges.end && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 end-0 w-8 bg-gradient-to-r from-card to-transparent"
              />
            )}
          </div>
        </div>

        {isSuper && (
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
            {!selectedCompanyId && currentTab === "test" && (
              <span className="text-xs text-warning dark:text-warning font-mono">{t("aiHub.companyRequired", "يرجى اختيار شركة أولاً")}</span>
            )}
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
          {currentTab === "train" && <div className="h-full overflow-y-auto"><AgentTrainingPage /></div>}
          {currentTab === "widget" && <div className="h-full overflow-y-auto"><WebChatWidgetPage /></div>}
          {currentTab === "skills" && <div className="h-full overflow-y-auto"><AgentSkillsPage companyId={isSuper ? selectedCompanyId || undefined : undefined} /></div>}
          {currentTab === "tools" && <div className="h-full overflow-y-auto"><AgentToolsPage companyId={isSuper ? selectedCompanyId || undefined : undefined} /></div>}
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
          {currentTab === "test" && selectedCompanyId
            ? <div className="h-full overflow-y-auto"><AgentTestTab key={selectedCompanyId} companyId={selectedCompanyId} /></div>
            : currentTab === "test" && <div className="flex h-64 items-center justify-center text-xs text-muted-foreground font-mono">{t("aiHub.selectCompanyFirst")}</div>
          }
          {currentTab === "rag" && selectedCompanyId
            ? <div className="h-full overflow-y-auto"><AgenticRAGLab key={selectedCompanyId} companyId={selectedCompanyId} /></div>
            : currentTab === "rag" && <div className="flex h-64 items-center justify-center text-xs text-muted-foreground font-mono">{t("aiHub.selectCompanyFirst")}</div>
          }
        </React.Suspense>
      </div>
    </div>
  );
}
