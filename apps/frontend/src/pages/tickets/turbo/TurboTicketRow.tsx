import React from "react";
import { ClockIcon } from "@heroicons/react/24/outline";
import type { TurboTicketItem } from "./types";
import { formatSafeDate } from "./ticketDateUtils";
import { getStatusBadge } from "./getStatusBadge";
import { getUnreadCount } from "./ticketFilters";

interface TurboTicketRowProps {
  ticket: TurboTicketItem;
  isSelected: boolean;
  onSelect: (ticket: TurboTicketItem) => void;
}

export const TurboTicketRow: React.FC<TurboTicketRowProps> = ({ ticket: t, isSelected, onSelect }) => {
  const badge = getStatusBadge(t.status);
  const unreadMsgCount = getUnreadCount(t);

  const title = t.subject || t.description || t.content || `تذكرة #${t.id}`;
  const timeStr = t.created_at ? formatSafeDate(t.created_at) : "";
  const creator =
    t.creator_name ||
    t.client_name ||
    t.user_name ||
    t.sender_name ||
    (t.user?.name ? t.user.name : null);
  const linkedOrderNumber = t.matchedOrderSummary?.orderNumber || t.matchedOrder?.orderNumber;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(t)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(t);
        }
      }}
      className={`p-3 text-right cursor-pointer transition relative group focus:outline-hidden ${
        isSelected
          ? "bg-muted"
          : unreadMsgCount > 0
          ? "bg-destructive/[0.04] hover:bg-destructive/[0.08]"
          : "hover:bg-muted/60"
      }`}
    >
      {/* Active / Unread Indicator Strip */}
      {(isSelected || unreadMsgCount > 0) && (
        <div
          className={`absolute right-0 top-0 bottom-0 w-1 rounded-l ${
            isSelected ? "bg-primary" : "bg-destructive"
          }`}
        />
      )}

      <div className="flex items-start justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          <span className="font-mono text-xs font-bold text-foreground tabular-nums">#{t.id}</span>
          {t.storeName && (
            <span
              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-primary/10 text-primary border border-primary/20 truncate max-w-[110px]"
              title={`المتجر: ${t.storeName}${t.clientCode ? ` (#${t.clientCode})` : ""}`}
            >
              {t.storeName}
            </span>
          )}
          {t.code && String(t.code).trim() !== String(t.id).trim() && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground truncate max-w-[120px]">
              شحنة: {t.code}
            </span>
          )}
          {linkedOrderNumber && (
            <span
              className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-success/10 text-success border border-success/20 font-semibold truncate max-w-[130px]"
              title={`طلب مرتبط: #${linkedOrderNumber}`}
            >
              <span>طلب #{linkedOrderNumber}</span>
            </span>
          )}
          {unreadMsgCount > 0 && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-destructive text-white shadow-xs tabular-nums"
              title={`${unreadMsgCount} رسائل غير مقروءة`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
              {unreadMsgCount}
            </span>
          )}
        </div>
        <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium shrink-0 ${badge.className}`}>
          {badge.label}
        </span>
      </div>

      <div className="mb-2 space-y-0.5">
        <p
          className={`text-xs line-clamp-2 leading-relaxed ${
            unreadMsgCount > 0 ? "font-bold text-foreground" : "text-muted-foreground"
          }`}
        >
          {title}
        </p>
        {creator && (
          <p className="text-[10px] text-muted-foreground truncate">
            تذكرة بواسطة: <span className="text-foreground font-medium">{creator}</span>
          </p>
        )}
      </div>

      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <ClockIcon className="h-3 w-3" />
          <span className="tabular-nums">{timeStr}</span>
        </span>
        {unreadMsgCount > 0 ? (
          <span className="inline-flex items-center gap-1 text-destructive font-bold tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
            <span>{unreadMsgCount} غير مقروء</span>
          </span>
        ) : t.rate ? (
          <span className="text-warning font-semibold tabular-nums">★ {t.rate}/5</span>
        ) : t.messages && t.messages.length > 0 ? (
          <span className="text-muted-foreground tabular-nums">{t.messages.length} رسالة</span>
        ) : null}
      </div>
    </div>
  );
};
