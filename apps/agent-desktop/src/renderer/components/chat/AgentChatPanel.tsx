import React, { useEffect, useMemo, useRef, useState } from "react";
import { Layers, Loader2, PanelLeft, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AgentRecord, CompanyOption, LayoutMode } from "@shared/contract";
import { AgentFace } from "@/components/agents/AgentFace";
import { TrustPolicyDialog } from "@/components/approvals/TrustPolicyDialog";
import type { Grace } from "@/hooks/useGrace";
import { upsertLibraryArtifacts } from "@/lib/libraryStore";
import { approvalToolLabel } from "./approvalDetails";
import { AgentPanel } from "./AgentPanel";
import { ApprovalsBar, ApprovalsPanel } from "./ApprovalsPanel";
import { ArtifactsPane, extractArtifacts } from "./ArtifactsPane";
import { CreditsPopover } from "./CreditsPopover";
import { FileDrop } from "./FileDrop";
import { suggestNextPromptFromReply } from "./promptSuggestions";
import { detectRepeatableTask, RepeatTaskOfferCard } from "./RepeatTaskOfferCard";
import { getStartersForAgent } from "./roleStarters";
import { TimelineRail } from "./TimelineRail";
import { UnifiedChatComposer } from "./UnifiedChatComposer";
import { formatQuotedMessage, UnifiedMessageBubble, type MessageQuote } from "./UnifiedMessageBubble";
import { useAttachments } from "./useAttachments";
import type { AgentChatController } from "./useAgentChat";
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
    sendMessage,
    stopGeneration,
    decideApproval,
    sendFeedback,
  } = chat;

  const { addFiles } = useAttachments(attachments, setAttachments);
  const [artifactsOpen, setArtifactsOpen] = useState(false);
  const [policyDraft, setPolicyDraft] = useState<UnifiedApprovalDraft | null>(null);
  const [replyTo, setReplyTo] = useState<MessageQuote | null>(null);
  const [dismissedRepeatFor, setDismissedRepeatFor] = useState<string | null>(null);
  const [voiceMode, setVoiceMode] = useState(false);
  const spokenMsgIdRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stickRef = useRef(true);

  useEffect(() => {
    setPolicyDraft(null);
    setReplyTo(null);
  }, [agent.id, activeId]);

  // Dismiss the repeat-task offer as soon as the user starts typing their next message.
  useEffect(() => {
    if (input.trim() && lastAgentMsgId) setDismissedRepeatFor(lastAgentMsgId);
  }, [input]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  // Another conversation opens on its latest message, wherever the last one was left.
  useEffect(() => {
    stickRef.current = true;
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
  const showArtifacts = !panelOpen && artifactsOpen && artifacts.length > 0;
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

  useEffect(() => {
    if (!voiceMode && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, [voiceMode]);

  const jumpToExcerpt = (excerpt: string) => {
    const clean = excerpt.trim().slice(0, 40);
    const match = messages.find((m) => m.text.replace(/\s+/g, " ").includes(clean));
    if (!match || !scrollRef.current) return;
    const node = scrollRef.current.querySelector(`[data-msg-id="${CSS.escape(match.id)}"]`);
    node?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleSendWithQuote = () => {
    if (replyTo && input.trim()) {
      const combined = formatQuotedMessage(replyTo, input.trim());
      setReplyTo(null);
      setInput("");
      void sendMessage(combined, { keepDraft: false });
      return;
    }
    setReplyTo(null);
    void sendMessage();
  };

  const scheduleDecision = (item: UnifiedApprovalDraft, ok: boolean, reason?: string) =>
    grace.schedule([item.id], `${ok ? "سيُنفَّذ" : "سيُرفض"} بعد 5 ثوانٍ: ${approvalToolLabel(item.tool, item.args)}`, () =>
      decideApproval(item, ok, reason),
    );

  return (
    <div dir="rtl" className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <div className="relative flex min-h-0 flex-1">
        <FileDrop onFiles={(files) => void addFiles(files)} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {!panelOpen && (
            <div className="absolute end-2 top-2 z-20 flex items-center gap-1 max-[1180px]:hidden">
              {layoutMode === "pro" && <CreditsPopover serverUrl={serverUrl} />}
              {artifacts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setArtifactsOpen((v) => !v)}
                  aria-label="المخرجات والملفات"
                  aria-pressed={showArtifacts}
                  title="لوحة المخرجات (Artifacts)"
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground"
                >
                  <Layers className="size-4" />
                  <span>{artifacts.length}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onAboutOpenChange(!aboutOpen)}
                aria-label={`${aboutOpen ? "إخفاء" : "عرض"} معلومات ${agentName}`}
                aria-pressed={aboutOpen}
                title="معلومات الوكيل (Ctrl I)"
                className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground"
              >
                <PanelLeft className="size-4" />
              </button>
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
                      <div className="sticky top-0 z-10 bg-surface pb-1.5 pt-4">
                        <UnifiedMessageBubble
                          message={question}
                          onReply={(q) => {
                            setReplyTo(q);
                            inputRef.current?.focus();
                          }}
                          onJumpToExcerpt={jumpToExcerpt}
                        />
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
                      />
                    ))}
                  </section>
                ))}
                {/* A turn pinned to another conversation keeps running; only its own chat shows the spinner. */}
                {sending && messages.some((message) => message.streaming) && (
                  <div role="status" className="flex items-center gap-2 ps-10 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin text-petrol" />
                    <span>
                      {stopping
                        ? "جاري الإيقاف…"
                        : reconnecting
                          ? waitingForNetwork
                            ? "انقطع الإنترنت — بانتظار عودة الشبكة لاستكمال الرد تلقائيًا…"
                            : "اتصالك انقطع — جاري استكمال الرد من حيث توقف…"
                          : "جاري تجهيز الرد…"}
                    </span>
                    {elapsed > 0 && <span className="tabular-nums">{elapsed} ث</span>}
                  </div>
                )}
              </div>
            )}
          </div>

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
              {!panelOpen && <ApprovalsBar pending={pending} onOpen={() => onApprovalsOpenChange(true)} />}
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
                inputRef={inputRef}
                replyTo={replyTo}
                onClearReply={() => setReplyTo(null)}
                ghostSuggestion={ghostSuggestion}
                enableSuggestions={enableSuggestions}
                layoutMode={layoutMode}
                voiceMode={voiceMode}
                onToggleVoiceMode={() => setVoiceMode((v) => !v)}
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
        {showArtifacts && <ArtifactsPane artifacts={artifacts} onClose={() => setArtifactsOpen(false)} />}
        {!panelOpen && !showArtifacts && aboutOpen && (
          <AgentPanel
            agent={agent}
            name={agentName}
            job={agentJob}
            mood={mood}
            companies={companies}
            currentCompanyId={currentCompanyId}
            onAgentSkillsUpdated={onAgentSkillsUpdated}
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
