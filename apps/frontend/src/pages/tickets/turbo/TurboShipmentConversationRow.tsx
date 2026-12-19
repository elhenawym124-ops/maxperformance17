import React from "react";
import { ClockIcon, PaperClipIcon, MapPinIcon } from "@heroicons/react/24/outline";
import type { TurboShipmentConversationItem } from "./types";
import { formatSafeDate } from "./ticketDateUtils";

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
  const unreadCount = Number(
    c.un_read_messages_count ?? c.unread_messages_count ?? (c.is_seen === false ? 1 : 0) ?? 0
  );
  const timeStr = c.last_message_at ? formatSafeDate(c.last_message_at) : "";
  const linkedOrderNumber = c.matchedOrderSummary?.orderNumber;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(c)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(c);
        }
      }}
      className={`p-3 text-right cursor-pointer transition relative group focus:outline-hidden ${
        isSelected
          ? "bg-muted"
          : unreadCount > 0
          ? "bg-destructive/[0.04] hover:bg-destructive/[0.08]"
          : "hover:bg-muted/60"
      }`}
    >
      {(isSelected || unreadCount > 0) && (
        <div
          className={`absolute right-0 top-0 bottom-0 w-1 rounded-l ${
            isSelected ? "bg-primary" : "bg-destructive"
          }`}
        />
      )}

      <div className="flex items-start justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          <span className="font-mono text-xs font-bold text-foreground tabular-nums">
            #{c.code || c.id}
          </span>
          {c.storeName && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-primary/10 text-primary border border-primary/20 truncate max-w-[100px]">
              {c.storeName}
            </span>
          )}
          {linkedOrderNumber && (
            <span className="inline-flex items-center text-[10px] font-mono px-1.5 py-0.5 rounded bg-success/10 text-success border border-success/20 font-semibold truncate max-w-[110px]">
              طلب #{linkedOrderNumber}
            </span>
          )}
          {unreadCount > 0 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-destructive text-white shadow-xs tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
              {unreadCount}
            </span>
          )}
        </div>

        {c.status_label && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-md font-medium shrink-0 bg-muted text-foreground border border-border">
            {c.status_label}
          </span>
        )}
      </div>

      <div className="mb-1.5 space-y-1">
        <p
          className={`text-xs line-clamp-2 leading-relaxed flex items-start gap-1 ${
            unreadCount > 0 ? "font-bold text-foreground" : "text-muted-foreground"
          }`}
        >
          {c.attachment && <PaperClipIcon className="h-3.5 w-3.5 shrink-0 mt-0.5 text-primary" />}
          <span>{c.last_message_text || "محادثة شحنة"}</span>
        </p>

        <div className="flex items-center gap-2 flex-wrap text-[10px] text-muted-foreground">
          {c.area_name && (
            <span className="inline-flex items-center gap-0.5">
              <MapPinIcon className="h-3 w-3" />
              <span>{c.area_name}</span>
            </span>
          )}
          {c.collected_amount !== null && c.collected_amount !== undefined && c.collected_amount !== "" && (
            <span className="tabular-nums font-mono">
              المبلغ المورد: {c.collected_amount}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <ClockIcon className="h-3 w-3" />
          <span className="tabular-nums">{timeStr || "—"}</span>
        </span>
        {unreadCount > 0 && (
          <span className="inline-flex items-center gap-1 text-destructive font-bold tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
            <span>غير مقروء</span>
          </span>
        )}
      </div>
    </div>
  );
};
