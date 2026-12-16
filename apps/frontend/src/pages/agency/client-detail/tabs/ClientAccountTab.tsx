import React from "react";
import {
  Download,
  FileSpreadsheet,
  FileText,
  Link2,
  Paperclip,
  Plus,
  Printer,
  Settings2,
  Trash2,
} from "lucide-react";
import { Button } from "../../../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../../../components/ui/dropdown-menu";
import { formatDayMonth, formatNumber } from "../../dashboard/money";
import { AgencySurface, AgencySurfaceHeader } from "../../dashboard/ui/AgencySurface";
import {
  AgencyPayment,
  ClientInvoiceStatement,
  ClientSubscribedService,
  ExtraServiceItem,
} from "../../dashboard/types";
import { AGENCY_CURRENCY } from "../useAgencyClientDetail";
import { ConfirmDelete } from "../ConfirmDelete";
import Money from "../Money";
import { PaymentDeleteDialog } from "../PaymentDeleteDialog";
import {
  PAYMENT_METHOD_LABEL,
  coveragePercent,
  isAdFunding,
  summarizePayments,
} from "../payments";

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
  onAddExtra: () => void;
  onDeleteExtra: (id: string) => void;
  onManageServices: () => void;
  onAddPayment: () => void;
  onDeletePayment: (paymentId: string) => void;
  onPrint: () => void;
  onDownload: (format: "pdf" | "xlsx") => void;
  onCopyLink: () => void;
}

/** الصفوف اللي بتظهر قبل «عرض الكل» — قايمة طويلة ماتاخدش الشاشة كلها. */
const PAYMENTS_PREVIEW = 8;

const PILL_TONE = {
  primary: "bg-primary/10 text-primary",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  neutral: "bg-muted text-muted-foreground",
} as const;

