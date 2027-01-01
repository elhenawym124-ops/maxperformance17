import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, FolderOpen, Globe, Layers, Loader2, PanelLeft, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/ui/tooltip";
import type { AgentRecord, CompanyOption, LayoutMode } from "@shared/contract";
import { AgentFace } from "@/components/agents/AgentFace";
import { TrustPolicyDialog } from "@/components/approvals/TrustPolicyDialog";
import type { Grace } from "@/hooks/useGrace";
import { cn } from "@/lib/cn";
import { upsertLibraryArtifacts } from "@/lib/libraryStore";
import { approvalToolLabel } from "./approvalDetails";
import { AgentPanel } from "./AgentPanel";
import { ApprovalCardStack } from "./ApprovalCardStack";
import { ApprovalsPanel } from "./ApprovalsPanel";
import { extractArtifacts } from "./ArtifactsPane";
import { ClarifyBatchCard } from "./ClarifyBatchCard";
import {
  ContextStatusStrip,
  loadPinnedContext,
  prependPinnedContextBlock,
  savePinnedContext,
  togglePinnedContextItem,
  type PinnedContextItem,
} from "./ContextPinAndMeter";
import type { BrowserAttachmentPayload } from "./EmbeddedBrowserPane";
import { FileDrop } from "./FileDrop";
import { buildIndependentReviewPrompt, isReviewSlashCommand, stripReviewSlashPrefix } from "./independentReview";
import { LiveTodoPlanBar } from "./LiveTodoPlanBar";
import { PromptQueuePanel } from "./PromptQueuePanel";
import { suggestNextPromptFromReply } from "./promptSuggestions";
import { detectRepeatableTask, RepeatTaskOfferCard } from "./RepeatTaskOfferCard";
import { getStartersForAgent } from "./roleStarters";
import { TimelineRail } from "./TimelineRail";
import {
  buildExecuteApprovedPlanPrompt,
  buildPlanModePrompt,
  isPlanSlashCommand,
} from "./todoPlan";
import { UnifiedChatComposer } from "./UnifiedChatComposer";
import { formatForkedMessage, formatQuotedMessage, UnifiedMessageBubble, type MessageQuote } from "./UnifiedMessageBubble";
import { useAttachments } from "./useAttachments";
import type { AgentChatController } from "./useAgentChat";
import { WorkspaceToolPanel, type ToolPanelTab } from "./WorkspaceToolPanel";
import type { UnifiedApprovalDraft, UnifiedChatMessage, UnifiedInstructionSnapshot } from "./types";

export interface AgentChatPanelProps {
  chat: AgentChatController;
  agent: AgentRecord;
  agentName: string;
  agentJob: string;
  /** The panel about the agent, beside the conversation. */
  aboutOpen: boolean;
  onAboutOpenChange: (open: boolean) => void;
  /** The agent's conversations, listed in that panel. */
  conversations: React.ReactNode;
  companies?: CompanyOption[];
  currentCompanyId?: string;
  onAgentSkillsUpdated?: (agentId: string, nextSkills: string[]) => void;
  onAgentUpdated?: (agentId: string, patch: Partial<AgentRecord>) => void;
  onOpenSchedules: () => void;
  onOpenSettings?: (section: "connections" | "local-servers") => void;
  grace: Grace;
  approvalsOpen: boolean;
  onApprovalsOpenChange: (open: boolean) => void;
  /** Current SOUL/AGENTS/TOOLS/PERSONA text for the Before/After diff in approval cards. */
  currentInstructions?: UnifiedInstructionSnapshot;
  serverUrl?: string;
  libraryScope?: string;
  layoutMode?: LayoutMode;
  enableSuggestions?: boolean;
  enableRepeatOffers?: boolean;
}

const COLUMN = "mx-auto w-full max-w-[760px]";

interface Turn {
  id: string;
  question?: UnifiedChatMessage;
  rest: UnifiedChatMessage[];
}

/** A question and everything said after it, up to the next one. */
export function toTurns(messages: UnifiedChatMessage[]): Turn[] {
  const turns: Turn[] = [];
  for (const message of messages) {
    if (message.role === "user") turns.push({ id: message.id, question: message, rest: [] });
    else if (turns.length) turns[turns.length - 1].rest.push(message);
    else turns.push({ id: message.id, rest: [message] });
  }
  return turns;
}

