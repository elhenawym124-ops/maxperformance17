import React, { useState } from "react";
import {
  ChevronDown,
  MessageCircle,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import {
  AgencyClient,
  ClientInvoiceStatement,
  PRICING_MODEL_LABELS,
} from "./types";
import { AgencyToneChip, Money, ROW } from "./ui/AgencySurface";

interface AgencyInvoiceCardProps {
  stmt: ClientInvoiceStatement;
  clientObj?: AgencyClient;
  currency: string;
  expanded: boolean;
  onToggleExpanded: () => void;
  getArabicMonthName: (m: string) => string;
  onToggleInvoicePaid: (clientId: string, isPaid: boolean) => void;
  onOpenFormalInvoice: (stmt: ClientInvoiceStatement) => void;
  onShareInvoiceWhatsApp: (stmt: ClientInvoiceStatement) => void;
  onOpenPerfModal: (client: AgencyClient) => void;
  onOpenExtraModal: (client: AgencyClient) => void;
  onDeleteExtraService: (clientId: string, serviceId: string) => void;
  onRecordPayment: (clientId: string, paidAmount: number) => void;
}

const Cell: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="min-w-0">
    <p className="text-[10px] font-bold text-muted-foreground">{label}</p>
    <p className="font-mono tabular-nums text-xs font-black text-foreground truncate">{value}</p>
  </div>
);

