import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  ImageDown,
  Info,
  Loader2,
  Mic,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Video,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { getAgentToolLabel } from "@/lib/agentLabels";
import {
  exportVisualReport,
  exportVisualReportBinary,
  isExportableReportMessage,
} from "@/services/reportVisualExportService";
import AgentChatMessageBody from "../../pages/admin/agent-profiles/AgentChatMessageBody";
import { exportAgentReply } from "./exportAgentReply";
import { LiveToolSteps } from "./LiveToolSteps";
import { extractQuickActions } from "./roleStarters";
import type { UnifiedChatMessage } from "./types";

const WEB_EFFORT_LABELS: Record<string, string> = {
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
  agentName: string;
  isLastAgentMessage?: boolean;
  onQuickAction?: (prompt: string) => void;
  onFeedback?: (messageId: string, rating: "up" | "down", correction?: string) => Promise<void>;
}

export const UnifiedMessageBubble: React.FC<UnifiedMessageBubbleProps> = ({
  message,
  agentName,
  isLastAgentMessage = false,
  onQuickAction,
  onFeedback,
}) => {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [thinkingOpen, setThinkingOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [correctionText, setCorrectionText] = useState("");
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [exporting, setExporting] = useState<"png" | "pdf" | null>(null);
  const [exportingKind, setExportingKind] = useState<"png" | "pdf" | "inbox" | null>(null);

  const canExportReport =
    message.role === "agent" && !message.streaming && isExportableReportMessage(message.text);

  const handleReportExport = async (kind: "png" | "pdf" | "inbox") => {
    if (exportingKind) return;
    setExportingKind(kind);
    try {
      if (kind === "inbox") {
        await exportVisualReport({
          markdown: message.text,
          format: "both",
          shareToInbox: true,
        });
        toast.success("تم حفظ التقرير (PNG و PDF) وإرساله إلى صندوق التاجر");
      } else {
        const stamp = new Date().toISOString().slice(0, 10);
        await exportVisualReportBinary(
          { markdown: message.text, format: kind },
          `maxp-report-${stamp}.${kind}`,
        );
        toast.success(kind === "png" ? "تم تنزيل صورة التقرير (PNG)" : "تم تنزيل ملف التقرير (PDF)");
      }
    } catch {
      toast.error("تعذر تصدير التقرير حالياً");
    } finally {
      setExportingKind(null);
    }
  };

  const quickActions = useMemo(
    () => (isLastAgentMessage && message.role === "agent" && !message.streaming ? extractQuickActions(message.text) : []),
    [isLastAgentMessage, message.role, message.streaming, message.text],
  );

  if (message.role === "note" || message.role === "error") {
    const isError = message.role === "error";
    const isApproval = message.text.startsWith("[بوابة الموافقات]");
    const Icon = isError ? AlertTriangle : isApproval ? ShieldCheck : Info;
    return (
      <div
        className={cn(
          "mx-auto flex w-full max-w-[880px] items-start gap-2 rounded-lg border px-2.5 py-2 text-xs",
          isError ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-border/70 bg-muted/30 text-foreground/85",
        )}
      >
        <Icon className="mt-0.5 size-3.5 shrink-0" />
        <div className="min-w-0 flex-1">
          {isError ? <span className="whitespace-pre-wrap">{message.text}</span> : <AgentChatMessageBody text={message.text} />}
        </div>
        {message.at && (
          <time dir="ltr" className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
            {clockOf(message.at)}
          </time>
        )}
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
      await onFeedback(message.id, "down", correctionText.trim());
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

  return (
    <div className={cn("mx-auto flex w-full max-w-[880px] items-start gap-2", isUser ? "justify-end" : "justify-start")}>
      {!isUser && (
        <span
          aria-hidden="true"
          className="mt-4 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary ring-1 ring-primary/15"
        >
          {agentName.trim().charAt(0) || "و"}
        </span>
      )}

      <div className={cn("flex min-w-0 flex-col", isUser ? "max-w-[80%] items-end" : "max-w-[85%] items-start")}>
        <div className="mb-0.5 flex items-center gap-1.5 px-0.5">
          <span className="max-w-[200px] truncate text-[10.5px] font-semibold text-muted-foreground">
            {isUser ? "أنت" : agentName}
          </span>
          {message.at && (
            <time dir="ltr" className="font-mono text-[9.5px] tabular-nums text-muted-foreground/80">
              {clockOf(message.at)}
            </time>
          )}
        </div>

        {/* User attachments preview */}
        {isUser && message.attachments && message.attachments.length > 0 && (
          <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
            {message.attachments.map((att) => (
              <div
                key={att.id}
                className="overflow-hidden rounded-lg border border-border/70 bg-muted/40"
              >
                {att.type === "image" ? (
                  <img src={att.dataUrl} alt={att.name} className="max-h-32 max-w-[180px] object-cover" />
                ) : att.type === "video" && (att.url || att.dataUrl) ? (
                  <video
                    src={att.url || att.dataUrl}
                    controls
                    preload="metadata"
                    className="max-h-40 max-w-[240px] rounded"
                  />
                ) : (
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] text-foreground">
                    {att.type === "video" ? (
                      <Video className="size-3.5 text-primary" />
                    ) : att.type === "audio" ? (
                      <Mic className="size-3.5 text-primary" />
                    ) : att.type === "excel" ? (
                      <FileSpreadsheet className="size-3.5 text-primary" />
                    ) : (
                      <FileText className="size-3.5 text-primary" />
                    )}
                    <span className="max-w-[140px] truncate">{att.name}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div
          className={cn(
            "w-full break-words text-[13.5px] leading-relaxed",
            isUser ? "rounded-2xl bg-primary px-3.5 py-2 text-primary-foreground" : "px-0.5 text-foreground",
          )}
        >
          {message.streaming && toolCalls.length > 0 && (
            <div className={cn(message.text && "mb-2")}>
              <LiveToolSteps steps={toolCalls} />
            </div>
          )}

          {/* Tool execution transparency pill */}
          {!isUser && !message.streaming && toolCalls.length > 0 && (
            <div className="mb-2">
              <button
                type="button"
                onClick={() => setToolsOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-2 py-0.5 text-[10.5px] text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Wrench className="size-3 text-primary" />
                <span>
                  نفّذ {toolCalls.length === 1 ? "أداة واحدة" : `${toolCalls.length} أدوات`}
                </span>
                {toolsOpen ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
              </button>
              {toolsOpen && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {toolCalls.map((tc, i) => (
                    <span
                      key={`${tc.name}-${i}`}
                      className={cn(
                        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10.5px]",
                        tc.status === "error" || tc.status === "failed"
                          ? "border-destructive/30 bg-destructive/10 text-destructive"
                          : tc.status === "awaiting_approval"
                            ? "border-warning/40 bg-warning/10 text-warning"
                            : "border-border/70 bg-card text-foreground/80",
                      )}
                    >
                      <span>{getAgentToolLabel(tc.name)}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Manager-only turn telemetry & DeepThink viewer */}
          {!isUser && !message.streaming && message.telemetry && (
            <div className="mb-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted-foreground">
                {message.telemetry.model && (
                  <span className="rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[10px]" dir="ltr">
                    {message.telemetry.model}
                  </span>
                )}
                {message.telemetry.reasoningEffort && (
                  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary">
                    {WEB_EFFORT_LABELS[message.telemetry.reasoningEffort] || message.telemetry.reasoningEffort}
                  </span>
                )}
                {typeof message.telemetry.cacheHitRatio === "number" && (
                  <span className="rounded bg-muted/60 px-1.5 py-0.5 font-mono">
                    كاش {Math.round(message.telemetry.cacheHitRatio * 100)}%
                  </span>
                )}
                {message.telemetry.historyCompacted && (
                  <span className="rounded bg-warning/15 px-1.5 py-0.5 text-warning">
                    تم ضغط {message.telemetry.historyDroppedCount || 1} رسالة من السياق
                  </span>
                )}
                {message.telemetry.reasoningContent && (
                  <button
                    type="button"
                    onClick={() => setThinkingOpen((v) => !v)}
                    aria-expanded={thinkingOpen}
                    className="inline-flex items-center gap-1 rounded border border-border/60 bg-card px-1.5 py-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <Brain className="size-3 text-primary" />
                    <span>كيف فكّر الوكيل؟</span>
                    {thinkingOpen ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                  </button>
                )}
              </div>
              {thinkingOpen && message.telemetry.reasoningContent && (
                <div className="mt-1.5 max-h-52 overflow-y-auto rounded-lg border border-border/70 bg-muted/30 p-2.5 text-xs leading-relaxed text-muted-foreground">
                  <p className="whitespace-pre-wrap">{message.telemetry.reasoningContent}</p>
                  {(message.telemetry.promptTokens || message.telemetry.outputTokens) && (
                    <div className="mt-2 flex flex-wrap gap-2 border-t border-border/50 pt-1.5 font-mono text-[10px]">
                      {message.telemetry.promptTokens ? <span>إدخال: {message.telemetry.promptTokens.toLocaleString("en-US")}</span> : null}
                      {message.telemetry.cachedTokens ? <span>كاش: {message.telemetry.cachedTokens.toLocaleString("en-US")}</span> : null}
                      {message.telemetry.outputTokens ? <span>إخراج: {message.telemetry.outputTokens.toLocaleString("en-US")}</span> : null}
                      {message.telemetry.tokenBudget ? <span>الميزانية: {message.telemetry.tokenBudget.toLocaleString("en-US")}</span> : null}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {isUser ? (
            <span className="whitespace-pre-wrap">{message.text}</span>
          ) : message.text ? (
            <AgentChatMessageBody text={message.text} />
          ) : toolCalls.length > 0 ? null : (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="size-1.5 rounded-full bg-primary animate-pulse" />
              جاري صياغة الرد...
            </span>
          )}
        </div>

        {/* Agent message action bar: Copy · 👍 · 👎 (Save correction as permanent rule) */}
        {!isUser && !message.streaming && message.text && (
          <div className="mt-1 flex flex-wrap items-center gap-1 px-0.5">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              aria-label="نسخ الرد"
            >
              {copied ? <Check className="size-3 text-primary" /> : <Copy className="size-3" />}
              <span>{copied ? "تم النسخ" : "نسخ"}</span>
            </button>

            {canExportReport ? (
              <>
                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={() => void handleReportExport("png")}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-muted-foreground hover:bg-muted hover:text-primary disabled:opacity-50 cursor-pointer"
                  aria-label="تصدير التقرير كصورة PNG"
                >
                  {exportingKind === "png" ? <Loader2 className="size-3 animate-spin" /> : <ImageIcon className="size-3" />}
                  <span>صورة PNG</span>
                </button>
                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={() => void handleReportExport("pdf")}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-muted-foreground hover:bg-muted hover:text-primary disabled:opacity-50 cursor-pointer"
                  aria-label="تصدير التقرير كملف PDF"
                >
                  {exportingKind === "pdf" ? <Loader2 className="size-3 animate-spin" /> : <Download className="size-3" />}
                  <span>ملف PDF</span>
                </button>
                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={() => void handleReportExport("inbox")}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-muted-foreground hover:bg-muted hover:text-primary disabled:opacity-50 cursor-pointer"
                  aria-label="إرسال التقرير إلى صندوق التاجر"
                >
                  {exportingKind === "inbox" ? <Loader2 className="size-3 animate-spin" /> : <Send className="size-3" />}
                  <span>صندوق التاجر</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleExport("png")}
                  disabled={exporting !== null}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer disabled:opacity-40 disabled:cursor-default"
                  aria-label="تصدير الرد كصورة"
                  title="تصدير كصورة"
                >
                  {exporting === "png" ? <Loader2 className="size-3 animate-spin" /> : <ImageDown className="size-3" />}
                  <span>صورة</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExport("pdf")}
                  disabled={exporting !== null}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer disabled:opacity-40 disabled:cursor-default"
                  aria-label="تصدير الرد PDF"
                  title="تصدير PDF"
                >
                  {exporting === "pdf" ? <Loader2 className="size-3 animate-spin" /> : <FileDown className="size-3" />}
                  <span>PDF</span>
                </button>
              </>
            )}

            {onFeedback && (
              <>
                <button
                  type="button"
                  onClick={() => onFeedback(message.id, "up")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] hover:bg-muted cursor-pointer",
                    message.feedback === "up" ? "text-primary font-semibold" : "text-muted-foreground hover:text-foreground",
                  )}
                  aria-label="رد مفيد"
                >
                  <ThumbsUp className="size-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setCorrecting((v) => !v)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] hover:bg-muted cursor-pointer",
                    message.feedback === "down" || correcting ? "text-destructive font-semibold" : "text-muted-foreground hover:text-foreground",
                  )}
                  aria-label="تصحيح الرد وحفظه كقاعدة"
                >
                  <ThumbsDown className="size-3" />
                  <span>تصحيح</span>
                </button>
              </>
            )}
          </div>
        )}

        {/* Inline 1-click Correction → Permanent Guardrail Rule */}
        {correcting && (
          <div className="mt-1.5 w-full rounded-lg border border-border/70 bg-card p-2 space-y-1.5">
            <input
              type="text"
              value={correctionText}
              onChange={(e) => setCorrectionText(e.target.value)}
              placeholder="اكتب الرد الصح أو القاعدة اللي يلتزم بيها الوكيل..."
              className="w-full rounded-md border border-border/70 bg-muted/20 px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={savingFeedback || !correctionText.trim()}
                onClick={handleSaveCorrection}
                className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40 cursor-pointer"
              >
                {savingFeedback ? "جاري الحفظ..." : "حفظ كقاعدة دائمة"}
              </button>
              <button
                type="button"
                onClick={() => setCorrecting(false)}
                className="rounded-md border border-border/70 px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {/* Actionable Quick-Reply Chips extracted from agent's concrete proposals */}
        {quickActions.length > 0 && onQuickAction && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {quickActions.map((qa) => (
              <button
                key={qa.label}
                type="button"
                onClick={() => onQuickAction(qa.prompt)}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/5 px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-primary/10 active:scale-[0.97] transition-all cursor-pointer"
              >
                <Sparkles className="size-3 shrink-0" />
                <span>{qa.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {isUser && (
        <span
          aria-hidden="true"
          className="mt-4 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground ring-1 ring-border/70"
        >
          أ
        </span>
      )}
    </div>
  );
};

export default UnifiedMessageBubble;
