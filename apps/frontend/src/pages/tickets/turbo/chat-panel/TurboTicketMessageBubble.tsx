import React from "react";
import type { TurboMessage } from "../types";
import { formatSafeTime } from "../ticketDateUtils";
import { extractMediaUrls } from "./chatPanelUtils";

export interface TurboTicketMessageBubbleProps {
  message: TurboMessage;
  isStore: boolean;
  /** يُترك فارغاً للرسائل المتتالية من نفس المرسل */
  senderTitle?: string;
  onPreviewImage: (url: string) => void;
}

export const TurboTicketMessageBubble: React.FC<TurboTicketMessageBubbleProps> = ({
  message,
  isStore,
  senderTitle,
  onPreviewImage,
}) => {
  const textContent = message.content || message.message || "";
  const mediaUrls = extractMediaUrls(message);

  return (
    <div className={`flex flex-col ${isStore ? "items-end" : "items-start"} ${senderTitle ? "pt-3" : "pt-1"}`}>
      {senderTitle && (
        <span className="mb-1 px-1 text-[11px] font-medium text-muted-foreground">{senderTitle}</span>
      )}
      <div
        className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed sm:max-w-[72%] ${
          isStore ? "rounded-ee-md bg-primary text-primary-foreground" : "rounded-es-md bg-muted text-foreground"
        }`}
      >
        {textContent && <p className="whitespace-pre-wrap break-words">{textContent}</p>}

        {mediaUrls.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {mediaUrls.map((url) => (
              <button key={url} type="button" onClick={() => onPreviewImage(url)} title="تكبير المرفق">
                <img src={url} alt="مرفق التذكرة" className="max-h-48 rounded-lg object-contain" />
              </button>
            ))}
          </div>
        )}
        {message.created_at && (
          <span
            className={`mt-1 block text-end text-[11px] tabular-nums ${
              isStore ? "text-primary-foreground/80" : "text-muted-foreground"
            }`}
          >
            {formatSafeTime(message.created_at)}
          </span>
        )}
      </div>
    </div>
  );
};
