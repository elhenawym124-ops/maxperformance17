import React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowRight,
  CalendarDays,
  Copy,
  FileSpreadsheet,
  FileText,
  Link2,
  Megaphone,
  MessageCircle,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import { AgencyPerformanceModal } from "../AgencyPerformanceModal";
import { AgencyExtraServiceDialog } from "../dashboard/AgencyExtraServiceDialog";
import { AgencyInvoiceSheet } from "../dashboard/AgencyInvoiceSheet";
import {
  createInvoiceShareLink,
  downloadInvoiceFile,
  printElement,
} from "../dashboard/invoiceExport";
import { AgencyPaymentDialog } from "./AgencyPaymentDialog";
import { AgencyClientServicesDialog } from "./AgencyClientServicesDialog";
import { AgencyClientActivity } from "./AgencyClientActivity";
import { MonthPicker } from "../dashboard/MonthPicker";
import { useAgencyClientDetail, AGENCY_CURRENCY } from "./useAgencyClientDetail";
import { AgencyClient, PRICING_MODEL_LABELS } from "../dashboard/types";
import { formatNumber, formatDayMonth, formatSyncAge } from "../dashboard/money";

const CLIENT_PRINT_AREA_ID = "agency-client-statement-print-area";

interface Props {
  clientId?: string;
  onBack: () => void;
}

const STATUS: Record<string, { label: string; dot: string }> = {
  active: { label: "نشط", dot: "bg-success" },
  lead: { label: "محتمل", dot: "bg-primary" },
  paused: { label: "متوقف", dot: "bg-warning" },
  completed: { label: "مكتمل", dot: "bg-muted-foreground" },
};

const CHANNEL_LABEL: Record<string, string> = {
  instagram: "إنستجرام",
  facebook: "فيسبوك",
  tiktok: "تيك توك",
  snapchat: "سناب شات",
  whatsapp: "واتساب",
  youtube: "يوتيوب",
  x: "إكس",
};

const PAYMENT_METHOD: Record<string, string> = {
  CASH: "نقدي",
  BANK: "تحويل بنكي",
  WALLET: "محفظة",
  OTHER: "أخرى",
};

const APPROVAL_STATUS: Record<string, { label: string; className: string }> = {
  CLIENT_REVIEW: { label: "بانتظار العميل", className: "text-warning" },
  APPROVED: { label: "معتمد", className: "text-success" },
  CHANGES_REQUESTED: { label: "تعديلات مطلوبة", className: "text-destructive" },
  pending: { label: "بانتظار العميل", className: "text-warning" },
  approved: { label: "معتمد", className: "text-success" },
  changes_requested: { label: "تعديلات مطلوبة", className: "text-destructive" },
};

/** زر حذف بتأكيد على خطوتين — بدون window.confirm. */
const ConfirmDelete: React.FC<{ onConfirm: () => void; label: string }> = ({ onConfirm, label }) => {
  const [armed, setArmed] = React.useState(false);
  React.useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      className={`flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px] font-semibold ${
        armed ? "bg-destructive/10 text-destructive" : "text-muted-foreground hover:text-destructive"
      }`}
      aria-label={label}
    >
      <Trash2 className="size-3.5" />
      {armed ? "تأكيد?" : ""}
    </button>
  );
};

