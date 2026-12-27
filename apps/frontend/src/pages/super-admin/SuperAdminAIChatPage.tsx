import React, { useCallback, useState, useEffect } from "react";
import { Building2, MessageSquare, RefreshCw, ShieldCheck } from "lucide-react";
import { apiClient } from "../../services/apiClient";
import AIChatPage from "../admin/AIChatPage";
import i18n from "../../i18n";

interface Company {
  id: string;
  name: string;
}

const SuperAdminAIChatPage: React.FC = () => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await apiClient.get<any>("/super-admin/companies/quick-list");
      if (!data.success || !Array.isArray(data.companies)) throw new Error("companies");
      setCompanies(data.companies);
      setSelectedCompanyId((current) => current || data.companies[0]?.id || "");
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadCompanies(); }, [loadCompanies]);

  const activeCompany = companies.find((c) => c.id === selectedCompanyId);

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] max-h-[calc(100vh-4rem)] overflow-hidden font-sans" dir={i18n.dir()}>
      {/* Single-Surface Top Control Bar */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/80 bg-card px-4 py-2.5 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="size-8 rounded-lg border border-border/80 bg-muted/20 flex items-center justify-center text-foreground shrink-0 shadow-2xs">
            <MessageSquare className="size-4 text-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight text-foreground">
                محادثات الذكاء الاصطناعي المركزية
              </h1>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-mono font-medium bg-primary/10 text-primary border border-primary/20">
                Multi-Tenant Oversight
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              معاينة وتدقيق جلسات شات الذكاء الاصطناعي والمساعدين لكل شركة ومستأجر
            </p>
          </div>
        </div>

        {/* Company Switcher Pill */}
        <div className="flex items-center gap-2 font-mono text-xs">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border/70 bg-muted/20">
            <Building2 className="size-3.5 text-primary" />
            <span className="text-[11px] text-muted-foreground">الشركة المستهدفة:</span>
            {loading ? (
              <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                <RefreshCw className="size-3 animate-spin text-primary" />
                <span>جاري التحميل...</span>
              </span>
            ) : (
              <select
                value={selectedCompanyId}
                onChange={(e) => setSelectedCompanyId(e.target.value)}
                className="h-7 rounded border-none bg-transparent px-1 text-xs font-semibold text-foreground focus:outline-none focus:ring-0 cursor-pointer"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id} className="bg-card text-foreground">
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {activeCompany && (
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono bg-success/10 text-success dark:text-success border border-success/20">
              ID: {activeCompany.id}
            </span>
          )}
        </div>
      </div>

      {/* Embedded Chat Surface */}
      <div className="flex-1 min-h-0 overflow-hidden bg-background">
        {selectedCompanyId ? (
          <AIChatPage key={selectedCompanyId} companyId={selectedCompanyId} fullHeight />
        ) : (
          <div className="flex h-full flex-col items-center justify-center text-muted-foreground font-mono text-xs space-y-2">
            <Building2 className="size-8 text-muted-foreground/40" />
            <span>{failed ? "تعذر تحميل الشركات" : loading ? "جاري تحميل الشركات" : "لا توجد شركات"}</span>
            {failed && (
              <button type="button" onClick={loadCompanies} className="cursor-pointer font-semibold text-primary active:scale-[0.97]">
                إعادة المحاولة
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default SuperAdminAIChatPage;
