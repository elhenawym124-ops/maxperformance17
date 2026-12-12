import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  BarChart3,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  ScrollText,
  Target,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import TemplateCenter from "../templates/TemplateCenter";
import { educationScopeConfig } from "../templates/scopes/educationScope";
import {
  fetchAttribution,
  fetchFunnel,
  fetchLogs,
  fetchTemplatesCount,
  type LogQuery,
  type Period,
} from "./education-funnel/api";
import { getPeriodLabels } from "./education-funnel/labels";
import AttributionView from "./education-funnel/AttributionView";
import FunnelView from "./education-funnel/FunnelView";
import LogsView, { type LogsFilters } from "./education-funnel/LogsView";
import TestSender from "./education-funnel/TestSender";
import { SURFACE } from "./education-funnel/primitives";

type View = "templates" | "funnel" | "attribution" | "logs";

const PERIODS: Period[] = ["all", "30d", "7d", "today"];

const TABS: { key: View; ar: string; en: string; Icon: typeof MessageSquare }[] = [
  { key: "templates", ar: "القوالب", en: "Templates", Icon: MessageSquare },
  { key: "funnel", ar: "التحويل", en: "Funnel", Icon: TrendingUp },
  { key: "attribution", ar: "الحملات", en: "Campaigns", Icon: Target },
  { key: "logs", ar: "السجل", en: "Log", Icon: ScrollText },
];

const DEFAULT_FILTERS: LogsFilters = { status: "all", event: "", search: "", limit: 20 };

const toQuery = (filters: LogsFilters): LogQuery => ({
  limit: filters.limit,
  event: filters.event,
  status: filters.status,
  search: filters.search,
});

