import React from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck } from "lucide-react";
import { useReportCurrency } from "../../../../hooks/useReportCurrency";
import {
  CONFIRMATION_SOURCE_KEYS,
  getConfirmationSourceLabel,
} from "../../../orders/confirmationSource";

export interface ConfirmationSourceAnalyticsRow {
  key: string;
  totalOrders: number;
  cancelledBeforeShipping: number;
  awaitingShipping: number;
  totalShipped: number;
  delivered: number;
  returned: number;
  inTransit: number;
  deliveryRate: number;
  returnRate: number;
  codCollected: number;
  lostShipping: number;
}

export interface ConfirmationAnalyticsSummary {
  awaitingConfirmation: number;
  cancelledBeforeConfirmation: number;
}

interface Props {
  rows: ConfirmationSourceAnalyticsRow[];
  summary?: ConfirmationAnalyticsSummary;
  search: string;
}

export function orderConfirmationSourceRows(
  rows?: ConfirmationSourceAnalyticsRow[],
): ConfirmationSourceAnalyticsRow[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const orderMap = new Map<string, number>(
    CONFIRMATION_SOURCE_KEYS.map((key, idx) => [key, idx]),
  );
  return rows
    .filter((row) => (row?.totalOrders ?? 0) > 0)
    .slice()
    .sort((a, b) => {
      const idxA = orderMap.has(a.key) ? orderMap.get(a.key)! : Number.MAX_SAFE_INTEGER;
      const idxB = orderMap.has(b.key) ? orderMap.get(b.key)! : Number.MAX_SAFE_INTEGER;
      return idxA - idxB;
    });
}

export const DeliveryReturnsConfirmationTable: React.FC<Props> = ({
  rows,
  summary,
  search,
}) => {
  const { t } = useTranslation();
  const { formatPrice } = useReportCurrency();

  const ordered = orderConfirmationSourceRows(rows);
  const query = search.toLowerCase().trim();
  const filtered = query
    ? ordered.filter((row) => {
        const label = getConfirmationSourceLabel(row.key, t).toLowerCase();
        return label.includes(query) || row.key.toLowerCase().includes(query);
      })
    : ordered;

  const awaitingConfirmation = summary?.awaitingConfirmation ?? 0;
  const cancelledBeforeConfirmation = summary?.cancelledBeforeConfirmation ?? 0;

  return (
    <div className="space-y-2 min-w-0 max-w-full">
      {filtered.length === 0 ? (
        <div className="py-12 text-center text-muted-foreground">
          <ShieldCheck className="h-10 w-10 mx-auto text-muted-foreground mb-2" />
          <p className="text-sm font-medium">{t("deliveryReturnsReport.noData", "لا توجد بيانات في الفترة المحددة")}</p>
        </div>
      ) : (
        <div className="w-full max-w-full overflow-x-auto">
          <table className="w-full min-w-[780px] text-start text-xs">
            <thead className="bg-muted border-b border-border/70 text-muted-foreground">
              <tr>
                <th className="py-3 px-4 font-semibold text-start whitespace-nowrap">
                  {t("deliveryReturnsReport.confirmationSourceCol", "المصدر")}
                </th>
                <th className="py-3 px-3 font-semibold text-start whitespace-nowrap">
                  {t("deliveryReturnsReport.deliveryRateCol", "نسبة التسليم")}
                </th>
                <th className="py-3 px-3 font-semibold text-start whitespace-nowrap">
                  {t("deliveryReturnsReport.returnRateCol", "نسبة المرتجع")}
                </th>
                <th className="py-3 px-3 font-semibold text-start whitespace-nowrap">
                  {t("deliveryReturnsReport.ordersCol", "الطلبات")}
                </th>
                <th className="py-3 px-3 font-semibold text-start whitespace-nowrap">
                  {t("deliveryReturnsReport.cancelledBeforeShippingCol", "اتلغى قبل الشحن")}
                </th>
                <th className="py-3 px-3 font-semibold text-start whitespace-nowrap">
                  {t("deliveryReturnsReport.shippedCol", "اتشحن")}
                </th>
                <th className="py-3 px-3 font-semibold text-start whitespace-nowrap text-success">
                  {t("deliveryReturnsReport.deliveredCol", "اتسلم")}
                </th>
                <th className="py-3 px-3 font-semibold text-start whitespace-nowrap text-warning">
                  {t("deliveryReturnsReport.returnedCol", "مرتجع")}
                </th>
                <th className="py-3 px-3 font-semibold text-start whitespace-nowrap text-primary">
                  {t("deliveryReturnsReport.inTransitCol", "في الطريق")}
                </th>
                <th className="py-3 px-4 font-semibold text-start whitespace-nowrap">
                  {t("deliveryReturnsReport.collectedCol", "المحصل")}
                </th>
                <th className="py-3 px-4 font-semibold text-start whitespace-nowrap">
                  {t("deliveryReturnsReport.lostShippingCol", "خسارة الشحن")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {filtered.map((row) => {
                const finished = (row.delivered || 0) + (row.returned || 0);
                const hasFinished = finished > 0;
                const isHighDelivery = row.deliveryRate >= 70;
                const isMidDelivery = row.deliveryRate >= 45 && row.deliveryRate < 70;

                return (
                  <tr
                    key={row.key}
                    className="hover:bg-muted/50 transition-colors"
                  >
                    <td className="py-3 px-4 font-medium text-foreground whitespace-nowrap">
                      {getConfirmationSourceLabel(row.key, t)}
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold tabular-nums whitespace-nowrap">
                      {hasFinished ? (
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] ${
                            isHighDelivery
                              ? "bg-success/10 text-success border border-success/40"
                              : isMidDelivery
                                ? "bg-warning/10 text-warning border border-warning/40"
                                : "bg-destructive/10 text-destructive border border-destructive/40"
                          }`}
                        >
                          {row.deliveryRate}%
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono text-muted-foreground tabular-nums whitespace-nowrap">
                      {hasFinished ? `${row.returnRate}%` : "—"}
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold text-foreground tabular-nums">
                      {row.totalOrders.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 font-mono text-muted-foreground tabular-nums">
                      {row.cancelledBeforeShipping.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold text-foreground tabular-nums">
                      {row.totalShipped.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 font-mono text-success tabular-nums">
                      {row.delivered.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 font-mono text-warning tabular-nums">
                      {row.returned.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 font-mono text-primary tabular-nums">
                      {row.inTransit.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-mono font-medium text-foreground tabular-nums whitespace-nowrap">
                      {formatPrice(row.codCollected)}
                    </td>
                    <td className="py-3 px-4 font-mono text-destructive tabular-nums whitespace-nowrap">
                      {formatPrice(row.lostShipping)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 p-2.5 bg-muted/40 rounded-lg border border-border/70 text-xs text-muted-foreground">
        <span>
          {t("deliveryReturnsReport.awaitingConfirmation", "لسه ما اتأكدش")}:{" "}
          <span className="font-mono font-semibold text-foreground tabular-nums">
            {awaitingConfirmation.toLocaleString()}
          </span>
        </span>
        <span>
          {t("deliveryReturnsReport.cancelledBeforeConfirmation", "اتلغى قبل التأكيد")}:{" "}
          <span className="font-mono font-semibold text-foreground tabular-nums">
            {cancelledBeforeConfirmation.toLocaleString()}
          </span>
        </span>
      </div>
    </div>
  );
};
