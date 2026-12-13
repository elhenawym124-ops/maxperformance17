import React from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowRight,
  ChevronLeft,
  FileSpreadsheet,
  Link2,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Wallet,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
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
import { ClientAccountTab } from "./tabs/ClientAccountTab";
import { ClientFinanceTab } from "./finance/ClientFinanceTab";
import { ClientApprovalsTab } from "./tabs/ClientApprovalsTab";
import { ClientReportTab } from "./tabs/ClientReportTab";
import { AgencyClientWithExpenses } from "./finance/types";
import { walletMovements } from "./finance/calc";

const CLIENT_PRINT_AREA_ID = "agency-client-statement-print-area";

/**
 * أساس شريط الأرصدة: المحفظة = دفعات العميل − فواتير الشهور − الإنفاق الإعلاني
 * − المصروفات المدفوعة من رصيده. الخصم بيتم من الباك إند (قيد FEE)، والفرونت
 * بيعرض نفس التفكيك عشان يبان من أين جاء الرقم.
 */

/**
 * أقسام العميل — سبعة بدل ثمانية:
 * «الفواتير» و«التحصيل» بقوا تاب واحد (الحساب) عشان نفس الأرقام كانت مكررة في مكانين.
 */
const TABS = [
  { key: "overview", label: "نظرة عامة" },
  { key: "account", label: "الحساب" },
  { key: "performance", label: "الأداء" },
  { key: "report", label: "التقرير" },
  { key: "finance", label: "أرباح الوكالة" },
  { key: "approvals", label: "الموافقات" },
  { key: "activity", label: "السجل" },
] as const;

type TabKey = (typeof TABS)[number]["key"];
const isTabKey = (value: string | null): value is TabKey => TABS.some((t) => t.key === value);

/** روابط قديمة للتابات المدموجة — عشان الإشارات المرجعية ما تتكسرش. */
const TAB_ALIAS: Record<string, TabKey> = { billing: "account", payments: "account" };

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

const PAYMENT_STATUS_LABEL: Record<string, string> = {
  paid: "مُسدد",
  partial: "مسدد جزئياً",
  unpaid: "غير مسدد",
};

