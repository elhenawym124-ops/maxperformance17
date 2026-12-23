import React from "react";
import { useTranslation } from "react-i18next";
import { ShoppingCart, Clock, AlertTriangle, DollarSign } from "lucide-react";
import { useCurrency } from "../../../hooks/useCurrency";
import type { IncompleteStats } from "../incompleteUtils";

interface IncompleteOrdersStatsBarProps {
  stats: IncompleteStats | {
    total: number;
    active: number;
    lost: number;
    totalValue: number;
    activeValue: number;
    lostValue: number;
  };
  statsAreServer: boolean;
}

export const IncompleteOrdersStatsBar: React.FC<IncompleteOrdersStatsBarProps> = ({
  stats,
  statsAreServer,
}) => {
  const { t } = useTranslation();
  const { formatPrice } = useCurrency();

  const statCards = [
    {
      label: t("orders.total"),
      value: stats.total,
      icon: ShoppingCart,
      color: "text-primary",
      dotBg: "bg-primary",
      sub: statsAreServer ? undefined : t("orders.incompletePageStats"),
    },
    {
      label: t("orders.incompleteStatusActive"),
      value: stats.active,
      icon: Clock,
      color: "text-warning",
      dotBg: "bg-warning",
      sub: statsAreServer
        ? formatPrice(stats.activeValue)
        : `${formatPrice(stats.activeValue)} · ${t("orders.incompletePageStats")}`,
    },
    {
      label: t("orders.incompleteStatusLost"),
      value: stats.lost,
      icon: AlertTriangle,
      color: "text-destructive",
      dotBg: "bg-destructive",
      sub: statsAreServer
        ? formatPrice(stats.lostValue)
        : `${formatPrice(stats.lostValue)} · ${t("orders.incompletePageStats")}`,
    },
    {
      label: t("orders.totalValue"),
      value: formatPrice(stats.totalValue),
      icon: DollarSign,
      color: "text-success",
      dotBg: "bg-success",
    },
  ];

  return (
    <div className="rounded-xl border border-border/70 bg-card shadow-2xs overflow-hidden">
      <div className="grid grid-cols-2 divide-y divide-border/50 sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
        {statCards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div key={idx} className="p-3 sm:p-4 flex flex-col justify-between min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-xs font-semibold leading-snug text-muted-foreground mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${card.color}`} />
                  <span className="leading-snug">{card.label}</span>
                </div>
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${card.dotBg}`} />
              </div>
              <div className="text-base font-bold leading-tight text-foreground tabular-nums">
                {typeof card.value === "number" ? (
                  <span dir="ltr" className="inline-block font-mono tabular-nums">
                    {card.value.toLocaleString("en-US")}
                  </span>
                ) : (
                  <span dir="ltr" className="inline-block font-mono tabular-nums">
                    {card.value}
                  </span>
                )}
              </div>
              {card.sub && (
                <div className="text-[11px] leading-snug text-muted-foreground mt-1 tabular-nums break-words">
                  {card.sub}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default IncompleteOrdersStatsBar;
