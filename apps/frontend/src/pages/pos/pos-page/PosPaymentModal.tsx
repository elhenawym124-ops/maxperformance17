import React from "react";
import { X, Banknote, CreditCard, Sliders, Check, Loader2 } from "lucide-react";

interface PosPaymentModalProps {
  show: boolean;
  onClose: () => void;
  total: number;
  paymentMethod: "CASH" | "CARD" | "SPLIT";
  setPaymentMethod: (m: "CASH" | "CARD" | "SPLIT") => void;
  cashReceived: number;
  setCashReceived: (val: number) => void;
  splitCash: number;
  setSplitCash: (val: number) => void;
  splitCard: number;
  setSplitCard: (val: number) => void;
  change: number;
  processing: boolean;
  onCheckout: () => void;
  t: (key: string) => string;
}

export const PosPaymentModal: React.FC<PosPaymentModalProps> = ({
  show,
  onClose,
  total,
  paymentMethod,
  setPaymentMethod,
  cashReceived,
  setCashReceived,
  splitCash,
  setSplitCash,
  splitCard,
  setSplitCard,
  change,
  processing,
  onCheckout,
  t,
}) => {
  if (!show) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card rounded-2xl shadow-2xl max-w-md w-full p-6">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold text-foreground">
            {t("pos.k_48")}
          </h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-muted/50 rounded-full transition-colors"
          >
            <X className="h-5 w-5 text-muted-foreground" />
          </button>
        </div>

        <div className="text-center mb-6">
          <p className="text-muted-foreground">{t("pos.k_6")}</p>
          <p className="text-4xl font-bold text-primary tabular-nums">
            {total.toLocaleString()} {t("pos.k_39")}
          </p>
        </div>

        {/* Method Toggles */}
        <div className="flex gap-2 mb-6">
          {(["CASH", "CARD", "SPLIT"] as const).map((m) => (
            <button
              key={m}
              onClick={() => {
                setPaymentMethod(m);
                if (m === "SPLIT") {
                  const half = Math.round(total / 2);
                  setSplitCash(half);
                  setSplitCard(Math.max(0, total - half));
                }
              }}
              className={
                "flex-1 p-3 rounded-xl font-medium flex items-center justify-center gap-1.5 transition-all text-xs sm:text-sm " +
                (paymentMethod === m
                  ? "bg-primary text-primary-foreground shadow-lg"
                  : "bg-muted text-muted-foreground")
              }
            >
              {m === "CASH" ? (
                <>
                  <Banknote className="h-4 w-4" />
                  {t("pos.k_49")}
                </>
              ) : m === "CARD" ? (
                <>
                  <CreditCard className="h-4 w-4" />
                  {t("pos.k_50")}
                </>
              ) : (
                <>
                  <Sliders className="h-4 w-4" />
                  مقسم (كاش+فيزا)
                </>
              )}
            </button>
          ))}
        </div>

        {/* CASH mode details */}
        {paymentMethod === "CASH" && (
          <div className="mb-6">
            <label className="block text-sm font-medium mb-2 text-foreground">
              {t("pos.k_51")}
            </label>
            <input
              type="number"
              value={cashReceived}
              onChange={(e) => setCashReceived(Number(e.target.value))}
              className="w-full p-4 border-2 border-border bg-card rounded-xl text-2xl text-center font-bold text-foreground focus:border-primary outline-none transition-all"
            />
            <div className="flex gap-2 mt-3">
              {[50, 100, 200, 500].map((v) => (
                <button
                  key={v}
                  onClick={() => setCashReceived(v)}
                  className="flex-1 p-3 bg-muted text-foreground rounded-lg text-sm font-medium hover:bg-muted/70 transition-colors"
                >
                  {v}
                </button>
              ))}
            </div>
            {cashReceived >= total && (
              <div className="mt-4 p-4 bg-success/10 rounded-xl text-center border border-success/30">
                <p className="text-muted-foreground">{t("pos.k_8")}</p>
                <p className="text-3xl font-bold text-success">
                  {change.toLocaleString()} {t("pos.k_39")}
                </p>
              </div>
            )}
          </div>
        )}

        {/* SPLIT mode details */}
        {paymentMethod === "SPLIT" && (
          <div className="space-y-3 mb-6 bg-muted/30 p-3.5 rounded-xl border border-border/70">
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs font-medium text-foreground">
                  المبلغ نقداً (كاش)
                </label>
                <span className="text-[11px] text-muted-foreground">ج.م</span>
              </div>
              <input
                type="number"
                value={splitCash || ""}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSplitCash(val);
                  setSplitCard(Math.max(0, Math.round(total - val)));
                }}
                placeholder="0"
                className="w-full p-2.5 border border-border bg-card rounded-lg text-lg text-center font-bold text-foreground outline-none focus:border-primary tabular-nums"
              />
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs font-medium text-foreground">
                  المبلغ بالبطاقة (فيزا / مدى)
                </label>
                <span className="text-[11px] text-muted-foreground">ج.م</span>
              </div>
              <input
                type="number"
                value={splitCard || ""}
                onChange={(e) => setSplitCard(Number(e.target.value))}
                placeholder="0"
                className="w-full p-2.5 border border-border bg-card rounded-lg text-lg text-center font-bold text-foreground outline-none focus:border-primary tabular-nums"
              />
            </div>
            <div className="flex justify-between text-xs pt-1 border-t border-border/70">
              <span className="text-muted-foreground">
                إجمالي المدفوع:
              </span>
              <span
                className={
                  "font-bold tabular-nums " +
                  (splitCash + splitCard >= Math.floor(total)
                    ? "text-success"
                    : "text-destructive")
                }
              >
                {(splitCash + splitCard).toLocaleString()} /{" "}
                {total.toLocaleString()} {t("pos.k_39")}
              </span>
            </div>
          </div>
        )}

        <button
          onClick={onCheckout}
          disabled={
            processing ||
            (paymentMethod === "CASH" && cashReceived < total) ||
            (paymentMethod === "SPLIT" && splitCash + splitCard < Math.floor(total))
          }
          className="w-full bg-success text-success-foreground py-4 rounded-xl font-bold text-lg hover:bg-success/90 disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-all"
        >
          {processing ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : (
            <Check className="h-6 w-6" />
          )}
          {t("pos.k_52")}
        </button>
      </div>
    </div>
  );
};
