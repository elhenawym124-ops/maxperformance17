import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  BarChart3,
  ExternalLink,
  RefreshCw,
  Send,
} from "lucide-react";
import { cn } from "@/lib/utils";
import TemplateCenter from "../templates/TemplateCenter";
import { educationScopeConfig } from "../templates/scopes/educationScope";
import {
  fetchLogs,
  fetchTemplatesCount,
  type LogQuery,
} from "./education-funnel/api";
import LogsView, { type LogsFilters } from "./education-funnel/LogsView";
import TestSender from "./education-funnel/TestSender";
import { SURFACE } from "./education-funnel/primitives";
import { EducationPageHeader } from "./education-management/EducationPageHeader";
import { EducationSegments } from "./education-management/EducationSegments";

type View = "templates" | "logs";

const DEFAULT_FILTERS: LogsFilters = { status: "all", event: "", search: "", limit: 20 };

const FUNNEL_TEMPLATE_CONFIG = {
  ...educationScopeConfig,
  title: "",
  description: "",
  features: { ...educationScopeConfig.features, enableTestSender: false },
};

const toQuery = (filters: LogsFilters): LogQuery => ({
  limit: filters.limit,
  event: filters.event,
  status: filters.status,
  search: filters.search,
});

export default function EducationFunnelPage() {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const [searchParams, setSearchParams] = useSearchParams();
  const [redirectTo] = useState<string | null>(() => {
    const tab = searchParams.get("tab");
    if (tab === "funnel") return "/admin/education/reports?tab=funnel";
    if (tab === "attribution") return "/admin/education/reports?tab=campaigns";
    return null;
  });
  const [view, setView] = useState<View>(() => {
    const tab = searchParams.get("tab");
    return tab === "logs" ? "logs" : "templates";
  });

  const [testOpen, setTestOpen] = useState(false);
  const [logs, setLogs] = useState<any[]>([]);
  const [templatesCount, setTemplatesCount] = useState<number | null>(null);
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
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        setLogsError(msg || (isEn ? "Could not load the log" : "تعذر تحميل السجل"));
      }
    },
    [isEn],
  );

  const load = useCallback(
    async (isInitial: boolean) => {
      if (isInitial) setLoading(true);
      else setRefreshing(true);
      setError(null);
      try {
        const [logsData, count] = await Promise.all([
          fetchLogs(toQuery(filtersRef.current), isEn),
          fetchTemplatesCount(),
        ]);
        setLogs(logsData);
        setLogsError(null);
        if (count !== null) setTemplatesCount(count);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        setError(msg || (isEn ? "Could not load funnel data" : "تعذر تحميل البيانات"));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isEn],
  );

  useEffect(() => {
    if (redirectTo) return;
    void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  if (redirectTo) return <Navigate to={redirectTo} replace />;

  return (
    <div
      className="flex h-full min-h-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-auto font-sans"
      dir={isEn ? "ltr" : "rtl"}
    >
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-3 px-3 pb-28 pt-3 sm:gap-4 sm:px-5 sm:pb-10 sm:pt-4">
        <EducationPageHeader
          tab="funnel"
          actions={
            <>
              <button
                type="button"
                onClick={() => setTestOpen((v) => !v)}
                aria-expanded={testOpen}
                className={cn(
                  "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors sm:h-9",
                  testOpen
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border/70 bg-card text-foreground hover:bg-muted",
                )}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>{isEn ? "Test send" : "إرسال تجريبي"}</span>
              </button>

              <button
                type="button"
                onClick={() => void load(false)}
                disabled={refreshing || loading}
                title={isEn ? "Refresh" : "تحديث"}
                aria-label={isEn ? "Refresh" : "تحديث"}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card text-foreground transition-colors hover:bg-muted disabled:opacity-40 sm:h-9 sm:w-9"
              >
                <RefreshCw className={cn("h-4 w-4", refreshing ? "animate-spin" : "")} aria-hidden="true" />
              </button>

              <a
                href="/admin/education/reports"
                title={isEn ? "Reports" : "التقارير"}
                aria-label={isEn ? "Reports" : "التقارير"}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted sm:h-9"
              >
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{isEn ? "Reports" : "التقارير"}</span>
                <ExternalLink className="hidden h-3 w-3 text-muted-foreground sm:inline" aria-hidden="true" />
              </a>
            </>
          }
        />

        {testOpen ? (
          <div className={SURFACE}>
            <TestSender isEn={isEn} onSent={() => void load(false)} onClose={() => setTestOpen(false)} />
          </div>
        ) : null}

        <div className="flex">
          <EducationSegments<View>
            label={isEn ? "Notifications view" : "عرض الإشعارات"}
            value={view}
            onChange={changeView}
            options={[
              {
                value: "templates",
                label: isEn ? "Templates" : "القوالب",
                count: templatesCount ?? undefined,
              },
              {
                value: "logs",
                label: isEn ? "Log" : "السجل",
                count: logs.length,
              },
            ]}
          />
        </div>

        {error ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[11px] text-destructive">
            <span className="flex min-w-0 items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{error}</span>
            </span>
            <button
              type="button"
              onClick={() => void load(false)}
              className="shrink-0 font-semibold underline underline-offset-2"
            >
              {isEn ? "Retry" : "إعادة المحاولة"}
            </button>
          </div>
        ) : null}

        {view === "templates" ? <TemplateCenter config={FUNNEL_TEMPLATE_CONFIG} /> : null}

        {view === "logs" ? (
          <div className={SURFACE}>
            <LogsView logs={logs} isEn={isEn} filters={filters} onFilters={changeFilters} error={logsError} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
