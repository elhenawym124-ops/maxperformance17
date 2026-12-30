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

export interface TopupDecisionModalProps {
  kind: "release" | "reject";
  amount: number;
  parentName: string;
  isEn: boolean;
  onClose: () => void;
  onConfirm: (reason?: string) => Promise<void>;
}

export const TopupDecisionModal: React.FC<TopupDecisionModalProps> = ({
  kind,
  amount,
  parentName,
  isEn,
  onClose,
  onConfirm,
}) => {
  const reasonId = useId();
  const currency = isEn ? "EGP" : "ج.م";
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const isRelease = kind === "release";

  const handleConfirm = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await onConfirm(isRelease ? undefined : reason.trim() || undefined);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const confirmCls = isRelease
    ? BTN_PRIMARY_CLS
    : "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-destructive px-4 text-xs font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90 active:scale-[0.97] disabled:opacity-60 sm:min-h-9";

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {isEn ? "Cancel" : "إلغاء"}
      </button>
      <button type="button" onClick={handleConfirm} disabled={saving} className={confirmCls}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {isRelease
            ? saving
              ? isEn ? "Approving..." : "جارٍ الاعتماد..."
              : isEn ? "Approve top-up" : "اعتماد الشحن"
            : saving
              ? isEn ? "Rejecting..." : "جارٍ الرفض..."
              : isEn ? "Reject top-up" : "رفض الطلب"}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet
      title={isRelease ? (isEn ? "Approve wallet top-up" : "اعتماد شحن المحفظة") : isEn ? "Reject wallet top-up" : "رفض طلب الشحن"}
      onClose={onClose}
      footer={footer}
      isEn={isEn}
    >
      <div className="space-y-3.5">
        <p className="text-xs text-foreground">
          {isRelease ? (
            isEn ? (
              <>
                <span className="font-mono font-semibold tabular-nums">{money(amount)}</span> {currency} will be added to {parentName}&apos;s wallet and posted to the treasury.
              </>
            ) : (
              <>
                سيُضاف <span className="font-mono font-semibold tabular-nums">{money(amount)}</span> {currency} لمحفظة {parentName} ويُسجَّل إيداعاً في الخزينة.
              </>
            )
          ) : isEn ? (
            <>
              Top-up of <span className="font-mono font-semibold tabular-nums">{money(amount)}</span> {currency} for {parentName} will be rejected; no money moves.
            </>
          ) : (
            <>
              سيُرفض طلب شحن <span className="font-mono font-semibold tabular-nums">{money(amount)}</span> {currency} لـ {parentName} ولن يتحرك أي مبلغ.
            </>
          )}
        </p>

        {!isRelease ? (
          <div className="space-y-1">
            <label htmlFor={reasonId} className={LABEL_CLS}>
              {isEn ? "Rejection reason" : "سبب الرفض"}
            </label>
            <input
              id={reasonId}
              type="text"
              className={FIELD_CLS}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={isEn ? "Rejection reason (optional)" : "سبب الرفض (اختياري)"}
            />
          </div>
        ) : null}
      </div>
    </FormSheet>
  );
};
