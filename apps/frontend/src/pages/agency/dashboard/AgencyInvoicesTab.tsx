import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Receipt, RefreshCw } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { AgencyInvoiceCard } from "./AgencyInvoiceCard";
import { AgencyClient, ClientInvoiceStatement, InvoicesResponse } from "./types";
import { formatMonth, shiftMonth } from "./format";
import {
  AgencyEmptyState,
  AgencyFilterBar,
  AgencyStatStrip,
  AgencySurface,
  AgencySurfaceHeader,
} from "./ui/AgencySurface";

const MonthStepper: React.FC<{
  month: string;
  onChange: (month: string) => void;
}> = ({ month, onChange }) => (
  <div className="flex items-center rounded-lg border border-border/70 overflow-hidden">
    <button
      type="button"
      onClick={() => onChange(shiftMonth(month, -1))}
      aria-label="الشهر السابق"
      className="grid place-items-center size-9 text-muted-foreground hover:text-foreground hover:bg-muted/50"
    >
      <ChevronRight className="size-4" />
    </button>
    <span
      aria-live="polite"
      className="px-2 text-xs font-bold font-mono tabular-nums min-w-[104px] text-center"
    >
      {formatMonth(month)}
    </span>
    <button
      type="button"
      onClick={() => onChange(shiftMonth(month, 1))}
      aria-label="الشهر التالي"
      className="grid place-items-center size-9 text-muted-foreground hover:text-foreground hover:bg-muted/50"
    >
      <ChevronLeft className="size-4" />
    </button>
  </div>
);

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
  onRecordPayment: (clientId: string, paidAmount: number) => void;
  onNavigateToClients: () => void;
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
  onRecordPayment,
  onNavigateToClients,
}) => {
  const [filter, setFilter] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  const statements = invoicesData?.statements || [];

  const counts = useMemo(
    () => ({
      all: statements.length,
      unpaid: statements.filter((stmt) => !stmt.isPaid).length,
      paid: statements.filter((stmt) => stmt.isPaid).length,
      partial: statements.filter((stmt) => !stmt.isPaid && Number(stmt.paidAmount) > 0).length,
    }),
    [statements],
  );

  const visible = useMemo(
    () =>
      statements.filter((stmt) => {
        if (filter === "unpaid") return !stmt.isPaid;
        if (filter === "paid") return stmt.isPaid;
        if (filter === "partial") return !stmt.isPaid && Number(stmt.paidAmount) > 0;
        return true;
      }),
    [statements, filter],
  );

  const summary = invoicesData?.summary;

  return (
    <AgencySurface aria-label="فواتير الوكالة">
      <AgencySurfaceHeader
        icon={<Receipt className="size-4" />}
        title="الفواتير"
        count={statements.length}
        actions={
          <div className="flex items-center gap-1.5">
            <MonthStepper month={selectedMonth} onChange={onMonthChange} />
            <Button
              variant="outline"
              size="sm"
              onClick={() => onRefreshInvoices(selectedMonth)}
              disabled={invoicesLoading}
              aria-label="تحديث الفواتير"
              className="h-9 w-9 px-0"
            >
              <RefreshCw className={`size-4 ${invoicesLoading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        }
      >
        {summary && (
          <AgencyStatStrip
            items={[
              { label: "إجمالي المستحقات", value: summary.totalInvoiced.toLocaleString("en-US") },
              {
                label: "تم تحصيله",
                value: summary.totalPaid.toLocaleString("en-US"),
                tone: "success",
              },
              {
                label: "بانتظار التحصيل",
                value: summary.totalUnpaid.toLocaleString("en-US"),
                tone: summary.totalUnpaid > 0 ? "warning" : "neutral",
              },
              { label: "عملاء مفوترين", value: summary.totalClientsCount },
            ]}
          />
        )}
        {statements.length > 0 && (
          <AgencyFilterBar
            aria-label="تصفية الفواتير"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "الكل", count: counts.all },
              { value: "unpaid", label: "غير مسددة", count: counts.unpaid },
              { value: "partial", label: "دفعة جزئية", count: counts.partial },
              { value: "paid", label: "مسددة", count: counts.paid },
            ]}
          />
        )}
      </AgencySurfaceHeader>

      {invoicesLoading && statements.length === 0 ? (
        <div className="py-16 text-center">
          <div className="size-7 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
        </div>
      ) : visible.length === 0 ? (
        <AgencyEmptyState
          icon={<Receipt className="size-9" />}
          title={
            statements.length === 0
              ? `لا توجد فواتير لشهر ${getArabicMonthName(selectedMonth)}`
              : "لا توجد فواتير مطابقة للتصفية"
          }
          action={
            statements.length === 0 ? (
              <Button onClick={onNavigateToClients} size="sm" className="h-10 text-xs font-black">
                إدارة العملاء
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setFilter("all")}
                className="h-10 text-xs font-bold"
              >
                عرض الكل
              </Button>
            )
          }
        />
      ) : (
        <ul role="list" className="divide-y divide-border/60">
          {visible.map((stmt) => (
            <AgencyInvoiceCard
              key={stmt.clientId}
              stmt={stmt}
              clientObj={clients.find((client) => client.id === stmt.clientId)}
              currency={currency}
              expanded={expanded === stmt.clientId}
              onToggleExpanded={() =>
                setExpanded((current) => (current === stmt.clientId ? null : stmt.clientId))
              }
              getArabicMonthName={getArabicMonthName}
              onToggleInvoicePaid={onToggleInvoicePaid}
              onOpenFormalInvoice={onOpenFormalInvoice}
              onShareInvoiceWhatsApp={onShareInvoiceWhatsApp}
              onOpenPerfModal={onOpenPerfModal}
              onOpenExtraModal={onOpenExtraModal}
              onDeleteExtraService={onDeleteExtraService}
              onRecordPayment={onRecordPayment}
            />
          ))}
        </ul>
      )}
    </AgencySurface>
  );
};
