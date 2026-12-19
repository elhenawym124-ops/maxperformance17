import React from "react";
import {
  MagnifyingGlassIcon,
  PlusIcon,
  ArrowPathIcon,
  TicketIcon,
  BellIcon,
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
  const totalUnreadBadge =
    mode === "shipments" ? shipmentUnreadCount || unreadCount : unreadCount;
  const chipClass = (isActive: boolean) =>
    `flex-1 min-w-max py-1 px-2.5 rounded-md transition text-center whitespace-nowrap text-xs ${
      isActive
        ? "bg-card text-foreground shadow-xs font-bold"
        : "text-muted-foreground hover:text-foreground"
    }`;

  return (
    <div className="p-3 border-b border-border space-y-2 shrink-0 bg-card z-10">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="size-8 rounded-lg border border-border bg-muted text-foreground flex items-center justify-center">
            <TicketIcon className="size-4 text-foreground" />
          </div>
          <h2 className="text-sm font-bold text-foreground flex items-center gap-1.5">
            <span>تذاكر وشات تربو</span>
            {totalUnreadBadge > 0 ? (
              <span className="font-mono tabular-nums px-1.5 py-0.2 text-[10px] font-bold rounded-full bg-destructive text-white">
                {totalUnreadBadge}
              </span>
            ) : (
              <span className="size-1.5 rounded-full bg-success" />
            )}
          </h2>
        </div>

        <div className="flex items-center gap-1">
          {onRequestNotificationPermission && (
            <button
              type="button"
              onClick={onRequestNotificationPermission}
              aria-label={
                desktopNotificationPermission === "granted"
                  ? "الإشعارات الصوتية مفعلة"
                  : "تفعيل إشعارات سطح المكتب والصوت للتذاكر"
              }
              title={
                desktopNotificationPermission === "granted"
                  ? "الإشعارات الصوتية مفعلة"
                  : "تفعيل إشعارات سطح المكتب والصوت للتذاكر"
              }
              className={`p-1.5 rounded-lg transition relative ${
                desktopNotificationPermission === "granted"
                  ? "text-success hover:bg-success/10"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              {desktopNotificationPermission === "granted" ? (
                <BellAlertIcon className="size-4" />
              ) : (
                <BellIcon className="size-4" />
              )}
              {unreadCount > 0 && (
                <span className="absolute top-0.5 right-0.5 size-2 rounded-full bg-destructive ring-2 ring-card" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="تحديث التذاكر"
            title="تحديث التذاكر"
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition active:scale-[0.98] disabled:opacity-50"
          >
            <ArrowPathIcon className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={onOpenNewTicket}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition active:scale-[0.98] shadow-xs"
          >
            <PlusIcon className="size-3.5 stroke-[2.5]" />
            <span>تذكرة جديدة</span>
          </button>
        </div>
      </div>

      {onChangeMode && (
        <div className="flex items-center gap-1 p-0.5 bg-muted rounded-lg text-xs font-medium border border-border">
          <button
            type="button"
            onClick={() => onChangeMode("shipments")}
            className={`${chipClass(mode === "shipments")} flex items-center justify-center gap-1.5`}
          >
            <span>محادثات الشحنات</span>
            {shipmentUnreadCount > 0 && (
              <span className="tabular-nums px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-destructive text-white">
                {shipmentUnreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onChangeMode("tickets")}
            className={`${chipClass(mode === "tickets")} flex items-center justify-center gap-1.5`}
          >
            <span>محادثات الشكاوى</span>
            {unreadCount > 0 && (
              <span className="tabular-nums px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-destructive text-white">
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      )}

      {accounts && accounts.length > 1 && (
        <div className="flex items-center gap-1 p-0.5 bg-muted rounded-lg text-[11px] font-medium overflow-x-auto scrollbar-none border border-border">
          <button
            type="button"
            onClick={() => onChangeAccount && onChangeAccount("all")}
            className={chipClass(selectedAccount === "all" || !selectedAccount)}
          >
            كل الحسابات ({accounts.length})
          </button>
          {accounts.map((acc) => {
            const isSelected = selectedAccount === acc.id || selectedAccount === String(acc.clientCode);
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => onChangeAccount && onChangeAccount(acc.id)}
                className={`${chipClass(isSelected)} flex items-center justify-center gap-1`}
              >
                <span>{acc.name}</span>
                {acc.clientCode && (
                  <span className="text-[10px] opacity-60 tabular-nums">#{acc.clientCode}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {mode === "tickets" ? (
        <>
          <div className="flex items-center gap-1 p-0.5 bg-muted rounded-lg text-[11px] font-medium overflow-x-auto scrollbar-none">
            {categoryTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => onSelectCategory(tab.key)}
                className={`${chipClass(activeCategory === tab.key)} flex items-center justify-center gap-1 shrink-0`}
              >
                <span>{tab.label}</span>
                {tab.key === "unread" && (tab.count ?? 0) > 0 && (
                  <span className="tabular-nums px-1 py-0.2 rounded-full text-[9px] font-bold bg-destructive text-white">
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="relative">
            <MagnifyingGlassIcon className="absolute end-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="بحث برقم التذكرة، الشحنة، أو الأوردر..."
              aria-label="بحث في التذاكر"
              className="w-full pe-8 ps-3 py-1.5 text-xs rounded-lg border border-border bg-muted text-foreground placeholder-muted focus:outline-hidden focus:border-border transition"
            />
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-muted rounded-lg text-[10.5px] font-medium overflow-x-auto scrollbar-none">
            {statusTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => onChangeStatusFilter(tab.key)}
                className={`flex-1 min-w-max py-0.5 px-1.5 rounded transition text-center whitespace-nowrap shrink-0 ${
                  statusFilter === tab.key
                    ? "bg-card text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="relative">
            <MagnifyingGlassIcon className="absolute end-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="بحث بكود الشحنة..."
              aria-label="بحث في محادثات الشحنات"
              className="w-full pe-8 ps-3 py-1.5 text-xs rounded-lg border border-border bg-muted text-foreground placeholder-muted focus:outline-hidden focus:border-border transition"
            />
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-muted rounded-lg text-[11px] font-medium overflow-x-auto scrollbar-none">
            {SHIPMENT_READ_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => onChangeShipmentReadFilter?.(tab.key)}
                className={chipClass(shipmentReadFilter === tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
