import React, { useMemo, useState } from "react";
import { AlertTriangle, Check, ChevronDown, Copy, Info, ShieldCheck, ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import AgentChatMessageBody from "./AgentChatMessageBody";
import { AttachmentIcon } from "./AttachmentIcon";
import { LiveToolSteps } from "./LiveToolSteps";
import { extractQuickActions } from "./roleStarters";
import type { UnifiedChatMessage } from "./types";
import { APPROVAL_NOTE } from "./useAgentChat";

const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

const clockOf = (iso?: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : CLOCK.format(d);
};

interface UnifiedMessageBubbleProps {
  message: UnifiedChatMessage;
  isLastAgentMessage?: boolean;
  onQuickAction?: (prompt: string) => void;
  onFeedback?: (messageId: string, rating: "up" | "down", correction?: string) => Promise<boolean>;
}

export const UnifiedMessageBubble: React.FC<UnifiedMessageBubbleProps> = ({
  message,
  isLastAgentMessage = false,
  onQuickAction,
  onFeedback,
}) => {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [correctionText, setCorrectionText] = useState("");
  const [savingFeedback, setSavingFeedback] = useState(false);

  const quickActions = useMemo(
    () => (isLastAgentMessage && message.role === "agent" && !message.streaming ? extractQuickActions(message.text) : []),
    [isLastAgentMessage, message.role, message.streaming, message.text],
  );

  if (message.role === "note" || message.role === "error") {
    const isError = message.role === "error";
    const isApproval = message.text.startsWith(APPROVAL_NOTE);
    const text = isApproval ? message.text.slice(APPROVAL_NOTE.length).trim() : message.text;
    const Icon = isError ? AlertTriangle : isApproval ? ShieldCheck : Info;
    return (
      <div className={cn("flex items-start gap-2.5 text-sm", isError ? "text-destructive" : "text-muted-foreground")}>
        <Icon className="mt-1 size-4 shrink-0" />
        <div className="min-w-0 flex-1">
          {isError ? <span className="whitespace-pre-wrap">{text}</span> : <AgentChatMessageBody text={text} />}
        </div>
        <Clock at={message.at} />
      </div>
    );
  }

  const isUser = message.role === "user";
  const toolCalls = message.toolCalls || [];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSaveCorrection = async () => {
    if (!onFeedback || !correctionText.trim()) return;
    setSavingFeedback(true);
    try {
      // Not saved: keep the text so it can be sent again.
      if (!(await onFeedback(message.id, "down", correctionText.trim()))) return;
      setCorrecting(false);
      setCorrectionText("");
    } finally {
      setSavingFeedback(false);
    }
  };

  if (isUser) {
    return (
      <div data-role="user" className="group flex max-w-[85%] flex-col items-start gap-1.5">
        {message.attachments && message.attachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {message.attachments.map((att) =>
              att.type === "image" ? (
                <img key={att.id} src={att.dataUrl} alt={att.name} className="max-h-44 max-w-[240px] rounded-xl border border-border/70 object-cover" />
              ) : (
                <span key={att.id} className="flex items-center gap-2 rounded-xl border border-border/70 px-3 py-2 text-sm text-foreground">
                  <AttachmentIcon type={att.type} />
                  <span className="max-w-[180px] truncate">{att.name}</span>
                </span>
              ),
            )}
          </div>
        )}
        <p className="whitespace-pre-wrap break-words rounded-2xl bg-petrol-tint px-4 py-2.5 text-[15px] leading-relaxed text-foreground">
          {message.text}
        </p>
      </div>
    );
  }

  return (
    <div data-role="agent" className="group">
      {message.streaming && toolCalls.length > 0 && (
        <div className={cn(message.text && "mb-3")}>
          <LiveToolSteps steps={toolCalls} />
        </div>
      )}

      {!message.streaming && toolCalls.length > 0 && (
        <div className="mb-2">
          <button
            type="button"
            onClick={() => setToolsOpen((v) => !v)}
            aria-expanded={toolsOpen}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors cursor-pointer hover:text-foreground"
          >
            <span>{toolCalls.length === 1 ? "نفّذ خطوة واحدة" : toolCalls.length === 2 ? "نفّذ خطوتين" : `نفّذ ${toolCalls.length} ${toolCalls.length <= 10 ? "خطوات" : "خطوة"}`}</span>
            <ChevronDown className={cn("size-4 transition-transform", toolsOpen && "rotate-180")} />
          </button>
          {toolsOpen && (
            <div className="mt-2">
              <LiveToolSteps steps={toolCalls} />
            </div>
          )}
        </div>
      )}

      {message.text && (
        <div className="break-words text-[15px] leading-[1.75] text-foreground">
          <AgentChatMessageBody text={message.text} />
        </div>
      )}

      {!message.streaming && message.text && (
        <div
          className={cn(
            "mt-1.5 flex h-8 items-center gap-0.5 text-muted-foreground transition-opacity",
            !isLastAgentMessage && !correcting && "-mb-4 opacity-0 focus-within:opacity-100 group-hover:opacity-100",
          )}
        >
          <button type="button" onClick={handleCopy} className={ACTION} aria-label={copied ? "تم النسخ" : "نسخ الرد"} title="نسخ">
            {copied ? <Check className="size-4 text-petrol" /> : <Copy className="size-4" />}
          </button>
          {onFeedback && (
            <>
              <button
                type="button"
                onClick={() => onFeedback(message.id, "up")}
                className={cn(ACTION, message.feedback === "up" && "text-petrol")}
                aria-label="رد مفيد"
                title="رد مفيد"
              >
                <ThumbsUp className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setCorrecting((v) => !v)}
                className={cn(ACTION, "w-auto gap-1.5 px-2 text-[13px]", (message.feedback === "down" || correcting) && "text-persimmon-ink")}
                aria-label="تصحيح الرد وحفظه كقاعدة"
                aria-expanded={correcting}
              >
                <ThumbsDown className="size-4" />
                تصحيح
              </button>
            </>
          )}
          <Clock at={message.at} />
        </div>
      )}

      {correcting && (
        <div className="mt-2 space-y-2">
          <input
            type="text"
            autoFocus
            value={correctionText}
            onChange={(e) => setCorrectionText(e.target.value)}
            placeholder="اكتب الرد الصح أو القاعدة اللي يلتزم بيها الوكيل…"
            aria-label="التصحيح"
            className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-ring"
          />
          <div className="flex items-center gap-2">
            <Button disabled={savingFeedback || !correctionText.trim()} onClick={handleSaveCorrection}>
              {savingFeedback ? "جاري الحفظ…" : "حفظ كقاعدة دائمة"}
            </Button>
            <Button variant="ghost" onClick={() => setCorrecting(false)}>
              إلغاء
            </Button>
          </div>
        </div>
      )}

      {quickActions.length > 0 && onQuickAction && (
        <div className="mt-3 flex flex-wrap gap-2">
          {quickActions.map((qa) => (
            <button
              key={qa.label}
              type="button"
              onClick={() => onQuickAction(qa.prompt)}
              className="rounded-lg border border-border px-3 py-1.5 text-sm text-petrol transition-[background-color,transform] cursor-pointer hover:bg-petrol-tint active:scale-[0.97]"
            >
              {qa.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const ACTION =
  "inline-flex size-8 items-center justify-center rounded-lg transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground";

const Clock: React.FC<{ at?: string | null }> = ({ at }) =>
  at ? (
    <time dir="ltr" className="shrink-0 px-1.5 text-[13px] tabular-nums text-muted-foreground">
      {clockOf(at)}
    </time>
  ) : null;

export default UnifiedMessageBubble;
