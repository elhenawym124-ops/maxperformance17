import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Brain,
  Check,
  ChevronDown,
  Copy,
  FileDown,
  GitBranch,
  ImageDown,
  Info,
  Loader2,
  Pencil,
  Pin,
  Reply,
  Scale,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/ui/tooltip";
import { formatAgentModel } from "@/lib/agentLabels";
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
const FORK_HEADER_RE = /^\[فرع محادثة(?:: ([^\]]+))?\]\n?/;

export function formatForkedMessage(body: string, label?: string): string {
  const clean = label ? label.replace(/[\r\n\]]+/g, " ").trim().slice(0, 60) : "";
  return clean ? `[فرع محادثة: ${clean}]\n${body}` : `[فرع محادثة]\n${body}`;
}

export function splitForkedMessage(text: string): { forkLabel?: string; isFork: boolean; rest: string } {
  const match = text.match(FORK_HEADER_RE);
  if (!match) return { isFork: false, rest: text };
  return { isFork: true, forkLabel: match[1]?.trim() || undefined, rest: text.slice(match[0].length) };
}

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

const EFFORT_LABELS: Record<string, string> = {
  none: "فوري",
  minimal: "تدقيق خاطف",
  low: "تفكير سريع",
  medium: "تفكير متزن",
  high: "استدلال عميق",
  xhigh: "استدلال فائق",
  max: "أقصى استدلال",
};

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
  onEditAndBranch?: (messageId: string, editedText: string) => void;
  onJumpToExcerpt?: (excerpt: string) => void;
  onOpenSettings?: (section: "connections" | "local-servers") => void;
  pinned?: boolean;
  onTogglePin?: () => void;
  onIndependentReview?: () => void;
}

