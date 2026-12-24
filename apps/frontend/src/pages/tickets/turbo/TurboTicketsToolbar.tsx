import React from "react";
import {
  MagnifyingGlassIcon,
  PlusIcon,
  ArrowPathIcon,
  BellIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { BellAlertIcon } from "@heroicons/react/24/solid";
import type {
  TurboAccountItem,
  TurboCockpitMode,
  TurboShipmentReadFilter,
} from "./types";
import type { TurboCategoryTab } from "./TurboTicketListPanel";

interface TurboTicketsToolbarProps {
  unreadCount: number;
  shipmentUnreadCount?: number;
  mode?: TurboCockpitMode;
  onChangeMode?: (mode: TurboCockpitMode) => void;
  shipmentReadFilter?: TurboShipmentReadFilter;
  onChangeShipmentReadFilter?: (filter: TurboShipmentReadFilter) => void;
  loading: boolean;
  onRefresh: () => void;
  onOpenNewTicket: () => void;
  accounts?: TurboAccountItem[];
  selectedAccount?: string;
  onChangeAccount?: (account: string) => void;
  categoryTabs: { key: TurboCategoryTab; label: string; count?: number }[];
  activeCategory: TurboCategoryTab;
  onSelectCategory: (cat: TurboCategoryTab) => void;
  statusTabs: { key: string; label: string }[];
  statusFilter: string;
  onChangeStatusFilter: (status: string) => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  desktopNotificationPermission?: NotificationPermission | "unsupported";
  onRequestNotificationPermission?: () => void;
}

const SHIPMENT_READ_TABS: { key: TurboShipmentReadFilter; label: string }[] = [
  { key: "all", label: "جميع الرسائل" },
  { key: "unread", label: "غير مقروءة" },
  { key: "read", label: "مقروءة" },
];

const ICON_BUTTON =
  "grid size-9 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-[0.97] disabled:opacity-50";
const SELECT =
  "h-9 min-w-0 rounded-lg border border-border bg-card px-2 text-xs text-foreground focus:border-primary focus:outline-hidden";

export const TurboTicketsToolbar: React.FC<TurboTicketsToolbarProps> = ({
  unreadCount,
  shipmentUnreadCount = 0,
  mode = "tickets",
  onChangeMode,
  shipmentReadFilter = "all",
  onChangeShipmentReadFilter,
  loading,
  onRefresh,
  onOpenNewTicket,
  accounts,
  selectedAccount = "all",
  onChangeAccount,
  categoryTabs,
  activeCategory,
  onSelectCategory,
  statusTabs,
  statusFilter,
  onChangeStatusFilter,
  searchQuery,
  onChangeSearchQuery,
  desktopNotificationPermission,
  onRequestNotificationPermission,
}) => {
  const isShipments = mode === "shipments";
  const notificationsOn = desktopNotificationPermission === "granted";
  const notificationLabel = notificationsOn
    ? "الإشعارات الصوتية مفعلة"
    : "تفعيل إشعارات سطح المكتب والصوت للتذاكر";

  const modeTabs: { key: TurboCockpitMode; label: string; count: number }[] = [
    { key: "tickets", label: "محادثات الشكاوى", count: unreadCount },
    { key: "shipments", label: "محادثات الشحنات", count: shipmentUnreadCount },
  ];

  const filterTabs = isShipments
    ? SHIPMENT_READ_TABS.map((tab) => ({
        ...tab,
        active: shipmentReadFilter === tab.key,
        onClick: () => onChangeShipmentReadFilter?.(tab.key),
      }))
    : statusTabs.map((tab) => ({
        ...tab,
        active: statusFilter === tab.key,
        onClick: () => onChangeStatusFilter(tab.key),
      }));

  return (
    <div className="shrink-0 border-b border-border/70 bg-card">
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5">
        <h2 className="truncate text-base font-bold text-foreground">تذاكر وشات تربو</h2>
        <div className="flex shrink-0 items-center gap-0.5">
          {onRequestNotificationPermission && (
            <button
              type="button"
              onClick={onRequestNotificationPermission}
              aria-label={notificationLabel}
              title={notificationLabel}
              className={ICON_BUTTON}
            >
              {notificationsOn ? (
                <BellAlertIcon className="size-4 text-primary" />
              ) : (
                <BellIcon className="size-4" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="تحديث التذاكر"
            title="تحديث التذاكر"
            className={ICON_BUTTON}
          >
            <ArrowPathIcon className={`size-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={onOpenNewTicket}
            className="ms-1 inline-flex h-9 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.97]"
          >
            <PlusIcon className="size-4" />
            <span>تذكرة جديدة</span>
          </button>
        </div>
      </div>

      {onChangeMode && (
        <div role="tablist" className="mt-1 flex gap-5 border-b border-border/70 px-3">
          {modeTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={mode === tab.key}
              onClick={() => onChangeMode(tab.key)}
              className={`-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 text-[13px] transition ${
                mode === tab.key
                  ? "border-primary font-semibold text-primary"
                  : "border-transparent font-medium text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count > 0 && (
                <span className="min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] font-semibold leading-5 text-primary-foreground tabular-nums">
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-2 px-3 pt-2.5">
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlassIcon className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder={isShipments ? "بحث بكود الشحنة" : "بحث بالرقم أو الكود"}
            aria-label={isShipments ? "بحث في محادثات الشحنات" : "بحث في التذاكر"}
            className="h-9 w-full rounded-lg border border-border bg-card ps-8 pe-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-hidden"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onChangeSearchQuery("")}
              aria-label="مسح البحث"
              className="absolute end-1 top-1 grid size-7 place-items-center rounded-md text-muted-foreground hover:text-foreground"
            >
              <XMarkIcon className="size-4" />
            </button>
          )}
        </div>
        {!isShipments && (
          <select
            aria-label="نوع التذكرة"
            value={activeCategory}
            onChange={(e) => onSelectCategory(e.target.value as TurboCategoryTab)}
            className={`${SELECT} w-32 shrink-0`}
          >
            {categoryTabs.map((tab) => (
              <option key={tab.key} value={tab.key}>
                {tab.key === "all" ? "كل الأنواع" : tab.label}
                {tab.count ? ` (${tab.count})` : ""}
              </option>
            ))}
          </select>
        )}
      </div>

      {accounts && accounts.length > 1 && (
        <div className="px-3 pt-2">
          <select
            aria-label="حساب الشحن"
            value={selectedAccount}
            onChange={(e) => onChangeAccount?.(e.target.value)}
            className={`${SELECT} w-full`}
          >
            <option value="all">كل الحسابات ({accounts.length})</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
                {acc.clientCode ? ` #${acc.clientCode}` : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="flex gap-0.5 overflow-x-auto px-2 py-2 scrollbar-none">
        {filterTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            aria-pressed={tab.active}
            onClick={tab.onClick}
            className={`h-8 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-xs transition ${
              tab.active
                ? "bg-primary/10 font-semibold text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
};
