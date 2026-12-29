import React from "react";
import { TruckIcon, PaperAirplaneIcon } from "@heroicons/react/24/outline";
import { useCurrency } from "../../../../hooks/useCurrency";
import type { ShippingCompany } from "./shippingCardTypes";
import { AccountSelect } from "./AccountSelect";

export interface TurboDirectShipmentCardProps {
  orderTotal: number;
  loading: boolean;
  onTurboDirectShipment: () => void;
  accounts?: ShippingCompany[];
  selectedAccountId?: string;
  onSelectAccount?: (accountId: string) => void;
}

export const TurboDirectShipmentCard: React.FC<TurboDirectShipmentCardProps> = React.memo(
  ({
    orderTotal,
    loading,
    onTurboDirectShipment,
    accounts,
    selectedAccountId,
    onSelectAccount,
  }) => {
    const { formatPrice } = useCurrency();

    return (
      <div
        data-testid="turbo-direct-shipment"
        className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3.5 sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <span
              className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
              aria-hidden="true"
            >
              <TruckIcon className="size-4" />
            </span>
            إرسال إلى تربو (Turbo)
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-success">
            <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
            الحساب جاهز
          </span>
        </div>

        <AccountSelect
          id="turbo-account-select"
          accounts={accounts}
          selectedAccountId={selectedAccountId}
          onSelectAccount={onSelectAccount}
          disabled={loading}
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            قيمة التحصيل:{" "}
            <span className="font-mono font-semibold tabular-nums text-foreground">
              {formatPrice(orderTotal)}
            </span>
          </p>
          <button
            type="button"
            onClick={onTurboDirectShipment}
            disabled={loading}
            className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.97] disabled:opacity-50 sm:h-10 sm:w-auto"
          >
            <PaperAirplaneIcon className="size-4 rotate-180" aria-hidden="true" />
            <span>{loading ? "جاري إرسال الشحنة..." : "إرسال وتوليد البوليصة"}</span>
          </button>
        </div>
      </div>
    );
  },
);

TurboDirectShipmentCard.displayName = "TurboDirectShipmentCard";
