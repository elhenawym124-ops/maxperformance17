import { normalizeToolName, TOOL_CHIP_FALLBACK } from "../agent-studio/toolChips";
import { AgentStudioMarkdownMessage } from "../agent-studio/AgentStudioMarkdownMessage";
import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Bot,
  Sparkles,
  Send,
  X,
  Loader2,
  CheckCircle2,
  ShieldCheck,
  Layers,
  ArrowUpRight,
  History,
  Plus,
  MessageSquare,
  Copy,
  Check,
  XCircle,
  Image as ImageIcon,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import {
  exportVisualReportBinary,
  isExportableReportMessage,
} from "../../services/reportVisualExportService";
import { useSearchParams } from "react-router-dom";
import {
  chatWithMediaBuyer,
  publishAiDraft,
} from "../../services/facebookAdsService";
import { useAuth } from "../../hooks/useAuthSimple";
import type { Message, DraftItem, QuickPrompt } from "./copilot/types";
import { useCopilotSessions } from "./copilot/useCopilotSessions";
import { CopilotSessionsList } from "./copilot/CopilotSessionsList";
import { AdApprovalCard } from "./copilot/AdApprovalCard";
import { collectKnownNames, describeAdAction } from "./copilot/describeAdAction";
import { isAwaitingApproval, useAdApprovals } from "./copilot/useAdApprovals";

const QUICK_PROMPTS: QuickPrompt[] = [
  {
    label: "إعداد مسودة إعلان لمنتج من المتجر",
    prompt:
      "اعرض لي أفضل منتج متوفر حالياً في المتجر واقترح خطة ومسودات حملة إعلانية له بعد فحص اقتصادياته.",
  },
  {
    label: "فحص الحملات وقرارات SCALE / KILL",
    prompt:
      "افحص كل الحملات الإعلانية الحالية وقارن الـ CPA بنقطة التعادل وقولي مين نعمله SCALE ومين KILL ومين محتاج تعديل.",
  },
  {
    label: "فحص الأوردرات ونسبة التسليم COD",
    prompt:
      "راجع تقرير إسناد الحملات للأوردرات الحقيقية بمعدلات التسليم والإلغاء الفعلية للـ 30 يوماً الأخيرة.",
  },
  {
    label: "تحليل إعلانات المنافسين بالسوق",
    prompt:
      "راجع إعلانات المنافسين المسجلين للمتجر واستخرج أفضل الزوايا الإعلانية المقترحة لمنتجاتنا.",
  },
];

