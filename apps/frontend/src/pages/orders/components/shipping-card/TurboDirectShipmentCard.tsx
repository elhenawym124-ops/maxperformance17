import React from "react";
import { TruckIcon, PaperAirplaneIcon } from "@heroicons/react/24/outline";
import { useCurrency } from "../../../../hooks/useCurrency";
import type { ShippingCompany } from "./shippingCardTypes";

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
    const showAccountSelector = Boolean(accounts && accounts.length > 1);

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

        {showAccountSelector && (
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
            <label
              htmlFor="turbo-account-select"
              className="shrink-0 text-xs font-medium text-muted-foreground"
            >
              الحساب
            </label>
            <select
              id="turbo-account-select"
              value={selectedAccountId || ""}
              onChange={(e) => onSelectAccount?.(e.target.value)}
              disabled={loading}
              className="min-h-9 w-full rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs font-medium text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/40 disabled:opacity-50 sm:max-w-xs"
            >
              {accounts!.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.isDefaultAccount ? `${account.name} (افتراضي)` : account.name}
                </option>
              ))}
            </select>
          </div>
        )}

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
