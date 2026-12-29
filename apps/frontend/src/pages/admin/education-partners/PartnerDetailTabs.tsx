import { Loader2, UserPlus } from "lucide-react";
import {
  channelLabel,
  currencyUnit,
  formatDate,
  isCommissionPending,
  methodLabel,
  money,
} from "./format";
import type { CommissionEntry, PartnerPayout, PartnerStudent } from "./types";

export type DetailTab = "students" | "commissions" | "payouts";

export interface PartnerDetailTabsProps {
  tab: DetailTab;
  students: PartnerStudent[];
  commissions: CommissionEntry[];
  payouts: PartnerPayout[];
  isEn: boolean;
  unlinkId: string | null;
  unlinkReason: string;
  unlinking: boolean;
  onToggleUnlink: (studentId: string) => void;
  onUnlinkReasonChange: (value: string) => void;
  onConfirmUnlink: (studentId: string) => void;
  onCancelUnlink: () => void;
  onOpenLink: () => void;
}

const CommissionStatusText = ({ entry, isEn }: { entry: CommissionEntry; isEn: boolean }) => {
  if (entry.status === "PAID") return <span className="text-success">{isEn ? "Paid" : "مصروفة"}</span>;
  if (entry.status === "CANCELLED") {
    return <span className="text-muted-foreground">{isEn ? "Cancelled" : "ملغاة"}</span>;
  }
  if (isCommissionPending(entry)) {
    return (
      <span className="text-muted-foreground">
        {isEn ? "Pending until " : "معلّقة حتى "}
        <span className="font-mono tabular-nums">{formatDate(entry.availableAt)}</span>
      </span>
    );
  }
  return <span className="text-warning">{isEn ? "Due" : "مستحقة"}</span>;
};

export function PartnerDetailTabs({
  tab,
  students,
  commissions,
  payouts,
  isEn,
  unlinkId,
  unlinkReason,
  unlinking,
  onToggleUnlink,
  onUnlinkReasonChange,
  onConfirmUnlink,
  onCancelUnlink,
  onOpenLink,
}: PartnerDetailTabsProps) {
  const unit = currencyUnit(isEn);

  if (tab === "students") {
    if (students.length === 0) {
      return (
        <div className="space-y-2.5 px-4 py-10 text-center">
          <p className="text-xs text-muted-foreground">
            {isEn ? "No linked students yet" : "لا يوجد طلاب مرتبطون بعد"}
          </p>
          <button
            type="button"
            onClick={onOpenLink}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97]"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>{isEn ? "Link student" : "ربط طالب"}</span>
          </button>
        </div>
      );
    }

    return (
      <>
        {students.map((st) => (
          <div key={st.id} className="space-y-2 px-3.5 py-2.5 sm:px-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-foreground">
                  {`${st.firstName} ${st.lastName}`.trim()}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  {st.code ? <span className="font-mono tabular-nums">{st.code}</span> : null}
                  <span className="font-mono tabular-nums">{formatDate(st.partnerAttributedAt)}</span>
                  <span>{channelLabel(st.partnerChannel, isEn)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onToggleUnlink(st.id)}
                className="inline-flex h-8 items-center rounded-lg border border-border/70 px-2.5 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/10 active:scale-[0.97]"
              >
                {isEn ? "Unlink" : "إلغاء الربط"}
              </button>
            </div>
            {unlinkId === st.id ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  value={unlinkReason}
                  onChange={(e) => onUnlinkReasonChange(e.target.value)}
                  placeholder={isEn ? "Reason for unlinking" : "سبب إلغاء الربط"}
                  aria-label={isEn ? "Reason for unlinking" : "سبب إلغاء الربط"}
                  className="min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
                <button
                  type="button"
                  onClick={onCancelUnlink}
                  className="inline-flex h-8 items-center rounded-lg border border-border/70 px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97]"
                >
                  {isEn ? "Cancel" : "إلغاء"}
                </button>
                <button
                  type="button"
                  disabled={unlinking}
                  onClick={() => onConfirmUnlink(st.id)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-destructive/30 bg-destructive/10 px-3 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/20 active:scale-[0.97] disabled:opacity-60"
                >
                  {unlinking ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                  <span>{isEn ? "Confirm" : "تأكيد"}</span>
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </>
    );
  }

  if (tab === "commissions") {
    if (commissions.length === 0) {
      return (
        <p className="px-4 py-10 text-center text-xs text-muted-foreground">
          {isEn ? "No commission entries yet" : "لا توجد عمولات مسجلة بعد"}
        </p>
      );
    }

    return (
      <>
        {commissions.map((entry) => (
          <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:px-4">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-foreground">{entry.payment?.studentName || "—"}</span>
                {entry.payment?.paymentNumber ? (
                  <span dir="ltr" className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {entry.payment.paymentNumber}
                  </span>
                ) : null}
                {entry.entryType === "ADJUSTMENT" ? (
                  <span className="rounded border border-destructive/20 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                    {isEn ? "Deduction" : "خصم"}
                  </span>
                ) : null}
              </div>
              <p className="text-[11px] text-muted-foreground">
                <span className="font-mono tabular-nums">{formatDate(entry.createdAt)}</span>
                {" · "}
                {isEn ? "Base" : "الدفعة"}{" "}
                <span className="font-mono tabular-nums">{money(entry.baseAmount)}</span> {unit}
                {" · "}
                <CommissionStatusText entry={entry} isEn={isEn} />
              </p>
            </div>
            <span className={`shrink-0 font-semibold ${entry.amount < 0 ? "text-destructive" : "text-foreground"}`}>
              <span className="font-mono tabular-nums">{money(entry.amount)}</span>{" "}
              <span className="text-[10px] font-normal text-muted-foreground">{unit}</span>
            </span>
          </div>
        ))}
      </>
    );
  }

  if (payouts.length === 0) {
    return (
      <p className="px-4 py-10 text-center text-xs text-muted-foreground">
        {isEn ? "No payouts recorded yet" : "لا توجد صرفيات مسجلة بعد"}
      </p>
    );
  }

  return (
    <>
      {payouts.map((p) => (
        <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:px-4">
          <div className="min-w-0 space-y-0.5">
            <p className="font-medium text-foreground">{methodLabel(p.method, isEn)}</p>
            <p className="text-[11px] text-muted-foreground">
              <span className="font-mono tabular-nums">{formatDate(p.paidAt)}</span>
              {p.reference ? (
                <>
                  {" · "}
                  <span dir="ltr" className="font-mono tabular-nums">{p.reference}</span>
                </>
              ) : null}
              {p.notes ? ` · ${p.notes}` : null}
            </p>
          </div>
          <span className="shrink-0 font-semibold text-foreground">
            <span className="font-mono tabular-nums">{money(p.amount)}</span>{" "}
            <span className="text-[10px] font-normal text-muted-foreground">{unit}</span>
          </span>
        </div>
      ))}
    </>
  );
}
