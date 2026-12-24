import React from "react";
import {
  ArrowPathIcon,
  ArrowRightIcon,
  ClipboardDocumentCheckIcon,
  ClipboardDocumentIcon,
  ClockIcon,
  ShoppingBagIcon,
} from "@heroicons/react/24/outline";
import type { TurboTicketItem } from "../types";
import { getShipmentCode, isClosed } from "../ticketFilters";
import { getStatusBadge } from "./chatPanelUtils";
import { TurboTicketRating } from "./TurboTicketRating";

export interface TurboTicketChatHeaderProps {
  ticket: TurboTicketItem;
  loading: boolean;
  copiedCode: boolean;
  showOrderSidebar: boolean;
  ratingScore: number | null;
  submittingRating: boolean;
  activeOrder: any;
  onBackToList?: () => void;
  onCopyCode: (code: string) => void;
  onToggleOrderSidebar: () => void;
  onRate: (score: number) => void;
  onOpenLogs: () => void;
  onRefreshTicket: () => void;
}

const TOOL =
  "inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-[0.97] disabled:opacity-50";

export const TurboTicketChatHeader: React.FC<TurboTicketChatHeaderProps> = ({
  ticket,
  loading,
  copiedCode,
  showOrderSidebar,
  ratingScore,
  submittingRating,
  activeOrder,
  onBackToList,
  onCopyCode,
  onToggleOrderSidebar,
  onRate,
  onOpenLogs,
  onRefreshTicket,
}) => {
  const status = ticket.status !== undefined ? getStatusBadge(ticket.status) : null;
  const shipmentCode = getShipmentCode(ticket);
  const customerName = activeOrder?.customer?.name || ticket.matchedOrderSummary?.customerName;
  const orderNumber = activeOrder?.orderNumber || ticket.matchedOrderSummary?.orderNumber;
  const subtitle = [ticket.category?.name || ticket.subject || "استفسار شحن", customerName]
    .filter(Boolean)
    .join(" · ");

  return (
    <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-card px-2 py-2 sm:px-4">
      <div className="flex min-w-0 items-center gap-1">
        {onBackToList && (
          <button
            type="button"
            onClick={onBackToList}
            className={`${TOOL} shrink-0 md:hidden`}
            aria-label="الرجوع لقائمة التذاكر"
            title="الرجوع لقائمة التذاكر"
          >
            <ArrowRightIcon className="size-5" />
          </button>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-sm font-bold text-foreground tabular-nums">تذكرة #{ticket.id}</h2>
            {status && (
              <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${status.className}`}>
                {status.label}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <p className="truncate">{subtitle}</p>
            {shipmentCode && (
              <button
                type="button"
                onClick={() => onCopyCode(shipmentCode)}
                className="hidden shrink-0 items-center gap-1 tabular-nums transition hover:text-foreground sm:inline-flex"
                title="نسخ كود الشحنة"
              >
                <span>شحنة {shipmentCode}</span>
                {copiedCode ? (
                  <ClipboardDocumentCheckIcon className="size-3.5 text-success" />
                ) : (
                  <ClipboardDocumentIcon className="size-3.5" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {!isClosed(ticket) && (
          <div className="hidden items-center gap-1 text-xs text-muted-foreground xl:flex">
            <span>تقييم</span>
            <TurboTicketRating score={ratingScore} submitting={submittingRating} onRate={onRate} />
          </div>
        )}
        <button
          type="button"
          onClick={onToggleOrderSidebar}
          aria-pressed={showOrderSidebar}
          aria-label="تفاصيل الأوردر المرتبط"
          title="تفاصيل الأوردر المرتبط"
          className={`${TOOL} ${showOrderSidebar ? "bg-primary/10 text-primary hover:text-primary" : ""}`}
        >
          <ShoppingBagIcon className="size-4" />
          <span className="hidden tabular-nums sm:inline">{orderNumber ? `طلب #${orderNumber}` : "الأوردر"}</span>
        </button>
        <button type="button" onClick={onOpenLogs} aria-label="سجل التذكرة" title="سجل التذكرة" className={TOOL}>
          <ClockIcon className="size-4" />
          <span className="hidden sm:inline">السجل</span>
        </button>
        <button
          type="button"
          onClick={onRefreshTicket}
          disabled={loading}
          aria-label="تحديث المحادثة"
          title="تحديث المحادثة"
          className={TOOL}
        >
          <ArrowPathIcon className={`size-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>
    </header>
  );
};
