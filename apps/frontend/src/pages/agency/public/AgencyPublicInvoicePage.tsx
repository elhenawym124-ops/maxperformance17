import React from "react";
import { useParams } from "react-router-dom";
import { FileText, Printer, Receipt } from "lucide-react";
import { apiClient } from "../../../services/apiClient";
import { config } from "../../../config";
import { Button } from "../../../components/ui/button";
import { AgencyInvoiceSheet } from "../dashboard/AgencyInvoiceSheet";
import { printElement } from "../dashboard/invoiceExport";
import type {
  AgencyBillingSettings,
  AgencyInvoiceBrand,
  ClientInvoiceStatement,
} from "../dashboard/types";

const PRINT_AREA_ID = "agency-public-invoice-print-area";

interface PublicInvoiceResponse {
  month: string;
  agencyName: string;
  agencyPhone?: string | null;
  agency?: AgencyInvoiceBrand | null;
  billing?: AgencyBillingSettings | null;
  currency?: string;
  statement: ClientInvoiceStatement;
}

/**
 * صفحة الفاتورة العامة — بتفتح من رابط موقّع بدون تسجيل دخول.
 * نفس ورقة الفاتورة اللي في لوحة الوكالة (مصدر واحد).
 */
export const AgencyPublicInvoicePage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = React.useState<PublicInvoiceResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient.get<{ success: boolean; data: PublicInvoiceResponse }>(
          `/agency/public/invoice/${encodeURIComponent(token || "")}`,
          { _skipErrorToast: true } as any,
        );
        if (!cancelled) setData(res.data?.data || null);
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.response?.data?.message || "الرابط غير صالح أو انتهت صلاحيته.");
        }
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

  const pdfUrl = `${config.apiUrl}/agency/public/invoice/${encodeURIComponent(token || "")}/pdf`;

  if (loading) {
    return (
      <div dir="rtl" className="flex min-h-dvh items-center justify-center bg-muted/30">
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <div className="size-5 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
          جاري تحميل الفاتورة…
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div dir="rtl" className="flex min-h-dvh items-center justify-center bg-muted/30 px-4">
        <div className="w-full max-w-sm space-y-3 rounded-xl border border-border/70 bg-card p-5 text-center">
          <Receipt className="mx-auto size-8 text-muted-foreground/50" />
          <h1 className="text-[15px] font-bold text-foreground">الفاتورة غير متاحة</h1>
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            {error || "الرابط غير صالح أو انتهت صلاحيته."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div dir="rtl" className="min-h-dvh bg-muted/30">
      <div className="mx-auto w-full max-w-4xl px-3 py-4 sm:px-6 sm:py-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-bold text-foreground">{data.agencyName}</h1>
            <p className="text-[12px] text-muted-foreground">
              كشف حساب {data.statement.clientName} · {data.month}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 gap-1.5 text-[12px] font-bold"
              onClick={() =>
                printElement(PRINT_AREA_ID, `فاتورة ${data.statement.clientName} - ${data.month}`)
              }
            >
              <Printer className="size-3.5 text-primary" />
              طباعة
            </Button>
            <a href={pdfUrl} target="_blank" rel="noreferrer">
              <Button type="button" size="sm" className="h-9 gap-1.5 text-[12px] font-bold">
                <FileText className="size-3.5" />
                تحميل PDF
              </Button>
            </a>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-border/70 shadow-xs">
          <AgencyInvoiceSheet
            id={PRINT_AREA_ID}
            statement={data.statement}
            agencyName={data.agencyName}
            agency={data.agency}
            billing={data.billing}
            currency={data.currency || "ج.م"}
          />
        </div>

        {data.agencyPhone && (
          <p className="mt-3 text-center text-[11px] text-muted-foreground">
            للاستفسار: <span dir="ltr" className="font-mono tabular-nums">{data.agencyPhone}</span>
          </p>
        )}
      </div>
    </div>
  );
};

export default AgencyPublicInvoicePage;