/**
 * One conversation: the messages in a reading column, the composer under them, and the agent's
 * waiting requests in a panel beside them. It owns no state: everything comes from `useAgentChat`.
 */
export const AgentChatPanel: React.FC<AgentChatPanelProps> = ({
  chat,
  agent,
  agentName,
  agentJob,
  aboutOpen,
  onAboutOpenChange,
  conversations,
  companies,
  currentCompanyId,
  onAgentSkillsUpdated,
  onAgentUpdated,
  onOpenSchedules,
  onOpenSettings,
  grace,
  approvalsOpen,
  onApprovalsOpenChange,
  currentInstructions,
  serverUrl = "https://maxp.online",
  libraryScope,
  layoutMode = "pro",
  enableSuggestions = true,
  enableRepeatOffers = true,
}) => {
  const {
    sessions,
    activeId,
    messages,
    pending,
    mode,
    setMode,
    input,
    setInput,
    attachments,
    setAttachments,
    sending,
    stopping,
    reconnecting,
    waitingForNetwork,
    interrupted,
    checkInterrupted,
    decidingId,
    failedText,
    elapsed,
    linkProblem,
    retryLink,
    applySession,
    newSession,
    sendMessage,
    stopGeneration,
    decideApproval,
    sendFeedback,
    queuedPrompts,
    liveTodoPlan,
    clearLiveTodoPlan,
    clarifyBatch,
    clearClarifyBatch,
    enqueuePrompt,
    removeQueuedPrompt,
    clearQueue,
    steerNow,
  } = chat;

  const { addFiles } = useAttachments(attachments, setAttachments);
  const [toolTab, setToolTab] = useState<ToolPanelTab | null>(null);
  const [policyDraft, setPolicyDraft] = useState<UnifiedApprovalDraft | null>(null);
  const [replyTo, setReplyTo] = useState<MessageQuote | null>(null);
  const [dismissedRepeatFor, setDismissedRepeatFor] = useState<string | null>(null);
  const [voiceMode, setVoiceMode] = useState(false);
  const [planMode, setPlanMode] = useState(false);
  const [awaitingPlanApproval, setAwaitingPlanApproval] = useState(false);
  const pinScope = `${agent.id}:${activeId ?? "new"}`;
  const [pinnedContext, setPinnedContext] = useState<PinnedContextItem[]>(() => loadPinnedContext(`${agent.id}:${activeId ?? "new"}`));
  const [showJumpBottom, setShowJumpBottom] = useState(false);
  const [pendingForkText, setPendingForkText] = useState<string | null>(null);
  const spokenMsgIdRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stickRef = useRef(true);

  useEffect(() => {
    setPolicyDraft(null);
    setReplyTo(null);
    setAwaitingPlanApproval(false);
    setPinnedContext(loadPinnedContext(`${agent.id}:${activeId ?? "new"}`));
  }, [agent.id, activeId]);

  useEffect(() => {
    if (pendingForkText === null || activeId !== null || sending) return;
    const textToSend = pendingForkText;
    setPendingForkText(null);
    void sendMessage(textToSend, { keepDraft: false });
  }, [activeId, pendingForkText, sendMessage, sending]);

  // Dismiss the repeat-task offer as soon as the user starts typing their next message.
  useEffect(() => {
    if (input.trim() && lastAgentMsgId) setDismissedRepeatFor(lastAgentMsgId);
  }, [input]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
      stickRef.current = dist < 80;
      setShowJumpBottom(dist > 180);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  // Another conversation opens on its latest message, wherever the last one was left.
  useEffect(() => {
    stickRef.current = true;
    setShowJumpBottom(false);
  }, [activeId]);

  useEffect(() => {
    if (!stickRef.current || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, pending, sending]);

  const starters = useMemo(() => getStartersForAgent(agent.role, mode), [agent.role, mode]);
  const lastAgentMsg = useMemo(() => [...messages].reverse().find((m) => m.role === "agent") ?? null, [messages]);
  const lastAgentMsgId = lastAgentMsg?.id ?? null;
  const lastUserMsg = useMemo(() => [...messages].reverse().find((m) => m.role === "user") ?? null, [messages]);
  const turns = useMemo(() => toTurns(messages), [messages]);
  const artifacts = useMemo(() => extractArtifacts(messages), [messages]);
  const questions = useMemo(() => turns.flatMap(({ question }) => (question ? [{ id: question.id, text: question.text }] : [])), [turns]);
  const panelOpen = approvalsOpen && pending.length > 0;
  const showToolPanel = !panelOpen && toolTab !== null;
  const mood = sending ? "busy" : pending.length ? "waiting" : "ready";

  const ghostSuggestion = useMemo(
    () =>
      !sending && lastAgentMsg && !lastAgentMsg.streaming
        ? suggestNextPromptFromReply(lastAgentMsg.text, artifacts.some((a) => a.kind === "table"))
        : null,
    [artifacts, lastAgentMsg, sending],
  );

  const repeatOfferInstruction = useMemo(() => {
    if (!enableRepeatOffers || sending || !lastAgentMsg || lastAgentMsg.streaming || !lastUserMsg) return null;
    if (dismissedRepeatFor === lastAgentMsg.id) return null;
    return detectRepeatableTask(lastUserMsg.text, lastAgentMsg.text);
  }, [dismissedRepeatFor, enableRepeatOffers, lastAgentMsg, lastUserMsg, sending]);

  // Persist extracted artifacts to the company Library catalog.
  useEffect(() => {
    if (!libraryScope || !artifacts.length || sending) return;
    upsertLibraryArtifacts(
      libraryScope,
      artifacts.map((art) => ({
        ...art,
        agentId: agent.id,
        agentName,
        sessionId: activeId,
        createdAt: lastAgentMsg?.at || new Date().toISOString(),
      })),
    );
  }, [activeId, agent.id, agentName, artifacts, lastAgentMsg?.at, libraryScope, sending]);

  // Voice mode: read finished agent replies aloud using Web Speech Synthesis (interruptible).
  useEffect(() => {
    if (!voiceMode || sending || !lastAgentMsg || lastAgentMsg.streaming || !lastAgentMsg.text) return;
    if (spokenMsgIdRef.current === lastAgentMsg.id) return;
    spokenMsgIdRef.current = lastAgentMsg.id;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const plain = lastAgentMsg.text.replace(/```[\s\S]*?```/g, " ").replace(/[*#_`>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 600);
      if (!plain) return;
      const utter = new SpeechSynthesisUtterance(plain);
      utter.lang = /[\u0600-\u06FF]/.test(plain) ? "ar-EG" : "en-US";
      window.speechSynthesis.speak(utter);
    } catch {
      /* speech unavailable */
    }
  }, [lastAgentMsg, sending, voiceMode]);

  const cancelSpeech = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  useEffect(() => {
    if (!voiceMode) cancelSpeech();
  }, [voiceMode]);

  // Auto-barge-in: starting to type cancels active TTS read-aloud immediately.
  useEffect(() => {
    if (voiceMode && input.trim()) cancelSpeech();
  }, [input, voiceMode]);

  const jumpToExcerpt = (excerpt: string) => {
    const clean = excerpt.trim().slice(0, 40);
    const match = messages.find((m) => m.text.replace(/\s+/g, " ").includes(clean));
    if (!match || !scrollRef.current) return;
    const node = scrollRef.current.querySelector(`[data-msg-id="${CSS.escape(match.id)}"]`);
    node?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleSendWithQuote = () => {
    const rawTrimmed = input.trim();
    if (mode === "manager" && isReviewSlashCommand(rawTrimmed)) {
      const note = stripReviewSlashPrefix(rawTrimmed);
      const targetText = lastAgentMsg?.text || "";
      const reviewPrompt = prependPinnedContextBlock(pinnedContext, buildIndependentReviewPrompt(targetText, note));
      setReplyTo(null);
      setInput("");
      setAwaitingPlanApproval(false);
      void sendMessage(reviewPrompt, { keepDraft: false });
      return;
    }
    const usePlanMode = mode === "manager" && (planMode || isPlanSlashCommand(rawTrimmed));
    if (usePlanMode) {
      const baseText = replyTo && rawTrimmed ? formatQuotedMessage(replyTo, rawTrimmed) : rawTrimmed;
      const wrapped = prependPinnedContextBlock(pinnedContext, buildPlanModePrompt(baseText));
      setReplyTo(null);
      setInput("");
      setAwaitingPlanApproval(true);
      void sendMessage(wrapped, { keepDraft: false });
      return;
    }
    setAwaitingPlanApproval(false);
    if ((replyTo || pinnedContext.length > 0) && rawTrimmed) {
      const withQuote = replyTo ? formatQuotedMessage(replyTo, rawTrimmed) : rawTrimmed;
      const combined = prependPinnedContextBlock(pinnedContext, withQuote);
      setReplyTo(null);
      setInput("");
      void sendMessage(combined, { keepDraft: false });
      return;
    }
    setReplyTo(null);
    void sendMessage();
  };

  const handleTogglePinMessage = (msg: UnifiedChatMessage) => {
    const res = togglePinnedContextItem(pinScope, { id: msg.id, text: msg.text, author: agentName });
    setPinnedContext(res.items);
  };

  const handleUnpinContext = (id: string) => {
    const next = pinnedContext.filter((p) => p.id !== id);
    savePinnedContext(pinScope, next);
    setPinnedContext(next);
  };

  const handleClearPinnedContext = () => {
    savePinnedContext(pinScope, []);
    setPinnedContext([]);
  };

  const handleExecuteApprovedPlan = () => {
    setPlanMode(false);
    setAwaitingPlanApproval(false);
    void sendMessage(buildExecuteApprovedPlanPrompt(liveTodoPlan), { keepDraft: false });
  };

  const handleEditAndBranch = (_messageId: string, editedText: string) => {
    const currentTitle = sessions.find((s) => s.id === activeId)?.title;
    const forked = formatForkedMessage(editedText, currentTitle);
    newSession();
    setPendingForkText(forked);
  };

  const handleAttachBrowser = (payload: BrowserAttachmentPayload) => {
    if (payload.screenshotDataUrl) {
      setAttachments((prev) => [
        ...prev,
        {
          id: `browser-pin-${Date.now()}`,
          type: "image",
          mimeType: "image/jpeg",
          name: `page-pin-${new Date().toLocaleTimeString("en-GB").replace(/:/g, "-")}.jpg`,
          dataUrl: payload.screenshotDataUrl as string,
        },
      ]);
    }
    const contextBlock = `[ملاحظة من المتصفح الحي — ${payload.title} (${payload.url})]\n${payload.note}`;
    setInput((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${contextBlock}` : contextBlock));
    inputRef.current?.focus();
  };

  const handleAttachLocalFile = (relativePath: string, content: string) => {
    const block = `\n[ملف من المجلد المحلي: ${relativePath}]\n\`\`\`\n${content.slice(0, 4000)}\n\`\`\`\n`;
    setInput((prev) => `${prev}${block}`);
    inputRef.current?.focus();
  };

  const toggleToolTab = (next: ToolPanelTab) => {
    setToolTab((prev) => (prev === next ? null : next));
  };

  const scrollToBottom = () => {
    if (!scrollRef.current) return;
    stickRef.current = true;
    setShowJumpBottom(false);
    scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  };

  const scheduleDecision = (item: UnifiedApprovalDraft, ok: boolean, reason?: string) =>
    grace.schedule([item.id], `${ok ? "سيُنفَّذ" : "سيُرفض"} بعد 5 ثوانٍ: ${approvalToolLabel(item.tool, item.args)}`, () =>
      decideApproval(item, ok, reason),
    );

  return (
    <div dir="rtl" className="flex min-h-0 min-w-0 flex-1 flex-col bg-frame-stage">
      <div className="relative flex min-h-0 flex-1">
        <FileDrop onFiles={(files) => void addFiles(files)} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {!panelOpen && (
            <div className="absolute end-3 top-2.5 z-20 flex items-center gap-1 rounded-xl border border-border/60 bg-frame-stage/90 p-1 shadow-2xs max-[1180px]:hidden">
              <Tip label="المتصفح الحي المدمج والتأشير" side="bottom">
                <button
                  type="button"
                  onClick={() => toggleToolTab("browser")}
                  aria-label="المتصفح الحي"
                  aria-pressed={toolTab === "browser"}
                  className={cn(
                    "instant-hover inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[12px] cursor-pointer",
                    toolTab === "browser"
                      ? "bg-petrol-tint font-medium text-petrol"
                      : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  <Globe className="size-3.5" />
                  <span>المتصفح</span>
                </button>
              </Tip>
              <Tip label="لوحة المخرجات والملفات" side="bottom">
                <button
                  type="button"
                  onClick={() => toggleToolTab("artifacts")}
                  aria-label="المخرجات والملفات"
                  aria-pressed={toolTab === "artifacts"}
                  className={cn(
                    "instant-hover inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[12px] cursor-pointer",
                    toolTab === "artifacts"
                      ? "bg-petrol-tint font-medium text-petrol"
                      : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  <Layers className="size-3.5" />
                  {artifacts.length > 0 && <span className="font-mono text-[11px] tabular-nums">{artifacts.length}</span>}
                </button>
              </Tip>
              {layoutMode === "pro" && (
                <Tip label="ملفات المجلد المحلي" side="bottom">
                  <button
                    type="button"
                    onClick={() => toggleToolTab("files")}
                    aria-label="ملفات المجلد المحلي"
                    aria-pressed={toolTab === "files"}
                    className={cn(
                      "instant-hover inline-flex size-7 items-center justify-center rounded-lg cursor-pointer",
                      toolTab === "files"
                        ? "bg-petrol-tint text-petrol"
                        : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                    )}
                  >
                    <FolderOpen className="size-3.5" />
                  </button>
                </Tip>
              )}
              <Tip label="معلومات الوكيل" shortcut="Ctrl I" side="bottom">
                <button
                  type="button"
                  onClick={() => {
                    if (toolTab) setToolTab(null);
                    onAboutOpenChange(!aboutOpen);
                  }}
                  aria-label={`${aboutOpen ? "إخفاء" : "عرض"} معلومات ${agentName}`}
                  aria-pressed={!showToolPanel && aboutOpen}
                  className={cn(
                    "instant-hover inline-flex size-7 items-center justify-center rounded-lg cursor-pointer",
                    !showToolPanel && aboutOpen
                      ? "bg-surface-hover text-foreground"
                      : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  <PanelLeft className="size-3.5" />
                </button>
              </Tip>
            </div>
          )}
          <TimelineRail questions={questions} scrollRef={scrollRef} />
          <div ref={scrollRef} role="region" aria-label="رسائل المحادثة" className="min-h-0 flex-1 overflow-y-auto px-12">
            {messages.length === 0 && linkProblem ? (
              <div role="alert" className={`${COLUMN} flex flex-col items-start gap-4 pt-16`}>
                <h2 className="text-lg font-semibold text-foreground">
                  {linkProblem === "missing" ? "المحادثة غير موجودة" : "تعذر تحميل المحادثة"}
                </h2>
                <div className="flex flex-wrap gap-2">
                  {linkProblem === "failed" && <Button onClick={retryLink}>إعادة المحاولة</Button>}
                  {sessions[0] && <Button onClick={() => applySession(sessions[0] ?? null)}>آخر محادثة</Button>}
                  <Button variant="outline" onClick={() => applySession(null)}>
                    محادثة جديدة
                  </Button>
                </div>
              </div>
            ) : messages.length === 0 ? (
              <div className={`${COLUMN} flex min-h-full flex-col justify-end pb-6`}>
                <AgentFace agent={agent} size={72} />
                <h2 className="mt-4 text-2xl font-semibold leading-tight text-foreground">{agentName}</h2>
                <p className="mt-0.5 text-[15px] text-muted-foreground">{agentJob}</p>
                <ul className="mt-6 flex flex-col items-start gap-2">
                  {starters.map((starter) => (
                    <li key={starter}>
                      <button
                        type="button"
                        onClick={() => {
                          setInput(starter);
                          inputRef.current?.focus();
                        }}
                        className="rounded-xl border border-border/70 px-4 py-2 text-start text-[15px] text-foreground transition-[background-color,border-color,transform] cursor-pointer hover:border-petrol/40 hover:bg-petrol-tint active:scale-[0.98]"
                      >
                        {starter}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className={`${COLUMN} space-y-6 pb-6`}>
                {turns.map(({ id, question, rest }) => (
                  <section key={id} data-turn={id} className="space-y-4">
                    {question && (
                      <div className="sticky top-0 z-10 bg-frame-stage pb-1 pt-4">
                        <UnifiedMessageBubble
                          message={question}
                          onReply={(q) => {
                            setReplyTo(q);
                            inputRef.current?.focus();
                          }}
                          onEditAndBranch={handleEditAndBranch}
                          onJumpToExcerpt={jumpToExcerpt}
                        />
                        <div className="sticky-prompt-fade pointer-events-none h-3 -mb-3" aria-hidden="true" />
                      </div>
                    )}
                    {rest.map((msg) => (
                      <UnifiedMessageBubble
                        key={msg.id}
                        message={msg}
                        agentName={agentName}
                        face={<AgentFace agent={agent} size={28} mood={msg.streaming ? "busy" : "ready"} />}
                        isLastAgentMessage={msg.id === lastAgentMsgId}
                        onQuickAction={(prompt) => void sendMessage(prompt)}
                        onFeedback={sendFeedback}
                        onReply={(q) => {
                          setReplyTo(q);
                          inputRef.current?.focus();
                        }}
                        onJumpToExcerpt={jumpToExcerpt}
                        onOpenSettings={onOpenSettings}
                        pinned={pinnedContext.some((p) => p.id === msg.id)}
                        onTogglePin={() => handleTogglePinMessage(msg)}
                        onIndependentReview={
                          mode === "manager" && msg.role === "agent"
                            ? () => void sendMessage(buildIndependentReviewPrompt(msg.text), { keepDraft: false })
                            : undefined
                        }
                      />
                    ))}
                  </section>
                ))}
                {/* A turn pinned to another conversation keeps running; only its own chat shows the shimmer status. */}
                {sending && messages.some((message) => message.streaming) && (
                  <div role="status" className="flex items-center gap-2 ps-10 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin text-petrol" />
                    <span className="thinking-shimmer font-medium">
                      {stopping
                        ? "جاري الإيقاف…"
                        : reconnecting
                          ? waitingForNetwork
                            ? "انقطع الإنترنت — بانتظار عودة الشبكة لاستكمال الرد تلقائيًا…"
                            : "اتصالك انقطع — جاري استكمال الرد من حيث توقف…"
                          : "جاري تجهيز الرد…"}
                    </span>
                    {elapsed > 0 && <span className="font-mono text-[12px] tabular-nums text-petrol">{elapsed} ث</span>}
                  </div>
                )}
              </div>
            )}
          </div>

          {showJumpBottom && (
            <div className="pointer-events-none absolute inset-x-0 bottom-[132px] z-20 flex justify-center">
              <button
                type="button"
                onClick={scrollToBottom}
                aria-label="العودة لآخر رسالة"
                className="surface-elevated instant-hover pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium text-foreground hover:text-petrol cursor-pointer"
              >
                <ArrowDown className="size-3.5 text-petrol" />
                <span>العودة لآخر رسالة</span>
              </button>
            </div>
          )}

          <div className="shrink-0 px-12 pb-4 pt-2">
            <div className={`${COLUMN} space-y-2`}>
              {repeatOfferInstruction && lastAgentMsgId && (
                <RepeatTaskOfferCard
                  agentId={agent.id}
                  instruction={repeatOfferInstruction}
                  onOpenSchedules={onOpenSchedules}
                  onDismiss={() => setDismissedRepeatFor(lastAgentMsgId)}
                />
              )}
              {failedText && !sending && (
                <Notice tone="error" text="لم يُرسل — تعذر وصول الرسالة الأخيرة" action="إعادة الإرسال" onAction={() => void sendMessage(failedText)} />
              )}
              {interrupted && !sending && (
                <Notice
                  tone="warning"
                  text="النتيجة غير مؤكدة — انقطع الاتصال وقد يكون الوكيل نفّذ الطلب"
                  action="تحديث المحادثة"
                  onAction={() => void checkInterrupted()}
                />
              )}
              {!panelOpen && pending.length > 0 && (
                <ApprovalCardStack
                  pending={pending}
                  busyIds={decidingId ? [...grace.ids, decidingId] : grace.ids}
                  currentInstructions={currentInstructions}
                  onDecide={scheduleDecision}
                  onAlways={(item) => setPolicyDraft(item)}
                  onExpandAll={() => onApprovalsOpenChange(true)}
                />
              )}
              {clarifyBatch && (
                <ClarifyBatchCard
                  batch={clarifyBatch}
                  sending={sending}
                  onSubmit={(formatted) => {
                    clearClarifyBatch();
                    void sendMessage(formatted, { keepDraft: false });
                  }}
                  onDismiss={clearClarifyBatch}
                />
              )}
              {liveTodoPlan && (
                <LiveTodoPlanBar
                  plan={liveTodoPlan}
                  awaitingExecution={awaitingPlanApproval && !sending}
                  sending={sending}
                  onExecutePlan={handleExecuteApprovedPlan}
                  onDismiss={clearLiveTodoPlan}
                />
              )}
              <ContextStatusStrip
                pins={pinnedContext}
                telemetry={lastAgentMsg?.telemetry}
                onUnpin={handleUnpinContext}
                onClearPins={handleClearPinnedContext}
              />
              <PromptQueuePanel
                items={queuedPrompts}
                onSteer={(item) => steerNow(item.text, item.id)}
                onRemove={removeQueuedPrompt}
                onClear={clearQueue}
              />
              <UnifiedChatComposer
                agentName={agentName}
                mode={mode}
                onModeChange={setMode}
                input={input}
                setInput={setInput}
                attachments={attachments}
                setAttachments={setAttachments}
                sending={sending}
                stopping={stopping}
                onSend={handleSendWithQuote}
                onStop={() => void stopGeneration()}
                onEnqueue={enqueuePrompt}
                onSteer={(text) => steerNow(text)}
                onVoiceBargeIn={cancelSpeech}
                inputRef={inputRef}
                replyTo={replyTo}
                onClearReply={() => setReplyTo(null)}
                ghostSuggestion={ghostSuggestion}
                enableSuggestions={enableSuggestions}
                layoutMode={layoutMode}
                voiceMode={voiceMode}
                onToggleVoiceMode={() => setVoiceMode((v) => !v)}
                planMode={planMode}
                onTogglePlanMode={() => setPlanMode((v) => !v)}
              />
            </div>
          </div>
        </FileDrop>

        {panelOpen && (
          <ApprovalsPanel
            pending={pending}
            busyIds={decidingId ? [...grace.ids, decidingId] : grace.ids}
            currentInstructions={currentInstructions}
            onDecide={scheduleDecision}
            onAlways={(item) => setPolicyDraft(item)}
            onClose={() => onApprovalsOpenChange(false)}
          />
        )}
        {showToolPanel && toolTab && (
          <WorkspaceToolPanel
            tab={toolTab}
            onTabChange={setToolTab}
            onClose={() => setToolTab(null)}
            artifacts={artifacts}
            serverUrl={serverUrl}
            onAttachBrowser={handleAttachBrowser}
            onAttachLocalFile={handleAttachLocalFile}
            onOpenSettings={onOpenSettings}
          />
        )}
        {!panelOpen && !showToolPanel && aboutOpen && (
          <AgentPanel
            agent={agent}
            name={agentName}
            job={agentJob}
            mood={mood}
            companies={companies}
            currentCompanyId={currentCompanyId}
            onAgentSkillsUpdated={onAgentSkillsUpdated}
            onAgentUpdated={onAgentUpdated}
            onOpenSchedules={onOpenSchedules}
          >
            {conversations}
          </AgentPanel>
        )}
      </div>
      <TrustPolicyDialog
        open={Boolean(policyDraft)}
        onClose={() => setPolicyDraft(null)}
        tool={policyDraft?.tool ?? ""}
        label={policyDraft ? approvalToolLabel(policyDraft.tool, policyDraft.args) : ""}
        agentId={agent.id}
        agentName={agentName}
        saveLabel="تفعيل واعتماد هذا الطلب"
        onSaved={() => {
          if (policyDraft) scheduleDecision(policyDraft, true);
        }}
      />
    </div>
  );
};

const Notice: React.FC<{ tone: "error" | "warning"; text: string; action: string; onAction: () => void }> = ({
  tone,
  text,
  action,
  onAction,
}) => (
  <div
    className={`flex items-center gap-3 rounded-xl py-2 pe-2 ps-3.5 text-sm ${
      tone === "error" ? "bg-destructive/10 text-destructive" : "bg-warning/10 text-warning"
    }`}
  >
    <span className="min-w-0 flex-1 truncate">{text}</span>
    <Button variant="outline" className="text-[13px] text-foreground" onClick={onAction}>
      <RotateCcw className="size-3.5" />
      {action}
    </Button>
  </div>
);
