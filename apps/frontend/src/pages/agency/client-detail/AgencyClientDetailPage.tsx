import React from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowRight, FileSpreadsheet, Link2, Megaphone, MessageCircle, Plus, Wallet } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { AgencyPerformanceModal } from "../AgencyPerformanceModal";
import { AgencyExtraServiceDialog } from "../dashboard/AgencyExtraServiceDialog";
import { AgencyInvoiceSheet } from "../dashboard/AgencyInvoiceSheet";
import { createClientPortalLink, createInvoiceShareLink, downloadInvoiceFile, printElement } from "../dashboard/invoiceExport";
import { AgencyPaymentDialog } from "./AgencyPaymentDialog";
import { ClientWalletDepositDialog } from "./ClientWalletDepositDialog";
import { AgencyClientServicesDialog } from "./AgencyClientServicesDialog";
import { AgencyClientActivity } from "./AgencyClientActivity";
import { ClientExpenseDialog } from "./ClientExpenseDialog";
import { MonthPicker } from "../dashboard/MonthPicker";
import { useAgencyClientDetail } from "./useAgencyClientDetail";
import { AgencyClient, PRICING_MODEL_LABELS } from "../dashboard/types";
import { formatNumber, formatSyncAge } from "../dashboard/money";
import { ClientOverviewTab } from "./tabs/ClientOverviewTab";
import { ClientPerformanceTab } from "./tabs/ClientPerformanceTab";
import { ClientBillingTab } from "./tabs/ClientBillingTab";
import { ClientPaymentsTab } from "./tabs/ClientPaymentsTab";
import { ClientFinanceTab } from "./finance/ClientFinanceTab";
import { ClientApprovalsTab } from "./tabs/ClientApprovalsTab";
import { ClientReportTab } from "./tabs/ClientReportTab";
import { AgencyClientWithExpenses } from "./finance/types";
import { monthFinance } from "./finance/calc";

const CLIENT_PRINT_AREA_ID = "agency-client-statement-print-area";

const TABS = [
  { key: "overview", label: "نظرة عامة" },
  { key: "performance", label: "الأداء" },
  { key: "billing", label: "الفواتير" },
  { key: "payments", label: "التحصيل" },
  { key: "report", label: "التقرير" },
  { key: "finance", label: "المصروفات والأرباح" },
  { key: "approvals", label: "الموافقات" },
  { key: "activity", label: "سجل النشاط" },
] as const;

type TabKey = (typeof TABS)[number]["key"];
const isTabKey = (value: string | null): value is TabKey => TABS.some((t) => t.key === value);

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

