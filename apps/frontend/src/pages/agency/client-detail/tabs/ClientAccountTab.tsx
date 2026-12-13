import React from "react";
import { Download, FileSpreadsheet, FileText, Link2, Plus, Printer } from "lucide-react";
import { Button } from "../../../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../../../components/ui/dropdown-menu";
import { formatDayMonth, formatNumber } from "../../dashboard/money";
import { AGENCY_CURRENCY } from "../useAgencyClientDetail";
import {
  AgencyPayment,
  ClientInvoiceStatement,
  ClientSubscribedService,
  ExtraServiceItem,
} from "../../dashboard/types";
import { ConfirmDelete } from "../ConfirmDelete";

interface Props {
  currency?: string;
  statement: ClientInvoiceStatement | null;
  modelLabel: string;
  extras: ExtraServiceItem[];
  services: ClientSubscribedService[];
  payments: AgencyPayment[];
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: string;
  onAddExtra: () => void;
  onDeleteExtra: (id: string) => void;
  onManageServices: () => void;
  onAddPayment: () => void;
  onDeletePayment: (paymentId: string) => void;
  onPrint: () => void;
  onDownload: (format: "pdf" | "xlsx") => void;
  onCopyLink: () => void;
}

const METHOD_LABEL: Record<string, string> = {
  CASH: "نقدي",
  BANK: "تحويل بنكي",
  WALLET: "محفظة",
  OTHER: "أخرى",
};

