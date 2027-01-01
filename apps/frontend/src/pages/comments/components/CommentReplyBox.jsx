import React, { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { useCommentService } from "../useCommentService";

const MODES = ["public", "private", "both"];

function CommentReplyBox({ commentId, onUpdated }) {
  const { t } = useTranslation();
  const { service } = useCommentService();
  const [text, setText] = useState("");
  const [mode, setMode] = useState("both");
  const [sending, setSending] = useState(false);
  const textareaRef = useRef(null);

  const send = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      toast.warning(t("postComments.emptyReply"));
      textareaRef.current?.focus();
      return;
    }
    setSending(true);
    try {
      const result = await service.sendManualResponseToFacebook(commentId, trimmed, mode);
      if (result?.data) onUpdated?.(result.data);
      if (result?.warning) toast.warning(result.warning);
      else toast.success(t("postComments.sent"));
      setText("");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send();
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        role="radiogroup"
        aria-label={t("postComments.replyMode")}
        className="inline-flex w-fit rounded-lg border border-border/70 bg-muted p-0.5"
      >
        {MODES.map((val) => (
          <button
            key={val}
            type="button"
            role="radio"
            aria-checked={mode === val}
            onClick={() => setMode(val)}
            disabled={sending}
            className={`h-9 rounded-md px-3 text-xs font-bold transition-colors ${
              mode === val ? "bg-card text-petrol shadow-sm" : "text-muted-foreground"
            }`}
          >
            {t(
              val === "public"
                ? "postComments.modePublic"
                : val === "private"
                  ? "postComments.modePrivate"
                  : "postComments.modeBoth"
            )}
          </button>
        ))}
      </div>

      <div className="flex items-end gap-2">
        <textarea
          ref={textareaRef}
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={t("postComments.replyPrompt")}
          className="min-w-0 flex-1 resize-none rounded-lg border border-border/70 bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
          disabled={sending}
        />
        <button
          type="button"
          onClick={send}
          disabled={sending || !text.trim()}
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-bold transition-colors ${
            sending || !text.trim()
              ? "bg-muted text-muted-foreground"
              : "bg-petrol text-on-petrol"
          }`}
        >
          {sending ? (
            <RefreshCw className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          {sending ? t("postComments.sending") : t("postComments.send")}
        </button>
      </div>
    </div>
  );
}

export default CommentReplyBox;
