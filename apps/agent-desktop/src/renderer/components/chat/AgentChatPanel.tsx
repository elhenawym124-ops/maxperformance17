import React, { useEffect, useMemo, useRef } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShellHeader } from "@/components/shell/ShellHeader";
import { initialOf } from "@/lib/agentPresentation";
import type { Grace } from "@/hooks/useGrace";
import { approvalToolLabel } from "./approvalDetails";
import { ApprovalsBar, ApprovalsPanel } from "./ApprovalsPanel";
import { FileDrop } from "./FileDrop";
import { getStartersForAgent } from "./roleStarters";
import { UnifiedChatComposer } from "./UnifiedChatComposer";
import { UnifiedMessageBubble } from "./UnifiedMessageBubble";
import { useAttachments } from "./useAttachments";
import type { AgentChatController } from "./useAgentChat";
import type { UnifiedInstructionSnapshot } from "./types";

export interface AgentChatPanelProps {
  chat: AgentChatController;
  agentName: string;
  agentJob: string;
  agentRole?: string;
  grace: Grace;
  approvalsOpen: boolean;
  onApprovalsOpenChange: (open: boolean) => void;
  /** Current SOUL/AGENTS/TOOLS/PERSONA text for the Before/After diff in approval cards. */
  currentInstructions?: UnifiedInstructionSnapshot;
}

const COLUMN = "mx-auto w-full max-w-[740px]";

/**
 * One conversation: the messages in a reading column, the composer under them, and the agent's
 * waiting requests in a panel beside them. It owns no state: everything comes from `useAgentChat`.
 */
export const AgentChatPanel: React.FC<AgentChatPanelProps> = ({
  chat,
  agentName,
  agentJob,
  agentRole,
  grace,
  approvalsOpen,
  onApprovalsOpenChange,
  currentInstructions,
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
  const lastAgentMsgId = useMemo(() => [...messages].reverse().find((m) => m.role === "agent")?.id ?? null, [messages]);
  const panelOpen = approvalsOpen && pending.length > 0;

  return (
    <div dir="rtl" className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <ShellHeader>
        <h1 className="shrink-0 text-[15px] font-semibold text-foreground">{agentName}</h1>
        <p className="min-w-0 truncate text-sm text-muted-foreground" dir="auto">
          {activeSession?.title || agentJob}
        </p>
      </ShellHeader>

      <div className="relative flex min-h-0 flex-1">
        <FileDrop onFiles={(files) => void addFiles(files)} className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div ref={scrollRef} role="region" aria-label="رسائل المحادثة" className="min-h-0 flex-1 overflow-y-auto px-5 pt-6">
            {messages.length === 0 && linkProblem ? (
              <div role="alert" className={`${COLUMN} flex flex-col items-start gap-4 pt-10`}>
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
              <div className={`${COLUMN} pt-[8vh]`}>
                <div className="mb-6 flex items-center gap-3.5">
                  <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-xl bg-petrol text-xl font-semibold text-on-petrol">
                    {initialOf(agentName)}
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-xl font-semibold leading-tight text-foreground">{agentName}</h2>
                    <p className="text-sm text-muted-foreground">{agentJob}</p>
                  </div>
                </div>
                <ul className="divide-y divide-border/70 border-y border-border/70">
                  {starters.map((starter) => (
                    <li key={starter}>
                      <button
                        type="button"
                        onClick={() => {
                          setInput(starter);
                          inputRef.current?.focus();
                        }}
                        className="w-full px-1 py-3 text-start text-[15px] text-foreground transition-colors cursor-pointer hover:text-petrol"
                      >
                        {starter}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className={`${COLUMN} space-y-5 pb-6`}>
                {messages.map((msg) => (
                  <UnifiedMessageBubble
                    key={msg.id}
                    message={msg}
                    isLastAgentMessage={msg.id === lastAgentMsgId}
                    onQuickAction={(prompt) => void sendMessage(prompt)}
                    onFeedback={sendFeedback}
                  />
                ))}
                {/* A turn pinned to another conversation keeps running; only its own chat shows the spinner. */}
                {sending && messages.some((message) => message.streaming) && (
                  <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin text-petrol" />
                    <span>{stopping ? "جاري الإيقاف…" : "جاري تجهيز الرد…"}</span>
                    {elapsed > 0 && <span className="tabular-nums">{elapsed} ث</span>}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="shrink-0 px-5 pb-4 pt-2">
            <div className={`${COLUMN} space-y-2`}>
              {failedText && !sending && (
                <Notice tone="error" text="لم تصل الرسالة الأخيرة" action="إعادة الإرسال" onAction={() => void sendMessage(failedText)} />
              )}
              {interrupted && !sending && (
                <Notice
                  tone="warning"
                  text="انقطع الاتصال، وقد يكون الوكيل نفّذ الطلب"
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
                onSend={() => void sendMessage()}
                onStop={() => void stopGeneration()}
                inputRef={inputRef}
              />
            </div>
          </div>
        </FileDrop>

        {panelOpen && (
          <ApprovalsPanel
            pending={pending}
            busyIds={decidingId ? [...grace.ids, decidingId] : grace.ids}
            currentInstructions={currentInstructions}
            onDecide={(item, ok, reason) =>
              grace.schedule([item.id], `${ok ? "سيُنفَّذ" : "سيُرفض"} بعد 5 ثوانٍ: ${approvalToolLabel(item.tool, item.args)}`, () =>
                decideApproval(item, ok, reason),
              )
            }
            onClose={() => onApprovalsOpenChange(false)}
          />
        )}
      </div>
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
