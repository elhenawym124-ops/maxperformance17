import React from "react";
import { PaperAirplaneIcon, PhotoIcon, XMarkIcon } from "@heroicons/react/24/outline";

export interface TurboTicketInputBarProps {
  replyText: string;
  setReplyText: (text: string) => void;
  sending: boolean;
  onSendReply: (e: React.FormEvent) => void;
  placeholder?: string;
  /** يسيب ركن الشاشة فاضي تحت زرار المساعد العائم عشان ميغطيش «إرسال» */
  clearCorner?: boolean;
  /** بدونها يختفي زر إرفاق الصورة */
  setReplyImage?: (file: File | null) => void;
  replyImage?: File | null;
  replyImagePreview?: string | null;
  onPaste?: (e: React.ClipboardEvent) => void;
  onPreviewImage?: (url: string) => void;
}

export const TurboTicketInputBar: React.FC<TurboTicketInputBarProps> = ({
  replyText,
  setReplyText,
  sending,
  onSendReply,
  placeholder = "اكتب ردك أو الصق صورة",
  clearCorner = true,
  setReplyImage,
  replyImage = null,
  replyImagePreview = null,
  onPaste,
  onPreviewImage,
}) => (
  <footer
    className={`shrink-0 border-t border-border/70 bg-card p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:p-3 ${
      clearCorner ? "sm:pe-24" : ""
    }`}
  >
    {replyImage && (
      <div className="mb-2 flex w-fit max-w-full items-center gap-3 rounded-lg bg-muted p-2 text-xs">
        {replyImagePreview ? (
          <button
            type="button"
            onClick={() => onPreviewImage?.(replyImagePreview)}
            title="تكبير الصورة"
            className="shrink-0"
          >
            <img src={replyImagePreview} alt="معاينة المرفق" className="size-10 rounded-md object-cover" />
          </button>
        ) : (
          <PhotoIcon className="size-6 shrink-0 text-muted-foreground" />
        )}
        <span className="min-w-0 max-w-[180px] truncate font-medium text-foreground">{replyImage.name}</span>
        <button
          type="button"
          onClick={() => setReplyImage?.(null)}
          className="grid size-8 place-items-center rounded-lg text-muted-foreground transition hover:text-destructive"
          aria-label="إلغاء المرفق"
          title="إلغاء المرفق"
        >
          <XMarkIcon className="size-4" />
        </button>
      </div>
    )}

    <form onSubmit={onSendReply} className="flex items-end gap-2">
      {setReplyImage && (
        <label
          className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition focus-within:outline-2 focus-within:outline-primary hover:bg-muted hover:text-foreground active:scale-[0.97]"
          title="إرفاق صورة"
        >
          <PhotoIcon className="size-5" />
          <input
            type="file"
            accept="image/*"
            aria-label="إرفاق صورة"
            className="sr-only"
            disabled={sending}
            onChange={(e) => {
              if (e.target.files?.[0]) setReplyImage(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
      )}

      <textarea
        rows={1}
        value={replyText}
        onChange={(e) => setReplyText(e.target.value)}
        onPaste={onPaste}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder={replyImage ? "اكتب تعليقاً على الصورة" : placeholder}
        disabled={sending}
        className="field-sizing-content max-h-32 min-h-10 min-w-0 flex-1 resize-none rounded-lg border border-border bg-card px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-hidden"
      />

      <button
        type="submit"
        disabled={sending || (!replyText.trim() && !replyImage)}
        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.97] disabled:opacity-50"
      >
        <span>{sending ? "جاري الإرسال" : "إرسال"}</span>
        <PaperAirplaneIcon className="size-4 rotate-180" />
      </button>
    </form>
  </footer>
);