export const AgencyClientDetailPage: React.FC<Props> = ({ clientId, onBack }) => {
  const d = useAgencyClientDetail(clientId);
  const [servicesOpen, setServicesOpen] = React.useState(false);
  const [depositOpen, setDepositOpen] = React.useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const { client, statement } = d;

  const rawTab = searchParams.get("tab");
  const activeTab: TabKey = (rawTab && TAB_ALIAS[rawTab]) || (isTabKey(rawTab) ? rawTab : "overview");
  const setTab = (key: TabKey) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", key);
    setSearchParams(next, { replace: true });
  };

  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});

  // على الموبايل التابات بتسكرول أفقي — نخلي التاب النشط في الشاشة دايمًا.
  React.useEffect(() => {
    tabRefs.current[activeTab]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTab]);

  // عنوان الصفحة — كان ثابت على عنوان التطبيق في كل الشاشات.
  React.useEffect(() => {
    if (!client?.name) return;
    const previous = document.title;
    document.title = `${client.name} · حساب العميل`;
    return () => {
      document.title = previous;
    };
  }, [client?.name]);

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
  const totalAmount = statement?.totalAmount ?? 0;
  const remainingAmount = statement?.remainingAmount ?? Math.max(0, totalAmount - paidAmount);
  const paymentStatus =
    statement?.paymentStatus || (remainingAmount === 0 ? "paid" : paidAmount > 0 ? "partial" : "unpaid");
  const advance = Math.max(0, paidAmount - totalAmount);
  const days = (client.dailyLogs || [])
    .filter((l) => l.date?.startsWith(d.selectedMonth))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const extras = (client.extraServices || []).filter((s) => !s.month || s.month === d.selectedMonth);
  const clientWithFinance = client as AgencyClientWithExpenses;

  const wallet = Number(client.ledger?.ledger?.WALLET ?? 0);
  const drift = Number(client.ledger?.drift?.WALLET ?? 0);
  const walletMoves = walletMovements(clientWithFinance);
  const walletParts = [`دفعات ${formatNumber(walletMoves.paymentsIn)}`];
  if (walletMoves.feesBilled > 0) walletParts.push(`فواتير −${formatNumber(walletMoves.feesBilled)}`);
  if (walletMoves.adSpend > 0) walletParts.push(`إعلانات −${formatNumber(walletMoves.adSpend)}`);
  if (walletMoves.clientFundedExpenses > 0) {
    walletParts.push(`مصروفات من رصيده −${formatNumber(walletMoves.clientFundedExpenses)}`);
  }
  if (walletMoves.refunds > 0) walletParts.push(`ردود −${formatNumber(walletMoves.refunds)}`);

  const pendingApprovals = d.clientApprovals.filter(
    (a) => a.status === "pending" || a.status === "CLIENT_REVIEW",
  ).length;

  const handlePrintStatement = () => {
    if (!statement) return;
    printElement(CLIENT_PRINT_AREA_ID, `كشف حساب ${client.name} - ${d.selectedMonth}`);
  };

  const handleDownloadStatement = async (format: "pdf" | "xlsx") => {
    if (!statement) return;
    try {
      await downloadInvoiceFile(statement, format, d.invoicePrefix);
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
      const url = await createClientPortalLink(client.id, d.selectedMonth);
      await navigator.clipboard.writeText(url);
      toast.success("تم نسخ رابط بوابة العميل — تقرير وفواتير وموافقات");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل توليد رابط البوابة");
    }
  };

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = TABS.length - 1;
    let next = index;
    // RTL: السهم الشمال = التاب اللي بعده بصريًا.
    if (event.key === "ArrowLeft") next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowRight") next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else return;
    event.preventDefault();
    const nextTab = TABS[next];
    if (!nextTab) return;
    setTab(nextTab.key);
    tabRefs.current[nextTab.key]?.focus();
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

      <nav aria-label="مسار الصفحة" className="flex items-center gap-1 text-[12px] font-semibold text-muted-foreground">
        <button
          type="button"
          onClick={onBack}
          className="rounded-md px-1 py-0.5 transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          العملاء
        </button>
        <ChevronLeft className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate text-foreground">{client.name}</span>
      </nav>

      {/* هيدر العميل */}
      <div className="flex flex-col justify-between gap-3 border-b border-border/70 pb-3 lg:flex-row lg:items-start">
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
            مزامنة ميتا: {formatSyncAge(client.lastSyncedAt)}
            {client.adAccountId ? ` · ${client.adAccountId}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" className="h-9 px-3 text-[12px] font-bold" onClick={() => setDepositOpen(true)}>
            <Wallet className="me-1 size-3.5" />
            شحن المحفظة
          </Button>
          <Button size="sm" variant="outline" className="h-9 px-3 text-[12px] font-semibold" onClick={() => d.setPerfOpen(true)}>
            <FileSpreadsheet className="me-1 size-3.5" />
            تسجيل الأداء
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="h-9 w-9 shrink-0 p-0"
                aria-label="إجراءات إضافية للعميل"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={d.openExpenseDialog}>
                <Plus className="size-4" />
                تسجيل مصروف
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void handleCopyPortalLink()}>
                <Link2 className="size-4" />
                بوابة العميل
              </DropdownMenuItem>
              {client.phone && (
                <DropdownMenuItem
                  onSelect={() => window.open(`https://wa.me/${client.phone?.replace(/[^0-9]/g, "")}`, "_blank")}
                >
                  <MessageCircle className="size-4" />
                  واتساب
                </DropdownMenuItem>
              )}
              {client.adAccountId && (
                <DropdownMenuItem
                  onSelect={() =>
                    window.open(
                      `/advertising/facebook-ads?adAccountId=${encodeURIComponent(client.adAccountId!)}`,
                      "_blank",
                    )
                  }
                >
                  <Megaphone className="size-4" />
                  ميتا ادز
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* أرصدة العميل (المحفظة) — فوق التابات عشان تبان من أول نظرة */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border/70 bg-border/70 sm:grid-cols-3">
          <div className="bg-card px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">رصيد المحفظة</p>
              <span
                className={`rounded-full px-1.5 py-px text-[10px] font-bold ${
                  wallet < 0 ? "bg-warning/10 text-warning" : "bg-success/10 text-success"
                }`}
              >
                {wallet < 0 ? "عليه" : "ليه"}
              </span>
            </div>
            <p
              className={`mt-0.5 text-[18px] font-bold tabular-nums ${wallet < 0 ? "text-warning" : "text-foreground"}`}
            >
              <bdi dir="ltr">{formatNumber(Math.abs(wallet))}</bdi>
              <span className="ms-1 font-sans text-[11px] font-normal text-muted-foreground">{d.currency}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{walletParts.join(" · ")}</p>
            {Math.abs(drift) > 0.009 && (
              <p className="text-[11px] font-semibold text-warning tabular-nums">انحراف {formatNumber(drift)}</p>
            )}
          </div>
          <div className="bg-card px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground">عليه الشهر</p>
            <p
              className={`mt-0.5 text-[18px] font-bold tabular-nums ${
                remainingAmount > 0 ? "text-warning" : "text-success"
              }`}
            >
              <bdi dir="ltr">{formatNumber(remainingAmount)}</bdi>
              <span className="ms-1 font-sans text-[11px] font-normal text-muted-foreground">{d.currency}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              من فاتورة {formatNumber(totalAmount)} · {PAYMENT_STATUS_LABEL[paymentStatus] || paymentStatus}
            </p>
          </div>
          <div className="col-span-2 bg-card px-3 py-2.5 sm:col-span-1">
            <p className="text-[11px] text-muted-foreground">دفع الشهر</p>
            <p className="mt-0.5 text-[18px] font-bold tabular-nums text-foreground">
              <bdi dir="ltr">{formatNumber(paidAmount)}</bdi>
              <span className="ms-1 font-sans text-[11px] font-normal text-muted-foreground">{d.currency}</span>
            </p>
            <p className={`mt-0.5 text-[11px] tabular-nums ${advance > 0 ? "font-semibold text-success" : "text-muted-foreground"}`}>
              {advance > 0 ? `زيادة دائنة ${formatNumber(advance)} تترحّل للشهر الجاي` : "مفيش زيادة على الفاتورة"}
            </p>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          المحفظة تراكمية: دفعات العميل − فواتير الشهور − الإعلانات − المصروفات المدفوعة من رصيده.
        </p>
      </div>

      {/* الشهر + التبويبات */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div
          role="tablist"
          aria-label="أقسام حساب العميل"
          className="flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-xl border border-border/70 bg-muted/40 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {TABS.map((tab, index) => {
            const isActive = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                ref={(node) => {
                  tabRefs.current[tab.key] = node;
                }}
                type="button"
                role="tab"
                id={`client-tab-${tab.key}`}
                aria-selected={isActive}
                aria-controls={`client-panel-${tab.key}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setTab(tab.key)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isActive
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-card/60 hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-2 pb-1">
          <span className="text-[12px] text-muted-foreground">الشهر</span>
          <MonthPicker value={d.selectedMonth} onChange={d.setSelectedMonth} className="w-[200px]" />
        </div>
      </div>

      <div
        role="tabpanel"
        id={`client-panel-${activeTab}`}
        aria-labelledby={`client-tab-${activeTab}`}
        tabIndex={0}
        className="focus-visible:outline-none"
      >
        {activeTab === "overview" && (
          <ClientOverviewTab
            currency={d.currency}
            performance={{
              spend: perf?.spend || 0,
              sales: perf?.sales || 0,
              orders: perf?.orders || 0,
              roas: perf?.roas || 0,
              cpa: perf?.cpa || 0,
              aov: perf?.aov || 0,
            }}
            totalAmount={totalAmount}
            paidAmount={paidAmount}
            remainingAmount={remainingAmount}
            pendingApprovals={pendingApprovals}
            lastSyncedAt={client.lastSyncedAt}
            onOpenTab={(tab) => setTab(tab)}
          />
        )}

        {activeTab === "account" && (
          <ClientAccountTab
            currency={d.currency}
            statement={statement}
            modelLabel={model}
            extras={extras}
            services={client.services || []}
            payments={payments}
            totalAmount={totalAmount}
            paidAmount={paidAmount}
            remainingAmount={remainingAmount}
            paymentStatus={paymentStatus}
            onAddExtra={d.openExtraDialog}
            onDeleteExtra={d.deleteExtraService}
            onManageServices={() => setServicesOpen(true)}
            onAddPayment={d.openPaymentDialog}
            onDeletePayment={d.deletePayment}
            onPrint={handlePrintStatement}
            onDownload={handleDownloadStatement}
            onCopyLink={handleCopyStatementLink}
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
      </div>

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
        totalAmount={totalAmount}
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
  return <AgencyClientDetailPage clientId={id} onBack={() => navigate("/agency?tab=clients")} />;
};

export default AgencyClientDetailRoute;
