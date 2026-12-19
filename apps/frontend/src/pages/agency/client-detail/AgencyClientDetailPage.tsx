import React from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowRight,
  ChevronDown,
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
import { Skeleton } from "../../../components/ui/skeleton";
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
import { useAgencyMetaSync } from "../dashboard/useAgencyMetaSync";
import { AgencyClient, PRICING_MODEL_LABELS } from "../dashboard/types";
import { formatNumber, formatSyncAge } from "../dashboard/money";
import { formatMonth } from "../dashboard/format";
import Money from "./Money";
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

/** الشهر في الرابط بصيغة YYYY-MM — تحديث الصفحة أو مشاركة الرابط يفضل على نفس الشهر. */
const MONTH_PARAM = "month";
const isMonthParam = (value: string): boolean => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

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

/** هيكل عظمي بنفس أبعاد الشاشة — بدل نص «جاري التحميل» اللي بيعمل قفزة تخطيط. */
const PageSkeleton: React.FC = () => (
  <div
    dir="rtl"
    role="status"
    aria-live="polite"
    className="mx-auto w-full min-w-0 max-w-7xl space-y-4 px-1 py-3 sm:p-6 2xl:max-w-[1440px]"
  >
    <span className="sr-only">جاري التحميل…</span>
    <Skeleton className="h-4 w-32" />
    <div className="space-y-2 border-b border-border/70 pb-3">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-11 w-56 sm:h-9" />
      </div>
      <Skeleton className="h-3 w-64" />
    </div>
    <div className="grid grid-cols-1 divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:rtl:divide-x-reverse">
      {[0, 1, 2].map((index) => (
        <div key={index} className="bg-card px-3 py-2.5 sm:px-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-2 h-5 w-28" />
        </div>
      ))}
    </div>
    <Skeleton className="h-12 w-full" />
  </div>
);

