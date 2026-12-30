import React, { useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { money } from "../shared";
import { FormSheet } from "../../education-management/forms/FormSheet";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  FIELD_CLS,
  LABEL_CLS,
} from "../../education-management/forms/fieldStyles";

export interface DailyClosingDecisionModalProps {
  mode: "close" | "reopen";
  date: string;
  netAmount: number;
  isEn: boolean;
  onClose: () => void;
  onConfirm: (noteOrReason: string) => Promise<void>;
}

export const DailyClosingDecisionModal: React.FC<DailyClosingDecisionModalProps> = ({
  mode,
  date,
  netAmount,
  isEn,
  onClose,
  onConfirm,
}) => {
  const inputId = useId();
  const currency = isEn ? "EGP" : "ج.م";
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const isClose = mode === "close";

  const handleConfirm = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await onConfirm(text.trim());
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const confirmCls = isClose
    ? BTN_PRIMARY_CLS
    : "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-warning px-4 text-xs font-semibold text-warning-foreground transition-colors hover:bg-warning/90 active:scale-[0.97] disabled:opacity-60 sm:min-h-9";

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {isEn ? "Cancel" : "إلغاء"}
      </button>
      <button type="button" onClick={handleConfirm} disabled={saving} className={confirmCls}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {isClose
            ? saving
              ? isEn ? "Closing..." : "جارٍ الإغلاق..."
              : isEn ? "Close day" : "إغلاق اليوم"
            : saving
              ? isEn ? "Reopening..." : "جارٍ الفتح..."
              : isEn ? "Reopen day" : "إعادة فتح اليوم"}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet
      title={isClose ? (isEn ? "Close day" : "إغلاق اليوم") : isEn ? "Reopen day" : "إعادة فتح اليوم"}
      onClose={onClose}
      footer={footer}
      isEn={isEn}
    >
      <div className="space-y-3.5">
        <p className="text-xs text-foreground">
          {isClose ? (
            isEn ? (
              <>
                Day <span className="font-mono font-semibold tabular-nums" dir="ltr">{date}</span> closes with net{" "}
                <span className="font-mono font-semibold tabular-nums">{money(netAmount)}</span> {currency}; new payments for it will be blocked.
              </>
            ) : (
              <>
                سيُغلق يوم <span className="font-mono font-semibold tabular-nums" dir="ltr">{date}</span> بصافي{" "}
                <span className="font-mono font-semibold tabular-nums">{money(netAmount)}</span> {currency} وتُمنع أي دفعات جديدة عليه.
              </>
            )
          ) : isEn ? (
            <>
              Day <span className="font-mono font-semibold tabular-nums" dir="ltr">{date}</span> (net{" "}
              <span className="font-mono font-semibold tabular-nums">{money(netAmount)}</span> {currency}) reopens to record or correct payments.
            </>
          ) : (
            <>
              سيُعاد فتح يوم <span className="font-mono font-semibold tabular-nums" dir="ltr">{date}</span> (صافي{" "}
              <span className="font-mono font-semibold tabular-nums">{money(netAmount)}</span> {currency}) للسماح بتسجيل أو تصحيح المدفوعات.
            </>
          )}
        </p>

        <div className="space-y-1">
          <label htmlFor={inputId} className={LABEL_CLS}>
            {isClose ? (isEn ? "Notes" : "ملاحظات") : isEn ? "Reopen reason" : "سبب إعادة الفتح"}
          </label>
          <input
            id={inputId}
            type="text"
            className={FIELD_CLS}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              isClose
                ? isEn ? "Notes (optional)" : "ملاحظات (اختياري)"
                : isEn ? "Reopen reason (optional)" : "سبب إعادة الفتح (اختياري)"
            }
          />
        </div>
      </div>
    </FormSheet>
  );
};
