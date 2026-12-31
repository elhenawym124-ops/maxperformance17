import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Target,
  GitCommit,
  RefreshCw,
  AlertTriangle,
  MessageSquare,
  Users,
  Wallet,
  CalendarX,
  CalendarCheck,
  TrendingUp,
} from "lucide-react";
import { fetchAttributionAnalytics, fetchFunnelMetrics, fetchMissedSessions } from "./api";
import { EducationCampaignsTab } from "./EducationCampaignsTab";
import { EducationFunnelTab } from "./EducationFunnelTab";
import { EducationFinanceTab } from "./EducationFinanceTab";
import { EducationGrowthTab } from "./EducationGrowthTab";
import { EducationAttendanceTab } from "./EducationAttendanceTab";
import { EducationGroupPnlTab } from "./EducationGroupPnlTab";
import { EducationMissedSessionsTab } from "./EducationMissedSessionsTab";
import { EngagementTab } from "../education-payments/EngagementTab";
import {
  EducationAttributionData,
  EducationFunnelData,
  MissedSessionsData,
  ReportPeriod,
  ReportTab,
} from "./types";
import { EducationPageHeader } from "../education-management/EducationPageHeader";
import { EducationSegments } from "../education-management/EducationSegments";

export default function EducationReportsPage() {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<ReportTab>(
    tabParam === "funnel"
      ? "funnel"
      : tabParam === "finance"
        ? "finance"
        : tabParam === "missed"
          ? "missed"
          : tabParam === "growth"
            ? "growth"
            : tabParam === "attendance"
              ? "attendance"
              : tabParam === "group-pnl"
                ? "group-pnl"
                : tabParam === "engagement"
                  ? "engagement"
                  : "campaigns",
  );
  const [period, setPeriod] = useState<ReportPeriod>("all");

  const [attribution, setAttribution] = useState<EducationAttributionData | null>(null);
  const [funnel, setFunnel] = useState<EducationFunnelData | null>(null);
  const [missed, setMissed] = useState<MissedSessionsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(
    async (isInitial = false) => {
      if (isInitial) setLoading(true);
      else setRefreshing(true);
      setError(null);

      try {
        const days = period === "today" ? 1 : period === "7d" ? 7 : period === "30d" ? 30 : 365;
        const [attrData, funnelData, missedData] = await Promise.all([
          fetchAttributionAnalytics(period),
          fetchFunnelMetrics(period),
          fetchMissedSessions(days),
        ]);
        setAttribution(attrData);
        setFunnel(funnelData);
        setMissed(missedData);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        setError(msg || (isEn ? "Failed to load reports" : "فشل تحميل بيانات التقارير"));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [period, isEn],
  );

  useEffect(() => {
    loadData(true);
  }, [loadData]);

  const handleTabChange = (tab: ReportTab) => {
    setActiveTab(tab);
    const newParams = new URLSearchParams(searchParams);
    newParams.set("tab", tab);
    setSearchParams(newParams, { replace: true });
  };

  const tabs: Array<{
    key: ReportTab;
    label: string;
    icon: typeof Target;
    iconClass: string;
    count?: number;
  }> = [
    {
      key: "campaigns",
      label: isEn ? "Lead sources" : "مصادر العملاء",
      icon: Target,
      iconClass: "text-primary",
      count: attribution?.summary?.totalLeads ?? 0,
    },
    {
      key: "funnel",
      label: isEn ? "Conversion" : "مسار التحويل",
      icon: GitCommit,
      iconClass: "text-primary",
      count: funnel?.registeredStudents ?? 0,
    },
    {
      key: "finance",
      label: isEn ? "Collections" : "التحصيل",
      icon: Wallet,
      iconClass: "text-success",
    },
    {
      key: "missed",
      label: isEn ? "Missed" : "الحصص الفائتة",
      icon: CalendarX,
      iconClass: (missed?.total ?? 0) > 0 ? "text-destructive" : "text-success",
      count: missed?.total ?? 0,
    },
    {
      key: "growth",
      label: isEn ? "Growth" : "النمو",
      icon: TrendingUp,
      iconClass: "text-success",
    },
    {
      key: "attendance",
      label: isEn ? "Attendance" : "الحضور",
      icon: CalendarCheck,
      iconClass: "text-primary",
    },
    {
      key: "group-pnl",
      label: isEn ? "Group P&L" : "ربحية المجموعات",
      icon: Wallet,
      iconClass: "text-warning",
    },
    {
      key: "engagement",
      label: isEn ? "Parents" : "أولياء الأمور",
      icon: Users,
      iconClass: "text-primary",
    },
  ];

  return (
    <div
      className="h-full min-h-0 w-full flex-1 overflow-x-hidden overflow-y-auto font-sans"
      dir={isEn ? "ltr" : "rtl"}
    >
      <div className="mx-auto w-full max-w-[1600px] space-y-4 p-3.5 pb-28 sm:p-5 sm:pb-20 lg:p-6">
        <EducationPageHeader
          tab="reports"
          actions={
            <button
              type="button"
              onClick={() => loadData(false)}
              disabled={refreshing || loading}
              aria-label={isEn ? "Refresh" : "تحديث"}
              title={isEn ? "Refresh" : "تحديث"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-card text-foreground transition-colors hover:bg-muted disabled:opacity-50 sm:h-9 sm:w-9"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
            </button>
          }
        />

        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="p-2.5 sm:px-3">
            <EducationSegments<ReportPeriod>
              label={isEn ? "Period" : "الفترة"}
              value={period}
              onChange={setPeriod}
              options={[
                { value: "all", label: isEn ? "All" : "الكل" },
                { value: "30d", label: isEn ? "30d" : "30 يوم" },
                { value: "7d", label: isEn ? "7d" : "7 أيام" },
                { value: "today", label: isEn ? "Today" : "اليوم" },
              ]}
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto border-t border-border/70 px-2 [scrollbar-width:none] sm:px-3 [&::-webkit-scrollbar]:hidden">
            {tabs.map(({ key, label, icon: Icon, iconClass, count }) => (
              <button
                key={key}
                type="button"
                onClick={() => handleTabChange(key)}
                className={`-mb-px inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2 text-xs font-semibold transition-colors ${
                  activeTab === key
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${iconClass}`} aria-hidden="true" />
                <span>{label}</span>
                {count !== undefined ? (
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-foreground">
                    {count}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => loadData(false)}
              className="shrink-0 rounded-md bg-destructive px-2.5 py-1 font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90"
            >
              {isEn ? "Retry" : "إعادة المحاولة"}
            </button>
          </div>
        ) : null}

        {activeTab === "campaigns" ? (
          <EducationCampaignsTab attribution={attribution} loading={loading} isEn={isEn} />
        ) : null}

        {activeTab === "funnel" ? (
          <EducationFunnelTab funnel={funnel} loading={loading} isEn={isEn} />
        ) : null}

        {activeTab === "finance" ? <EducationFinanceTab isEn={isEn} /> : null}
        {activeTab === "growth" ? <EducationGrowthTab isEn={isEn} /> : null}
        {activeTab === "attendance" ? <EducationAttendanceTab isEn={isEn} /> : null}
        {activeTab === "group-pnl" ? <EducationGroupPnlTab isEn={isEn} /> : null}
        {activeTab === "engagement" ? <EngagementTab isEn={isEn} /> : null}

        {activeTab === "missed" ? (
          <EducationMissedSessionsTab data={missed} loading={loading} isEn={isEn} />
        ) : null}

        <div className="flex flex-wrap items-center gap-4 border-t border-border/70 pt-4 text-xs text-muted-foreground">
          <span className="text-[11px] font-semibold text-foreground">
            {isEn ? "Linked modules:" : "أقسام مرتبطة:"}
          </span>
          <a
            href="/admin/education/demo-day"
            className="inline-flex items-center gap-1.5 font-medium text-foreground transition-colors hover:text-primary hover:underline"
          >
            <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>{isEn ? "Events" : "الفعالية"}</span>
          </a>
          <a
            href="/admin/education/confirmation"
            className="inline-flex items-center gap-1.5 font-medium text-foreground transition-colors hover:text-primary hover:underline"
          >
            <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>{isEn ? "Confirmation & Follow-up" : "التأكيد والمتابعة"}</span>
          </a>
          <a
            href="/admin/education/funnel"
            className="inline-flex items-center gap-1.5 font-medium text-foreground transition-colors hover:text-primary hover:underline"
          >
            <MessageSquare className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            <span>{isEn ? "Automatic messages" : "الرسائل التلقائية"}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
