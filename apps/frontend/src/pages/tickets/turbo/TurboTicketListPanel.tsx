import React from "react";
import { ChatBubbleLeftEllipsisIcon } from "@heroicons/react/24/outline";
import type {
  TurboTicketItem,
  TurboAccountItem,
  TurboCockpitMode,
  TurboShipmentConversationItem,
  TurboShipmentReadFilter,
} from "./types";
import { filterAndSortTickets } from "./ticketFilters";
import { TurboTicketsToolbar } from "./TurboTicketsToolbar";
import { TurboTicketRow } from "./TurboTicketRow";
import { TurboShipmentConversationRow } from "./TurboShipmentConversationRow";

export type TurboCategoryTab = "all" | "shipments" | "finance" | "support" | "unread";

interface TurboTicketListPanelProps {
  tickets: TurboTicketItem[];
  selectedTicketId: number | null;
  onSelectTicket: (ticket: TurboTicketItem) => void;
  onOpenNewTicket: () => void;
  unreadCount: number;
  shipmentUnreadCount?: number;
  mode?: TurboCockpitMode;
  onChangeMode?: (mode: TurboCockpitMode) => void;
  shipmentConversations?: TurboShipmentConversationItem[];
  selectedShipmentCode?: string | null;
  onSelectShipmentConversation?: (conv: TurboShipmentConversationItem) => void;
  shipmentReadFilter?: TurboShipmentReadFilter;
  onChangeShipmentReadFilter?: (filter: TurboShipmentReadFilter) => void;
  loading: boolean;
  error?: boolean;
  onClearFilters?: () => void;
  onRefresh: () => void;
  page: number;
  total: number;
  perPage: number;
  onPageChange: (page: number) => void;
  statusFilter: string;
  onChangeStatusFilter: (status: string) => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  categoryFilter?: TurboCategoryTab;
  onChangeCategoryFilter?: (cat: TurboCategoryTab) => void;
  accounts?: TurboAccountItem[];
  selectedAccount?: string;
  onChangeAccount?: (account: string) => void;
  desktopNotificationPermission?: NotificationPermission | "unsupported";
  onRequestNotificationPermission?: () => void;
}

const STATUS_TABS = [
  { key: "all", label: "كافة الحالات" },
  { key: "open", label: "الجديدة" },
  { key: "on_hold", label: "المعلقة" },
  { key: "in_progress", label: "قيد المعالجة" },
  { key: "closed", label: "مغلقة" },
];