const Pill: React.FC<{ tone: keyof typeof PILL_TONE; children: React.ReactNode }> = ({
  tone,
  children,
}) => (
  <span className={`whitespace-nowrap rounded-full px-1.5 py-px text-[11px] font-semibold ${PILL_TONE[tone]}`}>
    {children}
  </span>
);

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
  onAddExtra,
  onDeleteExtra,
  onManageServices,
  onAddPayment,
  onDeletePayment,
  onPrint,
  onDownload,
  onCopyLink,
}) => {
  const [showAllPayments, setShowAllPayments] = React.useState(false);
  const [paymentToDelete, setPaymentToDelete] = React.useState<AgencyPayment | null>(null);

  const hasInvoice = totalAmount > 0;
  const rate = coveragePercent(paidAmount, totalAmount);
  const advance = Math.max(0, paidAmount - totalAmount);
  const hasStatement = Boolean(statement);
  const summary = React.useMemo(() => summarizePayments(payments), [payments]);
  const visiblePayments = showAllPayments ? payments : payments.slice(0, PAYMENTS_PREVIEW);
  const coverageNote = !hasInvoice
    ? "لا توجد فاتورة لهذا الشهر"
    : remainingAmount > 0
      ? `المتبقي ${formatNumber(remainingAmount)} ${currency}`
      : advance > 0
        ? `زيادة دائنة ${formatNumber(advance)} ${currency}`
        : "مُسدد بالكامل";

  return (
    <div className="space-y-4">
      <AgencySurface aria-labelledby="client-account-heading">
        <AgencySurfaceHeader
          title={<span id="client-account-heading">الفاتورة والتحصيل</span>}
          actions={
            <>
              <Button
                size="sm"
                className="h-11 px-3 text-[13px] font-bold sm:h-8 sm:px-2.5 sm:text-[12px]"
                onClick={onAddPayment}
              >
                <Plus className="me-1 size-3.5" />
                تسجيل دفعة
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label="تصدير كشف الحساب"
                    className="h-11 w-11 shrink-0 p-0 sm:h-8 sm:w-auto sm:px-2.5 sm:text-[12px]"
                    disabled={!hasStatement}
                  >
                    <Download className="size-3.5 sm:me-1" />
                    <span className="hidden sm:inline">تصدير</span>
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
            </>
          }
        />

        {/* نسبة التغطية الحقيقية — مش مثبتة عند 100% */}
        <div className="px-3.5 py-3 sm:px-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[12px] sm:text-[13px]">
            <span className="text-muted-foreground">تغطية الفاتورة</span>
            <span className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
              <span className="font-bold text-foreground">
                {hasInvoice ? `${rate}%` : "—"}
              </span>
              <span
                className={
                  !hasInvoice
                    ? "text-muted-foreground"
                    : remainingAmount > 0
                      ? "text-muted-foreground"
                      : "font-semibold text-success"
                }
              >
                {coverageNote}
              </span>
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="تغطية فاتورة الشهر"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={hasInvoice ? Math.min(rate, 100) : 0}
            aria-valuetext={coverageNote}
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={`h-full rounded-full ${
                rate >= 100 ? "bg-success" : rate > 0 ? "bg-primary" : "bg-muted-foreground/40"
              }`}
              style={{ width: `${hasInvoice ? Math.min(rate, 100) : 0}%` }}
            />
          </div>
        </div>

        {/* سطح واحد بفواصل شعرية: الموبايل عمود، واللابتوب مدفوعات + باقي الأقسام جنبها */}
        <div className="grid grid-cols-1 border-t border-border/60 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section
            aria-labelledby="client-payments-heading"
            className="order-2 lg:order-1 lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:border-e lg:border-border/60"
          >
            <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-1.5 sm:px-5">
              <h3 id="client-payments-heading" className="text-[14px] font-bold text-foreground">
                المدفوعات
              </h3>
              <span className="font-mono text-[12px] tabular-nums text-muted-foreground">
                {formatNumber(payments.length)}
              </span>
            </div>

            {payments.length === 0 ? (
              <p className="px-3.5 py-6 text-center text-[12px] text-muted-foreground sm:px-5">
                لا توجد دفعات مسجلة في هذا الشهر
              </p>
            ) : (
              <>
                <ul role="list" className="divide-y divide-border/60">
                  {visiblePayments.map((payment) => (
                    <li
                      key={payment.id}
                      className="flex items-start justify-between gap-2 px-3.5 py-2 sm:px-5"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-1.5 sm:gap-y-1">
                        <Money
                          value={payment.amount}
                          currency={currency}
                          className="text-[13px] font-bold text-foreground"
                        />
                        <span className="flex flex-wrap items-center gap-1 text-[12px] text-muted-foreground">
                          <span>{PAYMENT_METHOD_LABEL[String(payment.method)] || payment.method}</span>
                          {payment.kind === "ADVANCE" && <Pill tone="primary">مقدمة</Pill>}
                          {isAdFunding(payment) && <Pill tone="neutral">تمويل إعلانات</Pill>}
                          {payment.treasuryStatus === "POSTED" && (
                            <Pill tone="success">في الخزينة</Pill>
                          )}
                          {payment.treasuryStatus === "PENDING_CONFIRM" && (
                            <Pill tone="warning">بانتظار الترحيل</Pill>
                          )}
                          {payment.receiptUrl && (
                            <a
                              href={payment.receiptUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 font-semibold text-primary hover:underline"
                            >
                              <Paperclip className="size-3" aria-hidden />
                              الإيصال
                            </a>
                          )}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <span className="text-[12px] tabular-nums text-muted-foreground">
                          {formatDayMonth(payment.date || payment.createdAt)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-9 text-muted-foreground hover:text-destructive sm:size-7"
                          aria-label={`حذف دفعة ${formatNumber(payment.amount)} ${currency}`}
                          onClick={() => setPaymentToDelete(payment)}
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>

                {payments.length > PAYMENTS_PREVIEW && (
                  <button
                    type="button"
                    aria-expanded={showAllPayments}
                    onClick={() => setShowAllPayments((value) => !value)}
                    className="flex min-h-11 w-full items-center justify-center border-t border-border/60 text-[12px] font-bold text-primary transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:min-h-9"
                  >
                    {showAllPayments
                      ? "عرض أقل"
                      : `عرض كل الدفعات (${formatNumber(payments.length)})`}
                  </button>
                )}

                {/* الإجمالي اللي بيطابق رقم المحصّل — تمويل الإعلانات مفصول عناه */}
                <dl className="grid gap-1 border-t border-border/60 bg-muted/15 px-3.5 py-2.5 text-[12px] tabular-nums sm:px-5">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">إجمالي الدفعات</dt>
                    <dd className="font-bold text-foreground">
                      <Money value={summary.total} currency={currency} />
                    </dd>
                  </div>
                  {summary.adFundingCount > 0 && (
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-muted-foreground">منها تمويل إعلانات (أمانة)</dt>
                      <dd className="text-muted-foreground">
                        <Money value={summary.adFunding} currency={currency} />
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">تخص الفاتورة والمقدمات</dt>
                    <dd className="font-semibold text-success">
                      <Money value={summary.fees} currency={currency} />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">طريقة التحصيل</dt>
                    <dd className="text-muted-foreground">
                      نقدي {formatNumber(summary.cash)} · محفظة {formatNumber(summary.wallet)}
                    </dd>
                  </div>
                </dl>
              </>
            )}
          </section>

          <section
            aria-labelledby="client-invoice-lines-heading"
            className="order-1 lg:order-2 lg:col-start-2 lg:row-start-1"
          >
            <div className="px-3.5 pt-3 pb-1.5 sm:px-5">
              <h3 id="client-invoice-lines-heading" className="text-[14px] font-bold text-foreground">
                تفصيل الفاتورة
              </h3>
            </div>
            <dl className="divide-y divide-border/60 text-[13px]">
              <div className="flex items-start justify-between gap-3 px-3.5 py-2.5 sm:px-5">
                <div className="min-w-0">
                  <dt className="text-muted-foreground">{modelLabel}</dt>
                  {statement?.calculationExplanation && (
                    <dd className="mt-0.5 text-[12px] text-muted-foreground">
                      {statement.calculationExplanation}
                    </dd>
                  )}
                </div>
                <dd className="shrink-0 font-semibold text-foreground">
                  <Money value={Number(statement?.baseAgencyFee) || 0} currency={currency} />
                </dd>
              </div>
              {(statement?.extraServicesSum || 0) > 0 && (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 sm:px-5">
                  <dt className="text-muted-foreground">
                    بنود إضافية ({formatNumber(statement?.extraServices?.length || 0)})
                  </dt>
                  <dd className="shrink-0 font-semibold text-foreground">
                    <Money value={statement?.extraServicesSum || 0} currency={currency} />
                  </dd>
                </div>
              )}
              {(statement?.servicesSum || 0) > 0 && (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 sm:px-5">
                  <dt className="text-muted-foreground">
                    خدمات متعاقد عليها ({formatNumber(statement?.subscribedServices?.length || 0)})
                  </dt>
                  <dd className="shrink-0 font-semibold text-foreground">
                    <Money value={statement?.servicesSum || 0} currency={currency} />
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-3 bg-muted/15 px-3.5 py-2.5 font-bold sm:px-5">
                <dt>الإجمالي</dt>
                <dd className="shrink-0 tabular-nums">
                  <Money value={statement?.totalAmount ?? totalAmount} currency={currency} />
                </dd>
              </div>
            </dl>
          </section>

          <section
            aria-labelledby="client-extras-heading"
            className="order-3 border-t border-border/60 lg:col-start-2 lg:row-start-2"
          >
            <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-1.5 sm:px-5">
              <h3 id="client-extras-heading" className="text-[14px] font-bold text-foreground">
                البنود الإضافية
                <span className="ms-1.5 font-mono text-[12px] font-normal tabular-nums text-muted-foreground">
                  ({formatNumber(extras.length)})
                </span>
              </h3>
              <Button
                size="sm"
                variant="outline"
                className="h-9 px-2 text-[12px] font-semibold sm:h-7"
                onClick={onAddExtra}
              >
                <Plus className="me-1 size-3.5" />
                إضافة
              </Button>
            </div>
            {extras.length === 0 ? (
              <p className="px-3.5 pb-4 pt-2 text-center text-[12px] text-muted-foreground sm:px-5">
                لا توجد بنود إضافية في هذا الشهر
              </p>
            ) : (
              <ul role="list" className="divide-y divide-border/60">
                {extras.map((extra) => (
                  <li
                    key={extra.id}
                    className="flex items-center justify-between gap-2 px-3.5 py-1.5 text-[13px] sm:px-5"
                  >
                    <span className="min-w-0 truncate text-foreground/90">{extra.title}</span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <Money value={extra.amount} currency={currency} />
                      <ConfirmDelete
                        label={`حذف ${extra.title}`}
                        onConfirm={() => onDeleteExtra(extra.id)}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-labelledby="client-services-heading"
            className="order-4 border-t border-border/60 lg:col-start-2 lg:row-start-3"
          >
            <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-1.5 sm:px-5">
              <h3 id="client-services-heading" className="text-[14px] font-bold text-foreground">
                الخدمات المتعاقد عليها
                <span className="ms-1.5 font-mono text-[12px] font-normal tabular-nums text-muted-foreground">
                  ({formatNumber(services.length)})
                </span>
              </h3>
              <Button
                size="sm"
                variant="outline"
                className="h-9 px-2 text-[12px] font-semibold sm:h-7"
                onClick={onManageServices}
              >
                {services.length === 0 ? (
                  <Plus className="me-1 size-3.5" />
                ) : (
                  <Settings2 className="me-1 size-3.5" />
                )}
                {services.length === 0 ? "اختيار خدمات" : "إدارة"}
              </Button>
            </div>
            {services.length === 0 ? (
              <p className="px-3.5 pb-4 pt-2 text-center text-[12px] text-muted-foreground sm:px-5">
                لا توجد خدمات متعاقد عليها
              </p>
            ) : (
              <ul role="list" className="divide-y divide-border/60">
                {services.map((service) => (
                  <li
                    key={service.serviceId}
                    className="flex items-center justify-between gap-2 px-3.5 py-2 text-[13px] sm:px-5"
                  >
                    <span className="min-w-0 truncate text-foreground/90">{service.name}</span>
                    <span className="shrink-0 text-[12px] text-muted-foreground">
                      {service.billing === "ONE_TIME" ? "مرة واحدة" : "شهري"}
                    </span>
                    <Money value={service.price} currency={currency} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </AgencySurface>

      <PaymentDeleteDialog
        payment={paymentToDelete}
        currency={currency}
        onCancel={() => setPaymentToDelete(null)}
        onConfirm={(paymentId) => {
          setPaymentToDelete(null);
          onDeletePayment(paymentId);
        }}
      />
    </div>
  );
};