export const AgencyClientDetailPage: React.FC<Props> = ({ clientId, onBack }) => {
  const d = useAgencyClientDetail(clientId);
  const [servicesOpen, setServicesOpen] = React.useState(false);
  const { client, statement } = d;

  if (d.loading) {
    return (
      <div dir="rtl" className="mx-auto w-full min-w-0 max-w-7xl p-3 sm:p-6">
        <p className="text-[13px] text-muted-foreground">جاري التحميل…</p>
      </div>
    );
  }

  if (!client) {
    return (
      <div dir="rtl" className="mx-auto w-full min-w-0 max-w-7xl space-y-3 p-3 sm:p-6">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowRight className="size-3.5" />
          العملاء
        </button>
        <div className="space-y-3 rounded-xl border border-dashed border-border/70 px-4 py-12 text-center">
          <h2 className="text-[15px] font-bold">العميل غير موجود</h2>
          <p className="text-[12px] text-muted-foreground">
            ممكن يكون اتحذف أو الرابط غلط.
          </p>
          <Button type="button" size="sm" onClick={onBack} className="h-9 text-[12px] font-bold">
            الرجوع لقائمة العملاء
          </Button>
        </div>
      </div>
    );
  }

  const status = STATUS[client.status] || { label: client.status || "—", dot: "bg-muted-foreground" };
  const model = PRICING_MODEL_LABELS[client.pricingModel]?.label || "—";
  const perf = statement?.performance;
  const budget = Number(client.monthlyBudget) || 0;
  const pacing = budget > 0 ? Math.round(((perf?.spend || 0) / budget) * 100) : 0;

  const payments = statement?.payments || [];
  const paidAmount = statement?.paidAmount ?? (statement?.isPaid ? statement?.totalAmount || 0 : 0);
  const remainingAmount = statement?.remainingAmount ?? Math.max(0, (statement?.totalAmount || 0) - paidAmount);
  const paymentStatus = statement?.paymentStatus || (remainingAmount === 0 ? "paid" : paidAmount > 0 ? "partial" : "unpaid");
  const days = (client.dailyLogs || [])
    .filter((l) => l.date?.startsWith(d.selectedMonth))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const extras = (client.extraServices || []).filter(
    (s) => !s.month || s.month === d.selectedMonth,
  );

  const handlePrintStatement = () => {
    if (!statement) return;
    printElement(CLIENT_PRINT_AREA_ID, `كشف حساب ${client.name} - ${d.selectedMonth}`);
  };

  const handleDownloadStatement = async (format: "pdf" | "xlsx") => {
    if (!statement) return;
    try {
      await downloadInvoiceFile(statement, format);
      toast.success(format === "pdf" ? "تم تصدير كشف الحساب PDF" : "تم تصدير كشف الحساب Excel");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل تصدير كشف الحساب");
    }
  };

  const handleCopyStatementLink = async () => {
    if (!statement) return;
    try {
      const url = await createInvoiceShareLink(statement.clientId, statement.month);
      await navigator.clipboard.writeText(url);
      toast.success("تم نسخ رابط كشف الحساب — يفتح للعميل بدون تسجيل دخول");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل توليد رابط كشف الحساب");
    }
  };

  return (
    <div dir="rtl" className="mx-auto w-full min-w-0 max-w-7xl space-y-4 p-3 sm:space-y-5 sm:p-6 2xl:max-w-[1440px]">
      {/* نسخة مخفية من ورقة الفاتورة — دي اللي بتتطبع فعليًا */}
      {statement && (
        <div className="hidden">
          <AgencyInvoiceSheet
            id={CLIENT_PRINT_AREA_ID}
            statement={statement}
            agencyName={d.agencyName}
            currency={AGENCY_CURRENCY}
          />
        </div>
      )}

      {/* رجوع */}
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowRight className="size-3.5" />
        العملاء
      </button>

      {/* هيدر العميل */}
      <div className="flex flex-col justify-between gap-3 border-b border-border/70 pb-3 sm:flex-row sm:items-start">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-bold">{client.name}</h1>
            <span className="flex items-center gap-1.5 text-[12px] text-foreground/80">
              <span className={`size-1.5 rounded-full ${status.dot}`} />
              {status.label}
            </span>
          </div>
          <p className="text-[12px] text-muted-foreground">
            {client.contactPerson || "بدون مسؤول"}
            {client.phone ? ` · ${client.phone}` : ""} · {model}
          </p>
          <p className="text-[12px] text-muted-foreground">
            آخر سحب من ميتا: {formatSyncAge(client.lastSyncedAt)}
            {client.adAccountId ? ` · ${client.adAccountId}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" className="h-9 px-3 text-[12px] font-bold" onClick={() => d.setPerfOpen(true)}>
            <FileSpreadsheet className="me-1 size-3.5" />
            تسجيل الأداء
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-9 px-3 text-[12px] font-semibold"
            onClick={d.openExtraDialog}
          >
            <Plus className="me-1 size-3.5" />
            بند إضافي
          </Button>
          {client.phone && (
            <Button size="sm" variant="outline" className="h-9 px-3 text-[12px] font-semibold"
              onClick={() => window.open(`https://wa.me/${client.phone?.replace(/[^0-9]/g, "")}`, "_blank")}
            >
              <MessageCircle className="me-1 size-3.5" />
              واتساب
            </Button>
          )}
          {client.adAccountId && (
            <Button size="sm" variant="outline" className="h-9 px-3 text-[12px] font-semibold"
              onClick={() => window.open(`/advertising/facebook-ads?adAccountId=${encodeURIComponent(client.adAccountId!)}`, "_blank")}
            >
              <Megaphone className="me-1 size-3.5" />
              ميتا ادز
            </Button>
          )}
        </div>
      </div>

      {/* اختيار الشهر */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MonthPicker value={d.selectedMonth} onChange={d.setSelectedMonth} className="w-[210px]" />
        <p className="text-[12px] text-muted-foreground">
          الشهور والأرقام بنفس مصدر الفواتير
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* أجرة الشهر */}
        <section className="space-y-2">
          <h2 className="text-[13px] font-bold text-foreground">أجرة الشهر</h2>
          <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
            <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
              <span className="text-muted-foreground">{model}</span>
              <span className="tabular-nums">{formatNumber(statement?.baseAgencyFee)}</span>
            </div>
            {(statement?.extraServicesSum || 0) > 0 && (
              <div className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
                <span className="text-muted-foreground">
                  بنود إضافية ({statement?.extraServices.length})
                </span>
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
                <span className="ms-1 font-sans text-[12px] font-normal text-muted-foreground">
                  {AGENCY_CURRENCY}
                </span>
              </span>
            </div>
          </div>
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            {statement?.calculationExplanation}
          </p>

          {/* حالة التحصيل */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/30 px-3 py-2">
            <span className="text-[12px] text-muted-foreground">
              محصّل{" "}
              <span className="tabular-nums font-semibold text-foreground">
                {formatNumber(paidAmount)}
              </span>
              {" · "}متبقي{" "}
              <span className="tabular-nums font-semibold text-foreground">
                {formatNumber(remainingAmount)}
              </span>
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${
                paymentStatus === "paid"
                  ? "bg-success/10 text-success"
                  : paymentStatus === "partial"
                    ? "bg-warning/10 text-warning"
                    : "bg-muted text-muted-foreground"
              }`}
            >
              {paymentStatus === "paid" ? "مدفوعة" : paymentStatus === "partial" ? "مدفوعة جزئياً" : "غير مدفوعة"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              className="h-8 px-2.5 text-[12px] font-bold"
              onClick={d.openPaymentDialog}
            >
              <Plus className="me-1 size-3.5" />
              تسجيل دفعة
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-2.5 text-[12px] font-semibold"
              onClick={handlePrintStatement}
              disabled={!statement}
            >
              <Printer className="me-1 size-3.5" />
              طباعة
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-2.5 text-[12px] font-semibold"
              onClick={() => handleDownloadStatement("pdf")}
              disabled={!statement}
              title="تصدير كشف الحساب PDF"
            >
              <FileText className="me-1 size-3.5 text-destructive" />
              PDF
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-2.5 text-[12px] font-semibold"
              onClick={() => handleDownloadStatement("xlsx")}
              disabled={!statement}
              title="تصدير كشف الحساب Excel"
            >
              <FileSpreadsheet className="me-1 size-3.5 text-success" />
              Excel
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-2.5 text-[12px] font-semibold"
              onClick={handleCopyStatementLink}
              disabled={!statement}
              title="نسخ رابط HTML عام لكشف الحساب"
            >
              <Link2 className="me-1 size-3.5" />
              رابط العميل
            </Button>
          </div>
        </section>

        {/* أداء الشهر */}
        <section className="space-y-2">
          <h2 className="text-[13px] font-bold text-foreground">أداء الشهر</h2>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-3">
            {[
              { label: "الإنفاق", value: formatNumber(perf?.spend) },
              { label: "المبيعات", value: formatNumber(perf?.sales) },
              { label: "الأوردرات", value: formatNumber(perf?.orders) },
              { label: "ROAS", value: perf?.roas ? String(perf.roas) : "—" },
              { label: "CPA", value: perf?.cpa ? formatNumber(perf.cpa) : "—" },
              { label: "AOV", value: perf?.aov ? formatNumber(perf.aov) : "—" },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-card px-3 py-2">
                <p className="text-[12px] text-muted-foreground">{kpi.label}</p>
                <p className="tabular-nums text-[14px] font-bold text-foreground">{kpi.value}</p>
              </div>
            ))}
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-muted-foreground">استهلاك الميزانية</span>
              <span className="tabular-nums text-muted-foreground">
                {formatNumber(perf?.spend)} / {formatNumber(budget)}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${
                  pacing > 100 ? "bg-destructive" : pacing >= 90 ? "bg-warning" : "bg-primary"
                }`}
                style={{ width: `${Math.min(pacing, 100)}%` }}
              />
            </div>
            {budget > 0 && (
              <p className={`text-[12px] font-semibold ${pacing > 100 ? "text-destructive" : "text-muted-foreground"}`}>
                {pacing > 100 ? `تجاوز ${pacing - 100}%` : `${pacing}% من الميزانية`}
              </p>
            )}
          </div>
        </section>

        {/* الأيام المسجلة */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-bold text-foreground">الأيام المسجلة ({days.length})</h2>
          </div>
          {days.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
              مفيش أيام مسجلة في الشهر ده
            </p>
          ) : (
            <div className="max-h-64 divide-y divide-border/70 overflow-y-auto rounded-lg border border-border/70">
              {days.map((day) => (
                <div key={day.date} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <CalendarDays className="size-3.5" />
                    <span className="tabular-nums">{formatDayMonth(day.date)}</span>
                  </span>
                  <span className="tabular-nums text-foreground/85">
                    {formatNumber(day.adSpend)} / {formatNumber(day.salesRevenue)} · {formatNumber(day.ordersCount)} أوردر
                  </span>
                  <ConfirmDelete label={`أرشفة يوم ${day.date}`} onConfirm={() => d.deleteDailyLog(day.date)} />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* البنود الإضافية */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-bold text-foreground">البنود الإضافية</h2>
            <Button size="sm" variant="outline" className="h-7 px-2 text-[12px] font-semibold" onClick={d.openExtraDialog}>
              <Plus className="me-1 size-3.5" />
              إضافة
            </Button>
          </div>
          {extras.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
              مفيش بنود إضافية في الشهر ده
            </p>
          ) : (
            <div className="divide-y divide-border/70 rounded-lg border border-border/70">
              {extras.map((extra) => (
                <div key={extra.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
                  <span className="min-w-0 truncate text-foreground/90">{extra.title}</span>
                  <span className="shrink-0 tabular-nums">{formatNumber(extra.amount)}</span>
                  <ConfirmDelete label={`أرشفة ${extra.title}`} onConfirm={() => d.deleteExtraService(extra.id)} />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* الخدمات المتعاقد عليها */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-bold text-foreground">
              الخدمات المتعاقد عليها ({(client.services || []).length})
            </h2>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[12px] font-semibold"
              onClick={() => setServicesOpen(true)}
            >
              <Plus className="me-1 size-3.5" />
              إدارة
            </Button>
          </div>
          {(client.services || []).length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
              مفيش خدمات متعاقد عليها — اختار من كتالوج الوكالة
            </p>
          ) : (
            <div className="divide-y divide-border/70 rounded-lg border border-border/70">
              {(client.services || []).map((service) => (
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

        {/* المدفوعات */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-bold text-foreground">المدفوعات ({payments.length})</h2>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[12px] font-semibold"
              onClick={d.openPaymentDialog}
            >
              <Plus className="me-1 size-3.5" />
              دفعة
            </Button>
          </div>
          {payments.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
              مفيش دفعات مسجلة في الشهر ده
            </p>
          ) : (
            <div className="divide-y divide-border/70 rounded-lg border border-border/70">
              {payments.map((payment) => (
                <div key={payment.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
                  <span className="min-w-0">
                    <span className="tabular-nums text-[13px] font-bold text-foreground">
                      {formatNumber(payment.amount)}
                    </span>
                    <span className="ms-1 text-[12px] text-muted-foreground">{AGENCY_CURRENCY}</span>
                    <span className="mx-1.5 text-border">·</span>
                    <span className="text-muted-foreground">
                      {PAYMENT_METHOD[String(payment.method)] || payment.method}
                    </span>
                    {payment.kind === "ADVANCE" && (
                      <span className="ms-1.5 rounded-full bg-primary/10 px-1.5 text-[12px] font-semibold text-primary">
                        مقدمة
                      </span>
                    )}
                    {payment.treasuryStatus === "POSTED" && (
                      <span className="ms-1.5 rounded-full bg-success/10 px-1.5 text-[12px] font-semibold text-success">
                        في الخزينة
                      </span>
                    )}
                    {payment.treasuryStatus === "PENDING_CONFIRM" && (
                      <span className="ms-1.5 rounded-full bg-warning/10 px-1.5 text-[12px] font-semibold text-warning">
                        بانتظار الترحيل
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 tabular-nums text-[12px] text-muted-foreground">
                    {formatDayMonth(payment.date || payment.createdAt)}
                  </span>
                  <ConfirmDelete
                    label={`حذف دفعة ${payment.amount}`}
                    onConfirm={() => d.deletePayment(payment.id)}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* الموافقات */}
        <section className="space-y-2 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-bold text-foreground">الموافقات والمحتوى ({d.clientApprovals.length})</h2>
          </div>
          {d.clientApprovals.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
              مفيش موافقات مرتبطة بالعميل ده
            </p>
          ) : (
            <div className="divide-y divide-border/70 rounded-lg border border-border/70">
              {d.clientApprovals.map((approval) => {
                const st = APPROVAL_STATUS[approval.status] || {
                  label: approval.status,
                  className: "text-muted-foreground",
                };
                return (
                  <div key={approval.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-foreground">{approval.title}</p>
                      <p className="text-[12px] text-muted-foreground">
                        {CHANNEL_LABEL[String(approval.channel || "").toLowerCase()] || approval.channel} · <span className={st.className}>{st.label}</span>
                        {approval.deadline ? ` · ${formatDayMonth(approval.deadline)}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(approval.shareToken || approval.publicToken) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[12px] font-semibold"
                          onClick={() => d.copyApprovalLink(approval.shareToken || approval.publicToken)}
                        >
                          <Copy className="me-1 size-3.5" />
                          نسخ الرابط
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* سجل النشاط */}
        <AgencyClientActivity clientId={client.id} />
      </div>

      {/* المودالات */}
      <AgencyPerformanceModal
        open={d.perfOpen}
        onOpenChange={d.setPerfOpen}
        client={client as AgencyClient}
        selectedMonth={d.selectedMonth}
        currency={AGENCY_CURRENCY}
        onSuccess={() => void d.refresh()}
      />

      <AgencyClientServicesDialog
        open={servicesOpen}
        onOpenChange={setServicesOpen}
        client={client as AgencyClient}
        onSaved={() => void d.refresh()}
      />
      <AgencyPaymentDialog
        open={d.paymentOpen}
        onOpenChange={d.setPaymentOpen}
        form={d.paymentForm}
        onFormChange={d.setPaymentForm}
        onSave={d.savePayment}
        saving={d.savingPayment}
        remaining={remainingAmount}
        totalAmount={statement?.totalAmount || 0}
      />

      <AgencyExtraServiceDialog
        open={d.extraOpen}
        onOpenChange={d.setExtraOpen}
        selectedClient={client as AgencyClient}
        extraForm={d.extraForm}
        onFormChange={d.setExtraForm}
        onSelectPresetCategory={d.selectPresetCategory}
        onSave={d.saveExtraService}
        currency={AGENCY_CURRENCY}
      />
    </div>
  );
};

/** wrapper بتاع الراوت: بيقرأ :id ويرجّع للتاب بتاع العملاء. */
export const AgencyClientDetailRoute: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  return <AgencyClientDetailPage clientId={id} onBack={() => navigate("/agency/clients")} />;
};

export default AgencyClientDetailRoute;