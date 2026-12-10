import React from "react";
import { Wallet } from "lucide-react";
import { apiClient } from "../../../../services/apiClient";
import { formatNumber } from "../../dashboard/money";

/**
 * محفظة العميل — الأرصدة الحقيقية من دفتر الحسابات (FEES / AD_CUSTODY)
 * وآخر الحركات. الأرقام جاية من السيرفر؛ الواجهة بس بتعرضها.
 */

interface WalletEntry {
  id: string;
  account: string;
  kind: string;
  amount: number;
  balanceAfter: number;
  occurredAt?: string;
}

interface WalletPayload {
  clientId: string;
  clientName: string;
  currency: string;
  accounts: { FEES?: number; AD_CUSTODY?: number };
  entries: WalletEntry[];
  reconcile?: { drift?: { FEES?: number | null; AD_CUSTODY?: number | null } };
}

const KIND_LABEL: Record<string, string> = {
  FUNDING: "تمويل أمانة",
  SPEND: "إنفاق إعلاني",
  REFUND: "رد أمانة",
  FEE_COLLECTION: "تحصيل أتعاب",
  ADJUSTMENT: "قيد سداد / تسوية",
};

const ACCOUNT_LABEL: Record<string, string> = {
  FEES: "أتعاب",
  AD_CUSTODY: "أمانة إعلانات",
};

const shortDate = (value?: string) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("ar-EG", { day: "2-digit", month: "2-digit" });
};

export const ClientWalletCard: React.FC<{ clientId: string; currency?: string }> = ({
  clientId,
  currency = "ج.م",
}) => {
  const [state, setState] = React.useState<{
    loading: boolean;
    data: WalletPayload | null;
    error: boolean;
  }>({ loading: true, data: null, error: false });

  React.useEffect(() => {
    let alive = true;
    setState((prev) => ({ ...prev, loading: true, error: false }));

    apiClient
      .get(`/agency/clients/${clientId}/accounts?limit=8`, { _skipErrorToast: true } as never)
      .then((res) => {
        if (!alive) return;
        const payload = res.data?.success ? (res.data.data as WalletPayload) : null;
        setState({ loading: false, data: payload, error: !payload });
      })
      .catch(() => {
        if (alive) setState({ loading: false, data: null, error: true });
      });

    return () => {
      alive = false;
    };
  }, [clientId]);

  const { data, loading, error } = state;

  const driftFees = data?.reconcile?.drift?.FEES ?? 0;
  const driftCustody = data?.reconcile?.drift?.AD_CUSTODY ?? 0;
  const hasDrift = Math.abs(Number(driftFees) || 0) > 0.009 || Math.abs(Number(driftCustody) || 0) > 0.009;

  const feesBalance = Number(data?.accounts?.FEES ?? 0);
  const custodyBalance = Number(data?.accounts?.AD_CUSTODY ?? 0);

  return (
    <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
      <header className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Wallet className="size-4 text-muted-foreground" aria-hidden />
          <h3 className="text-[13px] font-bold text-foreground">محفظة العميل</h3>
        </div>
        {hasDrift ? (
          <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[10px] font-bold text-warning">
            انحراف {formatNumber(driftFees + driftCustody)}
          </span>
        ) : (
          <span className="text-[10px] text-muted-foreground">{data ? "متطابقة" : ""}</span>
        )}
      </header>

      {loading && <div className="h-24 animate-pulse bg-muted/40" />}

      {!loading && (error || !data) && (
        <p className="px-3 py-4 text-[12px] text-muted-foreground">تعذر تحميل المحفظة</p>
      )}

      {!loading && data && (
        <>
          <div className="grid grid-cols-2 divide-x divide-border/70 [direction:rtl]">
            <div className="px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground">الأتعاب المحصّلة</p>
              <p className="mt-0.5 font-mono text-[15px] font-bold tabular-nums text-foreground" dir="ltr">
                {formatNumber(feesBalance)}
                <span className="ms-1 font-sans text-[10px] font-normal text-muted-foreground">{currency}</span>
              </p>
            </div>
            <div className="px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground">أمانة الإعلانات</p>
              <p
                className={`mt-0.5 font-mono text-[15px] font-bold tabular-nums ${
                  custodyBalance < 0 ? "text-warning" : "text-foreground"
                }`}
                dir="ltr"
              >
                {formatNumber(custodyBalance)}
                <span className="ms-1 font-sans text-[10px] font-normal text-muted-foreground">{currency}</span>
              </p>
            </div>
          </div>

          <div className="border-t border-border/70">
            {data.entries.length === 0 ? (
              <p className="px-3 py-3 text-[12px] text-muted-foreground">لا توجد حركات بعد</p>
            ) : (
              <ul className="divide-y divide-border/70">
                {data.entries.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-foreground">
                        {KIND_LABEL[entry.kind] || entry.kind}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {ACCOUNT_LABEL[entry.account] || entry.account} · {shortDate(entry.occurredAt)}
                      </p>
                    </div>
                    <div className="shrink-0 text-end">
                      <p
                        className={`font-mono text-[12px] font-bold tabular-nums ${
                          entry.amount < 0 ? "text-destructive" : "text-success"
                        }`}
                        dir="ltr"
                      >
                        {entry.amount < 0 ? "−" : "+"}
                        {formatNumber(Math.abs(entry.amount))}
                      </p>
                      <p className="font-mono text-[10px] text-muted-foreground tabular-nums" dir="ltr">
                        {formatNumber(entry.balanceAfter)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
};

export default ClientWalletCard;
