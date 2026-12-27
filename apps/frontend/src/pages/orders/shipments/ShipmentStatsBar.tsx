import React from "react";
import {
  Truck,
  Clock,
  CheckCircle2,
  AlertCircle,
  Banknote,
} from "lucide-react";
import { useCurrency } from "../../../hooks/useCurrency";

interface ShipmentStatsBarProps {
  totalShipments: number;
  inTransit: number;
  delivered: number;
  returned: number;
  pendingRemittanceAmount: number;
}

/**
 * One summary strip, not five cards: the same counts already live in the stage
 * pills above, so this only has to surface the numbers that have no pill (total,
 * in-transit, the return roll-up and the money still with the carrier).
 */
export const ShipmentStatsBar: React.FC<ShipmentStatsBarProps> = ({
  totalShipments,
  inTransit,
  delivered,
  returned,
  pendingRemittanceAmount,
}) => {
  const { formatPrice } = useCurrency();

  const items = [
    { key: "total", label: "إجمالي الشحنات", value: totalShipments, icon: Truck, ink: "text-foreground" },
    { key: "transit", label: "قيد التوصيل", value: inTransit, icon: Clock, ink: "text-foreground" },
    { key: "delivered", label: "تم التسليم", value: delivered, icon: CheckCircle2, ink: "text-foreground" },
    { key: "returned", label: "مرتجع / ملغي", value: returned, icon: AlertCircle, ink: "text-destructive" },
    {
      key: "remittance",
      label: "معلق التحصيل",
      value: formatPrice(pendingRemittanceAmount || 0),
      icon: Banknote,
      ink: "text-warning-foreground dark:text-warning",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-y-2 rounded-xl border border-border/70 bg-card p-2 sm:grid-cols-5 sm:gap-y-0 sm:p-0">
      {items.map((item, i) => {
        const Icon = item.icon;
        return (
          <div
            key={item.key}
            className={`px-2 py-1 sm:px-3 sm:py-2.5 ${
              i > 0 ? "sm:border-s sm:border-border/60" : ""
            } ${item.key === "remittance" ? "col-span-2 sm:col-span-1" : ""}`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <Icon className="h-3.5 w-3.5 text-muted-foreground/70" />
              <span className="whitespace-nowrap">{item.label}</span>
            </div>
            <p className={`mt-0.5 font-mono text-base font-bold tabular-nums sm:text-lg ${item.ink}`}>
              {item.value}
            </p>
          </div>
        );
      })}
    </div>
  );
};

export default ShipmentStatsBar;