export const AgencyInvoiceCard: React.FC<AgencyInvoiceCardProps> = ({
  stmt,
  clientObj,
  currency,
  expanded,
  onToggleExpanded,
  getArabicMonthName,
  onToggleInvoicePaid,
  onOpenFormalInvoice,
  onShareInvoiceWhatsApp,
  onOpenPerfModal,
  onOpenExtraModal,
  onDeleteExtraService,
  onRecordPayment,
}) => {
  const [paymentDraft, setPaymentDraft] = useState("");
  const model = PRICING_MODEL_LABELS[stmt.pricingModel];
  const paid = Number(stmt.paidAmount) || (stmt.isPaid ? stmt.totalAmount : 0);
  const balance = Math.max(stmt.totalAmount - paid, 0);
  const roas =
    stmt.performance.roas ||
    (stmt.performance.spend > 0
      ? Number((stmt.performance.sales / stmt.performance.spend).toFixed(2))
      : 0);

  const submitPayment = () => {
    const amount = Number(paymentDraft);
    if (!Number.isFinite(amount) || amount <= 0) return;
    onRecordPayment(stmt.clientId, Math.min(paid + amount, stmt.totalAmount));
    setPaymentDraft("");
  };

  return (
    <li className={`${ROW} flex-col gap-0`}>
      <div className="flex items-start sm:items-center gap-3 w-full">
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          className="flex-1 min-w-0 text-start space-y-0.5"
        >
          <span className="flex items-center gap-2 min-w-0">
            <span className="font-black text-sm text-foreground truncate">{stmt.clientName}</span>
            <AgencyToneChip
              tone={stmt.isPaid ? "success" : balance < stmt.totalAmount ? "warning" : "danger"}
            >
              {stmt.isPaid
                ? "مسددة"
                : paid > 0
                  ? `دفعة ${Math.round((paid / Math.max(stmt.totalAmount, 1)) * 100)}%`
                  : "غير مسددة"}
            </AgencyToneChip>
          </span>
          <span className="flex items-center gap-2 text-[11px] text-muted-foreground truncate">
            <span className="font-mono tabular-nums">{getArabicMonthName(stmt.month)}</span>
            <span aria-hidden="true">·</span>
            <span className="hidden sm:inline truncate">
              {model?.label || stmt.pricingModel}
            </span>
            {stmt.isOffPlatform && (
              <>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden sm:inline">خارج المنصة</span>
              </>
            )}
            {stmt.extraServices.length > 0 && (
              <span className="hidden sm:inline font-mono tabular-nums whitespace-nowrap">
                {stmt.extraServices.length} بند
              </span>
            )}
            {!stmt.isPaid && paid > 0 && (
              <span className="font-mono tabular-nums whitespace-nowrap text-warning">
                متبقي {balance.toLocaleString("en-US")}
              </span>
            )}
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <Money value={stmt.totalAmount} currency={currency} />
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-label={expanded ? "إغلاق تفاصيل الفاتورة" : "عرض تفاصيل الفاتورة"}
            aria-expanded={expanded}
            className="inline-flex items-center justify-center size-10 sm:size-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60"
          >
            <ChevronDown className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="w-full mt-3 border-t border-border/50 divide-y divide-border/50 text-xs">
          <div className="py-2.5 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2">
            <Cell label="الإنفاق" value={`${stmt.performance.spend.toLocaleString("en-US")} ${currency}`} />
            <Cell label="المبيعات" value={`${stmt.performance.sales.toLocaleString("en-US")} ${currency}`} />
            <Cell label="طلبات / قطع" value={`${stmt.performance.orders} / ${stmt.performance.units}`} />
            <Cell label="ROAS / CPA" value={`${roas}x / ${stmt.performance.cpa || 0}`} />
          </div>

          <div className="py-2.5 space-y-1">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-bold text-muted-foreground">أتعاب الوكالة</span>
              <Money value={stmt.baseAgencyFee} currency={currency} tone="success" />
            </div>
            <p className="text-[11px] text-muted-foreground leading-5">{stmt.calculationExplanation}</p>

            {stmt.extraServices.length > 0 && (
              <ul className="divide-y divide-border/50">
                {stmt.extraServices.map((extra) => (
                  <li key={extra.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="text-[11px] font-medium truncate">{extra.title}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      <span className="font-mono tabular-nums text-[11px] font-black">
                        {extra.amount.toLocaleString("en-US")}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteExtraService(stmt.clientId, extra.id)}
                        aria-label={`حذف ${extra.title}`}
                        className="inline-flex items-center justify-center size-7 rounded-md text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {clientObj && (
              <div className="flex items-center gap-3 pt-0.5">
                <button
                  type="button"
                  onClick={() => onOpenExtraModal(clientObj)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                >
                  <Plus className="size-3" />
                  إضافة بند
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPerfModal(clientObj)}
                  className="text-[11px] font-bold text-primary hover:underline"
                >
                  تعديل الأرقام
                </button>
              </div>
            )}
          </div>

          <div className="py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
                <span className="text-muted-foreground">
                  مدفوع <span className="text-success font-black">{paid.toLocaleString("en-US")}</span>
                </span>
                <span className="text-muted-foreground">
                  متبقي <span className="text-warning font-black">{balance.toLocaleString("en-US")}</span>
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {!stmt.isPaid && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onToggleInvoicePaid(stmt.clientId, stmt.isPaid)}
                    className="h-9 text-[11px] font-bold"
                  >
                    تسجيل السداد الكامل
                  </Button>
                )}
                {stmt.isPaid && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onToggleInvoicePaid(stmt.clientId, stmt.isPaid)}
                    className="h-9 text-[11px] font-bold text-muted-foreground"
                  >
                    إعادة إلى غير مسددة
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onOpenFormalInvoice(stmt)}
                  className="h-9 text-[11px] font-bold gap-1"
                >
                  <Printer className="size-3.5" />
                  الفاتورة
                </Button>
                <Button
                  size="sm"
                  onClick={() => onShareInvoiceWhatsApp(stmt)}
                  className="h-9 text-[11px] font-bold gap-1"
                >
                  <MessageCircle className="size-3.5" />
                  واتساب
                </Button>
              </div>
            </div>

            {!stmt.isPaid && (
              <div className="flex items-center gap-1.5">
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={paymentDraft}
                  onChange={(event) => setPaymentDraft(event.target.value)}
                  placeholder="تسجيل دفعة جزئية"
                  aria-label="تسجيل دفعة جزئية"
                  className="h-9 text-xs font-mono max-w-[180px]"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={submitPayment}
                  disabled={!Number(paymentDraft)}
                  className="h-9 text-[11px] font-bold"
                >
                  إضافة دفعة
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </li>
  );
};
