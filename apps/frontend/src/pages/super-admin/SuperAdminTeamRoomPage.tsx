import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, Building2, RefreshCw, Users } from "lucide-react";
import { apiClient } from "../../services/apiClient";
import TeamRoomPage from "../admin/team-room/TeamRoomPage";
import { TeamRoomTelemetryPanel } from "../admin/team-room/TeamRoomTelemetryPanel";

interface CompanyOption {
  id: string;
  name: string;
}

const SuperAdminTeamRoomPage: React.FC = () => {
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [section, setSection] = useState<"room" | "telemetry">("room");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await apiClient.get<any>("/super-admin/companies/quick-list");
      if (!data?.success || !Array.isArray(data.companies)) throw new Error("companies");
      setCompanies(data.companies);
      setSelectedCompanyId((current) => current || data.companies[0]?.id || "");
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCompanies();
  }, [loadCompanies]);

  return (
    <div className="flex h-[calc(100dvh-7.5rem)] min-h-0 flex-col overflow-hidden" dir="rtl">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-card px-4 py-2">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-primary shrink-0" />
            <span className="text-xs font-bold text-foreground">غرفة الفريق (المنسّق الجماعي)</span>
          </div>

          <div className="inline-flex rounded-lg border border-border/80 bg-muted/40 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSection("room")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                section === "room"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Users className="size-3.5" />
              <span>غرفة الفريق</span>
            </button>
            <button
              type="button"
              onClick={() => setSection("telemetry")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                section === "telemetry"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <BarChart3 className="size-3.5" />
              <span>قياس الأداء والتكلفة</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-muted/20 px-2.5 py-1">
            <Building2 className="size-3.5 text-primary shrink-0" />
            <span className="text-[11px] text-muted-foreground">الشركة:</span>
            {loading ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <RefreshCw className="size-3 animate-spin text-primary" />
                <span>جاري التحميل…</span>
              </span>
            ) : failed ? (
              <button
                type="button"
                onClick={() => void loadCompanies()}
                className="text-[11px] font-medium text-destructive underline cursor-pointer"
              >
                إعادة المحاولة
              </button>
            ) : (
              <select
                value={selectedCompanyId}
                onChange={(e) => setSelectedCompanyId(e.target.value)}
                aria-label="اختر الشركة"
                className="h-6 rounded border-none bg-transparent px-1 text-xs font-semibold text-foreground focus:outline-none cursor-pointer"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id} className="bg-card text-foreground">
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {section === "telemetry" ? (
          <TeamRoomTelemetryPanel
            companyIdOverride={selectedCompanyId || null}
            allowPlatformScope={true}
          />
        ) : selectedCompanyId ? (
          <TeamRoomPage key={selectedCompanyId} companyIdOverride={selectedCompanyId} />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            {loading ? "جاري تحميل قائمة الشركات…" : "اختر شركة لفتح غرفة الفريق"}
          </div>
        )}
      </div>
    </div>
  );
};

export default SuperAdminTeamRoomPage;
