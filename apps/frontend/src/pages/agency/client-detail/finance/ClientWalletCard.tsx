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
  accounts: { WALLET?: number };
  entries: WalletEntry[];
  reconcile?: { drift?: { WALLET?: number | null } };
}

const KIND_LABEL: Record<string, string> = {
  FUNDING: "تمويل محفظة",
  SPEND: "إنفاق إعلاني",
  REFUND: "رد رصيد",
  EXPENSE: "مصروف من رصيد العميل",
  FEE_COLLECTION: "شحن / تحصيل",
  FEE: "فاتورة شهر",
  ADJUSTMENT: "قيد سداد / تسوية",
};

const shortDate = (value?: string) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("ar-EG", { day: "2-digit", month: "2-digit" });
};

export const ClientWalletCard: React.FC<{
  clientId: string;
  currency?: string;
  refreshKey?: string | number;
}> = ({ clientId, currency = "ج.م", refreshKey }) => {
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
  }, [clientId, refreshKey]);

  const { data, loading, error } = state;

  const drift = Number(data?.reconcile?.drift?.WALLET ?? 0);
  const hasDrift = Math.abs(drift) > 0.009;

  const walletBalance = Number(data?.accounts?.WALLET ?? 0);

  return (
    <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
      <header className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Wallet className="size-4 text-muted-foreground" aria-hidden />
          <h3 className="text-[13px] font-bold text-foreground">محفظة العميل</h3>
        </div>
        {hasDrift ? (
          <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[10px] font-bold text-warning">
            انحراف {formatNumber(drift)}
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
          <div className="px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground">رصيد المحفظة</p>
            <p
              className={`mt-0.5 font-mono text-[15px] font-bold tabular-nums ${
                walletBalance < 0 ? "text-warning" : "text-foreground"
              }`}
              dir="ltr"
            >
              {formatNumber(walletBalance)}
              <span className="ms-1 font-sans text-[10px] font-normal text-muted-foreground">{currency}</span>
            </p>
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
                        {shortDate(entry.occurredAt)}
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