export const AgencyClientDetailPage: React.FC<Props> = ({ clientId, onBack }) => {
  const d = useAgencyClientDetail(clientId);
  const [servicesOpen, setServicesOpen] = React.useState(false);
  const [depositOpen, setDepositOpen] = React.useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const { client, statement } = d;

  const requestedTab = searchParams.get("tab");
  const activeTab: TabKey = isTabKey(requestedTab) ? requestedTab : "overview";
  const setTab = (key: TabKey) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", key);
    setSearchParams(next, { replace: true });
  };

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
          <p className="text-[12px] text-muted-foreground">ممكن يكون اتحذف أو الرابط غلط.</p>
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

  const payments = statement?.payments || [];
  const paidAmount = statement?.paidAmount ?? 0;
  const remainingAmount = statement?.remainingAmount ?? Math.max(0, (statement?.totalAmount || 0) - paidAmount);
  const paymentStatus =
    statement?.paymentStatus || (remainingAmount === 0 ? "paid" : paidAmount > 0 ? "partial" : "unpaid");
  const days = (client.dailyLogs || [])
    .filter((l) => l.date?.startsWith(d.selectedMonth))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const extras = (client.extraServices || []).filter((s) => !s.month || s.month === d.selectedMonth);
  const clientWithFinance = client as AgencyClientWithExpenses;
  const finance = monthFinance(clientWithFinance, d.selectedMonth);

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

  const handleCopyPortalLink = async () => {
    try {
      const url = await createClientPortalLink(client!.id, d.selectedMonth);
      await navigator.clipboard.writeText(url);
      toast.success("تم نسخ رابط بوابة العميل — تقرير وفواتير وموافقات");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل توليد رابط البوابة");
    }
  };

  return (
    <div dir="rtl" className="mx-auto w-full min-w-0 max-w-7xl space-y-4 p-3 sm:p-6 2xl:max-w-[1440px]">
      {/* نسخة مخفية من ورقة الفاتورة — دي اللي بتتطبع فعليًا */}
      {statement && (
        <div className="hidden">
          <AgencyInvoiceSheet
            id={CLIENT_PRINT_AREA_ID}
            statement={statement}
            agencyName={d.agencyName}
            currency={d.currency}
          />
        </div>
      )}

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
          <Button size="sm" className="h-9 px-3 text-[12px] font-bold" onClick={() => setDepositOpen(true)}>
            <Wallet className="me-1 size-3.5" />
            شحن المحفظة
          </Button>
          <Button size="sm" className="h-9 px-3 text-[12px] font-bold" onClick={() => d.setPerfOpen(true)}>
            <FileSpreadsheet className="me-1 size-3.5" />
            تسجيل الأداء
          </Button>
          <Button size="sm" variant="outline" className="h-9 px-3 text-[12px] font-semibold" onClick={d.openExpenseDialog}>
            <Plus className="me-1 size-3.5" />
            مصروف
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-9 px-3 text-[12px] font-semibold"
            onClick={() => void handleCopyPortalLink()}
          >
            <Link2 className="me-1 size-3.5" />
            بوابة العميل
          </Button>
          {client.phone && (
            <Button
              size="sm"
              variant="outline"
              className="h-9 px-3 text-[12px] font-semibold"
              onClick={() => window.open(`https://wa.me/${client.phone?.replace(/[^0-9]/g, "")}`, "_blank")}
            >
              <MessageCircle className="me-1 size-3.5" />
              واتساب
            </Button>
          )}
          {client.adAccountId && (
            <Button
              size="sm"
              variant="outline"
              className="h-9 px-3 text-[12px] font-semibold"
              onClick={() =>
                window.open(`/advertising/facebook-ads?adAccountId=${encodeURIComponent(client.adAccountId!)}`, "_blank")
              }
            >
              <Megaphone className="me-1 size-3.5" />
              ميتا ادز
            </Button>
          )}
        </div>
      </div>

      {/* أرصدة العميل (المحفظة) — فوق التابات عشان تبان من أول نظرة */}
      {(() => {
        const ledger = client.ledger?.ledger || {};
        const drift = client.ledger?.drift || {};
        const feesBalance = Number(ledger.FEES ?? 0);
        const custodyBalance = Number(ledger.AD_CUSTODY ?? 0);
        const driftTotal =
          Math.abs(Number(drift.FEES ?? 0)) + Math.abs(Number(drift.AD_CUSTODY ?? 0));
        return (
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border/70 bg-border/70 sm:grid-cols-4">
            <div className="bg-card px-3 py-2">
              <p className="text-[11px] text-muted-foreground">رصيد المحفظة (أتعاب)</p>
              <p className="mt-0.5 font-mono text-[15px] font-bold tabular-nums text-foreground" dir="ltr">
                {formatNumber(feesBalance)}
                <span className="ms-1 font-sans text-[10px] font-normal text-muted-foreground">{d.currency}</span>
              </p>
              {driftTotal > 0.009 && (
                <p className="text-[10px] font-semibold text-warning tabular-nums">انحراف {formatNumber(driftTotal)}</p>
              )}
            </div>
            <div className="bg-card px-3 py-2">
              <p className="text-[11px] text-muted-foreground">أمانة الإعلانات</p>
              <p
                className={`mt-0.5 font-mono text-[15px] font-bold tabular-nums ${
                  custodyBalance < 0 ? "text-warning" : "text-foreground"
                }`}
                dir="ltr"
              >
                {formatNumber(custodyBalance)}
                <span className="ms-1 font-sans text-[10px] font-normal text-muted-foreground">{d.currency}</span>
              </p>
            </div>
            <div className="bg-card px-3 py-2">
              <p className="text-[11px] text-muted-foreground">مستحق الشهر</p>
              <p
                className={`mt-0.5 font-mono text-[15px] font-bold tabular-nums ${
                  remainingAmount > 0 ? "text-warning" : "text-success"
                }`}
                dir="ltr"
              >
                {formatNumber(remainingAmount)}
                <span className="ms-1 font-sans text-[10px] font-normal text-muted-foreground">{d.currency}</span>
              </p>
            </div>
            <div className="bg-card px-3 py-2">
              <p className="text-[11px] text-muted-foreground">محصّل الشهر</p>
              <p className="mt-0.5 font-mono text-[15px] font-bold tabular-nums text-foreground" dir="ltr">
                {formatNumber(paidAmount)}
                <span className="ms-1 font-sans text-[10px] font-normal text-muted-foreground">{d.currency}</span>
              </p>
            </div>
          </div>
        );
      })()}

      {/* الشهر + التبويبات */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MonthPicker value={d.selectedMonth} onChange={d.setSelectedMonth} className="w-[210px]" />
        <p className="text-[12px] text-muted-foreground">الشهور والأرقام بنفس مصدر الفواتير</p>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-border/70 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map((tab) => {
          const isActive = tab.key === activeTab;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setTab(tab.key)}
              className={`relative whitespace-nowrap px-3 py-2 text-[13px] font-semibold transition-colors ${
                isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
              {isActive && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" />}
            </button>
          );
        })}
      </div>

      {activeTab === "overview" && (
        <ClientOverviewTab
          currency={d.currency}
          finance={finance}
          spend={perf?.spend || 0}
          sales={perf?.sales || 0}
          orders={perf?.orders || 0}
          roas={perf?.roas || 0}
          cpa={perf?.cpa || 0}
          aov={perf?.aov || 0}
          onGoToFinance={() => setTab("finance")}
        />
      )}

      {activeTab === "performance" && (
        <ClientPerformanceTab
          spend={perf?.spend || 0}
          sales={perf?.sales || 0}
          orders={perf?.orders || 0}
          roas={perf?.roas || 0}
          cpa={perf?.cpa || 0}
          aov={perf?.aov || 0}
          budget={budget}
          days={days}
          onDeleteDay={d.deleteDailyLog}
          onOpenPerformance={() => d.setPerfOpen(true)}
        />
      )}

      {activeTab === "billing" && (
        <ClientBillingTab
          currency={d.currency}
          statement={statement}
          modelLabel={model}
          extras={extras}
          services={client.services || []}
          onAddExtra={d.openExtraDialog}
          onDeleteExtra={d.deleteExtraService}
          onManageServices={() => setServicesOpen(true)}
          onPrint={handlePrintStatement}
          onDownload={handleDownloadStatement}
          onCopyLink={handleCopyStatementLink}
        />
      )}

      {activeTab === "payments" && (
        <ClientPaymentsTab
          currency={d.currency}
          totalAmount={statement?.totalAmount || 0}
          paidAmount={paidAmount}
          remainingAmount={remainingAmount}
          paymentStatus={paymentStatus}
          payments={payments}
          onAdd={d.openPaymentDialog}
          onDelete={d.deletePayment}
        />
      )}

      {activeTab === "report" && (
        <ClientReportTab
          clientId={client.id}
          clientName={client.name}
          clientPhone={client.phone}
          month={d.selectedMonth}
          currency={d.currency}
        />
      )}

      {activeTab === "finance" && (
        <ClientFinanceTab
          currency={d.currency}
          client={clientWithFinance}
          selectedMonth={d.selectedMonth}
          onAddExpense={d.openExpenseDialog}
          onDeleteExpense={d.deleteExpense}
          onConfirmExpense={d.confirmExpense}
        />
      )}

      {activeTab === "approvals" && (
        <ClientApprovalsTab approvals={d.clientApprovals} onCopyLink={d.copyApprovalLink} />
      )}

      {activeTab === "activity" && <AgencyClientActivity clientId={client.id} />}

      {/* المودالات */}
      <AgencyPerformanceModal
        open={d.perfOpen}
        onOpenChange={d.setPerfOpen}
        client={client as AgencyClient}
        selectedMonth={d.selectedMonth}
        currency={d.currency}
        onSuccess={() => void d.refresh()}
      />

      <AgencyClientServicesDialog
        open={servicesOpen}
        onOpenChange={setServicesOpen}
        client={client as AgencyClient}
        currency={d.currency}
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
        currency={d.currency}
      />

      <AgencyExtraServiceDialog
        open={d.extraOpen}
        onOpenChange={d.setExtraOpen}
        selectedClient={client as AgencyClient}
        extraForm={d.extraForm}
        onFormChange={d.setExtraForm}
        onSelectPresetCategory={d.selectPresetCategory}
        onSave={d.saveExtraService}
        currency={d.currency}
      />

      <ClientExpenseDialog
        open={d.expenseOpen}
        onOpenChange={d.setExpenseOpen}
        form={d.expenseForm}
        onFormChange={d.setExpenseForm}
        onSave={d.saveExpense}
        saving={d.savingExpense}
        currency={d.currency}
      />

      <ClientWalletDepositDialog
        open={depositOpen}
        onOpenChange={setDepositOpen}
        clientId={client.id}
        clientName={client.name}
        currency={d.currency}
        onDone={() => void d.refresh()}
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
