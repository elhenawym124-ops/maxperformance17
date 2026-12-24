import React from "react";
import { ChatBubbleLeftEllipsisIcon } from "@heroicons/react/24/outline";
import type { TurboTicketItem } from "./types";
import { formatListTime } from "./ticketDateUtils";
import { getStatusBadge } from "./getStatusBadge";
import { getShipmentCode, getUnreadCount } from "./ticketFilters";
import { TurboListRow } from "./TurboListRow";

interface TurboTicketRowProps {
  ticket: TurboTicketItem;
  isSelected: boolean;
  onSelect: (ticket: TurboTicketItem) => void;
  showStore?: boolean;
}

export const TurboTicketRow: React.FC<TurboTicketRowProps> = ({
  ticket: t,
  isSelected,
  onSelect,
  showStore = false,
}) => {
  const badge = getStatusBadge(t.status);
  const unread = isSelected ? 0 : getUnreadCount(t);
  const title = t.subject || t.description || t.content || `تذكرة #${t.id}`;
  const lastMessage = t.last_message?.content || t.last_message?.message;
  const order = t.matchedOrderSummary || t.matchedOrder;
  const customerName = t.matchedOrderSummary?.customerName;
  const shipmentCode = getShipmentCode(t);

  return (
    <TurboListRow
      isSelected={isSelected}
      unread={unread}
      onSelect={() => onSelect(t)}
      time={formatListTime(t.last_message?.created_at || t.created_at)}
      heading={
        <>
          <span className="font-mono text-xs font-semibold text-foreground tabular-nums">#{t.id}</span>
          <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${badge.className}`}>
            {badge.label}
          </span>
          {showStore && t.storeName && (
            <span className="truncate text-[11px] text-muted-foreground">{t.storeName}</span>
          )}
        </>
      }
    >
      <p
        className={`line-clamp-2 text-[13px] leading-relaxed text-foreground ${
          unread > 0 ? "font-semibold" : ""
        }`}
      >
        {title}
      </p>
      {lastMessage && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" title="آخر رسالة">
          <ChatBubbleLeftEllipsisIcon className="size-3.5 shrink-0" />
          <span className="truncate">{lastMessage}</span>
        </p>
      )}
      {(order || shipmentCode) && (
        <p className="flex min-w-0 items-center gap-2 text-[11px] text-muted-foreground">
          {customerName && <span className="truncate">{customerName}</span>}
          {order && <span className="shrink-0 tabular-nums">طلب #{order.orderNumber}</span>}
          {!order && shipmentCode && (
            <span className="shrink-0 tabular-nums">شحنة {shipmentCode}</span>
          )}
        </p>
      )}
    </TurboListRow>
  );
};
