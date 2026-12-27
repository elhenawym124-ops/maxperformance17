import React, { useCallback, useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { Building2 } from "lucide-react";
import { apiClient } from "../../services/apiClient";
import { useAuth } from "../../hooks/useAuthSimple";
import LoadingSpinner from "../../components/ui/LoadingSpinner";

const AgentSkillsPage = React.lazy(() => import("../admin/AgentSkillsPage"));
const AgentToolsPage = React.lazy(() => import("../admin/AgentToolsPage"));
const AgenticRAGLab = React.lazy(() => import("../admin/AgenticRAGLab"));
const CapabilityCoveragePage = React.lazy(() => import("../admin/CapabilityCoveragePage"));
const AgentTestTab = React.lazy(() => import("./AgentTestTab"));
const SuperAdminPlatformEscalationsPage = React.lazy(
  () => import("./platform-escalations/SuperAdminPlatformEscalationsPage")
);

interface Company {
  id: string;
  name: string;
}

/** These work on one company, always the one the picker shows. */
const COMPANY_TABS: Record<string, React.ComponentType<{ companyId: string }>> = {
  tools: AgentToolsPage,
  skills: AgentSkillsPage,
  test: AgentTestTab,
  rag: AgenticRAGLab,
};

const PLATFORM_TABS: Record<string, React.ComponentType> = {
  review: CapabilityCoveragePage,
  "platform-requests": SuperAdminPlatformEscalationsPage,
};

/** The tabs themselves are drawn by AiSectionTabs from superAdminAiSections. */
export default function SuperAdminAIHubLayout() {
  const [searchParams] = useSearchParams();
  const tab = searchParams.get("tab") || "tools";
  const { user } = useAuth();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [failed, setFailed] = useState(false);
  const [pickedId, setPickedId] = useState("");
  const companyId = pickedId || user?.companyId || "";

  const loadCompanies = useCallback(async () => {
    setFailed(false);
    try {
      const { data } = await apiClient.get<{ success: boolean; companies?: Company[] }>("/super-admin/companies/quick-list");
      if (!data.success) throw new Error("companies");
      setCompanies(data.companies || []);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { void loadCompanies(); }, [loadCompanies]);

  if (tab === "incidents") return <Navigate to="/super-admin/ai-incidents" replace />;

  const PlatformTab = PLATFORM_TABS[tab];
  const CompanyTab = COMPANY_TABS[tab] || AgentToolsPage;

  return (
    <div className="w-full min-h-0 flex-1 overflow-y-auto" dir="rtl">
      {!PlatformTab && (
        <div className="flex flex-wrap items-center gap-2 px-3 pb-2 sm:px-5">
          <label htmlFor="ai-hub-company" className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Building2 className="size-3.5 text-muted-foreground" />
            الشركة
          </label>
          <select
            id="ai-hub-company"
            value={companyId}
            onChange={(e) => setPickedId(e.target.value)}
            className="h-9 min-w-[200px] rounded-lg border border-border/70 bg-background px-2.5 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
          >
            {!companies.some((c) => c.id === companyId) && (
              <option value={companyId}>{(companyId === user?.companyId && user?.company?.name) || "اختر شركة"}</option>
            )}
            {companies.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          {failed && (
            <button type="button" onClick={() => void loadCompanies()} className="cursor-pointer text-xs font-semibold text-destructive active:scale-[0.97]">
              تعذر تحميل الشركات، إعادة المحاولة
            </button>
          )}
        </div>
      )}
      <React.Suspense fallback={<div className="flex h-[350px] items-center justify-center"><LoadingSpinner size="lg" /></div>}>
        {PlatformTab ? (
          <PlatformTab />
        ) : companyId ? (
          <CompanyTab key={companyId} companyId={companyId} />
        ) : (
          <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">اختر شركة</div>
        )}
      </React.Suspense>
    </div>
  );
}
