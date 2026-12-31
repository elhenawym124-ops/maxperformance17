import { useTranslation } from "react-i18next";
import React, { useState, useEffect, useMemo } from "react";
import {
  Settings,
  Tag,
  ChevronLeft,
  Calendar,
  Hash,
  LayoutGrid,
  Star,
  FileText,
  LayoutDashboard,
  Clock,
  Copy,
  Package,
  CircleDollarSign,
  AlertOctagon,
  XCircle,
  Volume2,
  ArrowLeftRight,
  ShieldAlert,
  Webhook,
  BellRing,
  Search,
  X,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import OrderStatusManager from "./OrderStatusManager";
import ScheduledOrderSettings from "./ScheduledOrderSettings";
import OrderNumberingSettings from "./OrderNumberingSettings";
import DuplicateOrderSettings from "./DuplicateOrderSettings";
import OrderInvoiceSettings from "./OrderInvoiceSettings";
import RatingSettingsManager from "./RatingSettingsManager";
import OrderColumnsSettings from "./OrderColumnsSettings";
import IncompleteOrdersSettings from "./IncompleteOrdersSettings";
import OrderWorkflow from "../admin/OrderWorkflow";
import OrderConfirmationSettings from "./OrderConfirmationSettings";
import OrderPreparationSettings from "./OrderPreparationSettings";
import MinimumOrderSettings from "./MinimumOrderSettings";
import LateCancellationSettings from "./LateCancellationSettings";
import CancellationSettingsPage from "../cancellations/CancellationSettingsPage";
import EasyWarehouseSettings from "./EasyWarehouseSettings";
import OrderSoundSettings from "./OrderSoundSettings";
import ExchangeReturnSettings from "./ExchangeReturnSettings";
import DiscountApprovalSettings from "./DiscountApprovalSettings";
import OrderWebhookSettings from "./OrderWebhookSettings";
import StatusAlertsSettings from "./StatusAlertsSettings";

type TabId =
  | "status"
  | "status_alerts"
  | "ratings"
  | "scheduled"
  | "minimum"
  | "numbering"
  | "duplicates"
  | "invoices"
  | "workflow"
  | "columns"
  | "incomplete"
  | "confirmation"
  | "preparation"
  | "late_cancellation"
  | "cancellation_reasons"
  | "easy_warehouse"
  | "sound"
  | "exchange_return"
  | "discount_approval"
  | "webhooks";

type TabGroupId = "workflow" | "operations" | "protection" | "alerts";

const ORDER_SETTINGS_TAB_IDS: TabId[] = [
  "status",
  "status_alerts",
  "ratings",
  "scheduled",
  "minimum",
  "numbering",
  "duplicates",
  "invoices",
  "workflow",
  "columns",
  "incomplete",
  "confirmation",
  "preparation",
  "late_cancellation",
  "cancellation_reasons",
  "easy_warehouse",
  "sound",
  "exchange_return",
  "discount_approval",
  "webhooks",
];

const isOrderSettingsTabId = (value: string): value is TabId =>
  ORDER_SETTINGS_TAB_IDS.includes(value as TabId);

const normalizeOrderSettingsTab = (value: string | null): TabId => {
  if (value && isOrderSettingsTabId(value)) {
    return value;
  }

  return "status";
};

interface Tab {
  id: TabId;
  group: TabGroupId;
  label: string;
  icon: React.ElementType;
  description: string;
}

const OrderSettings: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isEn = i18n?.language?.startsWith("en") ?? false;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tabSearch, setTabSearch] = useState("");
  const [activeTab, setActiveTab] = useState<TabId>(
    () => normalizeOrderSettingsTab(searchParams.get("tab")),
  );

  useEffect(() => {
    const rawTab = searchParams.get("tab");

    if (rawTab === "customer-block" || rawTab === "customer-blocks") {
      navigate("/settings/customer-blocks", { replace: true });
      return;
    }

    const tab = normalizeOrderSettingsTab(rawTab);

    if (tab !== activeTab) {
      setActiveTab(tab);
    }

    if (rawTab && rawTab !== tab) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set("tab", tab);
      setSearchParams(nextParams, { replace: true });
    }
  }, [activeTab, navigate, searchParams, setSearchParams]);

  const handleTabChange = (tabId: TabId) => {
    setActiveTab(tabId);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", tabId);
    setSearchParams(nextParams);
  };

  const groupLabels: Record<TabGroupId, string> = useMemo(
    () => ({
      workflow: isEn ? "Statuses & Workflow" : "الحالات وسير العمل",
      operations: isEn ? "Orders, Columns & Invoices" : "الطلبات والفواتير والعرض",
      protection: isEn ? "Limits, Protection & Returns" : "الحدود والحماية والإلغاء",
      alerts: isEn ? "Alerts, Sounds & Integrations" : "التنبيهات والتكاملات",
    }),
    [isEn],
  );

  const tabs: Tab[] = useMemo(
    () => [
      {
        id: "status",
        group: "workflow",
        label: t("orderSettings.k_1"),
        icon: Tag,
        description: t("orderSettings.k_2"),
      },
      {
        id: "workflow",
        group: "workflow",
        label: t("orderSettings.k_19"),
        icon: LayoutDashboard,
        description: t("orderSettings.k_20"),
      },
      {
        id: "confirmation",
        group: "workflow",
        label: t("orderSettings.k_21"),
        icon: LayoutDashboard,
        description: t("orderSettings.k_22"),
      },
      {
        id: "preparation",
        group: "workflow",
        label: t("orderSettings.k_23"),
        icon: Package,
        description: t("orderSettings.k_24"),
      },
      {
        id: "scheduled",
        group: "workflow",
        label: t("orderSettings.k_5"),
        icon: Calendar,
        description: t("orderSettings.k_6"),
      },
      {
        id: "columns",
        group: "operations",
        label: t("orderSettings.k_7"),
        icon: LayoutGrid,
        description: t("orderSettings.k_8"),
      },
      {
        id: "numbering",
        group: "operations",
        label: t("orderSettings.k_11"),
        icon: Hash,
        description: t("orderSettings.k_12"),
      },
      {
        id: "invoices",
        group: "operations",
        label: t("orderSettings.k_15"),
        icon: FileText,
        description: t("orderSettings.k_16"),
      },
      {
        id: "incomplete",
        group: "operations",
        label: t("orderSettings.k_9"),
        icon: Clock,
        description: t("orderSettings.k_10"),
      },
      {
        id: "ratings",
        group: "operations",
        label: t("orderSettings.k_17"),
        icon: Star,
        description: t("orderSettings.k_18"),
      },
      {
        id: "minimum",
        group: "protection",
        label: t("orderSettings.k_3"),
        icon: CircleDollarSign,
        description: t("orderSettings.k_4"),
      },
      {
        id: "duplicates",
        group: "protection",
        label: t("orderSettings.k_13"),
        icon: Copy,
        description: t("orderSettings.k_14"),
      },
      {
        id: "discount_approval",
        group: "protection",
        label: isEn ? "Discount Approval & Limits" : "اعتماد وحظر الخصومات",
        icon: ShieldAlert,
        description: isEn ? "Approval rules and automatic cap enforcement" : "الموافقة على الخصومات وحظر التلقائي",
      },
      {
        id: "exchange_return",
        group: "protection",
        label: isEn ? "Exchange & Return Rules" : "الاستبدال والاسترجاع",
        icon: ArrowLeftRight,
        description: isEn ? "Require previous completed order" : "اشتراط وجود طلب سابق للعميل",
      },
      {
        id: "late_cancellation",
        group: "protection",
        label: t("orderSettings.k_25"),
        icon: AlertOctagon,
        description: t("orderSettings.k_26"),
      },
      {
        id: "cancellation_reasons",
        group: "protection",
        label: t("orderSettings.k_163"),
        icon: XCircle,
        description: t("orderSettings.k_164"),
      },
      {
        id: "status_alerts",
        group: "alerts",
        label: isEn ? "Order Status Alerts" : "تنبيهات حالات الطلبات",
        icon: BellRing,
        description: isEn ? "Instant alerts on status changes" : "تنبيه فوري عند انتقال الطلب لحالة معينة",
      },
      {
        id: "sound",
        group: "alerts",
        label: isEn ? "Order Sound Alerts" : "صوت الطلبات",
        icon: Volume2,
        description: isEn ? "Audible alert when a new order arrives" : "إنذار عالي عند وصول طلب جديد",
      },
      {
        id: "easy_warehouse",
        group: "alerts",
        label: isEn ? "Easy Warehouse Mode" : "وضع المستودع السهل",
        icon: Package,
        description: isEn ? "Automatic product import" : "استيراد المنتجات تلقائيا",
      },
      {
        id: "webhooks",
        group: "alerts",
        label: isEn ? "Order Webhooks" : "الويب هوك (Webhooks)",
        icon: Webhook,
        description: isEn ? "Push signed order payloads in real time" : "إرسال بيانات الطلبات فور وصولها مع سيكريت مشفر",
      },
    ],
    [t, isEn],
  );

  const filteredTabs = useMemo(() => {
    const q = tabSearch.trim().toLowerCase();
    if (!q) return tabs;
    return tabs.filter(
      (tab) =>
        tab.label.toLowerCase().includes(q) ||
        tab.description.toLowerCase().includes(q) ||
        tab.id.toLowerCase().includes(q),
    );
  }, [tabs, tabSearch]);

  const groupedTabs = useMemo(() => {
    const order: TabGroupId[] = ["workflow", "operations", "protection", "alerts"];
    return order
      .map((groupId) => ({
        groupId,
        label: groupLabels[groupId],
        items: filteredTabs.filter((tab) => tab.group === groupId),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredTabs, groupLabels]);

  return (
    <div
      className="order-settings-root flex flex-col h-full min-h-0 overflow-hidden bg-background text-foreground"
      dir={isEn ? "ltr" : "rtl"}
    >
      {/* Header Chassis */}
      <div className="shrink-0 border-b border-border/70 bg-card">
        <div className="w-full px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label={isEn ? "Go back" : "رجوع"}
              className="flex h-8.5 w-8.5 items-center justify-center rounded-lg border border-border/70 bg-background text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground active:scale-[0.98]"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
                <Settings className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-foreground truncate">
                  {t("orderSettings.title")}
                </h1>
                <p className="text-xs text-muted-foreground truncate">
                  {t("orderSettings.k_139")}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden w-full px-3 sm:px-6 py-4 sm:py-5">
        <div className="flex flex-col gap-4 lg:flex-row h-full min-h-0">
          {/* Sidebar Tabs with Search + Logical Grouping */}
          <div className="lg:w-64 shrink-0 flex flex-col max-h-full">
            <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs flex flex-col max-h-full">
              {/* Quick Tab Filter */}
              <div className="p-2 border-b border-border/60 shrink-0">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={tabSearch}
                    onChange={(e) => setTabSearch(e.target.value)}
                    placeholder={isEn ? "Filter order settings…" : "بحث في إعدادات الطلبات…"}
                    aria-label={isEn ? "Filter order settings" : "بحث في إعدادات الطلبات"}
                    className="w-full h-8 ps-8 pe-7 text-xs rounded-lg border border-border/70 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                  {tabSearch && (
                    <button
                      type="button"
                      onClick={() => setTabSearch("")}
                      aria-label={isEn ? "Clear filter" : "مسح البحث"}
                      className="absolute end-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Mobile: Horizontal Scrollable Pills */}
              <nav
                aria-label={t("orderSettings.k_140")}
                className="flex lg:hidden gap-1 overflow-x-auto p-1.5 no-scrollbar"
              >
                {filteredTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    data-tab-id={tab.id}
                    onClick={() => handleTabChange(tab.id)}
                    className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-start transition-all whitespace-nowrap active:scale-[0.98] ${
                      activeTab === tab.id
                        ? "border border-primary/25 bg-primary/10 font-semibold text-primary shadow-2xs"
                        : "border border-transparent text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                    }`}
                  >
                    <tab.icon
                      className={`h-4 w-4 shrink-0 ${
                        activeTab === tab.id ? "text-primary" : "text-muted-foreground"
                      }`}
                    />
                    <span className="text-xs">{tab.label}</span>
                  </button>
                ))}
              </nav>

              {/* Desktop: Grouped Vertical Navigation */}
              <nav
                aria-label={t("orderSettings.k_140")}
                className="hidden lg:flex lg:flex-col lg:overflow-y-auto lg:min-h-0 p-2 space-y-3 scrollbar-thin"
              >
                {groupedTabs.length === 0 ? (
                  <div className="py-8 px-2 text-center text-xs text-muted-foreground space-y-1.5">
                    <p>{isEn ? "No matching settings" : "لا توجد إعدادات مطابقة"}</p>
                    <button
                      type="button"
                      onClick={() => setTabSearch("")}
                      className="text-primary font-semibold hover:underline"
                    >
                      {isEn ? "Reset filter" : "مسح البحث"}
                    </button>
                  </div>
                ) : (
                  groupedTabs.map((group) => (
                    <div key={group.groupId} className="space-y-1">
                      <h2 className="px-2.5 text-[11px] font-semibold text-muted-foreground">
                        {group.label}
                      </h2>
                      <div className="space-y-0.5">
                        {group.items.map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            data-tab-id={tab.id}
                            onClick={() => handleTabChange(tab.id)}
                            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start transition-all active:scale-[0.98] cursor-pointer ${
                              activeTab === tab.id
                                ? "border border-primary/25 bg-primary/10 font-semibold text-primary shadow-2xs"
                                : "border border-transparent text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                            }`}
                          >
                            <tab.icon
                              className={`h-4 w-4 shrink-0 ${
                                activeTab === tab.id ? "text-primary" : "text-muted-foreground"
                              }`}
                            />
                            <div className="flex-1 min-w-0 text-start">
                              <div className="text-xs truncate">{tab.label}</div>
                              <div className="text-[10px] text-muted-foreground truncate">
                                {tab.description}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </nav>
            </div>
          </div>

          {/* Content Area */}
          <div className="flex-1 min-w-0 min-h-0 h-full overflow-y-auto px-0.5 sm:px-1 pb-12">
            {activeTab === "status" && <OrderStatusManager />}
            {activeTab === "status_alerts" && <StatusAlertsSettings isEmbedded={true} />}
            {activeTab === "minimum" && <MinimumOrderSettings />}
            {activeTab === "scheduled" && <ScheduledOrderSettings />}
            {activeTab === "columns" && <OrderColumnsSettings />}
            {activeTab === "incomplete" && <IncompleteOrdersSettings />}
            {activeTab === "numbering" && <OrderNumberingSettings />}
            {activeTab === "duplicates" && <DuplicateOrderSettings />}
            {activeTab === "invoices" && <OrderInvoiceSettings isEmbedded={true} />}
            {activeTab === "ratings" && <RatingSettingsManager />}
            {activeTab === "workflow" && <OrderWorkflow isEmbedded={true} />}
            {activeTab === "confirmation" && <OrderConfirmationSettings />}
            {activeTab === "preparation" && <OrderPreparationSettings />}
            {activeTab === "late_cancellation" && <LateCancellationSettings />}
            {activeTab === "cancellation_reasons" && <CancellationSettingsPage isEmbedded={true} />}
            {activeTab === "easy_warehouse" && <EasyWarehouseSettings />}
            {activeTab === "sound" && <OrderSoundSettings />}
            {activeTab === "exchange_return" && <ExchangeReturnSettings />}
            {activeTab === "discount_approval" && <DiscountApprovalSettings />}
            {activeTab === "webhooks" && <OrderWebhookSettings />}
          </div>
        </div>
      </div>
    </div>
  );
};

export default OrderSettings;
