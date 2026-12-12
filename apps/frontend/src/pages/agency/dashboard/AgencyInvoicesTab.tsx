import React, { useMemo, useState } from "react";
import { FileSpreadsheet, FileText, Landmark, Receipt, RefreshCw } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { AgencyInvoiceCard } from "./AgencyInvoiceCard";
import { AGING_BUCKETS, computeAging } from "./aging";
import { MonthPicker } from "./MonthPicker";
import { formatNumber } from "./money";
import { AgencyFilterBar } from "./ui/AgencySurface";
import type { InvoiceExportFormat } from "./invoiceExport";
import {
  AgencyClient,
  AgencyCollectionsResponse,
  AgencyFinancePolicyResponse,
  ClientInvoiceStatement,
  InvoicesResponse,
} from "./types";

const MODE_LABELS: Record<string, string> = {
  OFF: "مقفول",
  SUGGEST: "اقتراح",
  AUTO_CONFIRM: "تلقائي",
};

interface AgencyInvoicesTabProps {
  selectedMonth: string;
  onMonthChange: (m: string) => void;
  invoicesLoading: boolean;
  onRefreshInvoices: (m: string) => void;
  invoicesData: InvoicesResponse | null;
  clients: AgencyClient[];
  currency: string;
  getArabicMonthName: (m: string) => string;
  onToggleInvoicePaid: (clientId: string, isPaid: boolean) => void;
  onOpenFormalInvoice: (stmt: ClientInvoiceStatement) => void;
  onShareInvoiceWhatsApp: (stmt: ClientInvoiceStatement) => void;
  onOpenPerfModal: (client: AgencyClient) => void;
  onOpenExtraModal: (client: AgencyClient) => void;
  onDeleteExtraService: (clientId: string, serviceId: string) => void;
  onNavigateToClients: () => void;
  onExportInvoices: (format: InvoiceExportFormat) => void;
  financePolicyState: AgencyFinancePolicyResponse | null;
  collections: AgencyCollectionsResponse | null;
  onOpenFinancePolicy: () => void;
  onConfirmCollection: (paymentId: string) => void;
  onRetryCollection: (paymentId: string) => void;
  onVoidCollection: (paymentId: string) => void;
}

