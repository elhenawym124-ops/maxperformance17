import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bot, Layers, Loader2, MessageSquare, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getAgentToolLabel } from "@/lib/agentLabels";
import { ArtifactsPane, extractArtifacts } from "./ArtifactsPane";
import { getStartersForAgent } from "./roleStarters";
import { useUnifiedAgentChat } from "./useUnifiedAgentChat";
import { TelegramSecureSetupCard } from "./TelegramSecureSetupCard";
import { UnifiedApprovalCard } from "./UnifiedApprovalCard";
import { UnifiedMessageBubble } from "./UnifiedMessageBubble";
import { UnifiedChatComposer } from "./UnifiedChatComposer";
import { ChatModeSwitch } from "./ChatModeSwitch";
import { ChatSessionMenu } from "./ChatSessionMenu";
import { relativeAr } from "./relativeTime";
import type { AgentChatNav, UnifiedInstructionSnapshot } from "./types";

export interface UnifiedAgentChatProps {
  agentId: string;
  agentName: string;
  agentRole?: string;
  /** Compact mode when docked as Split-Pane Workbench beside config tabs. */
  compact?: boolean;
  /** Current SOUL/AGENTS/TOOLS/PERSONA text for Before/After Diff in approval cards. */
  currentInstructions?: UnifiedInstructionSnapshot;
  onRefresh?: () => void;
  onClosePane?: () => void;
  /** Keep the conversation alive without drawing it, so the page sidebar can still list it. */
  hidden?: boolean;
  /** Receives the conversation list and its actions; null once this agent's chat unmounts. */
  onNavChange?: (nav: AgentChatNav | null) => void;
  /** Optional agent picker rendered in the composer's context bar. */
  agentSwitcher?: React.ReactNode;
}

