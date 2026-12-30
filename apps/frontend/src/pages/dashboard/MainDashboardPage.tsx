import { Suspense, lazy, useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertCircle } from "lucide-react";
import { useAuth } from "../../hooks/useAuthSimple";
import { useDashboardData } from "../../hooks/useDashboardData";
import { useDashboardLiveSync } from "../../hooks/useDashboardLiveSync";
import { useWidgetData } from "../../hooks/useWidgetData";
import { AppWidgetGrid, getWidgetsForApps, type WidgetDefinition } from "../../components/dashboard/widgets";
import { InstalledAppsDashboard } from "../../components/dashboard/InstalledAppsDashboard";
import { STORE_APP_SLUGS, hasStoreApp } from "../../utils/storeShortcut";
import { filterAssignedApps } from "../../utils/roleLanding";
import { DashboardSkeleton, OnboardingChecklist } from ".";
import { AttentionList } from "./AttentionList";
import { DashboardHeader } from "./DashboardHeader";
import { KpiStrip } from "./KpiStrip";
import { OrderStages } from "./OrderStages";
import { RecentOrders } from "./RecentOrders";
import { SetupProgressBanner } from "./SetupProgressBanner";
import { TopProducts } from "./TopProducts";
import { buildCommerceKpis, buildSpecialtyKpis } from "./buildKpis";
import { isConnectionFailure, refusalMessage } from "./loadFailure";
import { loadPeriod, resolvePeriodDates, savePeriod, type PeriodPreset } from "./period";

const SalesChart = lazy(() => import("./SalesChart"));

const COMMERCE_APPS: string[] = [...STORE_APP_SLUGS, "order-core", "pos-pro", "cafe-restaurant-pro"];
/** Already covered by the figures and lists above the sections. */
const COMMERCE_WIDGETS = ["ecommerce", "products", "analytics"];
const INBOXES: Array<[app: string, path: string]> = [
  ["unified-inbox", "/unified-inbox"],
  ["whatsapp-business", "/whatsapp"],
  ["whatsapp-cloud-api", "/whatsapp"],
  ["facebook-pages-connect", "/facebook-inbox"],
  ["instagram-business", "/instagram-inbox"],
];
const SURFACE = "overflow-hidden rounded-xl border border-border/70 bg-card shadow-2xs";