export interface MediaBuyerCopilotWidgetProps {
  hideFloatingTrigger?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export const MediaBuyerCopilotWidget: React.FC<MediaBuyerCopilotWidgetProps> = ({
  hideFloatingTrigger = false,
  open,
  onOpenChange,
}) => {
  const { user } = useAuth();
  const companyId = user?.companyId || null;
  const [searchParams] = useSearchParams();

  const {
    sessions,
    activeSession,
    activeSessionId,
    switchSession,
    createNewSession,
    deleteSession,
    addMessageToActiveSession,
    clearAllSessions,
  } = useCopilotSessions(companyId, { id: searchParams.get("copilot"), at: searchParams.get("at") });

  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open !== undefined ? open : internalOpen;
  const setIsOpen = (next: boolean) => {
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };
  const adAccountIdFromUrl = searchParams.get("adAccountId");

  const [showSessionsList, setShowSessionsList] = useState(false);
  const [inputMessage, setInputMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [publishingDraftId, setPublishingDraftId] = useState<string | null>(null);
  const [publishedDraftIds, setPublishedDraftIds] = useState<Set<string>>(new Set());
  const [copiedSessionId, setCopiedSessionId] = useState(false);
  const [exportingMsgKey, setExportingMsgKey] = useState<string | null>(null);

  const handleExportCopilotReport = async (msgId: string, text: string, format: "png" | "pdf") => {
    if (exportingMsgKey) return;
    const key = `${msgId}:${format}`;
    setExportingMsgKey(key);
    try {
      await exportVisualReportBinary(
        { markdown: text, format },
        `media-buyer-report-${new Date().toISOString().slice(0, 10)}.${format}`,
      );
      toast.success(format === "png" ? "تم تنزيل صورة التقرير (PNG)" : "تم تنزيل التقرير (PDF)");
    } catch {
      toast.error("تعذر تصدير التقرير حالياً");
    } finally {
      setExportingMsgKey(null);
    }
  };

  const approvals = useAdApprovals({
    threadId: activeSession.id,
    messages: activeSession.messages,
    enabled: isOpen,
    onOutcome: addMessageToActiveSession,
  });
  const knownNames = useMemo(() => collectKnownNames(activeSession.messages), [activeSession.messages]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const handleCopySessionId = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!activeSession?.id) return;
    navigator.clipboard.writeText(activeSession.id);
    setCopiedSessionId(true);
    toast.success("تم نسخ معرف الجلسة للمراجعة");
    setTimeout(() => setCopiedSessionId(false), 2000);
  };

  useEffect(() => {
    if (isOpen && !showSessionsList) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        inputRef.current?.focus();
      }, 150);
    }
  }, [isOpen, showSessionsList, activeSession.messages]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputMessage).trim();
    if (!text || loading) return;

    const userMsg: Message = {
      id: "user-" + Date.now(),
      sender: "user",
      text,
      timestamp: new Date().toISOString(),
    };

    addMessageToActiveSession(userMsg);
    setInputMessage("");
    setLoading(true);

    try {
      const res = await chatWithMediaBuyer(text, activeSession.id);
      if (res.success) {
        const agentMsg: Message = {
          id: "agent-" + Date.now(),
          sender: "agent",
          text: res.reply || "تم استلام طلبك وتنفيذه بنجاح.",
          toolCalls: res.tool_calls,
          timestamp: new Date().toISOString(),
        };
        addMessageToActiveSession(agentMsg);
      } else {
        toast.error(res.error || "تعذر التواصل مع الميديا باير");
      }
    } catch (err: any) {
      toast.error(err?.message || "حدث خطأ أثناء التواصل مع الإيجنت");
    } finally {
      setLoading(false);
    }
  };

  const handlePublishDraft = async (draftId: string) => {
    try {
      setPublishingDraftId(draftId);
      const res = await publishAiDraft(
        draftId,
        adAccountIdFromUrl ? { adAccountId: adAccountIdFromUrl } : undefined,
      );
      if (res.success) {
        setPublishedDraftIds((prev) => new Set(prev).add(draftId));
        toast.success("✅ تم نشر الحملة الإعلانية بنجاح إلى حساب إعلانات فيسبوك!");
      } else {
        toast.error(res.error || "فشل نشر المسودة إلى فيسبوك");
      }
    } catch (err: any) {
      toast.error(err?.message || "تعذر نشر المسودة");
    } finally {
      setPublishingDraftId(null);
    }
  };

  const formatMsgTime = (timestamp: Date | string) => {
    try {
      const d = typeof timestamp === "string" ? new Date(timestamp) : timestamp;
      return d.toLocaleTimeString("ar-EG", {
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  };

  const extractDraftsFromMessage = (msg: Message): DraftItem[] => {
    if (!msg.toolCalls) return [];
    for (const tc of msg.toolCalls) {
      if (tc.tool === "facebook_ad_create_full_draft" && tc.result?.drafts) {
        return tc.result.drafts;
      }
    }
    return [];
  };

  return (
    <>
      {/* Floating Action Button */}
      {!hideFloatingTrigger && (
        <div className="fixed bottom-5 start-5 z-50">
          {!isOpen && (
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className="group relative flex items-center gap-2.5 rounded-full bg-primary p-3 sm:px-4 sm:py-2.5 text-primary-foreground shadow-xl transition-all duration-200 hover:scale-105 hover:shadow-primary/25 active:scale-95"
              aria-label="مساعد الميديا باير بالذكاء الاصطناعي"
            >
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-success" />
              </span>
              <Bot className="h-5 w-5 transition-transform group-hover:rotate-12" />
              <div className="hidden sm:block text-start">
                <span className="block text-xs font-black tracking-tight">
                  الميديا باير الذكي
                </span>
                <span className="block text-[9px] font-medium text-primary-foreground/80">
                  Media Buyer Copilot
                </span>
              </div>
              <Sparkles className="hidden sm:inline h-3.5 w-3.5 text-[color:var(--color-warning)] animate-pulse" />
            </button>
          )}
        </div>
      )}

      {/* Floating Chat Flyout / Drawer */}
      {isOpen && (
        <div
          dir="rtl"
          className="fixed inset-x-3 bottom-6 z-50 flex h-[640px] max-h-[85vh] sm:start-auto sm:end-6 sm:w-[450px] flex-col overflow-hidden rounded-xl border border-border bg-white shadow-2xl backdrop-blur-xl transition-all duration-300 dark:border-border dark:bg-muted"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border/70 bg-card p-3.5">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                <Bot className="h-5 w-5" />
              </div>
              <div className="overflow-hidden">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-xs font-black text-foreground">
                    الميديا باير الذكي
                  </h3>
                  <span className="rounded-full bg-success/15 px-1.5 py-0.5 text-[9px] font-bold text-success">
                    أونلاين
                  </span>
                </div>
                {/* Active Session Title Chip & Copy Action */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowSessionsList((prev) => !prev)}
                    title="عرض الجلسات السابقة أو التبديل بينها"
                    className="flex max-w-[170px] items-center gap-1 truncate text-right text-[11px] font-semibold text-primary hover:text-primary dark:text-primary dark:hover:text-primary"
                  >
                    <MessageSquare className="h-3 w-3 shrink-0" />
                    <span className="truncate">{activeSession.title || "جلسة المحادثة"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopySessionId}
                    title={copiedSessionId ? "تم نسخ المعرف!" : "نسخ معرف الجلسة للمراجعة والدعم"}
                    className="p-1 rounded-md text-muted-foreground hover:text-primary dark:hover:text-primary hover:bg-primary/10 dark:hover:bg-muted transition-colors cursor-pointer"
                    aria-label="نسخ معرف الجلسة"
                  >
                    {copiedSessionId ? (
                      <Check className="h-3 w-3 text-success" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Header Actions */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  createNewSession();
                  setShowSessionsList(false);
                }}
                title="بدء جلسة جديدة (+ New Chat)"
                className="flex items-center gap-1 rounded-xl bg-primary/10 px-2 py-1.5 text-[11px] font-bold text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden xs:inline">جديدة</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSessionsList((prev) => !prev)}
                title={showSessionsList ? "العودة للمحادثة" : "سجل الجلسات السابقة"}
                className={`relative rounded-xl p-2 transition-colors cursor-pointer ${
                  showSessionsList
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <History className="h-4 w-4" />
                {sessions.length > 1 && !showSessionsList && (
                  <span className="absolute -top-1 -left-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] font-black text-white">
                    {sessions.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="إغلاق"
                className="rounded-xl p-2 text-muted-foreground hover:bg-muted hover:text-foreground dark:hover:bg-muted dark:hover:text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Main Body: Either Session History or Active Chat */}
          {showSessionsList ? (
            <CopilotSessionsList
              sessions={sessions}
              activeSessionId={activeSessionId}
              onSelectSession={(id) => {
                switchSession(id);
                setShowSessionsList(false);
              }}
              onNewSession={() => {
                createNewSession();
                setShowSessionsList(false);
              }}
              onDeleteSession={deleteSession}
              onBackToChat={() => setShowSessionsList(false)}
              onClearAll={clearAllSessions}
            />
          ) : (
            <>
              {/* Quick Suggestion Chips */}
              {activeSession.messages.length <= 2 && (
                <div className="flex flex-wrap gap-1.5 border-b border-border/70 p-2.5">
                  {QUICK_PROMPTS.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSendMessage(item.prompt)}
                      className="rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Messages Area */}
              <div className="flex-1 space-y-4 overflow-y-auto p-4 scrollbar-thin">
                {activeSession.messages.map((msg) => {
                  const drafts = extractDraftsFromMessage(msg);
                  // An action that waits is told by its approval card.
                  const waitingCalls = msg.toolCalls?.filter(isAwaitingApproval) ?? [];
                  const ranCalls = msg.toolCalls?.filter((call) => !isAwaitingApproval(call)) ?? [];

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.sender === "user" ? "items-start" : "items-end"
                      }`}
                    >
                      <div
                        className={`max-w-[88%] rounded-xl p-3.5 text-xs leading-relaxed ${waitingCalls.length > 0 ? "w-full" : ""} ${
                          msg.sender === "user"
                            ? "rounded-tr-none bg-primary text-white shadow-sm"
                            : "rounded-tl-none border border-border bg-muted text-foreground shadow-sm dark:border-border dark:bg-muted dark:text-muted-foreground"
                        }`}
                      >
                        {/* Tool Calls execution chips */}
                        {ranCalls.length > 0 && (
                          <div className="mb-2.5 flex flex-wrap gap-1.5 border-b border-border pb-2 dark:border-border">
                            {ranCalls.map((tc, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-bold text-foreground shadow-xs dark:bg-muted dark:text-muted-foreground"
                              >
                                {!tc.status || tc.status === "success" ? (
                                  <CheckCircle2 className="h-3 w-3 text-success" />
                                ) : (
                                  <XCircle className="h-3 w-3 text-destructive" />
                                )}
                                {tc.tool === "facebook_ad_analyze_product"
                                  ? "فحص اقتصاديات المنتج"
                                  : tc.tool === "product_search"
                                  ? "التحقق من المخزون"
                                  : tc.tool === "facebook_ad_create_full_draft"
                                  ? "إنشاء مسودات إعلانية"
                                  : tc.tool === "facebook_ad_publish_draft"
                                  ? "نشر الحملة مباشرة لفيسبوك"
                                  : normalizeToolName(tc) || TOOL_CHIP_FALLBACK}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="min-w-0 font-sans">
                          <AgentStudioMarkdownMessage
                            content={msg.text}
                            isUser={msg.sender === "user"}
                          />
                        </div>

                        {msg.sender === "agent" && isExportableReportMessage(msg.text) && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-1.5">
                            <button
                              type="button"
                              disabled={exportingMsgKey !== null}
                              onClick={() => void handleExportCopilotReport(msg.id, msg.text, "png")}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[10px] font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                            >
                              {exportingMsgKey === `${msg.id}:png` ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <ImageIcon className="h-3 w-3 text-primary" />
                              )}
                              تصدير صورة PNG
                            </button>
                            <button
                              type="button"
                              disabled={exportingMsgKey !== null}
                              onClick={() => void handleExportCopilotReport(msg.id, msg.text, "pdf")}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[10px] font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                            >
                              {exportingMsgKey === `${msg.id}:pdf` ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Download className="h-3 w-3 text-primary" />
                              )}
                              تصدير PDF
                            </button>
                          </div>
                        )}

                        {waitingCalls.map((call) => (
                          <AdApprovalCard
                            key={call.draft_id}
                            action={describeAdAction(call, knownNames)}
                            status={approvals.statusOf(call.draft_id as string)}
                            deciding={approvals.decidingId === call.draft_id}
                            disabled={approvals.decidingId !== null}
                            onDecide={(approved) => approvals.decide(call.draft_id as string, approved)}
                          />
                        ))}

                        {/* Interactive Draft Cards */}
                        {drafts.length > 0 && (
                          <div className="mt-3 space-y-2 border-t border-border pt-2.5 dark:border-border">
                            <div className="flex items-center justify-between text-[11px] font-black text-foreground dark:text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <Layers className="h-3.5 w-3.5 text-primary" />
                                المسودات المنشأة ({drafts.length} زوايا تسويقية):
                              </span>
                              <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[9px] font-bold text-warning">
                                مسودة (DRAFT)
                              </span>
                            </div>

                            {drafts.map((draft) => (
                              <div
                                key={draft.draft_id}
                                className="rounded-xl border border-border bg-white p-2.5 shadow-xs dark:border-border dark:bg-muted"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-black text-foreground dark:text-white">
                                    {draft.headline}
                                  </span>
                                  <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[9px] font-bold text-primary">
                                    {draft.angle === "pain_point"
                                      ? "زاوية الألم والراحة"
                                      : draft.angle === "direct_offer"
                                      ? "زاوية العرض المباشر"
                                      : "زاوية الدليل الاجتماعي"}
                                  </span>
                                </div>

                                <p className="mt-1 line-clamp-2 text-[10px] text-muted-foreground dark:text-muted-foreground">
                                  {draft.primary_text}
                                </p>

                                <div className="mt-2 flex items-center justify-between border-t border-border pt-1 dark:border-border">
                                  <span className="text-[10px] font-bold text-foreground dark:text-muted-foreground">
                                    الميزانية: {draft.budget_amount} ج.م/يوم
                                  </span>
                                  <button
                                    type="button"
                                    disabled={publishingDraftId === draft.draft_id || publishedDraftIds.has(draft.draft_id)}
                                    onClick={() => handlePublishDraft(draft.draft_id)}
                                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-bold text-white shadow-xs active:scale-95 disabled:opacity-50 ${
                                      publishedDraftIds.has(draft.draft_id)
                                        ? "bg-muted hover:bg-muted text-muted-foreground cursor-default"
                                        : "bg-success hover:bg-success/90"
                                    }`}
                                  >
                                    {publishingDraftId === draft.draft_id ? (
                                      <>
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                        جاري النشر...
                                      </>
                                    ) : publishedDraftIds.has(draft.draft_id) ? (
                                      <>
                                        <CheckCircle2 className="h-3 w-3 text-success" />
                                        تم النشر في فيسبوك
                                      </>
                                    ) : (
                                      <>
                                        <ArrowUpRight className="h-3 w-3" />
                                        اعتماد ونشر لفيسبوك
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <span className="mt-1 px-1 text-[9px] text-muted-foreground">
                        {formatMsgTime(msg.timestamp)}
                      </span>
                    </div>
                  );
                })}

                {loading && (
                  <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-primary/15 text-primary">
                      <Loader2 className="h-4 w-4 animate-spin" />
                    </div>
                    <span>الإيجنت يحلل المنتج وينفذ طلبك...</span>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Guardrail Guarantee & Input */}
              <div className="border-t border-border bg-muted p-3 dark:border-border dark:bg-muted">
                <div className="mb-2 flex items-center gap-1 text-[10px] text-muted-foreground dark:text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-success" />
                  <span>
                    ضمان الأمان: لن يتم تفعيل أو خصم أي ميزانية إلا بعد موافقتك واعتماد الحملة.
                  </span>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendMessage();
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    ref={inputRef}
                    type="text"
                    value={inputMessage}
                    onChange={(e) => setInputMessage(e.target.value)}
                    placeholder="اطلب إعلاناً لمنتج، ميزانية، أو خطة تسويقية..."
                    disabled={loading}
                    className="flex-1 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary dark:border-border dark:bg-muted dark:text-foreground dark:focus:ring-primary"
                  />
                  <button
                    type="submit"
                    disabled={loading || !inputMessage.trim()}
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-white shadow-md hover:bg-primary disabled:opacity-50 active:scale-95"
                  >
                    <Send className="h-4 w-4 rotate-180" />
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
};

export default MediaBuyerCopilotWidget;
