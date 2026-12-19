import React from "react";
import { TruckIcon } from "@heroicons/react/24/outline";
import { getCarrierLabel, getSuggestedCarrierLabel } from "../../../../utils/carrierDisplay";
import type { PreparationOrder } from "../types";

interface PreparationCarrierBadgeProps {
  order: Pick<
    PreparationOrder,
    | "carrierName"
    | "carrierProviderKey"
    | "carrierTrackingNumber"
    | "carrierShipmentStatus"
    | "turboTrackingNumber"
    | "shipments"
    | "suggestedCarrierName"
    | "suggestedCarrierProviderKey"
    | "suggestedCarrierStrategy"
    | "suggestedCarrierGroupName"
  >;
  className?: string;
  showTracking?: boolean;
}

export const PreparationCarrierBadge: React.FC<PreparationCarrierBadgeProps> = ({
  order,
  className = "",
  showTracking = true,
}) => {
  const carrierName = getCarrierLabel(order.carrierProviderKey, order.carrierName);
  const trackingNumber =
    order.carrierTrackingNumber ||
    order.turboTrackingNumber ||
    order.shipments?.find((s) => String(s.status || "").toUpperCase() !== "CANCELLED")?.trackingNumber ||
    null;

  const suggestedCarrierName = carrierName ? null : getSuggestedCarrierLabel(order);

  if (!carrierName && suggestedCarrierName) {
    return (
      <span
        className={`inline-flex max-w-full items-center gap-1 rounded-md border border-dashed border-border/80 bg-muted/30 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground ${className}`}
        title={`الشركة المقترحة حسب قواعد التوزيع: ${suggestedCarrierName}${order.suggestedCarrierGroupName ? ` — ${order.suggestedCarrierGroupName}` : ""}`}
        data-testid="prep-suggested-carrier"
      >
        <TruckIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="truncate">مقترحة: {suggestedCarrierName}</span>
      </span>
    );
  }

  if (!carrierName) {
    return (
      <span
        className={`inline-flex max-w-full items-center gap-1 rounded-md border border-dashed border-border/70 bg-muted/30 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground ${className}`}
        title="لم تُسند هذه الطلبية لشركة شحن بعد"
      >
        <TruckIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
        بدون شركة شحن
      </span>
    );
  }

  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 rounded-md border border-primary/30 bg-primary/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-primary ${className}`}
      title={`شركة الشحن: ${carrierName}${trackingNumber ? ` — بوليصة ${trackingNumber}` : ""}`}
    >
      <TruckIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="truncate">{carrierName}</span>
      {showTracking && trackingNumber ? (
        <span className="font-mono text-[10px] font-medium opacity-75" dir="ltr">
          {trackingNumber}
        </span>
      ) : null}
    </span>
  );
};

export default PreparationCarrierBadge;
