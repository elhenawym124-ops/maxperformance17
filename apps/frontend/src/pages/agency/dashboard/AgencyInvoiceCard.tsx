import React from "react";
import { CheckCircle, Clock, Landmark, MessageCircle, Plus, Printer, Trash2 } from "lucide-react";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { Card, CardContent } from "../../../components/ui/card";
import {
  AgencyClient,
  ClientInvoiceStatement,
  PRICING_MODEL_LABELS,
} from "./types";
import { formatNumber } from "./money";
import { computeAging } from "./aging";

interface AgencyInvoiceCardProps {
  stmt: ClientInvoiceStatement;
  clientObj?: AgencyClient;
  currency: string;
  selectedMonth: string;
  getArabicMonthName: (m: string) => string;
  onToggleInvoicePaid: (clientId: string, isPaid: boolean) => void;
  onOpenFormalInvoice: (stmt: ClientInvoiceStatement) => void;
  onShareInvoiceWhatsApp: (stmt: ClientInvoiceStatement) => void;
  onOpenPerfModal: (client: AgencyClient) => void;
  onOpenExtraModal: (client: AgencyClient) => void;
  onDeleteExtraService: (clientId: string, serviceId: string) => void;
  onConfirmCollection?: (paymentId: string) => void;
  onRetryCollection?: (paymentId: string) => void;
  onVoidCollection?: (paymentId: string) => void;
  /** مدة السداد بالأيام من إعدادات الوكالة — بها نحسب التقادم */
  paymentTermsDays?: number;
}

