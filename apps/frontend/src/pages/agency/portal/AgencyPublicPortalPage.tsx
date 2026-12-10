import React from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, Clock3, FileText, TrendingUp } from "lucide-react";
import { apiClient } from "../../../services/apiClient";
import { formatNumber } from "../dashboard/money";

interface ReportRow {
  month: string;
  spend: number;
  sales: number;
  orders: number;
  roas: number;
  cpa: number;
  aov: number;
  fee: number;
  totalAmount: number;
  paymentStatus: string;
}

interface PortalApproval {
  id: string;
  title: string;
  platform: string;
  status: string;
  deadline: string | null;
  clientFeedback: string;
  reviewedAt: string | null;
  createdAt: string | null;
  linkToken: string | null;
}

interface PortalPayload {
  month: string;
  currency: string;
  brand: { name: string; phone?: string; email?: string; website?: string };
  client: { name: string; contactPerson?: string };
  report: {
    current: ReportRow | null;
    history: ReportRow[];
    growth: { spend: number | null; sales: number | null; orders: number | null };
  };
  invoices: Array<{ month: string; totalAmount: number; fee: number; paymentStatus: string }>;
  approvals: PortalApproval[];
}

type TabKey = "overview" | "invoices" | "approvals";

const TABS: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: "overview", label: "الأداء", icon: TrendingUp },
  { key: "invoices", label: "الفواتير", icon: FileText },
  { key: "approvals", label: "الموافقات", icon: CheckCircle2 },
];

const PAYMENT_LABEL: Record<string, string> = {
  paid: "مسددة",
  partial: "مسددة جزئياً",
  unpaid: "بانتظار التحصيل",
};

const STATUS_LABEL: Record<string, string> = {
  CLIENT_REVIEW: "بانتظار موافقتك",
  APPROVED: "معتمد",
  CHANGES_REQUESTED: "مطلوب تعديلات",
};

/** بوابة العميل — تقرير الأداء والفواتير والموافقات برابط واحد موقّع. */
export const AgencyPublicPortalPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = React.useState<PortalPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<TabKey>("overview");

  React.useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient.get<{ success: boolean; data: PortalPayload }>(
          `/agency/public/portal/${encodeURIComponent(token || "")}`,
          { _skipErrorToast: true } as never,
        );
        if (!cancelled) setData(res.data?.data || null);
      } catch (err: unknown) {
        const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        if (!cancelled) setError(message || "الرابط غير صالح أو انتهت صلاحيته.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    if (token) void load();
    else {
      setLoading(false);
      setError("الرابط غير مكتمل.");
    }
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <div dir="rtl" className="flex min-h-dvh items-center justify-center bg-muted/30">
        <div className="size-8 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div dir="rtl" className="flex min-h-dvh items-center justify-center bg-muted/30 p-6">
        <div className="w-full max-w-md rounded-2xl border border-border/70 bg-card p-6 text-center">
          <p className="text-[14px] font-bold text-foreground">تعذر فتح البوابة</p>
          <p className="mt-1 text-[12px] text-muted-foreground">{error || "الرابط غير صالح."}</p>
        </div>
      </div>
    );
  }

  const currency = data.currency || "ج.م";
  const current = data.report.current;
  const kpis = current
    ? [
        { label: "الإنفاق الإعلاني", value: `${formatNumber(current.spend)} ${currency}` },
        { label: "المبيعات المحققة", value: `${formatNumber(current.sales)} ${currency}` },
        { label: "الطلبات", value: formatNumber(current.orders) },
        { label: "ROAS", value: `${current.roas.toFixed(2)}x` },
      ]
    : [];

  return (
    <div dir="rtl" className="min-h-dvh bg-muted/30 px-3 py-4">
      <div className="mx-auto w-full max-w-3xl space-y-3">
        <header className="rounded-2xl border border-border/70 bg-card p-4 sm:p-5">
          <p className="text-[15px] font-bold text-foreground">{data.brand.name}</p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            بوابة العميل · {data.client.name} · {data.month}
          </p>
          <div className="mt-3 flex items-center gap-1 overflow-x-auto border-t border-border/70 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {TABS.map(({ key, label, icon: Icon }) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition-colors ${
                    active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
        </header>

        {tab === "overview" && (
          <section className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {kpis.map((kpi) => (
                <div key={kpi.label} className="rounded-xl border border-border/70 bg-card px-3 py-2.5">
                  <p className="text-[11px] text-muted-foreground">{kpi.label}</p>
                  <p className="mt-0.5 font-mono text-[14px] font-bold tabular-nums text-foreground">{kpi.value}</p>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto rounded-xl border border-border/70 bg-card">
              <table className="w-full min-w-[480px] border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-border/70 text-muted-foreground">
                    <th className="px-3 py-2 text-start font-semibold">الشهر</th>
                    <th className="px-3 py-2 text-start font-semibold">الإنفاق</th>
                    <th className="px-3 py-2 text-start font-semibold">المبيعات</th>
                    <th className="px-3 py-2 text-start font-semibold">الطلبات</th>
                    <th className="px-3 py-2 text-start font-semibold">ROAS</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.report.history].reverse().map((row) => (
                    <tr key={row.month} className="border-b border-border/50 last:border-0">
                      <td className="px-3 py-2 font-mono tabular-nums">{row.month}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{formatNumber(row.spend)}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{formatNumber(row.sales)}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{formatNumber(row.orders)}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{row.roas.toFixed(2)}x</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === "invoices" && (
          <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
            {data.invoices.length === 0 ? (
              <p className="py-10 text-center text-[12px] text-muted-foreground">مفيش فواتير في الفترة دي</p>
            ) : (
              <ul className="divide-y divide-border/70">
                {data.invoices.map((invoice) => (
                  <li key={invoice.month} className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-mono text-[12px] font-bold tabular-nums">{invoice.month}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {PAYMENT_LABEL[invoice.paymentStatus] || invoice.paymentStatus}
                      </p>
                    </div>
                    <p className="font-mono text-[13px] font-bold tabular-nums">
                      {formatNumber(invoice.totalAmount)} {currency}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {tab === "approvals" && (
          <section className="space-y-2">
            {data.approvals.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border/70 bg-card py-10 text-center text-[12px] text-muted-foreground">
                مفيش موافقات مطلوبة حالياً
              </p>
            ) : (
              data.approvals.map((approval) => (
                <a
                  key={approval.id}
                  href={approval.linkToken ? `/agency/client-portal/${approval.linkToken}` : undefined}
                  className="block rounded-xl border border-border/70 bg-card px-3 py-2.5 transition-colors hover:border-primary/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[13px] font-bold text-foreground">{approval.title}</p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        approval.status === "APPROVED"
                          ? "bg-success/10 text-success"
                          : approval.status === "CHANGES_REQUESTED"
                          ? "bg-destructive/10 text-destructive"
                          : "bg-warning/10 text-warning"
                      }`}
                    >
                      {STATUS_LABEL[approval.status] || approval.status}
                    </span>
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Clock3 className="size-3" />
                    {approval.deadline || approval.createdAt?.slice(0, 10) || ""}
                  </p>
                  {approval.clientFeedback && (
                    <p className="mt-1 text-[11px] text-muted-foreground">{approval.clientFeedback}</p>
                  )}
                </a>
              ))
            )}
          </section>
        )}

        <p className="pb-4 text-center text-[11px] text-muted-foreground">
          {[data.brand.phone, data.brand.email, data.brand.website].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );
};

export default AgencyPublicPortalPage;
