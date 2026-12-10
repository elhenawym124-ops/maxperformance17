import React from "react";
import { Download, Link2, MessageCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../../../components/ui/button";
import { apiClient } from "../../../../services/apiClient";
import { formatNumber } from "../../dashboard/money";
import { createReportShareLink, downloadClientReport } from "../../dashboard/invoiceExport";

interface ReportMonthRow {
  month: string;
  spend: number;
  sales: number;
  orders: number;
  roas: number;
  cpa: number;
  aov: number;
}

interface ReportPayload {
  month: string;
  currency: string;
  brand: { name: string; phone?: string };
  client: { name: string; contactPerson?: string };
  current: ReportMonthRow | null;
  history: ReportMonthRow[];
  growth: { spend: number | null; sales: number | null; orders: number | null };
}

interface Props {
  clientId: string;
  clientName: string;
  clientPhone?: string;
  month: string;
  currency: string;
}

const Growth: React.FC<{ value: number | null }> = ({ value }) => {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="text-[11px] text-muted-foreground">—</span>;
  }
  const positive = value >= 0;
  return (
    <span
      className={`font-mono text-[11px] font-bold tabular-nums ${positive ? "text-success" : "text-destructive"}`}
    >
      {positive ? "+" : ""}
      {value}%
    </span>
  );
};

/** تقرير أداء العميل — نفس أرقام كشف الحساب، جاهز للتصدير أو مشاركته كرابط. */
export const ClientReportTab: React.FC<Props> = ({ clientId, clientName, clientPhone, month, currency }) => {
  const [report, setReport] = React.useState<ReportPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiClient.get<{ success?: boolean; data?: ReportPayload }>(
        `/agency/clients/${clientId}/report?month=${month}`,
        { _skipErrorToast: true } as never,
      );
      if (res.data?.success && res.data.data) setReport(res.data.data);
      else setReport(null);
    } catch {
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [clientId, month]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleDownload = async () => {
    try {
      setBusy(true);
      await downloadClientReport(clientId, month, clientName);
    } catch {
      toast.error("فشل تحميل التقرير");
    } finally {
      setBusy(false);
    }
  };

  const handleShare = async () => {
    try {
      setBusy(true);
      const url = await createReportShareLink(clientId, month);
      await navigator.clipboard.writeText(url);
      toast.success("تم نسخ رابط التقرير", { description: url });
    } catch {
      toast.error("فشل توليد رابط التقرير");
    } finally {
      setBusy(false);
    }
  };

  const handleWhatsApp = async () => {
    if (!report) return;
    let url = "";
    try {
      url = await createReportShareLink(clientId, month);
    } catch {
      toast.error("فشل توليد رابط التقرير");
      return;
    }
    const text = encodeURIComponent(
      `تقرير أداء ${report.client.name} — ${report.month}\n${report.brand.name}\n${url}`,
    );
    const phone = String(clientPhone || "").replace(/[^0-9]/g, "");
    window.open(phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`, "_blank");
  };

  const kpis = report?.current
    ? [
        { label: "الإنفاق الإعلاني", value: `${formatNumber(report.current.spend)} ${currency}`, growth: report.growth.spend },
        { label: "المبيعات المحققة", value: `${formatNumber(report.current.sales)} ${currency}`, growth: report.growth.sales },
        { label: "عدد الطلبات", value: formatNumber(report.current.orders), growth: report.growth.orders },
        { label: "ROAS", value: `${report.current.roas.toFixed(2)}x`, growth: null },
        { label: "تكلفة الطلب (CPA)", value: `${formatNumber(report.current.cpa)} ${currency}`, growth: null },
        { label: "متوسط قيمة الطلب", value: `${formatNumber(report.current.aov)} ${currency}`, growth: null },
      ]
    : [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-bold text-foreground">تقرير الأداء</h2>
          <p className="text-[12px] text-muted-foreground">
            {report ? `${report.brand.name} · ${month}` : "بيانات الشهر المختار"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" className="h-9 px-3 text-[12px] font-semibold" onClick={() => void load()}>
            <RefreshCw className="me-1 size-3.5" />
            تحديث
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-9 px-3 text-[12px] font-semibold"
            disabled={busy}
            onClick={() => void handleDownload()}
          >
            <Download className="me-1 size-3.5" />
            PDF
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-9 px-3 text-[12px] font-semibold"
            disabled={busy}
            onClick={() => void handleShare()}
          >
            <Link2 className="me-1 size-3.5" />
            رابط للعميل
          </Button>
          <Button
            size="sm"
            className="h-9 px-3 text-[12px] font-bold"
            disabled={busy || !report}
            onClick={() => void handleWhatsApp()}
          >
            <MessageCircle className="me-1 size-3.5" />
            واتساب
          </Button>
        </div>
      </div>

      {loading ? (
        <p className="py-8 text-center text-[12px] text-muted-foreground">جاري تحميل التقرير…</p>
      ) : !report || !report.current ? (
        <p className="rounded-xl border border-dashed border-border/70 py-8 text-center text-[12px] text-muted-foreground">
          مفيش بيانات أداء مسجلة للشهر ده
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {kpis.map((kpi) => (
              <div key={kpi.label} className="rounded-xl border border-border/70 px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">{kpi.label}</p>
                <p className="mt-0.5 flex items-center gap-1.5">
                  <span className="font-mono text-[15px] font-bold tabular-nums text-foreground">{kpi.value}</span>
                  <Growth value={kpi.growth} />
                </p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-border/70">
            <table className="w-full min-w-[520px] border-collapse text-[12px]">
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
                {[...report.history].reverse().map((row) => (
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
        </>
      )}
    </div>
  );
};

export default ClientReportTab;