export const AgencyInvoiceCard: React.FC<AgencyInvoiceCardProps> = ({
  stmt,
  clientObj,
  currency,
  selectedMonth,
  getArabicMonthName,
  onToggleInvoicePaid,
  onOpenFormalInvoice,
  onShareInvoiceWhatsApp,
  onOpenPerfModal,
  onOpenExtraModal,
  onDeleteExtraService,
  onConfirmCollection,
  onRetryCollection,
  onVoidCollection,
  paymentTermsDays = 7,
}) => {
  const monthPayments = stmt.payments || [];
  const pendingPayments = monthPayments.filter((p) => p.treasuryStatus === "PENDING_CONFIRM");
  const unpostedPayments = monthPayments.filter((p) => p.treasuryStatus === "NONE");
  const postedInfo = stmt.treasury;
  const aging = computeAging(stmt.month, paymentTermsDays, stmt.isPaid);

  const remindByWhatsApp = () => {
    const phone = String(clientObj?.phone || stmt.phone || "").replace(/[^0-9]/g, "");
    const amount = formatNumber(stmt.remainingAmount ?? stmt.totalAmount);
    const text = encodeURIComponent(
      `مرحباً ${stmt.clientName}\nفاتورة شهر ${getArabicMonthName(stmt.month)} بمبلغ ${amount} ${currency} ` +
        (aging.daysOverdue > 0 ? `متأخرة ${aging.daysOverdue} يوم عن موعد السداد.` : "بانتظار السداد.") +
        `\nنرجو التحويل في أقرب وقت، وشكراً لتعاونكم.`,
    );
    window.open(phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`, "_blank");
  };

  return (
    <Card className="border-border/60 hover:border-primary/40 transition-all shadow-xs">
      <CardContent className="p-3.5 sm:p-5 space-y-3.5 text-xs">
        {/* Top row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/40 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-black text-base text-foreground">{stmt.clientName}</span>
            <Badge
              variant="outline"
              className={`text-[12px] font-bold ${
                PRICING_MODEL_LABELS[stmt.pricingModel]?.badgeColor
              }`}
            >
              {PRICING_MODEL_LABELS[stmt.pricingModel]?.label || stmt.pricingModel}
            </Badge>
            {stmt.isOffPlatform && (
              <Badge variant="secondary" className="text-[12px]">
                خارج المنصة
              </Badge>
            )}
            {postedInfo && postedInfo.postedCount > 0 && (
              <Badge className="border-success/30 bg-success/10 text-[12px] font-bold text-success">
                <Landmark className="me-1 size-3" />
                في الخزينة {formatNumber(postedInfo.postedAmount)} {currency}
              </Badge>
            )}
            {pendingPayments.length > 0 && (
              <Badge className="border-warning/30 bg-warning/10 text-[12px] font-bold text-warning">
                {pendingPayments.length} بانتظار الترحيل
              </Badge>
            )}
            {!stmt.isPaid && aging.daysOverdue > 0 && (
              <Badge
                className={`text-[12px] font-bold ${
                  aging.tone === "danger"
                    ? "border-destructive/30 bg-destructive/10 text-destructive"
                    : "border-warning/30 bg-warning/10 text-warning"
                }`}
              >
                <Clock className="me-1 size-3" />
                {aging.label}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Paid Status Toggle */}
            <button
              type="button"
              onClick={() => onToggleInvoicePaid(stmt.clientId, stmt.isPaid)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 ${
                stmt.isPaid
                  ? "bg-success/15 text-success border border-success/30 hover:bg-success/25"
                  : "bg-warning/15 text-warning border border-warning/30 hover:bg-warning/25"
              }`}
            >
              {stmt.isPaid ? (
                <>
                  <CheckCircle className="size-3.5 text-success" />
                  <span>مسدد بالكامل</span>
                </>
              ) : (
                <>
                  <Clock className="size-3.5 text-warning" />
                  <span>معلق السداد (اضغط للتأكيد)</span>
                </>
              )}
            </button>

            {/* Formal Invoice Preview & Print Button */}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-[36px] px-2.5 text-xs font-bold gap-1 border-border/80 hover:bg-muted"
              onClick={() => onOpenFormalInvoice(stmt)}
            >
              <Printer className="size-3.5 ms-1 text-primary" />
              معاينة الفاتورة
            </Button>

            {/* WhatsApp Share Button */}
            <Button
              type="button"
              size="sm"
              className="min-h-[36px] px-2.5 text-xs font-bold bg-success hover:bg-success text-white gap-1"
              onClick={() => onShareInvoiceWhatsApp(stmt)}
            >
              <MessageCircle className="size-3.5 ms-1" />
              مشاركة واتساب
            </Button>

            {!stmt.isPaid && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-[36px] px-2.5 text-xs font-bold gap-1 border-warning/40 text-warning hover:bg-warning/10"
                onClick={remindByWhatsApp}
                title="إرسال تذكير سداد على واتساب"
              >
                <Clock className="size-3.5 ms-1" />
                تذكير
              </Button>
            )}
          </div>
        </div>

        {/* دفعات لسه ما اترحلتش — إعادة محاولة (idempotent) */}
        {unpostedPayments.length > 0 && (
          <div className="space-y-1 rounded-lg border border-border/70 bg-muted/30 p-2">
            {unpostedPayments.map((payment) => (
              <div key={payment.id} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-foreground">
                  دفعة <span className="tabular-nums">{formatNumber(payment.amount)}</span> {currency}
                  <span className="ms-1 font-medium text-muted-foreground">مش مترحلة</span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[12px] font-bold"
                  onClick={() => onRetryCollection?.(payment.id)}
                >
                  إعادة محاولة الترحيل
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* دفعات بانتظار الترحيل للخزينة */}
        {pendingPayments.length > 0 && (
          <div className="space-y-1 rounded-lg border border-warning/30 bg-warning/5 p-2">
            {pendingPayments.map((payment) => (
              <div key={payment.id} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-foreground">
                  دفعة <span className="tabular-nums">{formatNumber(payment.amount)}</span> {currency}
                  <span className="ms-1 font-medium text-muted-foreground">
                    ({payment.method === "CASH" ? "نقدي" : payment.method === "BANK" ? "بنكي" : payment.method === "WALLET" ? "محفظة" : "أخرى"})
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 px-2 text-[12px] font-bold"
                    onClick={() => onConfirmCollection?.(payment.id)}
                  >
                    ترحيل للخزينة
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-[12px] font-semibold text-muted-foreground"
                    onClick={() => onVoidCollection?.(payment.id)}
                  >
                    رفض
                  </Button>
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Performance & Calculations Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Box 1: Actual Performance */}
          <div className="p-3 bg-muted/20 rounded-xl space-y-1.5 border border-border/30">
            <p className="font-bold text-[12px] text-muted-foreground uppercase flex items-center justify-between">
              <span>أرقام الأداء ({getArabicMonthName(selectedMonth)})</span>
              {clientObj && (
                <button
                  type="button"
                  onClick={() => onOpenPerfModal(clientObj)}
                  className="text-primary hover:underline text-[12px] font-bold"
                >
                  تعديل الأرقام
                </button>
              )}
            </p>
            <div className="space-y-1 font-bold font-mono tabular-nums">
              <div className="flex justify-between">
                <span className="text-muted-foreground font-sans">الإنفاق الإعلاني:</span>
                <span className="text-primary font-black">
                  {formatNumber(stmt.performance.spend)} {currency}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground font-sans">المبيعات المحققة:</span>
                <span>
                  {formatNumber(stmt.performance.sales)} {currency}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground font-sans">الطلبات / القطع:</span>
                <span>
                  {stmt.performance.orders} طلب / {stmt.performance.units} قطعة
                </span>
              </div>
            </div>

            {/* ROAS, CPA, AOV Badges */}
            <div className="grid grid-cols-3 gap-1 pt-1.5 border-t border-border/30 text-[12px] text-center font-bold">
              <div className="bg-background/80 p-1 rounded-sm border border-border/40">
                <span className="text-muted-foreground block text-[12px]">عائد ROAS</span>
                <span className="text-success font-black font-mono tabular-nums">
                  {stmt.performance.roas ||
                    (stmt.performance.spend > 0
                      ? (stmt.performance.sales / stmt.performance.spend).toFixed(2)
                      : 0)}
                  x
                </span>
              </div>
              <div className="bg-background/80 p-1 rounded-sm border border-border/40">
                <span className="text-muted-foreground block text-[12px]">تكلفة CPA</span>
                <span className="text-primary font-black font-mono tabular-nums">
                  {stmt.performance.cpa ||
                    (stmt.performance.orders > 0
                      ? Math.round(stmt.performance.spend / stmt.performance.orders)
                      : 0)}{" "}
                  {currency}
                </span>
              </div>
              <div className="bg-background/80 p-1 rounded-sm border border-border/40">
                <span className="text-muted-foreground block text-[12px]">متوسط AOV</span>
                <span className="text-foreground font-black font-mono tabular-nums">
                  {stmt.performance.aov ||
                    (stmt.performance.orders > 0
                      ? Math.round(stmt.performance.sales / stmt.performance.orders)
                      : 0)}{" "}
                  {currency}
                </span>
              </div>
            </div>
          </div>

          {/* Box 2: Core Agency Fee */}
          <div className="p-3 bg-muted/20 rounded-xl space-y-1.5 border border-border/30">
            <p className="font-bold text-[12px] text-muted-foreground uppercase">
              أتعاب الوكالة الأساسية
            </p>
            <div className="space-y-1">
              <div className="flex justify-between items-baseline font-mono tabular-nums">
                <span className="text-muted-foreground font-bold font-sans">المستحق:</span>
                <span className="text-base font-black text-success">
                  {formatNumber(stmt.baseAgencyFee)} {currency}
                </span>
              </div>
              <p className="text-[12px] text-muted-foreground font-medium">
                {stmt.calculationExplanation}
              </p>
            </div>
          </div>

          {/* Box 3: Extra Services & Total */}
          <div className="p-3 bg-muted/20 rounded-xl space-y-1.5 border border-border/30">
            <div className="flex items-center justify-between">
              <p className="font-bold text-[12px] text-muted-foreground uppercase">
                بنود إضافية ({stmt.extraServices.length})
              </p>
              {clientObj && (
                <button
                  type="button"
                  onClick={() => onOpenExtraModal(clientObj)}
                  className="text-success font-bold hover:underline text-[12px] flex items-center"
                >
                  <Plus className="size-3 ms-0.5" />
                  إضافة بند
                </button>
              )}
            </div>

            {stmt.extraServices.length === 0 ? (
              <p className="text-[12px] text-muted-foreground italic">
                لا توجد خدمات إضافية لهذا الشهر
              </p>
            ) : (
              <div className="space-y-1 max-h-24 overflow-y-auto">
                {stmt.extraServices.map((extra) => (
                  <div
                    key={extra.id}
                    className="flex items-center justify-between text-[12px] bg-background/60 p-1 rounded-sm"
                  >
                    <span className="font-medium truncate max-w-[140px]">{extra.title}</span>
                    <div className="flex items-center gap-1 shrink-0 font-black text-primary font-mono tabular-nums">
                      <span>
                        {formatNumber(extra.amount)} {currency}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteExtraService(stmt.clientId, extra.id)}
                        className="size-6 rounded-sm flex items-center justify-center text-destructive hover:text-destructive hover:bg-destructive/10 ms-1"
                        title="حذف البند"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-border/40 flex items-center justify-between font-mono tabular-nums">
              <span className="font-black text-xs font-sans">إجمالي الفاتورة:</span>
              <span className="font-black text-sm text-foreground">
                {formatNumber(stmt.totalAmount)} {currency}
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