export default function EducationFunnelPage() {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const periodLabels = useMemo(() => getPeriodLabels(isEn), [isEn]);

  const [searchParams, setSearchParams] = useSearchParams();
  const [view, setView] = useState<View>(() => {
    const tab = searchParams.get("tab");
    return tab === "funnel" || tab === "attribution" || tab === "logs" ? tab : "templates";
  });

  const [funnel, setFunnel] = useState<any>(null);
  const [attribution, setAttribution] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [templatesCount, setTemplatesCount] = useState<number | null>(null);

  const [period, setPeriod] = useState<Period>("all");
  const [filters, setFilters] = useState<LogsFilters>(DEFAULT_FILTERS);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logsError, setLogsError] = useState<string | null>(null);

  const filtersRef = useRef<LogsFilters>(filters);
  const searchTimer = useRef<number | null>(null);

  const loadLogs = useCallback(
    async (query: LogQuery) => {
      try {
        const rows = await fetchLogs(query, isEn);
        setLogs(rows);
        setLogsError(null);
      } catch (err: any) {
        setLogsError(err?.message || (isEn ? "Could not load the log" : "تعذر تحميل السجل"));
      }
    },
    [isEn],
  );

  const load = useCallback(
    async (targetPeriod: Period, isInitial: boolean) => {
      if (isInitial) setLoading(true);
      else setRefreshing(true);
      setError(null);
      try {
        const [funnelData, logsData, attributionData, count] = await Promise.all([
          fetchFunnel(targetPeriod, isEn),
          fetchLogs(toQuery(filtersRef.current), isEn),
          fetchAttribution(targetPeriod),
          fetchTemplatesCount(),
        ]);
        setFunnel(funnelData);
        setLogs(logsData);
        setLogsError(null);
        setAttribution(attributionData);
        if (count !== null) setTemplatesCount(count);
      } catch (err: any) {
        setError(err?.message || (isEn ? "Could not load funnel data" : "تعذر تحميل بيانات الفانل"));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isEn],
  );

  useEffect(() => {
    void load("all", true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changePeriod = async (next: Period) => {
    if (next === period) return;
    setPeriod(next);
    setLoading(true);
    setError(null);
    try {
      const [funnelData, attributionData] = await Promise.all([
        fetchFunnel(next, isEn),
        fetchAttribution(next),
      ]);
      setFunnel(funnelData);
      setAttribution(attributionData);
    } catch (err: any) {
      setError(err?.message || (isEn ? "Could not load this period" : "تعذر تحميل بيانات هذه الفترة"));
    } finally {
      setLoading(false);
    }
  };

  const changeFilters = (next: LogsFilters) => {
    const searchChanged = next.search !== filtersRef.current.search;
    filtersRef.current = next;
    setFilters(next);
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => void loadLogs(toQuery(next)), searchChanged ? 400 : 0);
  };

  const changeView = (next: View) => {
    setView(next);
    const params = new URLSearchParams(searchParams);
    params.set("tab", next);
    setSearchParams(params, { replace: true });
  };

  const showPeriod = view === "funnel" || view === "attribution";

  const tabCount = (tab: View): number | null => {
    if (tab === "templates") return templatesCount;
    if (tab === "funnel") return funnel?.funnel?.totalStudents ?? null;
    if (tab === "attribution") return attribution?.summary?.totalLeads ?? 0;
    return logs.length;
  };

  return (
    <div
      className="flex h-full min-h-0 w-full flex-1 flex-col overflow-y-auto overflow-x-hidden font-sans"
      dir={isEn ? "ltr" : "rtl"}
    >
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-3 px-3 pb-28 pt-3 sm:gap-4 sm:px-5 sm:pb-10 sm:pt-4">
        <header className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-base font-bold tracking-tight text-foreground sm:text-lg">
            {isEn ? "Notifications & funnel" : "الإشعارات ومسار التحويل"}
          </h1>

          <div className="flex items-center gap-2">
            {showPeriod ? (
              <div className="min-w-0 overflow-x-auto no-scrollbar">
                <div className="inline-flex items-center rounded-lg border border-border/70 bg-muted/40 p-0.5">
                  {PERIODS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => void changePeriod(option)}
                      className={cn(
                        "h-7 shrink-0 rounded-md px-2.5 text-[11px] font-medium transition-colors",
                        period === option
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {periodLabels[option]}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => void load(period, false)}
              disabled={refreshing || loading}
              title={isEn ? "Refresh" : "تحديث"}
              aria-label={isEn ? "Refresh" : "تحديث"}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card text-foreground transition-colors hover:bg-muted disabled:opacity-40"
            >
              <RefreshCw className={cn("size-3.5", refreshing ? "animate-spin" : "")} />
            </button>

            <a
              href="/admin/education/reports"
              title={isEn ? "Education reports" : "تقارير الأكاديمية"}
              aria-label={isEn ? "Education reports" : "تقارير الأكاديمية"}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-muted"
            >
              <BarChart3 className="size-3.5" />
              <span className="hidden sm:inline">{isEn ? "Reports" : "التقارير"}</span>
              <ExternalLink className="hidden size-3 text-muted-foreground sm:inline" />
            </a>
          </div>
        </header>

        <nav className="flex items-stretch gap-0.5 overflow-x-auto border-b border-border/70 no-scrollbar">
          {TABS.map((tab) => {
            const active = view === tab.key;
            const count = tabCount(tab.key);
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => changeView(tab.key)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 py-2 text-xs font-semibold transition-colors",
                  active ? "text-petrol" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <tab.Icon className="hidden size-3.5 shrink-0 sm:block" />
                <span>{isEn ? tab.en : tab.ar}</span>
                {count !== null ? (
                  <span className="font-mono text-[10px] tabular-nums text-muted-foreground">{count}</span>
                ) : null}
                {active ? <span className="absolute start-0 end-0 -bottom-px h-0.5 bg-petrol" /> : null}
              </button>
            );
          })}
        </nav>

        {error ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[11px] text-destructive">
            <span className="flex min-w-0 items-center gap-1.5">
              <AlertTriangle className="size-3.5 shrink-0" />
              <span className="truncate">{error}</span>
            </span>
            <button
              type="button"
              onClick={() => void load(period, false)}
              className="shrink-0 font-semibold underline underline-offset-2"
            >
              {isEn ? "Retry" : "إعادة المحاولة"}
            </button>
          </div>
        ) : null}

        {view === "templates" ? <TemplateCenter config={educationScopeConfig} /> : null}

        {view === "funnel" ? (
          loading ? (
            <div className={SURFACE}>
              <div className="space-y-3 p-4">
                {[0, 1, 2, 3].map((row) => (
                  <div key={row} className="h-7 animate-pulse rounded-md bg-muted/50" />
                ))}
              </div>
            </div>
          ) : (
            <div className={SURFACE}>
              <FunnelView funnel={funnel} isEn={isEn} />
              <TestSender isEn={isEn} onSent={() => void loadLogs(toQuery(filtersRef.current))} />
            </div>
          )
        ) : null}

        {view === "attribution" ? (
          loading ? (
            <div className={SURFACE}>
              <div className="grid grid-cols-2 gap-px bg-border/70 lg:grid-cols-4">
                {[0, 1, 2, 3].map((cell) => (
                  <div key={cell} className="h-16 animate-pulse bg-muted/40" />
                ))}
              </div>
            </div>
          ) : (
            <div className={SURFACE}>
              <AttributionView attribution={attribution} isEn={isEn} />
            </div>
          )
        ) : null}

        {view === "logs" ? (
          <div className={SURFACE}>
            <LogsView logs={logs} isEn={isEn} filters={filters} onFilters={changeFilters} error={logsError} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