export const UnifiedMessageBubble: React.FC<UnifiedMessageBubbleProps> = ({
  message,
  agentName = "الوكيل",
  face,
  isLastAgentMessage = false,
  onQuickAction,
  onFeedback,
  onReply,
  onEditAndBranch,
  onJumpToExcerpt,
  onOpenSettings,
  pinned = false,
  onTogglePin,
  onIndependentReview,
}) => {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [thinkingOpen, setThinkingOpen] = useState(false);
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
        <UserText
          text={message.text}
          onJumpToExcerpt={onJumpToExcerpt}
          onReply={onReply ? triggerReply : undefined}
          onEditAndBranch={onEditAndBranch ? (edited) => onEditAndBranch(message.id, edited) : undefined}
        />
      </div>
    );
  }

  return (
    <div data-role="agent" data-msg-id={message.id} className="group flex gap-3">
      {face && <div className="pt-0.5">{face}</div>}
      <div className="min-w-0 flex-1">
      {message.streaming && toolCalls.length > 0 && (
        <div className={cn(message.text && "mb-3")}>
          <LiveToolSteps steps={toolCalls} live />
        </div>
      )}

      {!message.streaming && toolCalls.length > 0 && (() => {
        const hasFailed = toolCalls.some((c) => c.status === "failed" || c.status === "error");
        const hasPending = toolCalls.some((c) => c.status === "awaiting_approval");
        const totalMs = toolCalls.reduce((sum, c) => sum + (typeof c.durationMs === "number" ? c.durationMs : 0), 0);
        return (
          <div className="mb-2.5">
            <button
              type="button"
              onClick={() => setToolsOpen((v) => !v)}
              aria-expanded={toolsOpen}
              className="tool-summary-frame instant-hover inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-[12.5px] text-muted-foreground cursor-pointer hover:text-foreground"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 rounded-full",
                  hasFailed ? "bg-destructive" : hasPending ? "bg-warning" : "bg-petrol",
                )}
              />
              <span>
                {toolCalls.length === 1
                  ? "نفّذ خطوة واحدة"
                  : toolCalls.length === 2
                    ? "نفّذ خطوتين"
                    : `نفّذ ${toolCalls.length} ${toolCalls.length <= 10 ? "خطوات" : "خطوة"}`}
              </span>
              {totalMs > 0 && (
                <span dir="ltr" className="font-mono text-[11px] tabular-nums opacity-75">
                  {(totalMs / 1000).toFixed(1)}s
                </span>
              )}
              <ChevronDown className={cn("size-3.5 transition-transform", toolsOpen && "rotate-180")} />
            </button>
            {toolsOpen && (
              <div className="mt-2">
                <LiveToolSteps steps={toolCalls} />
              </div>
            )}
          </div>
        );
      })()}

      {!message.streaming && message.telemetry && (
        <div className="mb-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            {message.telemetry.model && (
              <span className="rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[10px]" dir="ltr">
                {formatAgentModel(message.telemetry.model) || message.telemetry.model}
              </span>
            )}
            {message.telemetry.reasoningEffort && (
              <span className="rounded bg-petrol-tint/70 px-1.5 py-0.5 text-petrol">
                {EFFORT_LABELS[message.telemetry.reasoningEffort] || message.telemetry.reasoningEffort}
              </span>
            )}
            {typeof message.telemetry.cacheHitRatio === "number" && (
              <span className="rounded bg-muted/60 px-1.5 py-0.5 font-mono">
                كاش {Math.round(message.telemetry.cacheHitRatio * 100)}%
              </span>
            )}
            {typeof message.telemetry.memoryRecalledCount === "number" && message.telemetry.memoryRecalledCount > 0 && (
              <span
                data-testid="memory-recall-badge"
                className="inline-flex items-center gap-1 rounded bg-petrol-tint/60 px-1.5 py-0.5 text-petrol"
              >
                <Brain className="size-3" />
                <span>
                  {message.telemetry.memoryRecalledCount === 1
                    ? "استرجع حقيقة من الذاكرة"
                    : `استرجع ${message.telemetry.memoryRecalledCount} حقائق من الذاكرة`}
                </span>
              </span>
            )}
            {message.telemetry.historyCompacted && (
              <span className="rounded bg-persimmon-tint px-1.5 py-0.5 text-persimmon-ink">
                تم ضغط {message.telemetry.historyDroppedCount || 1} رسالة من السياق
              </span>
            )}
            {message.telemetry.reasoningContent && (
              <button
                type="button"
                onClick={() => setThinkingOpen((v) => !v)}
                aria-expanded={thinkingOpen}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground cursor-pointer"
              >
                <Brain className="size-3" />
                <span>كيف فكّر الوكيل؟</span>
                <ChevronDown className={cn("size-3 transition-transform", thinkingOpen && "rotate-180")} />
              </button>
            )}
          </div>
          {thinkingOpen && message.telemetry.reasoningContent && (
            <div className="mt-1.5 max-h-56 overflow-y-auto rounded-lg border border-border/70 bg-surface-subtle p-2.5 text-xs leading-relaxed text-muted-foreground">
              <p className="whitespace-pre-wrap">{message.telemetry.reasoningContent}</p>
              {(message.telemetry.promptTokens || message.telemetry.outputTokens) && (
                <div className="mt-2 flex flex-wrap gap-2 border-t border-border/50 pt-1.5 font-mono text-[10px] text-muted-foreground/80">
                  {message.telemetry.promptTokens ? <span>إدخال: {message.telemetry.promptTokens.toLocaleString("en-US")}</span> : null}
                  {message.telemetry.cachedTokens ? <span>كاش: {message.telemetry.cachedTokens.toLocaleString("en-US")}</span> : null}
                  {message.telemetry.outputTokens ? <span>إخراج: {message.telemetry.outputTokens.toLocaleString("en-US")}</span> : null}
                  {message.telemetry.tokenBudget ? <span>الميزانية: {message.telemetry.tokenBudget.toLocaleString("en-US")}</span> : null}
                  {message.telemetry.offeredToolCount ? <span>أدوات متاحة: {message.telemetry.offeredToolCount}</span> : null}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {message.text && (
        <div className="chat-scaled-prose break-words text-foreground">
          <AgentChatMessageBody text={message.text} streaming={Boolean(message.streaming)} />
        </div>
      )}

      {!message.streaming && message.text && (
        <div
          className={cn(
            "mt-1.5 flex h-8 items-center gap-0.5 text-muted-foreground transition-opacity",
            !isLastAgentMessage && !correcting && "-mb-4 opacity-0 focus-within:opacity-100 group-hover:opacity-100",
          )}
        >
          <Tip label={copied ? "تم النسخ" : "نسخ الرد"} side="top">
            <button type="button" onClick={handleCopy} className={ACTION} aria-label={copied ? "تم النسخ" : "نسخ الرد"}>
              {copied ? <Check className="size-4 text-petrol" /> : <Copy className="size-4" />}
            </button>
          </Tip>
          {onReply && (
            <Tip label="رد باقتباس" side="top">
              <button type="button" onClick={triggerReply} className={ACTION} aria-label="رد باقتباس على هذه الرسالة">
                <Reply className="size-4" />
              </button>
            </Tip>
          )}
          {onTogglePin && (
            <Tip label={pinned ? "إلغاء تثبيت في السياق" : "تثبيت هذه الرسالة في السياق (لا تُحذف عند الضغط)"} side="top">
              <button
                type="button"
                onClick={onTogglePin}
                className={cn(ACTION, pinned && "text-petrol")}
                aria-label={pinned ? "إلغاء تثبيت في السياق" : "تثبيت في السياق"}
                aria-pressed={pinned}
              >
                <Pin className="size-4" />
              </button>
            </Tip>
          )}
          {onIndependentReview && message.text.length >= 120 && (
            <Tip label="مراجعة مستقلة محايدة لهذا الرد قبل الاعتماد (/مراجعة)" side="top">
              <button
                type="button"
                onClick={onIndependentReview}
                className={ACTION}
                aria-label="مراجعة مستقلة للرد"
                data-testid="independent-review-btn"
              >
                <Scale className="size-4" />
              </button>
            </Tip>
          )}
          <Tip label="تصدير كصورة PNG" side="top">
            <button
              type="button"
              onClick={() => void handleExport("png")}
              disabled={exporting !== null}
              className={cn(ACTION, "disabled:opacity-50")}
              aria-label="تصدير الرد كصورة"
            >
              {exporting === "png" ? <Loader2 className="size-4 animate-spin" /> : <ImageDown className="size-4" />}
            </button>
          </Tip>
          <Tip label="تصدير PDF" side="top">
            <button
              type="button"
              onClick={() => void handleExport("pdf")}
              disabled={exporting !== null}
              className={cn(ACTION, "disabled:opacity-50")}
              aria-label="تصدير الرد PDF"
            >
              {exporting === "pdf" ? <Loader2 className="size-4 animate-spin" /> : <FileDown className="size-4" />}
            </button>
          </Tip>
          {onFeedback && (
            <>
              <Tip label="رد مفيد" side="top">
                <button
                  type="button"
                  onClick={() => onFeedback(message.id, "up")}
                  className={cn(ACTION, message.feedback === "up" && "text-petrol")}
                  aria-label="رد مفيد"
                >
                  <ThumbsUp className="size-4" />
                </button>
              </Tip>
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
/** What was asked: hugged pill with inline quote preview, fork badge, and inline edit-and-branch. */
const UserText: React.FC<{
  text: string;
  onJumpToExcerpt?: (excerpt: string) => void;
  onReply?: () => void;
  onEditAndBranch?: (editedText: string) => void;
}> = ({ text, onJumpToExcerpt, onReply, onEditAndBranch }) => {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const { isFork, forkLabel, rest } = splitForkedMessage(text);
  const { quote, body } = splitQuotedMessage(rest);
  const [draft, setDraft] = useState(body);
  const long = body.length > LONG || body.split("\n").length > 4;

  const submitBranch = () => {
    const trimmed = draft.trim();
    if (!trimmed || !onEditAndBranch) return;
    setEditing(false);
    onEditAndBranch(trimmed);
  };

  return (
    <div className="space-y-2">
      {isFork && (
        <div className="flex items-center justify-center gap-2 text-[11.5px] text-muted-foreground">
          <span className="h-px w-8 bg-border/80" aria-hidden="true" />
          <GitBranch className="size-3 text-petrol" />
          <span>{forkLabel ? `فرع من: ${forkLabel}` : "محادثة متفرّعة"}</span>
          <span className="h-px w-8 bg-border/80" aria-hidden="true" />
        </div>
      )}
      <div className="chat-scaled-prose relative rounded-2xl border border-petrol/15 bg-petrol-tint/80 px-4 py-2.5 text-foreground transition-colors hover:border-petrol/30">
        {quote && (
          <button
            type="button"
            onClick={() => onJumpToExcerpt?.(quote.excerpt)}
            className="instant-hover mb-2 flex w-full items-start gap-2 rounded-lg border-s-2 border-petrol bg-frame-stage/80 px-2.5 py-1.5 text-start text-[12px] text-muted-foreground hover:bg-frame-stage hover:text-foreground cursor-pointer"
          >
            <Reply className="mt-0.5 size-3.5 shrink-0 text-petrol" />
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium text-foreground">{quote.author}: </span>
              {quote.excerpt}
            </span>
          </button>
        )}
        {editing ? (
          <div className="space-y-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              autoFocus
              aria-label="تعديل السؤال وتفريع المحادثة"
              onKeyDown={(e) => {
                if (e.key === "Escape") setEditing(false);
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  submitBranch();
                }
              }}
              className="w-full resize-none rounded-lg border border-petrol/40 bg-frame-stage p-2.5 text-sm text-foreground outline-none"
            />
            <div className="flex items-center justify-end gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                إلغاء
              </Button>
              <Button size="sm" disabled={!draft.trim()} onClick={submitBranch}>
                <GitBranch className="size-3.5" />
                إرسال كفرع جديد
              </Button>
            </div>
          </div>
        ) : (
          <>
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
              <div className="flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                {onEditAndBranch && (
                  <Tip label="تعديل وتفريع المحادثة" side="top">
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(body);
                        setEditing(true);
                      }}
                      aria-label="تعديل وتفريع المحادثة"
                      className="instant-hover inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-frame-stage/80 hover:text-petrol cursor-pointer"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                  </Tip>
                )}
                {onReply && (
                  <Tip label="رد باقتباس" side="top">
                    <button
                      type="button"
                      onClick={onReply}
                      aria-label="رد باقتباس على سؤالك"
                      className="instant-hover inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-frame-stage/80 hover:text-foreground cursor-pointer"
                    >
                      <Reply className="size-3.5" />
                    </button>
                  </Tip>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

const ACTION =
  "instant-hover inline-flex size-8 items-center justify-center rounded-lg cursor-pointer hover:bg-surface-hover hover:text-foreground";

const Clock: React.FC<{ at?: string | null }> = ({ at }) =>
  at ? (
    <time dir="ltr" className="shrink-0 px-1.5 text-[13px] tabular-nums text-muted-foreground">
      {clockOf(at)}
    </time>
  ) : null;

export default UnifiedMessageBubble;
