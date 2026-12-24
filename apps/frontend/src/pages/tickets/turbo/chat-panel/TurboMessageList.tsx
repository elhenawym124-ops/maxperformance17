import React from "react";
import type { TurboMessage } from "../types";
import { formatDayLabel } from "../ticketDateUtils";
import { TurboTicketMessageBubble } from "./TurboTicketMessageBubble";

export interface TurboThreadMessage {
  message: TurboMessage;
  isStore: boolean;
  senderTitle: string;
}

interface TurboMessageListProps {
  items: TurboThreadMessage[];
  onPreviewImage: (url: string) => void;
}

/** رسائل المحادثة: فاصل لكل يوم، واسم المرسل مرة واحدة للرسائل المتتالية */
export const TurboMessageList: React.FC<TurboMessageListProps> = ({ items, onPreviewImage }) => (
  <>
    {items.map(({ message, isStore, senderTitle }, idx) => {
      const previous = items[idx - 1];
      const day = formatDayLabel(message.created_at);
      const isNewDay = Boolean(day) && day !== formatDayLabel(previous?.message.created_at);
      const isNewSender =
        isNewDay || previous?.isStore !== isStore || previous?.senderTitle !== senderTitle;

      return (
        <React.Fragment key={message.id || idx}>
          {isNewDay && (
            <p className="pt-5 pb-1 text-center text-[11px] text-muted-foreground tabular-nums">{day}</p>
          )}
          <TurboTicketMessageBubble
            message={message}
            isStore={isStore}
            senderTitle={isNewSender ? senderTitle : undefined}
            onPreviewImage={onPreviewImage}
          />
        </React.Fragment>
      );
    })}
  </>
);

export const TurboThreadSkeleton: React.FC = () => (
  <div aria-busy="true" className="animate-pulse space-y-3 py-4">
    <div className="h-14 w-3/5 rounded-2xl bg-muted" />
    <div className="ms-auto h-10 w-2/5 rounded-2xl bg-muted" />
    <div className="h-10 w-1/2 rounded-2xl bg-muted" />
  </div>
);