/** تاب واحد للفاتورة والتحصيل — بدل تابين بيعرضوا نفس الأرقام بلغتين. */
export const ClientAccountTab: React.FC<Props> = ({
  currency = AGENCY_CURRENCY,
  statement,
  modelLabel,
  extras,
  services,
  payments,
  totalAmount,
  paidAmount,
  remainingAmount,
  paymentStatus,
  onAddExtra,
  onDeleteExtra,
  onManageServices,
  onAddPayment,
  onDeletePayment,
  onPrint,
  onDownload,
  onCopyLink,
}) => {
  const rate = totalAmount > 0 ? Math.min(100, Math.round((paidAmount / totalAmount) * 100)) : 0;
  const advance = Math.max(0, paidAmount - totalAmount);
  const hasStatement = Boolean(statement);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[14px] font-bold text-foreground">الفاتورة والتحصيل</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" className="h-8 px-2.5 text-[12px] font-bold" onClick={onAddPayment}>
            <Plus className="me-1 size-3.5" />
            تسجيل دفعة
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" className="h-8 px-2.5 text-[12px] font-semibold" disabled={!hasStatement}>
                <Download className="me-1 size-3.5" />
                تصدير
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onSelect={onPrint} disabled={!hasStatement}>
                <Printer className="size-4" />
                طباعة
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onDownload("pdf")} disabled={!hasStatement}>
                <FileText className="size-4 text-destructive" />
                PDF
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onDownload("xlsx")} disabled={!hasStatement}>
                <FileSpreadsheet className="size-4 text-success" />
                Excel
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onCopyLink} disabled={!hasStatement}>
                <Link2 className="size-4" />
                رابط العميل
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70">
        <div className="bg-card px-3 py-2.5">
          <p className="text-[12px] text-muted-foreground">فاتورة الشهر</p>
          <p className="mt-0.5 text-[15px] font-bold tabular-nums">
            <bdi dir="ltr">{formatNumber(totalAmount)}</bdi>
            <span className="ms-1 font-sans text-[11px] font-normal text-muted-foreground">{currency}</span>
          </p>
        </div>
        <div className="bg-card px-3 py-2.5">
          <p className="text-[12px] text-muted-foreground">محصّل نقدًا</p>
          <p className="mt-0.5 text-[15px] font-bold tabular-nums text-success">
            <bdi dir="ltr">{formatNumber(paidAmount)}</bdi>
            <span className="ms-1 font-sans text-[11px] font-normal text-muted-foreground">{currency}</span>
          </p>
          {advance > 0 && (
            <p className="mt-0.5 text-[11px] font-semibold text-success tabular-nums">
              زيادة دائنة <bdi dir="ltr">{formatNumber(advance)}</bdi> — تترحّل للشهر الجاي
            </p>
          )}
        </div>
        <div className="bg-card px-3 py-2.5">
          <p className="text-[12px] text-muted-foreground">متبقي على العميل</p>
          <p
            className={`mt-0.5 text-[15px] font-bold tabular-nums ${
              remainingAmount > 0 ? "text-warning" : "text-success"
            }`}
          >
            <bdi dir="ltr">{formatNumber(remainingAmount)}</bdi>
            <span className="ms-1 font-sans text-[11px] font-normal text-muted-foreground">{currency}</span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {paymentStatus === "paid" ? "مُسدد" : paymentStatus === "partial" ? "مسدد جزئياً" : "غير مسدد"}
          </p>
        </div>
      </div>

      <div className="space-y-1.5 rounded-lg border border-border/70 bg-card px-3 py-2.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-muted-foreground">تغطية الفاتورة</span>
          <span className="font-bold text-foreground tabular-nums">{rate}%</span>
        </div>
        <div
          role="progressbar"
          aria-label="تغطية فاتورة الشهر"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={rate}
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
        >
          <div
            className={`h-full rounded-full ${rate >= 100 ? "bg-success" : rate > 0 ? "bg-primary" : "bg-muted-foreground/40"}`}
            style={{ width: `${rate}%` }}
          />
        </div>
      </div>

      <section className="space-y-2">
        <h3 className="text-[13px] font-bold text-foreground">تفصيل الفاتورة</h3>
        <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
          <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
            <span className="text-muted-foreground">{modelLabel}</span>
            <span className="tabular-nums">{formatNumber(statement?.baseAgencyFee)}</span>
          </div>
          {(statement?.extraServicesSum || 0) > 0 && (
            <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
              <span className="text-muted-foreground">
                بنود إضافية ({formatNumber(statement?.extraServices.length)})
              </span>
              <span className="tabular-nums">{formatNumber(statement?.extraServicesSum)}</span>
            </div>
          )}
          {(statement?.servicesSum || 0) > 0 && (
            <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
              <span className="text-muted-foreground">
                خدمات متعاقد عليها ({formatNumber(statement?.subscribedServices?.length || 0)})
              </span>
              <span className="tabular-nums">{formatNumber(statement?.servicesSum)}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 px-3 py-2.5 text-[13px] font-bold">
            <span>الإجمالي</span>
            <span className="tabular-nums">
              <bdi dir="ltr">{formatNumber(statement?.totalAmount)}</bdi>
              <span className="ms-1 font-sans text-[11px] font-normal text-muted-foreground">{currency}</span>
            </span>
          </div>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-[13px] font-bold text-foreground">المدفوعات ({formatNumber(payments.length)})</h3>
        {payments.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
            مفيش دفعات مسجلة في الشهر ده
          </p>
        ) : (
          <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
            {payments.map((payment) => (
              <div key={payment.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
                <span className="min-w-0">
                  <bdi dir="ltr" className="text-[13px] font-bold tabular-nums text-foreground">
                    {formatNumber(payment.amount)}
                  </bdi>
                  <span className="ms-1 text-[12px] text-muted-foreground">{currency}</span>
                  <span className="mx-1.5 text-border">·</span>
                  <span className="text-muted-foreground">{METHOD_LABEL[String(payment.method)] || payment.method}</span>
                  {payment.kind === "ADVANCE" && (
                    <span className="ms-1.5 rounded-full bg-primary/10 px-1.5 text-[11px] font-semibold text-primary">
                      مقدمة
                    </span>
                  )}
                  {payment.treasuryStatus === "POSTED" && (
                    <span className="ms-1.5 rounded-full bg-success/10 px-1.5 text-[11px] font-semibold text-success">
                      في الخزينة
                    </span>
                  )}
                  {payment.treasuryStatus === "PENDING_CONFIRM" && (
                    <span className="ms-1.5 rounded-full bg-warning/10 px-1.5 text-[11px] font-semibold text-warning">
                      بانتظار الترحيل
                    </span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums text-[12px] text-muted-foreground">
                  {formatDayMonth(payment.date || payment.createdAt)}
                </span>
                <ConfirmDelete label={`حذف دفعة ${payment.amount}`} onConfirm={() => onDeletePayment(payment.id)} />
              </div>
            ))}
          </div>
        )}
      </section>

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
            <h3 className="text-[13px] font-bold text-foreground">
              الخدمات المتعاقد عليها ({formatNumber(services.length)})
            </h3>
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
