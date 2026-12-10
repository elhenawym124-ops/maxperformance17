import React from "react";
import { useParams } from "react-router-dom";
import { Download, Printer, TrendingUp } from "lucide-react";
import { apiClient } from "../../../services/apiClient";
import { config } from "../../../config";
import { Button } from "../../../components/ui/button";
import { printElement } from "../dashboard/invoiceExport";
import { formatNumber } from "../dashboard/money";

const PRINT_AREA_ID = "agency-public-report-print-area";

interface ReportRow {
  month: string;
  spend: number;
  sales: number;
  orders: number;
  roas: number;
  cpa: number;
  aov: number;
}

interface ReportResponse {
  month: string;
  currency: string;
  brand: { name: string; phone?: string; email?: string; website?: string; address?: string; logo?: string | null };
  client: { name: string; contactPerson?: string };
  current: ReportRow | null;
  history: ReportRow[];
  growth: { spend: number | null; sales: number | null; orders: number | null };
}

/**
 * تقرير أداء عام (White-label) — بيشتغل من رابط موقّع بدون تسجيل دخول،
 * بنفس هوية الوكالة، وبيطبع كامل من غير حدود الشاشة.
 */
export const AgencyPublicReportPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = React.useState<ReportResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient.get<{ success: boolean; data: ReportResponse }>(
          `/agency/public/report/${encodeURIComponent(token || "")}`,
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

  const pdfUrl = `${config.apiUrl}/agency/public/report/${encodeURIComponent(token || "")}/pdf`;

  if (loading) {
    return (
      <div dir="rtl" className="flex min-h-dvh items-center justify-center bg-muted/30">
        <div className="size-8 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
      </div>
    );
  }

  if (error || !data || !data.current) {
    return (
      <div dir="rtl" className="flex min-h-dvh items-center justify-center bg-muted/30 p-6">
        <div className="w-full max-w-md rounded-2xl border border-border/70 bg-card p-6 text-center">
          <p className="text-[14px] font-bold text-foreground">تعذر عرض التقرير</p>
          <p className="mt-1 text-[12px] text-muted-foreground">{error || "مفيش بيانات لهذا الشهر."}</p>
        </div>
      </div>
    );
  }

  const currency = data.currency || "ج.م";
  const kpis = [
    { label: "الإنفاق الإعلاني", value: `${formatNumber(data.current.spend)} ${currency}`, growth: data.growth.spend },
    { label: "المبيعات المحققة", value: `${formatNumber(data.current.sales)} ${currency}`, growth: data.growth.sales },
    { label: "عدد الطلبات", value: formatNumber(data.current.orders), growth: data.growth.orders },
    { label: "ROAS", value: `${data.current.roas.toFixed(2)}x`, growth: null },
    { label: "تكلفة الطلب", value: `${formatNumber(data.current.cpa)} ${currency}`, growth: null },
    { label: "متوسط قيمة الطلب", value: `${formatNumber(data.current.aov)} ${currency}`, growth: null },
  ];

  return (
    <div dir="rtl" className="min-h-dvh bg-muted/30 px-3 py-4 print:bg-white print:p-0">
      <div className="mx-auto w-full max-w-3xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <span className="text-[12px] font-semibold text-muted-foreground">{data.brand.name}</span>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" className="h-9 px-3 text-[12px] font-semibold" onClick={() => printElement(PRINT_AREA_ID, `تقرير ${data.client.name}`)}>
              <Printer className="me-1 size-3.5" />
              طباعة
            </Button>
            <Button size="sm" className="h-9 px-3 text-[12px] font-bold" onClick={() => window.open(pdfUrl, "_blank")}>
              <Download className="me-1 size-3.5" />
              PDF
            </Button>
          </div>
        </div>

        <div id={PRINT_AREA_ID} className="space-y-4 rounded-2xl border border-border/70 bg-card p-4 sm:p-6">
          <div className="border-b border-border/70 pb-3 text-center">
            <p className="text-[16px] font-bold text-foreground">{data.brand.name}</p>
            <p className="mt-0.5 flex items-center justify-center gap-1 text-[12px] font-semibold text-muted-foreground">
              <TrendingUp className="size-3.5" />
              تقرير أداء شهري
            </p>
            <p className="mt-1 text-[12px] text-muted-foreground">
              {data.client.name} · {data.month}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {kpis.map((kpi) => (
              <div key={kpi.label} className="rounded-xl border border-border/70 px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">{kpi.label}</p>
                <p className="mt-0.5 flex items-center gap-1.5">
                  <span className="font-mono text-[14px] font-bold tabular-nums text-foreground">{kpi.value}</span>
                  {kpi.growth !== null && Number.isFinite(kpi.growth) && (
                    <span
                      className={`font-mono text-[11px] font-bold tabular-nums ${
                        kpi.growth >= 0 ? "text-success" : "text-destructive"
                      }`}
                    >
                      {kpi.growth >= 0 ? "+" : ""}
                      {kpi.growth}%
                    </span>
                  )}
                </p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-border/70">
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
                {[...data.history].reverse().map((row) => (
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

          <p className="text-center text-[11px] text-muted-foreground">
            {[data.brand.phone, data.brand.email, data.brand.website].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
    </div>
  );
};

export default AgencyPublicReportPage;
