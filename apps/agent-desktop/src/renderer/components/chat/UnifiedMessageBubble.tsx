import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  FileDown,
  ImageDown,
  Info,
  Loader2,
  Reply,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import AgentChatMessageBody from "./AgentChatMessageBody";
import { AttachmentIcon } from "./AttachmentIcon";
import { exportAgentReply } from "./exportAgentReply";
import { detectMissingConnection, InlineConnectCard } from "./InlineConnectCard";
import { LiveToolSteps } from "./LiveToolSteps";
import { extractQuickActions } from "./roleStarters";
import type { UnifiedChatMessage } from "./types";
import { APPROVAL_NOTE } from "./approvalRows";

export interface MessageQuote {
  messageId: string;
  author: string;
  excerpt: string;
}

const QUOTE_HEADER_RE = /^\[ردًا على ([^:\]]+): "([^"]+)"\]\n?/;

export function formatQuotedMessage(quote: MessageQuote, body: string): string {
  const cleanExcerpt = quote.excerpt.replace(/[\r\n"]+/g, " ").trim().slice(0, 140);
  const cleanAuthor = quote.author.replace(/[\r\n:\]]+/g, " ").trim().slice(0, 40);
  return `[ردًا على ${cleanAuthor}: "${cleanExcerpt}"]\n${body}`;
}

export function splitQuotedMessage(text: string): { quote?: { author: string; excerpt: string }; body: string } {
  const match = text.match(QUOTE_HEADER_RE);
  if (!match) return { body: text };
  return {
    quote: { author: match[1], excerpt: match[2] },
    body: text.slice(match[0].length),
  };
}

const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

const clockOf = (iso?: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : CLOCK.format(d);
};

interface UnifiedMessageBubbleProps {
  message: UnifiedChatMessage;
  agentName?: string;
  /** The agent's face, beside what it says. */
  face?: React.ReactNode;
  isLastAgentMessage?: boolean;
  onQuickAction?: (prompt: string) => void;
  onFeedback?: (messageId: string, rating: "up" | "down", correction?: string) => Promise<boolean>;
  onReply?: (quote: MessageQuote) => void;
  onJumpToExcerpt?: (excerpt: string) => void;
  onOpenSettings?: (section: "connections" | "local-servers") => void;
}

export const UnifiedMessageBubble: React.FC<UnifiedMessageBubbleProps> = ({
  message,
  agentName = "الوكيل",
  face,
  isLastAgentMessage = false,
  onQuickAction,
  onFeedback,
  onReply,
  onJumpToExcerpt,
  onOpenSettings,
}) => {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [correctionText, setCorrectionText] = useState("");
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [exporting, setExporting] = useState<"png" | "pdf" | null>(null);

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

  const handleExport = async (format: "png" | "pdf") => {
    if (exporting) return;
    setExporting(format);
    try {
      const result = await exportAgentReply({ agentName, text: message.text, at: message.at }, format);
      if (result === "saved") toast.success(format === "png" ? "تم حفظ الرد كصورة" : "تم حفظ الرد PDF");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر تصدير الرد");
    } finally {
      setExporting(null);
    }
  };

  const missingConnection = useMemo(
    () => (isLastAgentMessage && message.role === "agent" && !message.streaming ? detectMissingConnection(message.text) : null),
    [isLastAgentMessage, message.role, message.streaming, message.text],
  );

  const triggerReply = () => {
    if (!onReply) return;
    const selected = typeof window !== "undefined" ? window.getSelection()?.toString().trim() : "";
    const excerpt = (selected && message.text.includes(selected) ? selected : message.text).replace(/\s+/g, " ").trim().slice(0, 140);
    onReply({
      messageId: message.id,
      author: message.role === "user" ? "أنت" : agentName,
      excerpt: excerpt || message.text.slice(0, 140),
    });
  };

  if (isUser) {
    return (
      <div data-role="user" data-msg-id={message.id} className="group flex flex-col items-stretch gap-1.5">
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
        <UserText text={message.text} onJumpToExcerpt={onJumpToExcerpt} onReply={onReply ? triggerReply : undefined} />
      </div>
    );
  }

  return (
    <div data-role="agent" data-msg-id={message.id} className="group flex gap-3">
      {face && <div className="pt-0.5">{face}</div>}
      <div className="min-w-0 flex-1">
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
          {onReply && (
            <button type="button" onClick={triggerReply} className={ACTION} aria-label="رد باقتباس على هذه الرسالة" title="رد باقتباس">
              <Reply className="size-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleExport("png")}
            disabled={exporting !== null}
            className={cn(ACTION, "disabled:opacity-50")}
            aria-label="تصدير الرد كصورة"
            title="تصدير كصورة"
          >
            {exporting === "png" ? <Loader2 className="size-4 animate-spin" /> : <ImageDown className="size-4" />}
          </button>
          <button
            type="button"
            onClick={() => void handleExport("pdf")}
            disabled={exporting !== null}
            className={cn(ACTION, "disabled:opacity-50")}
            aria-label="تصدير الرد PDF"
            title="تصدير PDF"
          >
            {exporting === "pdf" ? <Loader2 className="size-4 animate-spin" /> : <FileDown className="size-4" />}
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

      {missingConnection && onOpenSettings && (
        <InlineConnectCard hint={missingConnection} onOpenSettings={onOpenSettings} />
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
    </div>
  );
};

const LONG = 240;
/** What was asked. A long one is folded so it never covers the answer under it. */
const UserText: React.FC<{ text: string; onJumpToExcerpt?: (excerpt: string) => void; onReply?: () => void }> = ({
  text,
  onJumpToExcerpt,
  onReply,
}) => {
  const [open, setOpen] = useState(false);
  const { quote, body } = splitQuotedMessage(text);
  const long = body.length > LONG || body.split("\n").length > 4;
  return (
    <div className="relative rounded-xl border border-border/70 bg-petrol-tint px-4 py-2.5 text-[15px] leading-relaxed text-foreground">
      {quote && (
        <button
          type="button"
          onClick={() => onJumpToExcerpt?.(quote.excerpt)}
          className="mb-2 flex w-full items-start gap-2 rounded-lg border-s-2 border-petrol bg-surface/75 px-2.5 py-1.5 text-start text-[12px] text-muted-foreground transition-colors hover:bg-surface hover:text-foreground cursor-pointer"
        >
          <Reply className="mt-0.5 size-3.5 shrink-0 text-petrol" />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium text-foreground">{quote.author}: </span>
            {quote.excerpt}
          </span>
        </button>
      )}
      <p className={cn("whitespace-pre-wrap break-words", long && !open && "line-clamp-3")}>{body}</p>
      <div className="flex items-center justify-between gap-2">
        {long ? (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className="mt-1 text-[13px] text-petrol cursor-pointer hover:text-petrol-hover"
          >
            {open ? "طي" : "عرض الكل"}
          </button>
        ) : (
          <span />
        )}
        {onReply && (
          <button
            type="button"
            onClick={onReply}
            aria-label="رد باقتباس على سؤالك"
            title="رد باقتباس"
            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-surface/80 hover:text-foreground focus:opacity-100 group-hover:opacity-100 cursor-pointer"
          >
            <Reply className="size-3.5" />
          </button>
        )}
      </div>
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