export default function MainDashboardPage() {
  const { t: translate, i18n } = useTranslation();
  const t = translate as (key: string, options?: Record<string, unknown>) => string;
  const navigate = useNavigate();
  const { user } = useAuth();
  // Store setup is the owner's job; staff have no use for it on their home screen.
  const canSetUpStore = ["OWNER", "COMPANY_ADMIN", "SUPER_ADMIN", "MANAGER"].includes(user?.role ?? "");

  const [period, setPeriod] = useState<PeriodPreset>(loadPeriod);
  const [custom, setCustom] = useState({ start: "", end: "" });
  const [showApps, setShowApps] = useState(false);

  const dates = useMemo(() => resolvePeriodDates(period, custom), [period, custom]);
  const { data, isLoading, isError, error, refetch, isFetching, isPaused, dataUpdatedAt } = useDashboardData(dates);
  const dashboard = data?.data;
  // A failed refresh keeps the figures already on screen.
  const hasNothingToShow = isError && !dashboard;
  useDashboardLiveSync(!hasNothingToShow);
  const { data: widgetAppData } = useWidgetData(!hasNothingToShow);

  const activeApps = useMemo(
    () => filterAssignedApps(user, user?.company?.activeApps ?? [], (slug) => slug).map((slug) => slug.toLowerCase()),
    [user],
  );
  const hasCommerce = activeApps.some((slug) => COMMERCE_APPS.includes(slug));
  const inboxPath = INBOXES.find(([app]) => activeApps.includes(app))?.[1] ?? null;
  const widgets = useMemo(
    () => getWidgetsForApps(activeApps).filter((widget) => !hasCommerce || !COMMERCE_WIDGETS.includes(widget.id)),
    [activeApps, hasCommerce],
  );
  const getWidgetData = useCallback(
    (widget: WidgetDefinition) => widget.fetchData(dashboard, widgetAppData?.[widget.id]),
    [dashboard, widgetAppData],
  );

  if (isLoading) return <DashboardSkeleton />;

  if (!dashboard) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <AlertCircle className="mb-3 size-8 text-destructive" aria-hidden />
        <h2 className="mb-1 text-lg font-bold text-foreground">{t("companyDashboard.errors.fetchFailed")}</h2>
        <p className="max-w-md text-sm text-muted-foreground">
          {isPaused || isConnectionFailure(error)
            ? t("companyDashboard.errors.connection")
            : refusalMessage(error) ?? t("common.tryAgain")}
        </p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-4 h-9 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97]"
        >
          {t("common.retry")}
        </button>
      </div>
    );
  }

  const { counts } = dashboard;
  const isNewStore = !counts?.orders && !counts?.products && !counts?.customers;
  const specialtyKpis = buildSpecialtyKpis(dashboard, t, hasCommerce);
  const currency = dashboard.company?.currency;

  const attention = (
    <AttentionList attention={dashboard.attention} showCommerce={hasCommerce} inboxPath={inboxPath} />
  );

  return (
    <div className="w-full space-y-4 pb-12 pt-2" style={{ viewTransitionName: "main-dashboard" }}>
      <DashboardHeader
        dashboard={dashboard}
        period={period}
        custom={custom}
        isRefreshing={isFetching}
        showApps={showApps}
        onPeriodChange={(next) => { setPeriod(next); savePeriod(next); }}
        onCustomChange={setCustom}
        onRefresh={() => refetch()}
        onToggleApps={() => setShowApps((open) => !open)}
      />

      {isError && (
        <p role="status" className="flex items-center gap-2 text-xs text-warning">
          <AlertCircle className="size-3.5 shrink-0" aria-hidden />
          {t("companyDashboard.errors.refreshFailed", {
            time: new Date(dataUpdatedAt).toLocaleTimeString(
              i18n.language?.startsWith("ar") ? "ar-EG-u-nu-latn" : "en-US",
              { hour: "numeric", minute: "2-digit" },
            ),
          })}
        </p>
      )}

      {showApps ? (
        <InstalledAppsDashboard
          installedApps={filterAssignedApps(user, dashboard.installedApps ?? [], (app) => app.slug)}
          businessSpecialty={dashboard.businessSpecialty}
          onRefresh={() => refetch()}
          isRefreshing={isFetching}
        />
      ) : (
        <>
          {hasStoreApp(activeApps) && canSetUpStore && (
            isNewStore
              ? <OnboardingChecklist dashboard={dashboard} activeApps={activeApps} onNavigate={(href) => navigate(href)} />
              : <SetupProgressBanner dashboard={dashboard} />
          )}

          {hasCommerce ? (
            <>
              <div className={SURFACE}>
                <KpiStrip items={buildCommerceKpis(dashboard, t)} />
                <div className="grid border-t border-border/70 lg:grid-cols-3">
                  <div className="min-w-0 border-border/70 lg:order-2 lg:border-s">{attention}</div>
                  <div className="min-w-0 border-t border-border/70 lg:order-1 lg:col-span-2 lg:border-t-0">
                    <Suspense fallback={<div className="h-80" />}>
                      <SalesChart
                        points={dashboard.timeline ?? []}
                        unit={dashboard.dateRange?.unit}
                        currency={currency}
                        showSales={Boolean(dashboard.financials)}
                      />
                    </Suspense>
                  </div>
                </div>
              </div>

              {specialtyKpis.length > 0 && <div className={SURFACE}><KpiStrip items={specialtyKpis} /></div>}

              <div className={`${SURFACE} grid lg:grid-cols-3 [&>*+*]:border-t [&>*+*]:border-border/70 lg:[&>*+*]:border-s lg:[&>*+*]:border-t-0`}>
                <OrderStages stages={dashboard.orderStages ?? []} from={dashboard.dateRange?.from} to={dashboard.dateRange?.to} />
                <TopProducts products={dashboard.topProducts ?? []} currency={currency} />
                <RecentOrders companyId={user?.companyId} currency={currency} />
              </div>
            </>
          ) : (
            <div className={SURFACE}>
              <KpiStrip items={specialtyKpis} />
              <div className="border-t border-border/70">{attention}</div>
            </div>
          )}

          <AppWidgetGrid widgets={widgets} getData={getWidgetData} companyId={user?.companyId ?? undefined} />
        </>
      )}
    </div>
  );
}
