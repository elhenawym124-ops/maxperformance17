import React from "react";
import { FileSpreadsheet, Link2, Printer, Plus, Clock } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { AgencyClient, ClientInvoiceStatement, PRICING_MODEL_LABELS } from "./types";
import { formatNumber, formatSyncAge } from "./money";

interface AgencyClientDetailProps {
  client: AgencyClient;
  statement: ClientInvoiceStatement;
  currency: string;
  onOpenPerfModal: (client: AgencyClient) => void;
  onOpenExtraModal: (client: AgencyClient) => void;
  onOpenFormalInvoiceFromClient: (client: AgencyClient) => void;
}

/** تفكيك أجرة العميل تحت الصف — بدون مودال جديد. */
export const AgencyClientDetail: React.FC<AgencyClientDetailProps> = ({
  client,
  statement,
  currency,
  onOpenPerfModal,
  onOpenExtraModal,
  onOpenFormalInvoiceFromClient,
}) => {
  const perf = statement.performance;
  const model = PRICING_MODEL_LABELS[client.pricingModel]?.label || "—";

  return (
    <div className="grid grid-cols-1 gap-4 border-t border-border/60 bg-muted/20 px-4 py-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      {/* تفكيك الأجرة */}
      <div className="space-y-1.5">
        <p className="text-[12px] font-semibold text-muted-foreground">تفكيك أجرة الشهر</p>
        <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-card">
          <div className="flex items-center justify-between gap-3 px-3 py-1.5 text-[12px]">
            <span className="text-muted-foreground">{model}</span>
            <span className="tabular-nums">{formatNumber(statement.baseAgencyFee)}</span>
          </div>
          {statement.extraServicesSum > 0 && (
            <div className="flex items-center justify-between gap-3 px-3 py-1.5 text-[12px]">
              <span className="text-muted-foreground">
                بنود إضافية ({statement.extraServices.length})
              </span>
              <span className="tabular-nums">{formatNumber(statement.extraServicesSum)}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 bg-muted/40 px-3 py-2 text-[13px] font-bold">
            <span>الإجمالي</span>
            <span className="tabular-nums">
              {formatNumber(statement.totalAmount)}{" "}
              <span className="font-sans text-[12px] font-normal text-muted-foreground">{currency}</span>
            </span>
          </div>
        </div>
        <p className="text-[12px] leading-relaxed text-muted-foreground">
          {statement.calculationExplanation}
        </p>
      </div>

      {/* الأداء + الأفعال */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-4">
          {[
            { label: "الإنفاق", value: formatNumber(perf.spend) },
            { label: "المبيعات", value: formatNumber(perf.sales) },
            { label: "الأوردرات", value: formatNumber(perf.orders) },
            { label: "ROAS", value: perf.roas ? `${perf.roas}` : "—" },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-card px-2 py-1.5">
              <p className="text-[12px] text-muted-foreground">{kpi.label}</p>
              <p className="tabular-nums text-[13px] font-bold text-foreground">{kpi.value}</p>
            </div>
          ))}
        </div>

        <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <Clock className="size-3.5" />
          آخر سحب من ميتا: {formatSyncAge(client.lastSyncedAt)}
        </p>

        <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <Link2 className="size-3.5 shrink-0" />
          <span>الحساب الإعلاني:</span>
          {client.adAccountId ? (
            <span dir="ltr" className="font-mono text-[11px] tabular-nums">
              {client.adAccountId}
            </span>
          ) : (
            <span>غير مربوط</span>
          )}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            className="h-8 px-2.5 text-[12px] font-bold"
            onClick={() => onOpenPerfModal(client)}
          >
            <FileSpreadsheet className="me-1 size-3.5" />
            تسجيل الأداء
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 px-2.5 text-[12px] font-semibold"
            onClick={() => onOpenExtraModal(client)}
          >
            <Plus className="me-1 size-3.5" />
            بند إضافي
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 px-2.5 text-[12px] font-semibold"
            onClick={() => onOpenFormalInvoiceFromClient(client)}
          >
            <Printer className="me-1 size-3.5" />
            الفاتورة
          </Button>
        </div>
      </div>
    </div>
  );
};