export const AgencyClientDetailPage: React.FC<Props> = ({ clientId, onBack }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawMonth = searchParams.get(MONTH_PARAM) || "";
  const d = useAgencyClientDetail(clientId, isMonthParam(rawMonth) ? rawMonth : undefined);
  const meta = useAgencyMetaSync(d.client?.id ?? "", d.client?.adAccountId, d.refresh);
  const [servicesOpen, setServicesOpen] = React.useState(false);
  const [depositOpen, setDepositOpen] = React.useState(false);
  const [walletDetailsOpen, setWalletDetailsOpen] = React.useState(false);
  const [endFade, setEndFade] = React.useState(false);
  const { client, statement } = d;

  const rawTab = searchParams.get("tab");
  const activeTab: TabKey = (rawTab && TAB_ALIAS[rawTab]) || (isTabKey(rawTab) ? rawTab : "overview");
  const setTab = (key: TabKey) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", key);
    setSearchParams(next, { replace: true });
  };
  const setMonth = (month: string) => {
    d.setSelectedMonth(month);
    const next = new URLSearchParams(searchParams);
    next.set(MONTH_PARAM, month);
    setSearchParams(next, { replace: true });
  };

  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const tabListRef = React.useRef<HTMLDivElement | null>(null);

  // على الموبايل التابات بتسكرول أفقي — نخلي التاب النشط في الشاشة دايمًا.
  React.useEffect(() => {
    tabRefs.current[activeTab]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTab]);

  // تلاشٍ على الطرف اللي لسه فيه تابات مخفية، بدل الشريط المخفي.
  const updateEndFade = React.useCallback(() => {
    const list = tabListRef.current;
    const last = list?.lastElementChild as HTMLElement | null;
    if (!list || !last) {
      setEndFade(false);
      return;
    }
    // في RTL المحتوى الزايد بيختفي على الشمال.
    setEndFade(last.getBoundingClientRect().left < list.getBoundingClientRect().left - 1);
  }, []);

  React.useEffect(() => {
    updateEndFade();
    const list = tabListRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateEndFade);
    observer.observe(list);
    return () => observer.disconnect();
  }, [updateEndFade, activeTab, d.loading]);

  // عنوان الصفحة — كان ثابت على عنوان التطبيق في كل الشاشات.
  React.useEffect(() => {
    if (!client?.name) return;
    const previous = document.title;
    document.title = `${client.name} · حساب العميل`;
    return () => {
      document.title = previous;
    };
  }, [client?.name]);

  if (d.loading) return <PageSkeleton />;

  if (!client) {
    return (
      <div dir="rtl" className="mx-auto w-full min-w-0 max-w-7xl space-y-3 px-1 py-3 sm:p-6">
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-8 items-center gap-1.5 rounded-md text-[12px] font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowRight className="size-3.5" />
          العملاء
        </button>
        <div className="space-y-3 rounded-xl border border-dashed border-border/70 px-4 py-12 text-center">
          <h2 className="text-[15px] font-bold">العميل غير موجود</h2>
          <p className="text-[12px] text-muted-foreground">ربما حُذف العميل أو أن الرابط غير صحيح.</p>
          <Button type="button" size="sm" onClick={onBack} className="h-11 text-[13px] font-bold sm:h-9 sm:text-[12px]">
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
  const monthLabel = formatMonth(d.selectedMonth);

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
  const walletRows = [
    { label: "دفعات العميل", value: walletMoves.paymentsIn, keep: true },
    { label: "فواتير الشهور", value: -walletMoves.feesBilled },
    { label: "إنفاق إعلاني", value: -walletMoves.adSpend },
    { label: "مصروفات من رصيده", value: -walletMoves.clientFundedExpenses },
    { label: "ردود", value: -walletMoves.refunds },
  ].filter((row) => row.keep || row.value !== 0);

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
    <div
      dir="rtl"
      className="mx-auto w-full min-w-0 max-w-7xl space-y-4 px-1 py-3 sm:p-6 2xl:max-w-[1440px] max-lg:pb-[calc(4.5rem+env(safe-area-inset-bottom))]"
    >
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
          className="min-h-7 rounded-md px-1 py-0.5 transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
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
            <span className="rounded-md bg-muted/60 px-1.5 py-0.5 text-[11px] font-bold text-muted-foreground">
              {model.replace(/\s*\(%\)$/, "")}
            </span>
          </div>
          <p className="text-[12px] text-muted-foreground">
            {client.contactPerson || "بدون مسؤول"}
            {client.phone && (
              <>
                {" · "}
                <a
                  href={`tel:${client.phone.replace(/[^0-9+]/g, "")}`}
                  className="tabular-nums text-foreground/80 hover:text-foreground hover:underline"
                >
                  {client.phone}
                </a>
              </>
            )}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground">
            <span>
              {meta.isLinked
                ? `آخر مزامنة ميتا: ${formatSyncAge(client.lastSyncedAt)}`
                : "مزامنة ميتا: لا يوجد حساب إعلاني مربوط"}
            </span>
            {client.adAccountId && (
              <span className="font-mono tabular-nums">{client.adAccountId}</span>
            )}
            {meta.isLinked && (
              <button
                type="button"
                onClick={() => void meta.syncNow()}
                disabled={meta.syncing}
                className="min-h-7 rounded-md px-1.5 font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                {meta.syncing ? "جاري المزامنة…" : "مزامنة الآن"}
              </button>
            )}
          </p>
        </div>

        {/* زر رئيسي واحد في الشاشة: «تسجيل دفعة» جوه تاب الحساب — الباقي ثانوي */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="h-11 px-3 text-[13px] font-bold sm:h-9 sm:px-3 sm:text-[12px]"
            onClick={() => setDepositOpen(true)}
          >
            <Wallet className="me-1 size-3.5" />
            شحن المحفظة
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-11 px-3 text-[13px] font-semibold sm:h-9 sm:px-3 sm:text-[12px]"
            onClick={() => d.setPerfOpen(true)}
          >
            <FileSpreadsheet className="me-1 size-3.5" />
            تسجيل الأداء
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="h-11 w-11 shrink-0 p-0 sm:h-9 sm:w-9"
                aria-label="إجراءات إضافية للعميل"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onClick={d.openExpenseDialog}>
                <Plus className="size-4" />
                تسجيل مصروف
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleCopyPortalLink()}>
                <Link2 className="size-4" />
                بوابة العميل
              </DropdownMenuItem>
              {client.phone && (
                <DropdownMenuItem
                  onClick={() => window.open(`https://wa.me/${client.phone?.replace(/[^0-9]/g, "")}`, "_blank")}
                >
                  <MessageCircle className="size-4" />
                  واتساب
                </DropdownMenuItem>
              )}
              {client.adAccountId && (
                <DropdownMenuItem
                  onClick={() =>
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

      {/* أرصدة العميل — أرقام بس، وتفصيل الرصيد مطوي عشان أول شاشة تفضل للمحتوى */}
      <div className="space-y-1.5">
        <dl className="grid grid-cols-1 divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70 bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:rtl:divide-x-reverse">
          <div className="flex items-baseline justify-between gap-3 px-3 py-2.5 sm:block sm:px-4">
            <dt className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
              <span className="truncate">رصيد المحفظة</span>
              <span
                className={`shrink-0 rounded-full px-1.5 py-px text-[11px] font-bold ${
                  wallet < 0 ? "bg-warning/10 text-warning" : "bg-success/10 text-success"
                }`}
              >
                {wallet < 0 ? "عليه" : "له"}
              </span>
            </dt>
            <dd
              className={`text-[15px] font-bold sm:mt-0.5 sm:text-lg ${
                wallet < 0 ? "text-warning" : "text-foreground"
              }`}
            >
              <Money value={Math.abs(wallet)} currency={d.currency} />
            </dd>
            <dd className="mt-0.5 hidden text-[11px] text-muted-foreground sm:block">حتى {monthLabel}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 px-3 py-2.5 sm:block sm:px-4">
            <dt className="min-w-0 text-[12px] text-muted-foreground">عليه الشهر</dt>
            <dd
              className={`text-[15px] font-bold sm:mt-0.5 sm:text-lg ${
                remainingAmount > 0 ? "text-warning" : "text-success"
              }`}
            >
              <Money value={remainingAmount} currency={d.currency} />
            </dd>
            <dd className="mt-0.5 hidden text-[12px] text-muted-foreground sm:block">
              {totalAmount > 0
                ? `من فاتورة ${formatNumber(totalAmount)} · ${PAYMENT_STATUS_LABEL[paymentStatus] || paymentStatus}`
                : "لا توجد فاتورة لهذا الشهر"}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 px-3 py-2.5 sm:block sm:px-4">
            <dt className="min-w-0 text-[12px] text-muted-foreground">دفع الشهر</dt>
            <dd className="text-[15px] font-bold text-foreground sm:mt-0.5 sm:text-lg">
              <Money value={paidAmount} currency={d.currency} />
            </dd>
            <dd
              className={`mt-0.5 hidden text-[12px] tabular-nums sm:block ${
                advance > 0 ? "font-semibold text-success" : "text-muted-foreground"
              }`}
            >
              {advance > 0
                ? `زيادة دائنة ${formatNumber(advance)} — تُرحّل للشهر التالي`
                : "لا توجد زيادة على الفاتورة"}
            </dd>
          </div>
        </dl>
        {Math.abs(drift) > 0.009 && (
          <p className="text-[12px] font-semibold tabular-nums text-warning">
            انحراف في رصيد المحفظة {formatNumber(drift)}
          </p>
        )}
        <button
          type="button"
          aria-expanded={walletDetailsOpen}
          aria-controls="client-wallet-breakdown"
          onClick={() => setWalletDetailsOpen((value) => !value)}
          className="inline-flex min-h-8 items-center gap-1 rounded-md text-[12px] font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            className={`size-3.5 transition-transform ${walletDetailsOpen ? "" : "rotate-90"}`}
            aria-hidden
          />
          تفصيل الرصيد
        </button>
        {walletDetailsOpen && (
          <dl
            id="client-wallet-breakdown"
            className="grid gap-x-8 gap-y-1 text-[12px] tabular-nums sm:grid-cols-2 lg:grid-cols-3"
          >
            {walletRows.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-3 border-b border-border/40 py-1"
              >
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className={row.value < 0 ? "text-muted-foreground" : "font-semibold text-foreground"}>
                  <bdi dir="ltr">
                    {row.value < 0 ? `−${formatNumber(Math.abs(row.value))}` : formatNumber(row.value)}
                  </bdi>{" "}
                  <span className="text-[11px] text-muted-foreground">{d.currency}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {/* التابات ثابتة أثناء التمرير (والشهر معاها من الشاشات المتوسطة فأعلى) — لازم يكون عنصر مباشر في حاوية الصفحة عشان الـ sticky يشتغل.
          الطبقة الوهمية بتغطي حشوة الـ shell (14px فوق و12px على الجنب على الموبايل، 24px من sm) عشان المحتوى ما يبانش ورا الشريط */}
      <div className="sticky top-0 z-20 -mx-1 bg-background px-1 py-1.5 before:absolute before:-inset-x-3 before:-top-3.5 before:bottom-0 before:bg-background sm:-mx-6 sm:px-6 sm:py-2 sm:before:inset-x-0 sm:before:-top-6">
        <div className="relative flex items-end justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="relative overflow-hidden rounded-xl border border-border/70 bg-muted/40">
              <div
                ref={tabListRef}
                role="tablist"
                aria-label="أقسام حساب العميل"
                onScroll={updateEndFade}
                className="flex items-center gap-0.5 overflow-x-auto no-scrollbar p-1"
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
                      className={`min-h-10 shrink-0 whitespace-nowrap rounded-lg px-3 py-2.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:py-1.5 ${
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
              {endFade && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 end-0 w-10 bg-gradient-to-l from-transparent to-muted ltr:bg-gradient-to-r"
                />
              )}
            </div>
          </div>

          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            <span className="text-[12px] text-muted-foreground">الشهر</span>
            <MonthPicker value={d.selectedMonth} onChange={setMonth} className="w-[200px]" />
          </div>
        </div>
      </div>

      {/* الشهر تحت التابات على الموبايل — مش ثابت عشان مياكلش من الشاشة */}
      <div className="flex items-center gap-2 sm:hidden">
        <span className="text-[12px] text-muted-foreground">الشهر</span>
        <MonthPicker value={d.selectedMonth} onChange={setMonth} className="w-[200px]" />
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
        availableRefund={Math.max(0, walletMoves.expected)}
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
