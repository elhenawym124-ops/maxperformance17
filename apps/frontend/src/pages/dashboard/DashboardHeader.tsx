import { useTranslation } from "react-i18next";
import { LayoutGrid, RefreshCw } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { DateInput } from "../../components/ui/DateInput";
import { DashboardExportMenu } from "./DashboardExportMenu";
import { MORE_PERIODS, PERIOD_LABEL_KEYS, QUICK_PERIODS, type PeriodPreset } from "./period";
import type { DashboardData } from "./types";

type Props = {
  dashboard?: DashboardData;
  period: PeriodPreset;
  custom: { start: string; end: string };
  isRefreshing: boolean;
  showApps: boolean;
  onPeriodChange: (period: PeriodPreset) => void;
  onCustomChange: (custom: { start: string; end: string }) => void;
  onRefresh: () => void;
  onToggleApps: () => void;
};

export function DashboardHeader({
  dashboard, period, custom, isRefreshing, showApps,
  onPeriodChange, onCustomChange, onRefresh, onToggleApps,
}: Props) {
  const { t: translate, i18n } = useTranslation();
  const t = translate as (key: string, options?: Record<string, unknown>) => string;
  const isMore = MORE_PERIODS.includes(period);
  const locale = i18n.language?.startsWith("ar") ? "ar-EG" : "en-US";

  return (
    <header className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            {dashboard?.company?.name
              ? t("companyDashboard.welcome", { name: dashboard.company.name })
              : t("companyDashboard.title")}
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {new Date().toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleApps}
          aria-pressed={showApps}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted/50 active:scale-[0.97] aria-pressed:border-primary/40 aria-pressed:text-primary"
        >
          <LayoutGrid className="size-3.5" />
          {t("companyDashboard.tabs.installedApps")}
        </button>
      </div>

      {!showApps && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex max-w-full items-center gap-1 overflow-x-auto scrollbar-none rounded-lg border border-border/70 bg-card p-1" role="group" aria-label={t("companyDashboard.dateRangeLabel")}>
            {QUICK_PERIODS.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => onPeriodChange(id)}
                aria-pressed={period === id}
                className="h-7 shrink-0 whitespace-nowrap rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground active:scale-[0.97] aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              >
                {t(PERIOD_LABEL_KEYS[id])}
              </button>
            ))}
          </div>

          <Select value={isMore ? period : ""} onValueChange={(value) => value && onPeriodChange(value as PeriodPreset)}>
            <SelectTrigger className={`h-9 w-auto min-w-28 gap-2 rounded-lg border-border/70 bg-card text-xs font-medium ${isMore ? "text-primary" : "text-muted-foreground"}`}>
              <SelectValue placeholder={t("companyDashboard.overview.otherPeriod")}>
                {isMore ? t(PERIOD_LABEL_KEYS[period]) : t("companyDashboard.overview.otherPeriod")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {MORE_PERIODS.map((id) => (
                <SelectItem key={id} value={id} className="text-xs">{t(PERIOD_LABEL_KEYS[id])}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {period === "custom" && (
            <div className="flex items-center gap-1.5">
              <DateInput
                value={custom.start}
                onChange={(event) => onCustomChange({ ...custom, start: event.target.value })}
                className="h-9 w-32 bg-card text-xs"
                aria-label={t("companyDashboard.from")}
              />
              <span className="text-xs text-muted-foreground">-</span>
              <DateInput
                value={custom.end}
                onChange={(event) => onCustomChange({ ...custom, end: event.target.value })}
                className="h-9 w-32 bg-card text-xs"
                aria-label={t("companyDashboard.to")}
              />
            </div>
          )}

          <div className="ms-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label={t("companyDashboard.refresh")}
              title={t("companyDashboard.refresh")}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-border/70 bg-card text-muted-foreground transition-colors hover:text-foreground active:scale-[0.97] disabled:opacity-60"
            >
              <RefreshCw className={`size-3.5 ${isRefreshing ? "animate-spin motion-reduce:animate-none" : ""}`} />
            </button>
            {dashboard && (
              <DashboardExportMenu dashboard={dashboard} periodLabel={t(PERIOD_LABEL_KEYS[period])} disabled={isRefreshing} />
            )}
          </div>
        </div>
      )}
    </header>
  );
}
