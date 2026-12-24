import React from "react";
import { PaperClipIcon } from "@heroicons/react/24/outline";
import type { TurboShipmentConversationItem } from "./types";
import { formatListTime } from "./ticketDateUtils";
import { TurboListRow } from "./TurboListRow";

interface TurboShipmentConversationRowProps {
  conversation: TurboShipmentConversationItem;
  isSelected: boolean;
  onSelect: (conv: TurboShipmentConversationItem) => void;
}

export const TurboShipmentConversationRow: React.FC<TurboShipmentConversationRowProps> = ({
  conversation: c,
  isSelected,
  onSelect,
}) => {
  const unread = isSelected
    ? 0
    : Number(c.un_read_messages_count ?? c.unread_messages_count ?? (c.is_seen === false ? 1 : 0));
  const hasAmount =
    c.collected_amount !== null && c.collected_amount !== undefined && c.collected_amount !== "";
  const orderNumber = c.matchedOrderSummary?.orderNumber;

  return (
    <TurboListRow
      isSelected={isSelected}
      unread={unread}
      onSelect={() => onSelect(c)}
      time={formatListTime(c.last_message_at)}
      heading={
        <>
          <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
            #{c.code || c.id}
          </span>
          {c.status_label && (
            <span className="truncate rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground">
              {c.status_label}
            </span>
          )}
        </>
      }
    >
      <p
        className={`line-clamp-2 text-[13px] leading-relaxed text-foreground ${
          unread > 0 ? "font-semibold" : ""
        }`}
      >
        {c.attachment && <PaperClipIcon className="me-1 inline size-3.5 text-muted-foreground" />}
        {c.last_message_text || "محادثة شحنة"}
      </p>
      <p className="flex min-w-0 flex-wrap gap-x-2 text-[11px] text-muted-foreground tabular-nums">
        {orderNumber && <span>طلب #{orderNumber}</span>}
        {c.area_name && <span>{c.area_name}</span>}
        {hasAmount && <span>المبلغ المورد: {c.collected_amount}</span>}
      </p>
    </TurboListRow>
  );
};