export const UnifiedAgentChat: React.FC<UnifiedAgentChatProps> = ({
  agentId,
  agentName,
  agentRole,
  compact = false,
  currentInstructions,
  onRefresh,
  onClosePane,
  hidden = false,
  onNavChange,
  agentSwitcher,
}) => {
  const {
    sessions,
    activeId,
    activeSession,
    messages,
    pending,
    mode,
    setMode,
    input,
    setInput,
    attachments,
    setAttachments,
    sending,
    reconnecting,
    activeToolName,
    decidingId,
    historyReady,
    failedText,
    elapsed,
    linkProblem,
    retryLink,
    applySession,
    sendMessage,
    stopGeneration,
    stopping,
    decideApproval,
    renameSession,
    deleteSession,
    submitFeedback,
    telegramSetupOpen,
    telegramSecurityBlocked,
    closeTelegramSetup,
  } = useUnifiedAgentChat({ agentId, syncUrl: !compact, onRefresh });

  const nav = useMemo<AgentChatNav>(
    () => ({
      ready: historyReady,
      sessions,
      activeId,
      open: applySession,
      rename: renameSession,
      remove: deleteSession,
    }),
    [historyReady, sessions, activeId, applySession, renameSession, deleteSession],
  );
  useEffect(() => onNavChange?.(nav), [nav, onNavChange]);
  useEffect(() => () => onNavChange?.(null), [onNavChange]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const stickRef = useRef(true);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [hidden]);

  // Another conversation, or the pane coming back: start from its latest message.
  useEffect(() => {
    stickRef.current = true;
  }, [activeId, hidden, compact]);

  useEffect(() => {
    if (!stickRef.current || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, pending, sending, hidden, compact]);

  const starters = useMemo(() => getStartersForAgent(agentRole, mode), [agentRole, mode]);
  const [artifactsOpen, setArtifactsOpen] = useState(false);
  const artifacts = useMemo(() => extractArtifacts(messages), [messages]);
  const showArtifacts = artifactsOpen && artifacts.length > 0;

  const lastAgentMsgId = useMemo(() => {
    const last = [...messages].reverse().find((m) => m.role === "agent");
    return last?.id || null;
  }, [messages]);

  if (hidden) return null;

  const pendingBadge = pending.length > 0 && (
    <span className="ms-auto shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-warning">
      {pending.length} بانتظار الاعتماد
    </span>
  );
  const sessionMeta = activeSession && (
    <span className="tabular-nums">
      {activeSession.messageCount} رسالة · آخر تحديث {relativeAr(activeSession.updatedAt)}
    </span>
  );

  return (
    <div dir="rtl" className="flex min-h-0 min-w-0 flex-1 flex-row max-md:flex-col">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {compact && (
          <>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/70 px-2 py-1.5">
              <ChatSessionMenu
                sessions={sessions}
                activeId={activeId}
                activeSession={activeSession}
                applySession={applySession}
                renameSession={renameSession}
                deleteSession={deleteSession}
              />
              <div className="ms-auto flex items-center gap-1">
                <div className="rounded-lg bg-muted/60 p-0.5">
                  <ChatModeSwitch mode={mode} onChange={setMode} />
                </div>
                {onClosePane && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7 text-muted-foreground hover:text-foreground"
                    onClick={onClosePane}
                    aria-label="إغلاق اللوحة الجانبية"
                  >
                    <X className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
            {(sessionMeta || pendingBadge) && (
              <div className="flex shrink-0 items-center gap-2 border-b border-border/60 px-2.5 py-1 text-[10.5px] text-muted-foreground">
                {sessionMeta}
                {pendingBadge}
              </div>
            )}
          </>
        )}

        {/* Messages Timeline */}
        <div
          ref={scrollRef}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto",
            compact ? "space-y-3 p-3" : "space-y-5 px-3 py-4 sm:px-6 lg:px-22",
          )}
        >
          {messages.length === 0 && linkProblem ? (
            <div role="alert" className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
              <h3 className="text-sm font-semibold text-foreground">
                {linkProblem === "missing" ? "المحادثة غير موجودة" : "تعذر تحميل المحادثة"}
              </h3>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {linkProblem === "failed" && (
                  <Button size="sm" onClick={retryLink}>
                    إعادة المحاولة
                  </Button>
                )}
                {sessions[0] && (
                  <Button size="sm" onClick={() => applySession(sessions[0] ?? null)}>
                    آخر محادثة
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => applySession(null)}>
                  محادثة جديدة
                </Button>
              </div>
            </div>
          ) : messages.length === 0 && !historyReady ? (
            <Loader2 className="mx-auto mt-10 size-5 animate-spin text-muted-foreground" aria-label="جاري التحميل" />
          ) : messages.length === 0 ? (
            <div className="mx-auto flex min-h-full w-full max-w-[880px] flex-col">
              <div className="flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center">
                <span
                  aria-hidden="true"
                  className="grid size-16 place-items-center rounded-2xl bg-primary/10 text-2xl font-bold text-primary"
                >
                  {agentName.trim().charAt(0) || "و"}
                </span>
                <h3 className={cn("font-semibold text-foreground", compact ? "text-base" : "text-xl sm:text-2xl")}>
                  {agentName}
                </h3>
              </div>
              <div className="space-y-0.5">
                {starters.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => {
                      setInput(starter);
                      inputRef.current?.focus();
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-start text-[13px] text-foreground/80 transition-colors hover:bg-muted/60 hover:text-foreground active:scale-[0.99]"
                  >
                    <MessageSquare className="size-4 shrink-0 text-primary stroke-[1.5]" />
                    <span>{starter}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {!compact && activeSession && (
                <div className="mx-auto w-full max-w-[880px] text-center text-[11px] text-muted-foreground">
                  <p className="truncate text-xs font-medium text-foreground/80" dir="auto">
                    {activeSession.title}
                  </p>
                  {sessionMeta}
                </div>
              )}
              {messages.map((msg) => (
                <UnifiedMessageBubble
                  key={msg.id}
                  message={msg}
                  agentName={agentName}
                  isLastAgentMessage={msg.id === lastAgentMsgId}
                  onQuickAction={(prompt) => void sendMessage(prompt)}
                  onFeedback={submitFeedback}
                />
              ))}
            </>
          )}

          {sending && (
            <div className="mx-auto flex max-w-[880px] items-center gap-2 px-1 text-[11px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" />
              <span>
                {stopping
                  ? "جاري الإيقاف…"
                  : reconnecting
                    ? "اتصالك انقطع — جاري استكمال الرد من حيث توقف…"
                    : activeToolName
                      ? `جاري تنفيذ: ${getAgentToolLabel(activeToolName)}…`
                      : "جاري التفكير وتجهيز الرد…"}
              </span>
              {elapsed > 0 && <span className="font-mono tabular-nums">({elapsed}s)</span>}
            </div>
          )}
        </div>

        {/* Composer + Retry + Approval Cards. The copilot button floats in the bottom end
            corner from lg up: both modes keep that corner free so it never covers "send". */}
        <div
          className={cn(
            "mx-auto w-full shrink-0 space-y-2",
            compact ? "p-2.5 pb-20" : "max-w-[928px] px-3 pb-3 pt-1 sm:px-6 sm:pb-5 lg:max-w-[1056px] lg:px-22",
          )}
        >
          {failedText && !sending && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-xs">
              <span className="truncate text-destructive">لم تصل الرسالة الأخيرة</span>
              <Button
                size="sm"
                variant="outline"
                className="h-6 gap-1 px-2 text-[11px]"
                onClick={() => void sendMessage(failedText)}
              >
                <RotateCcw className="size-3" />
                إعادة الإرسال
              </Button>
            </div>
          )}

          {telegramSetupOpen && (
            <TelegramSecureSetupCard
              securityBlockedMessage={telegramSecurityBlocked}
              onClose={closeTelegramSetup}
            />
          )}

          {pending.length > 0 && (
            <div className="max-h-60 space-y-2 overflow-y-auto">
              {pending.map((approval) => (
                <UnifiedApprovalCard
                  key={approval.id}
                  approval={approval}
                  busy={decidingId === approval.id}
                  currentInstructions={currentInstructions}
                  onDecide={(item, ok, reason, duration) => void decideApproval(item, ok, reason, duration)}
                />
              ))}
            </div>
          )}

          <UnifiedChatComposer
            agentName={agentName}
            input={input}
            setInput={setInput}
            attachments={attachments}
            setAttachments={setAttachments}
            sending={sending}
            onSend={() => void sendMessage()}
            stopping={stopping}
            onStop={() => void stopGeneration()}
            inputRef={inputRef}
            contextBar={
              compact ? undefined : (
                <>
                  {agentSwitcher ?? (
                    <>
                      <Bot className="size-3.5 shrink-0 text-muted-foreground stroke-[1.5]" />
                      <span className="min-w-0 truncate text-xs text-muted-foreground">{agentName}</span>
                    </>
                  )}
                  <ChatModeSwitch mode={mode} onChange={setMode} />
                  {artifacts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setArtifactsOpen((v) => !v)}
                      className={cn(
                        "inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors cursor-pointer",
                        showArtifacts
                          ? "border-primary bg-primary/10 text-primary font-medium"
                          : "border-border/70 bg-card text-muted-foreground hover:text-foreground",
                      )}
                      title="لوحة المخرجات (Artifacts)"
                    >
                      <Layers className="size-3" />
                      <span>المخرجات ({artifacts.length})</span>
                    </button>
                  )}
                  {pendingBadge}
                </>
              )
            }
          />
        </div>
      </div>
      {showArtifacts && <ArtifactsPane artifacts={artifacts} onClose={() => setArtifactsOpen(false)} />}
    </div>
  );
};

export default UnifiedAgentChat;
