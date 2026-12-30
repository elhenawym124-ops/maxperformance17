import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { buildApiUrl } from "../../utils/urlHelper";
import { getActivePortalToken } from "../../utils/portalSessionManager";
import { formatDate, money } from "../admin/education-partners/format";
import { PARTNER_LOGIN_PATH } from "./usePartnerPortal";
import type { PortalLastAccount, PortalPayoutRequest } from "./partnerPortalTypes";

type RequestMethod = PortalPayoutRequest["method"];

export interface PartnerPayoutRequestProps {
  signedIn: boolean;
  due: number;
  payoutRequest?: PortalPayoutRequest | null;
  lastAccount?: PortalLastAccount | null;
  onChanged: () => void;
  onSignOut: () => void;
}

const METHODS: Array<{ value: RequestMethod; label: string }> = [
  { value: "INSTAPAY", label: "إنستاباي" },
  { value: "WALLET", label: "محفظة" },
  { value: "TRANSFER", label: "تحويل بنكي" },
  { value: "CASH", label: "كاش" },
];

const ACCOUNT_LABELS: Record<Exclude<RequestMethod, "CASH">, string> = {
  INSTAPAY: "عنوان إنستاباي أو رقم الموبايل",
  WALLET: "رقم المحفظة",
  TRANSFER: "رقم الحساب أو الآيبان",
};

const isRequestMethod = (value: unknown): value is RequestMethod =>
  METHODS.some((m) => m.value === value);

const PRIMARY_BTN =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60";
const SECONDARY_BTN =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] disabled:opacity-60";
const INPUT =
  "mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary";

export function PartnerPayoutRequest({
  signedIn,
  due,
  payoutRequest,
  lastAccount,
  onChanged,
  onSignOut,
}: PartnerPayoutRequestProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [method, setMethod] = useState<RequestMethod>("INSTAPAY");
  const [account, setAccount] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");

  if (!signedIn) {
    if (due <= 0) return null;
    return (
      <div className="border-t border-border/70 px-3.5 py-3 sm:px-4">
        <Link to={PARTNER_LOGIN_PATH} className={`${SECONDARY_BTN} w-full sm:w-auto`}>
          ادخل بحسابك لطلب الصرف
        </Link>
      </div>
    );
  }

  const authHeaders = () => ({
    Authorization: `Bearer ${getActivePortalToken("partner") ?? ""}`,
  });

  const handleOpenForm = () => {
    setMethod(lastAccount && isRequestMethod(lastAccount.method) ? lastAccount.method : "INSTAPAY");
    setAccount(lastAccount?.account ?? "");
    setError("");
    setFormOpen(true);
  };

  const handleCancelRequest = async () => {
    setCancelling(true);
    setError("");
    try {
      const res = await fetch(buildApiUrl("education/partner-portal/me/payout-request"), {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.status === 401) {
        onSignOut();
        return;
      }
      const json = (await res.json().catch(() => null)) as { success?: boolean; message?: string } | null;
      if (!res.ok || !json?.success) {
        setError(json?.message || "تعذر إلغاء الطلب");
        return;
      }
      setConfirmCancel(false);
      onChanged();
    } catch {
      setError("تعذر الاتصال، حاول مرة أخرى");
    } finally {
      setCancelling(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedAccount = account.trim();
    if (method !== "CASH" && !trimmedAccount) {
      setError("اكتب بيانات الحساب");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const body = method === "CASH" ? { method } : { method, account: trimmedAccount };
      const res = await fetch(buildApiUrl("education/partner-portal/me/payout-request"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        onSignOut();
        return;
      }
      const json = (await res.json().catch(() => null)) as { success?: boolean; message?: string } | null;
      if (!res.ok || !json?.success) {
        setError(json?.message || "تعذر إرسال الطلب");
        return;
      }
      setFormOpen(false);
      onChanged();
    } catch {
      setError("تعذر الاتصال، حاول مرة أخرى");
    } finally {
      setSaving(false);
    }
  };

  if (payoutRequest?.status === "PENDING") {
    return (
      <div className="space-y-2 border-t border-border/70 px-3.5 py-3 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5 text-xs">
            <p className="font-semibold text-foreground">
              طلب صرف <span className="font-mono tabular-nums">{money(payoutRequest.amount)}</span> ج.م وصل للمركز
            </p>
            <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {formatDate(payoutRequest.createdAt)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!confirmCancel ? (
              <button
                type="button"
                disabled={cancelling}
                onClick={() => {
                  setError("");
                  setConfirmCancel(true);
                }}
                className={SECONDARY_BTN}
              >
                إلغاء الطلب
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleCancelRequest()}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/20 active:scale-[0.97] disabled:opacity-60"
                >
                  {cancelling ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                  تأكيد الإلغاء
                </button>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => setConfirmCancel(false)}
                  className={SECONDARY_BTN}
                >
                  تراجع
                </button>
              </>
            )}
          </div>
        </div>
        {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
      </div>
    );
  }

  if (due <= 0) return null;

  return (
    <div className="space-y-3 border-t border-border/70 px-3.5 py-3 sm:px-4">
      {payoutRequest?.status === "REJECTED" ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <p className="font-semibold">المركز رفض طلب الصرف</p>
          {payoutRequest.reason ? <p className="mt-0.5">{payoutRequest.reason}</p> : null}
        </div>
      ) : null}

      {!formOpen ? (
        <button type="button" onClick={handleOpenForm} className={`${PRIMARY_BTN} w-full sm:w-auto`}>
          اطلب صرف مستحقك
        </button>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <label className="block text-xs font-medium text-muted-foreground">
            طريقة الصرف
            <select
              value={method}
              onChange={(e) => {
                const next = e.target.value as RequestMethod;
                setMethod(next);
                // An InstaPay address is no wallet number: only offer the account that goes with the method.
                setAccount(next === lastAccount?.method ? (lastAccount.account ?? "") : "");
                setError("");
              }}
              className={INPUT}
            >
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          {method !== "CASH" ? (
            <label className="block text-xs font-medium text-muted-foreground">
              {ACCOUNT_LABELS[method]}
              <input
                type="text"
                dir="ltr"
                required
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                className={`${INPUT} font-mono`}
              />
            </label>
          ) : null}

          {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}

          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={saving} className={PRIMARY_BTN}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              ابعت الطلب
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setFormOpen(false);
                setError("");
              }}
              className={SECONDARY_BTN}
            >
              إلغاء
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
