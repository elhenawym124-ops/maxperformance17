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

const EMPTY_COPY: Record<string, { title: string; hint: string }> = {
  unread: { title: "لا توجد رسائل غير مقروءة حالياً", hint: "جميع التذاكر والمحادثات مقروءة ومحدثة." },
  shipments: { title: "لا توجد تذاكر في شكاوى الشحنات", hint: "يمكنك فتح تذكرة جديدة لأي استفسار أو شكوى شحن." },
  finance: { title: "لا توجد تذاكر في المعاملات المالية", hint: "يمكنك فتح تذكرة جديدة لأي استفسار أو شكوى شحن." },
  support: { title: "لا توجد استفسارات عامة حالياً", hint: "يمكنك فتح تذكرة جديدة لأي استفسار أو شكوى شحن." },
};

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

  const emptyCopy =
    EMPTY_COPY[activeCategory] ||
    (statusFilter === "open"
      ? {
          title: "لا توجد تذاكر مفتوحة حالياً",
          hint: "تقوم خدمة عملاء الشحن بمعالجة وإغلاق التذاكر فور الرد عليها. يمكنك مراجعة تبويب «كافة الحالات» لرؤية كافة التذاكر والردود.",
        }
      : { title: "لا توجد تذاكر مطابقة", hint: "يمكنك فتح تذكرة جديدة لأي استفسار أو شكوى شحن." });

  return (
    <aside className="w-full h-full min-h-0 flex flex-col overflow-hidden bg-card border-l border-border shrink-0">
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
        className="flex-1 overflow-y-auto overscroll-contain divide-y divide-border min-h-0 touch-pan-y"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        {mode === "shipments" ? (
          loading && shipmentConversations.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground space-y-2">
              <div className="h-5 w-5 border-2 border-border border-t-transparent animate-spin rounded-full mx-auto" />
              <p>جاري تحميل محادثات الشحنات من تربو...</p>
            </div>
          ) : shipmentConversations.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground space-y-2">
              <ChatBubbleLeftEllipsisIcon className="h-8 w-8 mx-auto text-muted-foreground" />
              <p className="font-semibold text-foreground">لا توجد محادثات شحنات مطابقة</p>
              <p className="text-[11px] text-muted-foreground max-w-xs mx-auto leading-relaxed">
                {shipmentReadFilter === "unread"
                  ? "لا توجد محادثات شحنات غير مقروءة حالياً. جرّب عرض جميع الرسائل."
                  : "ستظهر هنا محادثات وتنبيهات الشحنات القادمة من مندوبي وفروع تربو."}
              </p>
              {shipmentReadFilter !== "all" && onChangeShipmentReadFilter && (
                <button
                  type="button"
                  onClick={() => onChangeShipmentReadFilter("all")}
                  className="mt-2 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-muted text-foreground transition cursor-pointer"
                >
                  <span>عرض جميع الرسائل</span>
                </button>
              )}
            </div>
          ) : (
            shipmentConversations.map((conv) => (
              <TurboShipmentConversationRow
                key={String(conv.code || conv.id)}
                conversation={conv}
                isSelected={selectedShipmentCode === conv.code}
                onSelect={(item) => onSelectShipmentConversation?.(item)}
              />
            ))
          )
        ) : loading && tickets.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground space-y-2">
            <div className="h-5 w-5 border-2 border-border border-t-transparent animate-spin rounded-full mx-auto" />
            <p>جاري تحميل التذاكر من تربو...</p>
          </div>
        ) : processedTickets.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground space-y-2">
            <ChatBubbleLeftEllipsisIcon className="h-8 w-8 mx-auto text-muted-foreground" />
            <p className="font-semibold text-foreground">{emptyCopy.title}</p>
            <p className="text-[11px] text-muted-foreground max-w-xs mx-auto leading-relaxed">
              {emptyCopy.hint}
            </p>
            {statusFilter === "open" && (
              <button
                type="button"
                onClick={() => onChangeStatusFilter("all")}
                className="mt-2 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-muted text-foreground transition cursor-pointer"
              >
                <span>عرض كافة الحالات</span>
              </button>
            )}
          </div>
        ) : (
          processedTickets.map((t) => (
            <TurboTicketRow
              key={t.id}
              ticket={t}
              isSelected={selectedTicketId === t.id}
              onSelect={onSelectTicket}
            />
          ))
        )}
      </div>

      {total > perPage && (
        <div className="p-2 border-t border-border flex items-center justify-between text-xs text-muted-foreground bg-muted shrink-0">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => onPageChange(page - 1)}
            className="px-2 py-1 rounded border border-border hover:bg-card disabled:opacity-40 transition"
          >
            السابق
          </button>
          <span className="tabular-nums text-[11px]">
            {page} / {totalPages} ({total} {mode === "shipments" ? "محادثة" : "تذكرة"})
          </span>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => onPageChange(page + 1)}
            className="px-2 py-1 rounded border border-border hover:bg-card disabled:opacity-40 transition"
          >
            التالي
          </button>
        </div>
      )}
    </aside>
  );
};
