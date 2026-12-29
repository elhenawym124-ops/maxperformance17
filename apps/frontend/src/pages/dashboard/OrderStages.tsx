import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { formatCount } from "./format";
import type { DashboardOrderStage } from "./types";

const STAGE_COLORS: Record<DashboardOrderStage["stage"], string> = {
  waiting: "bg-warning",
  preparing: "bg-info",
  shipping: "bg-tertiary",
  delivered: "bg-success",
  lost: "bg-destructive",
};

type Props = { stages: DashboardOrderStage[]; from?: string; to?: string };

export function OrderStages({ stages, from, to }: Props) {
  const { t: translate } = useTranslation();
  const t = translate as (key: string) => string;
  const navigate = useNavigate();
  const total = stages.reduce((sum, stage) => sum + stage.orders, 0);

  const open = (stage: DashboardOrderStage) => {
    const query = new URLSearchParams({ status: stage.statuses.join(",") });
    if (from) query.set("startDate", from);
    if (to) query.set("endDate", to);
    navigate(`/orders?${query.toString()}`);
  };

  return (
    <section className="p-4 sm:p-5" aria-label={t("companyDashboard.stages.title")}>
      <h2 className="mb-3 text-sm font-semibold text-foreground">{t("companyDashboard.stages.title")}</h2>
      {total === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("companyDashboard.overview.noOrders")}</p>
      ) : (
        <>
          <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
            {stages.filter((stage) => stage.orders > 0).map((stage) => (
              <span key={stage.stage} className={STAGE_COLORS[stage.stage]} style={{ flexGrow: stage.orders, minWidth: 4 }} />
            ))}
          </div>
          <ul className="-mx-2 mt-3">
            {stages.map((stage) => (
              <li key={stage.stage}>
                <button
                  type="button"
                  disabled={stage.orders === 0}
                  onClick={() => open(stage)}
                  className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start text-sm transition-colors enabled:hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <span className={`size-2 shrink-0 rounded-full ${STAGE_COLORS[stage.stage]}`} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-foreground">{t(`companyDashboard.stages.${stage.stage}`)}</span>
                  <span className="font-semibold tabular-nums text-foreground">{formatCount(stage.orders)}</span>
                  <span className="w-10 text-end text-xs tabular-nums text-muted-foreground">{Math.round((stage.orders / total) * 100)}%</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