export const TurboTicketListPanel: React.FC<TurboTicketListPanelProps> = ({
  tickets,
  selectedTicketId,
  onSelectTicket,
  onOpenNewTicket,
  unreadCount,
  shipmentUnreadCount = 0,
  mode = "tickets",
  onChangeMode,
  shipmentConversations = [],
  selectedShipmentCode = null,
  onSelectShipmentConversation,
  shipmentReadFilter = "all",
  onChangeShipmentReadFilter,
  loading,
  error = false,
  onClearFilters,
  onRefresh,
  page,
  total,
  perPage,
  onPageChange,
  statusFilter,
  onChangeStatusFilter,
  searchQuery,
  onChangeSearchQuery,
  categoryFilter,
  onChangeCategoryFilter,
  accounts,
  selectedAccount = "all",
  onChangeAccount,
  desktopNotificationPermission,
  onRequestNotificationPermission,
}) => {
  const [internalCat, setInternalCat] = React.useState<TurboCategoryTab>("all");
  const activeCategory = categoryFilter ?? internalCat;

  const setCategory = (cat: TurboCategoryTab) => {
    if (onChangeCategoryFilter) {
      onChangeCategoryFilter(cat);
    } else {
      setInternalCat(cat);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / perPage));

  const categoryTabs: { key: TurboCategoryTab; label: string; count?: number }[] = [
    { key: "all", label: "الكل" },
    { key: "shipments", label: "شكاوى الشحنات" },
    { key: "finance", label: "المعاملات المالية" },
    { key: "support", label: "استفسارات عامة" },
    { key: "unread", label: "غير مقروءة", count: unreadCount },
  ];

  const processedTickets = React.useMemo(
    () => filterAndSortTickets(tickets, activeCategory),
    [tickets, activeCategory]
  );

  const isShipments = mode === "shipments";
  const hasFilters = isShipments
    ? shipmentReadFilter !== "all" || Boolean(searchQuery)
    : statusFilter !== "all" || activeCategory !== "all" || Boolean(searchQuery);
  const rowCount = isShipments ? shipmentConversations.length : processedTickets.length;
  const emptyTitle = isShipments
    ? "لا توجد محادثات شحنات مطابقة"
    : activeCategory === "unread"
    ? "لا توجد رسائل غير مقروءة في هذه الصفحة"
    : "لا توجد تذاكر مطابقة";

  return (
    <aside className="w-full h-full min-h-0 flex flex-col overflow-hidden bg-card border-e border-border/70 shrink-0">
      <TurboTicketsToolbar
        unreadCount={unreadCount}
        shipmentUnreadCount={shipmentUnreadCount}
        mode={mode}
        onChangeMode={onChangeMode}
        shipmentReadFilter={shipmentReadFilter}
        onChangeShipmentReadFilter={onChangeShipmentReadFilter}
        loading={loading}
        onRefresh={onRefresh}
        onOpenNewTicket={onOpenNewTicket}
        accounts={accounts}
        selectedAccount={selectedAccount}
        onChangeAccount={onChangeAccount}
        categoryTabs={categoryTabs}
        activeCategory={activeCategory}
        onSelectCategory={setCategory}
        statusTabs={STATUS_TABS}
        statusFilter={statusFilter}
        onChangeStatusFilter={onChangeStatusFilter}
        searchQuery={searchQuery}
        onChangeSearchQuery={onChangeSearchQuery}
        desktopNotificationPermission={desktopNotificationPermission}
        onRequestNotificationPermission={onRequestNotificationPermission}
      />

      <div
        aria-busy={loading}
        className={`min-h-0 flex-1 touch-pan-y divide-y divide-border/70 overflow-y-auto overscroll-contain transition-opacity ${
          loading && rowCount > 0 ? "opacity-60" : ""
        }`}
      >
        {rowCount === 0 && loading ? (
          Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="animate-pulse space-y-2.5 px-3 py-4">
              <div className="h-3 w-1/3 rounded bg-muted" />
              <div className="h-3 w-full rounded bg-muted" />
              <div className="h-3 w-2/3 rounded bg-muted" />
            </div>
          ))
        ) : rowCount === 0 ? (
          <div className="space-y-3 px-6 py-12 text-center">
            <ChatBubbleLeftEllipsisIcon className="mx-auto size-8 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">
              {error ? "تعذر تحميل المحادثات من تربو" : emptyTitle}
            </p>
            {(error || (hasFilters && onClearFilters)) && (
              <button
                type="button"
                onClick={error ? onRefresh : onClearFilters}
                className="h-9 rounded-lg border border-border px-4 text-xs font-semibold text-foreground transition hover:bg-muted active:scale-[0.97]"
              >
                {error ? "إعادة المحاولة" : "مسح الفلاتر"}
              </button>
            )}
          </div>
        ) : isShipments ? (
          shipmentConversations.map((conv) => (
            <TurboShipmentConversationRow
              key={String(conv.code || conv.id)}
              conversation={conv}
              isSelected={selectedShipmentCode === conv.code}
              onSelect={(item) => onSelectShipmentConversation?.(item)}
            />
          ))
        ) : (
          processedTickets.map((t) => (
            <TurboTicketRow
              key={t.id}
              ticket={t}
              isSelected={selectedTicketId === t.id}
              onSelect={onSelectTicket}
              showStore={(accounts?.length ?? 0) > 1}
            />
          ))
        )}
      </div>

      {total > perPage && (
        <div className="flex shrink-0 items-center justify-between border-t border-border/70 px-3 py-2 text-xs text-muted-foreground">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => onPageChange(page - 1)}
            className="h-8 rounded-lg px-3 font-medium text-foreground transition hover:bg-muted active:scale-[0.97] disabled:opacity-40"
          >
            السابق
          </button>
          <span className="tabular-nums">
            {page} / {totalPages}
            {activeCategory !== "unread" && ` (${total} ${isShipments ? "محادثة" : "تذكرة"})`}
          </span>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => onPageChange(page + 1)}
            className="h-8 rounded-lg px-3 font-medium text-foreground transition hover:bg-muted active:scale-[0.97] disabled:opacity-40"
          >
            التالي
          </button>
        </div>
      )}
    </aside>
  );
};
