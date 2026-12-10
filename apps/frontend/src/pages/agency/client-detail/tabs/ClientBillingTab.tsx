import React from "react";
import { FileSpreadsheet, FileText, Link2, Plus, Printer } from "lucide-react";
import { Button } from "../../../../components/ui/button";
import { formatNumber } from "../../dashboard/money";
import { AGENCY_CURRENCY } from "../useAgencyClientDetail";
import { ClientInvoiceStatement, ClientSubscribedService, ExtraServiceItem } from "../../dashboard/types";
import { ConfirmDelete } from "../ConfirmDelete";

interface Props {
  currency?: string;
  statement: ClientInvoiceStatement | null;
  modelLabel: string;
  extras: ExtraServiceItem[];
  services: ClientSubscribedService[];
  onAddExtra: () => void;
  onDeleteExtra: (id: string) => void;
  onManageServices: () => void;
  onPrint: () => void;
  onDownload: (format: "pdf" | "xlsx") => void;
  onCopyLink: () => void;
}

export const ClientBillingTab: React.FC<Props> = ({
  currency = AGENCY_CURRENCY,
  statement,
  modelLabel,
  extras,
  services,
  onAddExtra,
  onDeleteExtra,
  onManageServices,
  onPrint,
  onDownload,
  onCopyLink,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[14px] font-bold text-foreground">أجرة الشهر</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" className="h-8 px-2.5 text-[12px] font-semibold" onClick={onPrint} disabled={!statement}>
            <Printer className="me-1 size-3.5" />
            طباعة
          </Button>
          <Button size="sm" variant="outline" className="h-8 px-2.5 text-[12px] font-semibold" onClick={() => onDownload("pdf")} disabled={!statement} title="تصدير كشف الحساب PDF">
            <FileText className="me-1 size-3.5 text-destructive" />
            PDF
          </Button>
          <Button size="sm" variant="outline" className="h-8 px-2.5 text-[12px] font-semibold" onClick={() => onDownload("xlsx")} disabled={!statement} title="تصدير كشف الحساب Excel">
            <FileSpreadsheet className="me-1 size-3.5 text-success" />
            Excel
          </Button>
          <Button size="sm" variant="outline" className="h-8 px-2.5 text-[12px] font-semibold" onClick={onCopyLink} disabled={!statement} title="نسخ رابط عام لكشف الحساب">
            <Link2 className="me-1 size-3.5" />
            رابط العميل
          </Button>
        </div>
      </div>

      <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
        <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
          <span className="text-muted-foreground">{modelLabel}</span>
          <span className="tabular-nums">{formatNumber(statement?.baseAgencyFee)}</span>
        </div>
        {(statement?.extraServicesSum || 0) > 0 && (
          <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
            <span className="text-muted-foreground">بنود إضافية ({statement?.extraServices.length})</span>
            <span className="tabular-nums">{formatNumber(statement?.extraServicesSum)}</span>
          </div>
        )}
        {(statement?.servicesSum || 0) > 0 && (
          <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
            <span className="text-muted-foreground">
              خدمات متعاقد عليها ({statement?.subscribedServices?.length || 0})
            </span>
            <span className="tabular-nums">{formatNumber(statement?.servicesSum)}</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 px-3 py-2.5 text-[13px] font-bold">
          <span>الإجمالي</span>
          <span className="tabular-nums">
            {formatNumber(statement?.totalAmount)}
            <span className="ms-1 font-sans text-[12px] font-normal text-muted-foreground">{currency}</span>
          </span>
        </div>
      </div>
      <p className="text-[12px] leading-relaxed text-muted-foreground">{statement?.calculationExplanation}</p>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-bold text-foreground">البنود الإضافية</h3>
            <Button size="sm" variant="outline" className="h-7 px-2 text-[12px] font-semibold" onClick={onAddExtra}>
              <Plus className="me-1 size-3.5" />
              إضافة
            </Button>
          </div>
          {extras.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
              مفيش بنود إضافية في الشهر ده
            </p>
          ) : (
            <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
              {extras.map((extra) => (
                <div key={extra.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
                  <span className="min-w-0 truncate text-foreground/90">{extra.title}</span>
                  <span className="shrink-0 tabular-nums">{formatNumber(extra.amount)}</span>
                  <ConfirmDelete label={`حذف ${extra.title}`} onConfirm={() => onDeleteExtra(extra.id)} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-bold text-foreground">الخدمات المتعاقد عليها ({services.length})</h3>
            <Button size="sm" variant="outline" className="h-7 px-2 text-[12px] font-semibold" onClick={onManageServices}>
              <Plus className="me-1 size-3.5" />
              إدارة
            </Button>
          </div>
          {services.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
              مفيش خدمات متعاقد عليها — اختار من كتالوج الوكالة
            </p>
          ) : (
            <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
              {services.map((service) => (
                <div key={service.serviceId} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
                  <span className="min-w-0 truncate text-foreground/90">{service.name}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {service.billing === "ONE_TIME" ? "مرة واحدة" : "شهري"}
                  </span>
                  <span className="shrink-0 tabular-nums">{formatNumber(service.price)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
