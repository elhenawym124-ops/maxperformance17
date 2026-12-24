import React, { useEffect, useMemo, useRef, useState } from "react";
import { Briefcase, Loader2, MessageSquare, RotateCcw, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { getAgentToolLabel } from "@/lib/agentLabels";
import { SessionList } from "./SessionList";
import { getStartersForAgent } from "./roleStarters";
import { UnifiedApprovalCard } from "./UnifiedApprovalCard";
import { UnifiedChatComposer } from "./UnifiedChatComposer";
import { UnifiedMessageBubble } from "./UnifiedMessageBubble";
import type { AgentChatController } from "./useAgentChat";
import type { UnifiedInstructionSnapshot } from "./types";

export interface AgentChatPanelProps {
  chat: AgentChatController;
  agentName: string;
  agentRole?: string;
  /** Show the session-history menu in the top bar (the desktop sidebar renders its own list). */
  showHistory?: boolean;
  /** Current SOUL/AGENTS/TOOLS/PERSONA text for the Before/After diff in approval cards. */
  currentInstructions?: UnifiedInstructionSnapshot;
  onClose?: () => void;
}

/**
 * Streaming conversation surface: messages, live tool steps, pending approvals and the composer.
 * It owns no state: everything comes from the `useAgentChat` controller passed by the shell.
 */
export const AgentChatPanel: React.FC<AgentChatPanelProps> = ({
  chat,
  agentName,
  agentRole,
  showHistory = true,
  currentInstructions,
  onClose,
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
    stopping,
    interrupted,
    checkInterrupted,
    activeToolName,
    decidingId,
    failedText,
    elapsed,
    linkProblem,
    retryLink,
    applySession,
    sendMessage,
    stopGeneration,
    decideApproval,
    renameSession,
    deleteSession,
    sendFeedback,
  } = chat;

  const [historyOpen, setHistoryOpen] = useState(false);
  const [sessionSearch, setSessionSearch] = useState("");

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stickRef = useRef(true);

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

  const starters = useMemo(() => getStartersForAgent(agentRole, mode), [agentRole, mode]);

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => s.title.toLowerCase().includes(q) || s.preview.toLowerCase().includes(q));
  }, [sessions, sessionSearch]);

  const lastAgentMsgId = useMemo(() => {
    const last = [...messages].reverse().find((m) => m.role === "agent");
    return last?.id || null;
  }, [messages]);

  return (
    <div dir="rtl" className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/* One continuous surface with the sidebar: only hairline dividers, no boxed panel. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card">
        {/* Top bar: session title (history when enabled) + mode switcher + close.
            Its height matches the sidebar's identity row so the first dividers line up. */}
        <div className="relative flex h-12 shrink-0 items-center gap-1.5 border-b border-border/70 px-3">
          {showHistory ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 min-w-0 max-w-[55%] justify-start gap-1.5 px-1.5"
                aria-label="سجل المحادثات"
                aria-expanded={historyOpen}
                onClick={() => setHistoryOpen((open) => !open)}
              >
                <span className="truncate text-xs font-semibold text-foreground" dir="auto" title={activeId || undefined}>
                  {activeSession?.title || "محادثة جديدة"}
                </span>
              </Button>
              {historyOpen && (
                <div
                  role="dialog"
                  aria-label="سجل المحادثات"
                  className="absolute start-2 top-full z-30 mt-1 w-72 rounded-md border border-border/70 bg-popover p-1.5 text-popover-foreground shadow-md"
                >
                  <div className="mb-1.5 flex items-center gap-1.5 rounded-md border border-border/70 bg-muted/30 px-2 py-1">
                    <input
                      type="text"
                      value={sessionSearch}
                      autoFocus
                      onChange={(event) => setSessionSearch(event.target.value)}
                      placeholder="بحث في المحادثات..."
                      aria-label="بحث في المحادثات"
                      className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start gap-1.5 px-2 text-xs"
                    onClick={() => {
                      applySession(null);
                      setHistoryOpen(false);
                    }}
                  >
                    محادثة جديدة
                  </Button>
                  <SessionList
                    sessions={filteredSessions}
                    activeId={activeId}
                    onSelect={(session) => {
                      applySession(session);
                      setHistoryOpen(false);
                    }}
                    onRename={renameSession}
                    onDelete={deleteSession}
                  />
                </div>
              )}
            </>
          ) : (
            <span className="min-w-0 truncate text-xs font-semibold text-foreground" dir="auto" title={activeId || undefined}>
              {activeSession?.title || "محادثة جديدة"}
            </span>
          )}

          {/* Mode switcher: manager vs customer preview */}
          <div className="ms-auto flex items-center gap-1">
            <div
              role="group"
              aria-label="وضع المحادثة"
              className="inline-flex items-center rounded-lg border border-border/70 bg-muted/40 p-0.5"
            >
              <button
                type="button"
                onClick={() => setMode("manager")}
                aria-pressed={mode === "manager"}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer",
                  mode === "manager" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Briefcase className="size-3" />
                <span>مدير</span>
              </button>
              <button
                type="button"
                onClick={() => setMode("customer_preview")}
                aria-pressed={mode === "customer_preview"}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer",
                  mode === "customer_preview" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <UserRound className="size-3" />
                <span>معاينة كعميل</span>
              </button>
            </div>

            {onClose && (
              <Button
                size="icon"
                variant="ghost"
                className="size-7 text-muted-foreground hover:text-foreground"
                onClick={onClose}
                aria-label="إغلاق اللوحة"
              >
                <X className="size-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* Status strip */}
        <div className="flex shrink-0 items-center gap-2 border-b border-border/60 bg-muted/20 px-2.5 py-1 text-[10.5px] text-muted-foreground">
          <span className="font-medium text-foreground/80">
            {mode === "manager" ? "وضع الإدارة والتدريب" : "محاكاة رد الوكيل أمام العميل"}
          </span>
          {activeSession && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{activeSession.messageCount} رسالة</span>
            </>
          )}
          {pending.length > 0 && (
            <span className="ms-auto rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-warning">
              {pending.length} بانتظار الاعتماد
            </span>
          )}
        </div>

        {/* Messages */}
        <div
          ref={scrollRef}
          role="region"
          aria-label="رسائل المحادثة"
          className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3"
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
          ) : messages.length === 0 ? (
            <div className="mx-auto flex max-w-md flex-col items-center justify-center space-y-4 py-10 text-center">
              <div className="flex size-10 items-center justify-center rounded-xl border border-border/70 bg-muted/40 text-primary">
                <MessageSquare className="size-5" />
              </div>
              <h3 className="text-sm font-semibold text-foreground">{agentName}</h3>
              <div className="grid w-full grid-cols-1 gap-1.5">
                {starters.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => {
                      setInput(starter);
                      inputRef.current?.focus();
                    }}
                    className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2 text-start text-xs text-foreground transition-all cursor-pointer hover:border-primary/40 hover:bg-muted/60 active:scale-[0.99]"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <UnifiedMessageBubble
                key={msg.id}
                message={msg}
                agentName={agentName}
                isLastAgentMessage={msg.id === lastAgentMsgId}
                onQuickAction={(prompt) => void sendMessage(prompt)}
                onFeedback={sendFeedback}
              />
            ))
          )}

          {/* A turn pinned to another conversation keeps running; only its own chat shows the spinner. */}
          {sending && messages.some((message) => message.streaming) && (
            <div className="mx-auto flex max-w-[880px] items-center gap-2 px-1 text-[11px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" />
              <span>
                {stopping
                  ? "جاري الإيقاف…"
                  : activeToolName
                    ? `جاري تنفيذ: ${getAgentToolLabel(activeToolName)}…`
                    : "جاري التفكير وتجهيز الرد…"}
              </span>
              {elapsed > 0 && <span className="font-mono tabular-nums">({elapsed}s)</span>}
            </div>
          )}
        </div>

        {/* Retry + approvals + composer */}
        <div className="shrink-0 space-y-2 border-t border-border/70 bg-card p-2.5">
          {failedText && !sending && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-xs">
              <span className="truncate text-destructive">لم تصل الرسالة الأخيرة</span>
              <Button size="sm" variant="outline" className="h-6 gap-1 px-2 text-[11px]" onClick={() => void sendMessage(failedText)}>
                <RotateCcw className="size-3" />
                إعادة الإرسال
              </Button>
            </div>
          )}

          {interrupted && !sending && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/5 px-2.5 py-1.5 text-xs">
              <span className="truncate text-warning">انقطع الاتصال، وقد يكون الوكيل نفّذ الطلب</span>
              <Button size="sm" variant="outline" className="h-6 gap-1 px-2 text-[11px]" onClick={() => void checkInterrupted()}>
                <RotateCcw className="size-3" />
                تحديث المحادثة
              </Button>
            </div>
          )}

          {pending.length > 0 && (
            <div className="max-h-60 space-y-2 overflow-y-auto">
              {pending.map((approval) => (
                <UnifiedApprovalCard
                  key={approval.id}
                  approval={approval}
                  busy={decidingId === approval.id}
                  currentInstructions={currentInstructions}
                  onDecide={(item, ok, reason) => void decideApproval(item, ok, reason)}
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
            stopping={stopping}
            onSend={() => void sendMessage()}
            onStop={() => void stopGeneration()}
            inputRef={inputRef}
          />
        </div>
      </div>
    </div>
  );
};
