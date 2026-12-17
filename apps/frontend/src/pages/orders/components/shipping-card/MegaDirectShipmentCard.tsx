import React from "react";
import { TruckIcon, PaperAirplaneIcon } from "@heroicons/react/24/outline";
import { useCurrency } from "../../../../hooks/useCurrency";

export interface MegaDirectShipmentCardProps {
  orderTotal: number;
  loading: boolean;
  onMegaDirectShipment: () => void;
}

export const MegaDirectShipmentCard: React.FC<MegaDirectShipmentCardProps> = React.memo(
  ({ orderTotal, loading, onMegaDirectShipment }) => {
    const { formatPrice } = useCurrency();

    return (
      <div className="p-3.5 rounded-lg border border-border bg-muted/40 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-foreground flex items-center gap-1.5">
            <TruckIcon className="h-4 w-4 text-primary" />
            إرسال فوري إلى شركة ميجا (Mega)
          </span>
          <span className="text-[11px] text-success font-medium flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-success" />
            الحساب مفعل وجاهز
          </span>
        </div>

        <p className="text-xs text-muted-foreground">
          سيتم إرسال بيانات العميل والمنتجات ومبلغ التحصيل (
          <span className="font-mono tabular-nums font-semibold text-foreground">
            {formatPrice(orderTotal)}
          </span>
          ) فوراً إلى حسابك لدى ميجا وتوليد رقم البوليصة.
        </p>

        <div className="pt-1">
          <button
            type="button"
            onClick={onMegaDirectShipment}
            disabled={loading}
            className="w-full sm:w-auto px-5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-primary text-white hover:bg-primary/90 disabled:opacity-50 transition shadow-xs flex items-center justify-center gap-2 active:scale-97"
          >
            <PaperAirplaneIcon className="h-4 w-4 rotate-180" />
            <span>
              {loading
                ? "جاري الإرسال لميجا وتوليد البوليصة..."
                : "إرسال إلى شركة ميجا وتوليد البوليصة"}
            </span>
          </button>
        </div>
      </div>
    );
  }
);

MegaDirectShipmentCard.displayName = "MegaDirectShipmentCard";
