/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";
import { ClipboardDocumentIcon } from "@heroicons/react/24/outline";
import { useCurrency } from "../../../../hooks/useCurrency";

export interface ShippingTrackingHeaderProps {
  order: any;
  existingTracking: string;
  existingCarrierName: string;
  isQpExpress: boolean;
  isBosta: boolean;
  isTurbo: boolean;
  isMega?: boolean;
  onCopyTracking: () => void;
}

export const ShippingTrackingHeader: React.FC<ShippingTrackingHeaderProps> = ({
  order,
  existingTracking,
  existingCarrierName,
  isQpExpress,
  isBosta,
  isTurbo,
  isMega = false,
  onCopyTracking,
}) => {
  const { formatPrice } = useCurrency();
  const providerTag = isQpExpress
    ? "QP API"
    : isBosta
      ? "Bosta API"
      : isTurbo
        ? "Turbo API"
        : isMega
          ? "Mega API"
          : null;

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-border/70 bg-muted/20 p-3 sm:grid-cols-3">
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <p className="text-[11px] text-muted-foreground">شركة الشحن</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <p className="text-sm font-semibold text-foreground">{existingCarrierName}</p>
          {providerTag ? (
            <span className="rounded border border-border/70 bg-background px-1.5 py-0.5 font-mono text-[9px] font-medium text-muted-foreground">
              {providerTag}
            </span>
          ) : null}
        </div>
      </div>

      <div className="min-w-0">
        <p className="text-[11px] text-muted-foreground">رقم التتبع (AWB)</p>
        <div className="mt-0.5 flex items-center gap-1">
          <span
            className="truncate font-mono text-sm font-bold tabular-nums text-primary"
            dir="ltr"
          >
            {existingTracking}
          </span>
          <button
            type="button"
            onClick={onCopyTracking}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.97]"
            title="نسخ رقم التتبع"
            aria-label="نسخ رقم التتبع"
          >
            <ClipboardDocumentIcon className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="min-w-0">
        <p className="text-[11px] text-muted-foreground">قيمة التحصيل (COD)</p>
        <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-foreground">
          {formatPrice(order?.total || 0)}
        </p>
      </div>
    </div>
  );
};