export const AgencyInvoicesTab: React.FC<AgencyInvoicesTabProps> = ({
  selectedMonth,
  onMonthChange,
  invoicesLoading,
  onRefreshInvoices,
  invoicesData,
  clients,
  currency,
  getArabicMonthName,
  onToggleInvoicePaid,
  onOpenFormalInvoice,
  onShareInvoiceWhatsApp,
  onOpenPerfModal,
  onOpenExtraModal,
  onDeleteExtraService,
  onNavigateToClients,
  onExportInvoices,
  financePolicyState,
  collections,
  onOpenFinancePolicy,
  onConfirmCollection,
  onRetryCollection,
  onVoidCollection,
}) => {
  const financeMode = financePolicyState?.modeEffective || financePolicyState?.policy?.mode || "OFF";
  const pendingCount = collections?.summary?.pendingCount || 0;
  const termsDays = Number(invoicesData?.billing?.paymentTermsDays ?? 7);
  const [payFilter, setPayFilter] = useState("all");

  const statements = invoicesData?.statements || [];
  const payCounts = useMemo(() => {
    let paid = 0;
    let partial = 0;
    let open = 0;
    statements.forEach((stmt) => {
      const paidAmount = Number(stmt.paidAmount) || 0;
      const remaining = Number(stmt.remainingAmount) || 0;
      if (stmt.isPaid || stmt.paymentStatus === "paid") paid += 1;
      else if (paidAmount > 0 && remaining > 0) partial += 1;
      else open += 1;
    });
    return { all: statements.length, paid, partial, open };
  }, [statements]);

  const visibleStatements = useMemo(() => {
    if (payFilter === "all") return statements;
    return statements.filter((stmt) => {
      const paidAmount = Number(stmt.paidAmount) || 0;
      const remaining = Number(stmt.remainingAmount) || 0;
      const isPaid = stmt.isPaid || stmt.paymentStatus === "paid";
      if (payFilter === "paid") return isPaid;
      if (payFilter === "partial") return !isPaid && paidAmount > 0 && remaining > 0;
      if (payFilter === "open") return !isPaid && paidAmount === 0;
      return true;
    });
  }, [statements, payFilter]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* شريط الفواتير — سطح واحد بدون كارت ملون */}
      <div className="flex flex-col justify-between gap-3 border-b border-border/70 pb-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <Receipt className="size-5 shrink-0 text-primary" />
          <h2 className="text-[15px] font-bold text-foreground">كشوف حساب وفواتير الوكالة</h2>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button
            type="button"
            onClick={onOpenFinancePolicy}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-[12px] font-bold text-muted-foreground transition-colors hover:text-foreground active:scale-[0.97]"
            title="إعدادات الربط مع الخزينة"
          >
            <Landmark className="size-3.5 text-primary" />
            <span>الخزينة: {MODE_LABELS[financeMode] || MODE_LABELS["OFF"]}</span>
            {pendingCount > 0 && (
              <span className="rounded-full bg-warning/15 px-1.5 tabular-nums text-warning">{pendingCount}</span>
            )}
          </button>
          <MonthPicker
            value={selectedMonth}
            onChange={onMonthChange}
            className="min-w-0 flex-1 sm:w-[210px] sm:flex-none"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onRefreshInvoices(selectedMonth)}
            className="h-9 shrink-0 rounded-lg px-3"
            title="تحديث الفواتير"
          >
            <RefreshCw className={`size-4 sm:size-3.5 ${invoicesLoading ? "animate-spin" : ""}`} />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onExportInvoices("xlsx")}
            className="h-9 shrink-0 gap-1.5 rounded-lg px-2.5 text-[12px] font-bold"
            title="تصدير فواتير الشهر Excel"
          >
            <FileSpreadsheet className="size-4 text-success sm:size-3.5" />
            <span className="hidden sm:inline">Excel</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onExportInvoices("pdf")}
            className="h-9 shrink-0 gap-1.5 rounded-lg px-2.5 text-[12px] font-bold"
            title="تصدير فواتير الشهر PDF"
          >
            <FileText className="size-4 text-destructive sm:size-3.5" />
            <span className="hidden sm:inline">PDF</span>
          </Button>
        </div>
      </div>

      {/* Invoice Summary Cards */}
      {invoicesData?.summary && (
        <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-border/70 bg-card lg:grid-cols-4">
          <div className="border-b border-e border-border/70 p-3 sm:p-3.5 lg:border-b-0">
            <p className="text-[12px] font-semibold text-muted-foreground">
              إجمالي المستحقات
            </p>
            <p className="text-lg sm:text-xl font-black mt-0.5 text-foreground font-mono tabular-nums">
              {formatNumber(invoicesData.summary.totalInvoiced)} <span className="font-sans text-[12px] font-normal text-muted-foreground">{currency}</span>
            </p>
            <p className="text-[12px] text-muted-foreground mt-0.5">
              شامل الأتعاب والبنود الإضافية
            </p>
          </div>
          <div className="border-b border-border/70 p-3 sm:p-3.5 lg:border-b-0 lg:border-e">
            <p className="text-[12px] font-semibold text-muted-foreground">تم تحصيله</p>
            <p className="text-lg sm:text-xl font-black mt-0.5 text-success font-mono tabular-nums">
              {formatNumber(invoicesData.summary.totalPaid)} <span className="font-sans text-[12px] font-normal text-muted-foreground">{currency}</span>
            </p>
            <p className="text-[12px] text-success font-bold mt-0.5">
              فواتير مسددة بالكامل
            </p>
          </div>
          <div className="border-e border-border/70 p-3 sm:p-3.5">
            <p className="text-[12px] font-semibold text-muted-foreground">
              بانتظار التحصيل
            </p>
            <p className="text-lg sm:text-xl font-black mt-0.5 text-warning font-mono tabular-nums">
              {formatNumber(invoicesData.summary.totalUnpaid)} <span className="font-sans text-[12px] font-normal text-muted-foreground">{currency}</span>
            </p>
            <p className="text-[12px] text-warning font-bold mt-0.5">
              مبالغ مستحقة لم تسدد
            </p>
          </div>
          <div className="p-3 sm:p-3.5">
            <p className="text-[12px] font-semibold text-muted-foreground">
              العملاء المفوترين
            </p>
            <p className="text-lg sm:text-xl font-black mt-0.5 text-primary font-mono tabular-nums">
              {invoicesData.summary.totalClientsCount} عميل
            </p>
            <p className="text-[12px] text-muted-foreground mt-0.5">
              لـ {getArabicMonthName(selectedMonth)}
            </p>
          </div>
        </div>
      )}

      {/* أمانة الإعلانات — رصيد منفصل عن الأتعاب */}
      {invoicesData?.summary?.adCustody && invoicesData.summary.adCustody.funded > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border/70 bg-card px-3 py-2 text-[12px]">
          <span className="font-bold text-foreground">أمانة الإعلانات</span>
          <span className="text-muted-foreground">
            مستلم <span className="tabular-nums font-semibold text-foreground">{formatNumber(invoicesData.summary.adCustody.funded)}</span>
          </span>
          <span className="text-muted-foreground">
            مصروف <span className="tabular-nums font-semibold text-foreground">{formatNumber(invoicesData.summary.adCustody.spent)}</span>
          </span>
          <span className="text-muted-foreground">
            المتبقي{" "}
            <span
              className={`tabular-nums font-semibold ${
                invoicesData.summary.adCustody.balance <= 0 ? "text-warning" : "text-success"
              }`}
            >
              {formatNumber(invoicesData.summary.adCustody.balance)}
            </span>
          </span>
          {invoicesData.summary.adCustody.lowBalanceCount > 0 && (
            <span className="ms-auto rounded-full bg-warning/10 px-2 py-0.5 font-semibold text-warning">
              {invoicesData.summary.adCustody.lowBalanceCount} عميل رصيده منخفض
            </span>
          )}
        </div>
      )}

      {/* تقادم المستحقات — توزيع المتأخرات على سلال */}
      {invoicesData?.statements && invoicesData.statements.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 text-[12px]">
          <span className="font-bold text-foreground">تقادم المستحقات</span>
          {AGING_BUCKETS.filter((b) => b.key !== "current").map((bucket) => {
            const rows = invoicesData.statements.filter((s) => {
              const info = computeAging(s.month, termsDays, s.isPaid);
              return info.bucket === bucket.key;
            });
            const amount = rows.reduce((sum, s) => sum + (Number(s.remainingAmount) || 0), 0);
            return (
              <span
                key={bucket.key}
                className={`rounded-full px-2 py-0.5 font-semibold ${
                  rows.length === 0
                    ? "bg-muted/40 text-muted-foreground"
                    : bucket.key === "1-30" || bucket.key === "31-60"
                    ? "bg-warning/10 text-warning"
                    : "bg-destructive/10 text-destructive"
                }`}
              >
                {bucket.label}: <span className="tabular-nums">{rows.length}</span> ·{" "}
                <span className="tabular-nums">{formatNumber(amount)}</span>
              </span>
            );
          })}
        </div>
      )}

      {/* Detailed Client Invoice Cards / Table */}
      {statements.length > 0 && (
        <AgencyFilterBar
          aria-label="تصفية الفواتير بحالة السداد"
          value={payFilter}
          onChange={setPayFilter}
          variant="bar"
          options={[
            { value: "all", label: "الكل", count: payCounts.all },
            { value: "open", label: "غير مسددة", count: payCounts.open },
            { value: "partial", label: "دفعة جزئية", count: payCounts.partial },
            { value: "paid", label: "مسددة", count: payCounts.paid },
          ]}
        />
      )}

      {visibleStatements.length > 0 ? (
        <div className="space-y-3 sm:space-y-4">
          {visibleStatements.map((stmt) => (
            <AgencyInvoiceCard
              key={stmt.clientId}
              stmt={stmt}
              clientObj={clients.find((c) => c.id === stmt.clientId)}
              currency={currency}
              paymentTermsDays={termsDays}
              selectedMonth={selectedMonth}
              getArabicMonthName={getArabicMonthName}
              onToggleInvoicePaid={onToggleInvoicePaid}
              onOpenFormalInvoice={onOpenFormalInvoice}
              onShareInvoiceWhatsApp={onShareInvoiceWhatsApp}
              onOpenPerfModal={onOpenPerfModal}
              onOpenExtraModal={onOpenExtraModal}
              onDeleteExtraService={onDeleteExtraService}
              onConfirmCollection={onConfirmCollection}
              onRetryCollection={onRetryCollection}
              onVoidCollection={onVoidCollection}
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-12 px-4 border border-dashed rounded-2xl bg-muted/10 space-y-3">
          <Receipt className="size-10 mx-auto text-muted-foreground/40" />
          <p className="text-sm font-bold text-foreground">
            {statements.length === 0
              ? `لا توجد فواتير مسجلة لشهر ${getArabicMonthName(selectedMonth)}`
              : "لا توجد فواتير في هذه الحالة"}
          </p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {statements.length === 0
              ? "أضف عملاءك أو سجل أداء الشهر لتوليد كشوف الحساب تلقائياً."
              : "اختر حالة سداد أخرى من التصفية بالأعلى."}
          </p>
          <Button
            type="button"
            size="sm"
            onClick={statements.length === 0 ? onNavigateToClients : () => setPayFilter("all")}
            className="mt-1 h-9 text-xs font-bold"
          >
            {statements.length === 0 ? "الانتقال لإدارة العملاء" : "عرض كل الفواتير"}
          </Button>
        </div>
      )}
    </div>
  );
};
