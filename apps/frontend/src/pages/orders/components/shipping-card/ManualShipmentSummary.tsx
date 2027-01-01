import React from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

export interface ManualShipmentSummaryProps {
  carrierName?: string | null;
  notes?: string | null;
  onCancel: () => void;
}

/** A shipment sent by hand and saved without a waybill number. */
export const ManualShipmentSummary: React.FC<ManualShipmentSummaryProps> = ({
  carrierName,
  notes,
  onCancel,
}) => (
  <div
    data-testid="manual-shipment-summary"
    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 p-3"
  >
    <div className="min-w-0">
      <p className="text-sm font-semibold text-foreground">{carrierName || "شحن يدوي"}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">بدون رقم بوليصة</p>
      {notes ? <p className="mt-1 break-words text-sm text-foreground">{notes}</p> : null}
    </div>
    <button
      type="button"
      onClick={onCancel}
      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-destructive/30 bg-background px-3 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 active:scale-[0.97] sm:min-h-9"
    >
      <XMarkIcon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>إلغاء الشحنة</span>
    </button>
  </div>
);
