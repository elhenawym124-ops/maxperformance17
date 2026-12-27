import React from "react";
import { useTranslation } from "react-i18next";
import { X, RefreshCw } from "lucide-react";
import type { EducationEnrollment } from "../types";

export interface RenewEnrollmentModalProps {
  renewTarget: EducationEnrollment;
  renewMonths: number;
  setRenewMonths: (months: number) => void;
  renewAmount: number;
  setRenewAmount: (amount: number) => void;
  renewMethod: "CASH" | "CARD" | "TRANSFER";
  setRenewMethod: (method: "CASH" | "CARD" | "TRANSFER") => void;
  renewSaving: boolean;
  renewPreviewDate: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const RenewEnrollmentModal: React.FC<RenewEnrollmentModalProps> = ({
  renewTarget,
  renewMonths,
  setRenewMonths,
  renewAmount,
  setRenewAmount,
  renewMethod,
  setRenewMethod,
  renewSaving,
  renewPreviewDate,
  onClose,
  onConfirm,
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" dir={isEn ? "ltr" : "rtl"}>
      <div className="w-full max-w-md bg-card border border-border/80 rounded-xl shadow-xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/70">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-foreground">{isEn ? "Renew subscription" : "تجديد الاشتراك"}</h3>
            <p className="text-[11px] text-muted-foreground truncate">
              {renewTarget.student ? `${renewTarget.student.firstName} ${renewTarget.student.lastName || ""}` : ""} •{" "}
              {renewTarget.package?.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-muted-foreground hover:bg-muted rounded-lg"
            aria-label={isEn ? "Close" : "إغلاق"}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">{isEn ? "Months" : "المدة (شهور)"}</label>
              <select
                className="w-full bg-background border border-input rounded-xl px-3 py-2 text-sm text-foreground"
                value={renewMonths}
                onChange={(e) => setRenewMonths(Number(e.target.value))}
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    {isEn ? `${m} months` : `${m} شهور`}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">{isEn ? "Amount (EGP)" : "المبلغ (ج.م)"}</label>
              <input
                type="number"
                min={0}
                step="0.01"
                className="w-full bg-background border border-input rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-foreground"
                value={renewAmount}
                onChange={(e) => setRenewAmount(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-foreground">{isEn ? "Payment method" : "طريقة الدفع"}</label>
            <select
              className="w-full bg-background border border-input rounded-xl px-3 py-2 text-sm text-foreground"
              value={renewMethod}
              onChange={(e) => setRenewMethod(e.target.value as "CASH" | "CARD" | "TRANSFER")}
            >
              <option value="CASH">{isEn ? "Cash" : "كاش"}</option>
              <option value="CARD">{isEn ? "Card" : "بطاقة"}</option>
              <option value="TRANSFER">{isEn ? "Transfer" : "تحويل"}</option>
            </select>
          </div>

          <div className="rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground space-y-0.5">
            <div className="flex items-center justify-between">
              <span>{isEn ? "Renewal covers until" : "التجديد يغطي حتى"}</span>
              <span className="font-mono tabular-nums text-foreground">{renewPreviewDate}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>{isEn ? "Monthly collection paused" : "التحصيل الشهري متوقف"}</span>
              <span className="text-foreground">{isEn ? "Yes, within the period" : "نعم، خلال المدة"}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border/70">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-border text-foreground hover:bg-muted"
          >
            {isEn ? "Cancel" : "إلغاء"}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={renewSaving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${renewSaving ? "animate-spin" : ""}`} />
            {isEn ? "Confirm renewal" : "تأكيد التجديد"}
          </button>
        </div>
      </div>
    </div>
  );
};
