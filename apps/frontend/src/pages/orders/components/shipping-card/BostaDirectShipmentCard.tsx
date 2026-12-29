import React from "react";
import { PaperAirplaneIcon } from "@heroicons/react/24/outline";
import type { ShippingCompany } from "./shippingCardTypes";
import { AccountSelect } from "./AccountSelect";

export interface BostaDirectShipmentCardProps {
  loading: boolean;
  onBostaDirectShipment: () => void;
  accounts?: ShippingCompany[];
  selectedAccountId?: string;
  onSelectAccount?: (accountId: string) => void;
}

export const BostaDirectShipmentCard: React.FC<BostaDirectShipmentCardProps> = React.memo(
  ({ loading, onBostaDirectShipment, accounts, selectedAccountId, onSelectAccount }) => {
    return (
      <div className="p-3.5 rounded-lg border border-warning dark:border-warning/60 bg-warning/10 dark:bg-warning/20 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-warning dark:text-warning">
            إرسال فوري إلى شركة بوستا (Bosta)
          </span>
          <span className="text-[11px] text-success dark:text-success font-medium flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-success" />
            مفتاح الـ API مسجل
          </span>
        </div>

        <p className="text-xs text-foreground dark:dark:text-muted-foreground">
          سيتم إرسال عنوان العميل، المحافظة، والمنتجات، ومبلغ التحصيل فوراً لتوليد بوليصة بوستا الرسمية (AWB).
        </p>

        <AccountSelect
          id="bosta-account-select"
          accounts={accounts}
          selectedAccountId={selectedAccountId}
          onSelectAccount={onSelectAccount}
          disabled={loading}
        />

        <div className="pt-1">
          <button
            type="button"
            onClick={onBostaDirectShipment}
            disabled={loading}
            className="w-full sm:w-auto px-5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-warning text-white hover:bg-warning disabled:opacity-50 transition shadow-xs flex items-center justify-center gap-2 active:scale-97"
          >
            <PaperAirplaneIcon className="h-4 w-4 rotate-180" />
            <span>
              {loading
                ? "جاري الإرسال وتوليد البوليصة..."
                : "إرسال إلى بوستا وتوليد البوليصة"}
            </span>
          </button>
        </div>
      </div>
    );
  }
);

BostaDirectShipmentCard.displayName = "BostaDirectShipmentCard";
