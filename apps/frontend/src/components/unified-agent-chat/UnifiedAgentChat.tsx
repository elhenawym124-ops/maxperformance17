import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Briefcase,
  Check,
  ChevronDown,
  History,
  Link2,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { getAgentToolLabel } from "@/lib/agentLabels";
import { getStartersForAgent } from "./roleStarters";
import { useUnifiedAgentChat } from "./useUnifiedAgentChat";
import { UnifiedApprovalCard } from "./UnifiedApprovalCard";
import { UnifiedMessageBubble } from "./UnifiedMessageBubble";
import { UnifiedChatComposer } from "./UnifiedChatComposer";
import type { UnifiedInstructionSnapshot } from "./types";

const RELATIVE = new Intl.RelativeTimeFormat("ar", { numeric: "auto" });

function relativeAr(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return "الآن";
  if (diff < 3_600_000) return RELATIVE.format(-Math.round(diff / 60_000), "minute");
  if (diff < 86_400_000) return RELATIVE.format(-Math.round(diff / 3_600_000), "hour");
  return RELATIVE.format(-Math.round(diff / 86_400_000), "day");
}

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
}

export const UnifiedAgentChat: React.FC<UnifiedAgentChatProps> = ({
  agentId,
  agentName,
  agentRole,
  compact = false,
  currentInstructions,
  onRefresh,
  onClosePane,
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
    activeToolName,
    decidingId,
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
  } = useUnifiedAgentChat({ agentId, syncUrl: !compact, onRefresh });

  const [sessionSearch, setSessionSearch] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);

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
  }, []);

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

  const handleCopyLink = async () => {
    if (!activeId) return;
    const url = new URL(window.location.href);
    url.searchParams.set("agent", agentId);
    url.searchParams.set("tab", "chat");
    url.searchParams.set("chat", activeId);
    try {
      await navigator.clipboard.writeText(url.toString());
      setLinkCopied(true);
      toast.success("تم نسخ رابط المحادثة");
      window.setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      toast.error("تعذر النسخ");
    }
  };

  return (
    <div dir="rtl" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-hidden bg-card",
          !compact && "rounded-xl border border-border/70",
        )}
      >
        {/* Top Bar: Sessions dropdown + Mode Switcher + Share/Close */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/70 px-2 py-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 min-w-0 max-w-[55%] justify-start gap-1.5 px-1.5"
                aria-label="سجل المحادثات"
              >
                <History className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate text-xs font-semibold text-foreground" dir="auto" title={activeId || undefined}>
                  {activeSession?.title || "محادثة جديدة"}
                </span>
                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72 p-1.5" dir="rtl">
              <div className="mb-1.5 flex items-center gap-1.5 rounded-md border border-border/70 bg-muted/30 px-2 py-1">
                <Search className="size-3 text-muted-foreground" />
                <input
                  type="text"
                  value={sessionSearch}
                  onChange={(e) => setSessionSearch(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="بحث في المحادثات..."
                  className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                />
              </div>
              <DropdownMenuItem onClick={() => applySession(null)} className="gap-1.5 text-xs">
                <Plus className="size-3.5" />
                محادثة جديدة
              </DropdownMenuItem>
              {filteredSessions.length > 0 && <DropdownMenuSeparator />}
              <div className="max-h-60 overflow-y-auto space-y-0.5">
                {filteredSessions.length === 0 ? (
                  <p className="px-2 py-3 text-center text-[11px] text-muted-foreground">لا توجد محادثات</p>
                ) : (
                  filteredSessions.map((session) => (
                    <div
                      key={session.id}
                      className={cn(
                        "group flex items-center gap-1 rounded-md px-2 py-1.5 text-xs hover:bg-muted/70",
                        session.id === activeId && "bg-primary/10 font-semibold text-primary",
                      )}
                    >
                      {renamingId === session.id ? (
                        <form
                          className="flex flex-1 items-center gap-1"
                          onSubmit={(e) => {
                            e.preventDefault();
                            renameSession(session.id, renameDraft).then(() => setRenamingId(null));
                          }}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => e.stopPropagation()}
                            className="h-6 flex-1 rounded border border-border/70 bg-card px-1.5 text-xs text-foreground"
                          />
                          <button type="submit" className="p-0.5 text-primary cursor-pointer" aria-label="حفظ">
                            <Check className="size-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => applySession(session)}
                            className="min-w-0 flex-1 truncate text-start cursor-pointer"
                          >
                            {session.title}
                          </button>
                          <span className="shrink-0 text-[10px] text-muted-foreground font-mono tabular-nums">
                            {relativeAr(session.updatedAt)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingId(session.id);
                              setRenameDraft(session.title);
                            }}
                            className="opacity-60 hover:opacity-100 p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                            aria-label="تعديل العنوان"
                          >
                            <Pencil className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void deleteSession(session.id);
                            }}
                            className="opacity-60 hover:opacity-100 p-0.5 text-muted-foreground hover:text-destructive cursor-pointer"
                            aria-label="حذف المحادثة"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </>
                      )}
                    </div>
                  ))
                )}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Mode Switcher: Manager vs Customer Simulator */}
          <div className="ms-auto flex items-center gap-1">
            <div
              role="group"
              aria-label="وضع المحادثة"
              className="inline-flex items-center rounded-lg border border-border/70 bg-muted/40 p-0.5"
            >
              <button
                type="button"
                onClick={() => setMode("manager")}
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
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer",
                  mode === "customer_preview" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <UserRound className="size-3" />
                <span>معاينة كعميل</span>
              </button>
            </div>

            {!compact && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 gap-1 px-2 text-[10.5px]"
                onClick={handleCopyLink}
                disabled={!activeId}
                title={activeId ? `نسخ رابط الجلسة (${activeId})` : "انسخ الرابط"}
              >
                {linkCopied ? <Check className="size-3" /> : <Link2 className="size-3" />}
                <span className="hidden sm:inline">{linkCopied ? "تم" : "رابط"}</span>
              </Button>
            )}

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

        {/* Clean Status Strip (Zero raw agentchat_... leak) */}
        <div className="flex shrink-0 items-center gap-2 border-b border-border/60 bg-muted/20 px-2.5 py-1 text-[10.5px] text-muted-foreground">
          <span className="font-medium text-foreground/80">
            {mode === "manager" ? "وضع الإدارة والتدريب" : "محاكاة رد الوكيل أمام العميل"}
          </span>
          {activeSession && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{activeSession.messageCount} رسالة</span>
              <span aria-hidden="true">·</span>
              <span>آخر تحديث {relativeAr(activeSession.updatedAt)}</span>
            </>
          )}
          {pending.length > 0 && (
            <span className="ms-auto rounded-full bg-warning/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-warning">
              {pending.length} بانتظار الاعتماد
            </span>
          )}
        </div>

        {/* Messages Timeline */}
        <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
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
            <div className="mx-auto flex max-w-md flex-col items-center justify-center py-10 text-center space-y-4">
              <div className="flex size-10 items-center justify-center rounded-xl border border-border/70 bg-muted/40 text-primary">
                <MessageSquare className="size-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-foreground">{agentName}</h3>
              </div>
              <div className="grid w-full grid-cols-1 gap-1.5">
                {starters.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => {
                      setInput(starter);
                      inputRef.current?.focus();
                    }}
                    className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2 text-start text-xs text-foreground hover:border-primary/40 hover:bg-muted/60 active:scale-[0.99] transition-all cursor-pointer"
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
                onFeedback={submitFeedback}
              />
            ))
          )}

          {sending && (
            <div className="mx-auto flex max-w-[880px] items-center gap-2 px-1 text-[11px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" />
              <span>
                {activeToolName
                  ? `جاري تنفيذ: ${getAgentToolLabel(activeToolName)}…`
                  : "جاري التفكير وتجهيز الرد…"}
              </span>
              {elapsed > 0 && <span className="font-mono tabular-nums">({elapsed}s)</span>}
            </div>
          )}
        </div>

        {/* Composer + Retry + Approval Cards */}
        <div className="shrink-0 space-y-2 border-t border-border/70 bg-card p-2.5">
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
            onSend={() => void sendMessage()}
            stopping={stopping}
            onStop={() => void stopGeneration()}
            inputRef={inputRef}
          />
        </div>
      </div>
    </div>
  );
};

export default UnifiedAgentChat;
