import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  History,
  Link2,
  Loader2,
  MessageSquare,
  Monitor,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { getAgentToolLabel } from "@/lib/agentLabels";
import AgentChatBubble, {
  type AgentChatMessage,
  type AgentChatRole,
} from "./AgentChatBubble";
import tokenManager from "../../../utils/tokenManager";
import { buildApiUrl } from "../../../utils/urlHelper";
import {
  sandboxApi,
  type AgentChatSessionSummary,
} from "../ai-agent-sandbox/services/sandboxApi";

/** Tools whose approval rewrites the agent's own behaviour. */
const SELF_EDIT_TOOLS = new Set([
  "manage_agent_skill",
  "update_agent_identity",
  "update_agent_instructions",
  "record_learned_rule",
]);

interface AgentChatTabProps {
  agentId: string;
  agentName: string;
  agentRole?: string;
  /** Reload the profile so an approved self-edit shows up without a page refresh. */
  onRefresh?: () => void;
}

type ChatRole = AgentChatRole;
type ChatMessage = AgentChatMessage;

interface PendingApproval {
  id: string;
  tool: string;
  args: Record<string, unknown>;
}

const uid = () => `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

/** Three entry points for an empty chat — filled into the composer, never auto-sent. */
const CHAT_STARTERS = [
  "ما أهم ما يحتاج انتباهي اليوم؟",
  "لخّص أداء المتجر خلال آخر 7 أيام",
  "أي المنتجات قاربت على النفاد؟",
];

const RELATIVE = new Intl.RelativeTimeFormat("ar", { numeric: "auto" });

const relativeAr = (iso: string): string => {
  const diff = Date.now() - new Date(iso).getTime();
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return "الآن";
  if (diff < hour) return RELATIVE.format(-Math.round(diff / minute), "minute");
  if (diff < day) return RELATIVE.format(-Math.round(diff / hour), "hour");
  if (diff < 30 * day) return RELATIVE.format(-Math.round(diff / day), "day");
  return RELATIVE.format(-Math.round(diff / (30 * day)), "month");
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function parseArgs(raw: unknown): Record<string, unknown> {
  if (typeof raw === "string") {
    try {
      return asRecord(JSON.parse(raw));
    } catch {
      return {};
    }
  }
  return asRecord(raw);
}

/** Pick the last self-edit tool call so the approval card names the real action. */
function pickToolCall(toolCalls: unknown): { tool: string; args: Record<string, unknown> } | null {
  if (!Array.isArray(toolCalls)) return null;
  const calls = toolCalls
    .map((call) => {
      const record = asRecord(call);
      const fn = asRecord(record.function);
      const tool = String(fn.name || record.name || record.tool || "");
      // The pipeline returns the approval payload under `action_args`; older
      // shapes used `arguments`/`args`. Reading all three keeps the card's
      // summary (name/instructions) from silently rendering empty.
      const args = parseArgs(
        fn.arguments ?? record.arguments ?? record.args ?? record.action_args,
      );
      return { tool: tool.toLowerCase(), args };
    })
    .filter((call) => call.tool);
  if (!calls.length) return null;
  return calls.filter((call) => SELF_EDIT_TOOLS.has(call.tool)).pop() || calls[calls.length - 1];
}

/** Instruction files an agent may rewrite about itself. */
const INSTRUCTION_FILE_LABELS: Record<string, string> = {
  SOUL: "الهوية (SOUL)",
  AGENTS: "قواعد التنسيق (AGENTS)",
  TOOLS: "الأدوات (TOOLS)",
  PERSONA: "تعليمات المتجر (PERSONA)",
};

function describeApproval(tool: string, args: Record<string, unknown>): string {
  const name = String(args.name || args.skill_id || args.rule_title || "").trim();
  const action = String(args.action || "").trim().toLowerCase();

  if (tool === "manage_agent_skill") {
    if (action === "update") return `تعديل مهارة${name ? ` «${name}»` : ""}`;
    if (action === "delete") return `حذف مهارة${name ? ` «${name}»` : ""}`;
    if (action === "revert") return `استرجاع نسخة سابقة${name ? ` لمهارة «${name}»` : ""}`;
    return `إنشاء مهارة${name ? ` «${name}»` : ""}`;
  }
  if (tool === "update_agent_identity") {
    return `تغيير اسم الوكيل${name ? ` إلى «${name}»` : ""}`;
  }
  if (tool === "update_agent_instructions") {
    const target = String(args.target || "").toUpperCase();
    const mode = String(args.mode || "append").toLowerCase();
    const file = INSTRUCTION_FILE_LABELS[target] || target;
    return `${mode === "replace" ? "استبدال" : "إضافة إلى"} ملف ${file}`;
  }
  if (tool === "record_learned_rule") {
    return `تثبيت قاعدة تشغيلية${name ? `: «${name}»` : ""}`;
  }
  return describeGenericWrite(tool, args);
}

/** Arabic labels for the arguments the write tools actually carry. */
const ARG_LABELS: Record<string, string> = {
  name: "الاسم",
  title: "العنوان",
  product_name: "المنتج",
  order_number: "الطلب",
  new_price: "السعر الجديد",
  price: "السعر",
  quantity: "الكمية",
  status: "الحالة",
  reason: "السبب",
  discount_value: "قيمة الخصم",
  skill_id: "المهارة",
  rule_title: "القاعدة",
  instructions: "التعليمات",
};

/**
 * Any other write tool: name the label the merchant knows plus the few
 * arguments that carry the decision. Never echo ids, company scope, or
 * injected context back as "the change".
 */
function describeGenericWrite(tool: string, args: Record<string, unknown>): string {
  const label = getAgentToolLabel(tool) || tool;
  const details = Object.entries(ARG_LABELS)
    .map(([key, ar]) => {
      const value = args[key];
      if (value === undefined || value === null || value === "") return "";
      const text = String(value).slice(0, 80);
      return `${ar}: ${text}`;
    })
    .filter(Boolean)
    .slice(0, 3);
  return details.length ? `${label} — ${details.join(" · ")}` : label;
}

export default function AgentChatTab({ agentId, agentName, onRefresh }: AgentChatTabProps) {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const chatFromUrl = searchParams.get("chat");
  // The URL is only read once: later edits are mirrors of `activeId`, not inputs.
  const initialChatRef = useRef(chatFromUrl);
  const [sessions, setSessions] = useState<AgentChatSessionSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<PendingApproval[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [historyReady, setHistoryReady] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  /** Text of the turn that failed most recently, so it can be re-sent as-is. */
  const [failedText, setFailedText] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const storageKey = `agent-chat-session:${agentId}`;

  const applySession = useCallback((session: AgentChatSessionSummary | null) => {
    setActiveId(session?.id ?? null);
    setMessages(
      (session?.messages ?? []).map((message) => ({
        id: message.id,
        role: message.role,
        text: message.text,
        at: message.createdAt ?? null,
      })),
    );
    if (session?.id) localStorage.setItem(storageKey, session.id);
    else localStorage.removeItem(storageKey);
  }, [storageKey]);

  const refreshSessions = useCallback(async (pinnedSessionId?: string) => {
    try {
      const res = await sandboxApi.listAgentChatSessions(agentId, pinnedSessionId);
      return res.sessions || [];
    } catch {
      return [];
    }
  }, [agentId]);

  // Restore the conversation in the link first, then the one the manager was
  // last in, so a refresh or a shared URL loses nothing.
  useEffect(() => {
    let alive = true;
    refreshSessions(initialChatRef.current || undefined).then((list) => {
      if (!alive) return;
      setSessions(list);
      const fromUrl = initialChatRef.current;
      const wanted = fromUrl || localStorage.getItem(storageKey);
      const found = list.find((session) => session.id === wanted) || null;
      // A shared link to a deleted thread must say so instead of silently
      // dropping the reader into someone else's conversation.
      if (fromUrl && !found) {
        toast.error(
          t("agentProfiles.chat.sessionMissing", "المحادثة المطلوبة في الرابط غير موجودة"),
        );
      }
      applySession(found || list[0] || null);
      setHistoryReady(true);
    });
    return () => {
      alive = false;
    };
  }, [agentId, applySession, refreshSessions, storageKey]);

  // Keep ?chat=<sessionId> in sync so the address bar always links here.
  useEffect(() => {
    if (!historyReady) return;
    const wanted = activeId || "";
    if ((chatFromUrl || "") === wanted) return;
    const next = new URLSearchParams(searchParams);
    if (wanted) next.set("chat", wanted);
    else next.delete("chat");
    setSearchParams(next, { replace: true });
  }, [activeId, chatFromUrl, historyReady, searchParams, setSearchParams]);

  // Follow new messages only while the reader is already at the bottom: a reply
  // arriving mid-scroll must not yank them away from what they were reading.
  const stickToBottomRef = useRef(true);
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const onScroll = () => {
      stickToBottomRef.current =
        node.scrollHeight - node.scrollTop - node.clientHeight < 80;
    };
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => node.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!stickToBottomRef.current) return;
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, pending, sending]);

  // A turn can run for a while with tools; a bare spinner reads as "stuck".
  useEffect(() => {
    if (!sending) {
      setElapsed(0);
      return;
    }
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setElapsed(Math.round((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [sending]);

  const loadPending = useCallback(async () => {
    try {
      const res = await fetch(buildApiUrl("agent-approvals?status=pending"), {
        headers: tokenManager.createAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      const rows = Array.isArray(data?.approvals) ? data.approvals : [];
      const forThisAgent = rows
        .map((row: Record<string, unknown>) => {
          const tool = String(row.action_type || row.toolName || "").toLowerCase();
          const args = asRecord(row.action_args || row.params);
          return { id: String(row.id || row.draft_id || ""), tool, args };
        })
        .filter((row: PendingApproval) => row.id)
        // Approval rows carry no agent id for ordinary write tools, so a reload
        // restores only self-edits. Every other write surfaced by a turn stays
        // on screen from that turn's `drafts` — never another agent's queue.
        .filter((row: PendingApproval) => {
          const owner = String(row.args.agent_id || row.args.agentId || "").trim();
          if (owner) return owner === agentId;
          return SELF_EDIT_TOOLS.has(row.tool);
        });
      setPending(forThisAgent);
    } catch {
      // approvals are best-effort; chat still works without the strip
    }
  }, [agentId]);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  const append = (role: ChatRole, text: string) =>
    setMessages((prev) => [
      ...prev,
      {
        id: uid(),
        role,
        text,
        at: role === "user" || role === "agent" ? new Date().toISOString() : null,
      },
    ]);

  /** The one turn-sender: the composer and the retry bar both use it. */
  const sendText = async (raw: string) => {
    const text = raw.trim();
    if (!text || sending) return;
    stickToBottomRef.current = true; // sending is always an intent to follow
    setFailedText(null);
    append("user", text);
    setInput("");
    setSending(true);
    try {
      const data = await sandboxApi.sendAgentChatMessage(agentId, {
        sessionId: activeId || undefined,
        message: text,
      });
      if (!data?.success) {
        throw new Error(String((data as { message?: string })?.message || "تعذر إرسال الرسالة"));
      }
      setActiveId(data.sessionId);
      localStorage.setItem(storageKey, data.sessionId);
      const reply = String(data.reply || "").trim();
      if (reply) {
        append("agent", reply);
      } else if (data.status === "awaiting_approval") {
        append("note", t("agentProfiles.chat.awaitingApproval", "اقتراح تعديل مستني موافقتك"));
      } else {
        // No invented replies: an empty turn is a system error, not agent speech.
        append(
          "error",
          data.error ||
            t("agentProfiles.chat.emptyReply", "الوكيل لم يرد هذه المرة — أعد إرسال الرسالة."),
        );
        setFailedText(text);
      }

      // One card per blocked write in this turn. The API returns the whole
      // `drafts` list; falling back to `draftId` keeps older responses working.
      const queued = Array.isArray(data.drafts) ? data.drafts : [];
      const turnApprovals: PendingApproval[] = queued.length
        ? queued.map((draft) => ({
            id: String(draft.id),
            tool: String(draft.tool || ""),
            args: asRecord(draft.args),
          }))
        : data.status === "awaiting_approval" && data.draftId
          ? [
              {
                id: String(data.draftId),
                tool: pickToolCall(data.toolCalls)?.tool || "",
                args: pickToolCall(data.toolCalls)?.args || {},
              },
            ]
          : [];

      if (turnApprovals.length) {
        setPending((prev) => {
          const fresh = turnApprovals.filter(
            (approval) => !prev.some((item) => item.id === approval.id),
          );
          return fresh.length ? [...prev, ...fresh] : prev;
        });
      }

      refreshSessions().then((list) => setSessions(list));
    } catch (error) {
      // Fetch failures surface as English ("Failed to fetch") — an Arabic-first
      // screen must not inherit the browser's wording.
      const raw = error instanceof Error ? error.message : "";
      const readable = raw && !/failed to fetch|network ?error|load failed/i.test(raw);
      append(
        "error",
        readable ? raw : t("agentProfiles.chat.sendFailed", "تعذر إرسال الرسالة"),
      );
      setFailedText(text);
    } finally {
      setSending(false);
    }
  };

  const handleSend = () => {
    void sendText(input);
  };

  const handleDecision = async (approval: PendingApproval, approved: boolean) => {
    setDecidingId(approval.id);
    try {
      const res = await fetch(
        buildApiUrl(`agent-approvals/${approval.id}/${approved ? "approve" : "reject"}`),
        {
          method: "POST",
          headers: {
            ...tokenManager.createAuthHeaders(),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            threadId: activeId,
            tool: approval.tool,
            agentId,
            reason: approved
              ? t("agentProfiles.chat.approveReason", "اعتماد من صفحة الوكيل")
              : t("agentProfiles.chat.rejectReason", "رفض من صفحة الوكيل"),
          }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        throw new Error(String(data?.message || data?.error || `HTTP ${res.status}`));
      }
      append(
        "note",
        String(
          data?.note ||
            (approved
              ? t("agentProfiles.chat.approved", "تم اعتماد التعديل وتطبيقه")
              : t("agentProfiles.chat.rejected", "تم رفض التعديل ولم يُطبَّق")),
        ),
      );
      setPending((prev) => prev.filter((item) => item.id !== approval.id));
      // An approved self-edit just rewrote the agent (name/skills/rules): pull
      // the profile again so the header and tabs stop showing stale values.
      if (approved) onRefresh?.();
    } catch (error) {
      append(
        "error",
        error instanceof Error
          ? error.message
          : t("agentProfiles.chat.decisionFailed", "تعذر تنفيذ القرار"),
      );
    } finally {
      setDecidingId(null);
    }
  };

  const isEmpty = useMemo(() => messages.length === 0, [messages.length]);
  const activeSession = sessions.find((session) => session.id === activeId) || null;

  const handleCopyLink = async () => {
    if (!activeId) return;
    const url = new URL(window.location.href);
    url.searchParams.set("agent", agentId);
    url.searchParams.set("chat", activeId);
    try {
      await navigator.clipboard.writeText(url.toString());
      setLinkCopied(true);
      toast.success(t("agentProfiles.chat.linkCopied", "تم نسخ رابط المحادثة"));
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      toast.error(
        t("agentProfiles.chat.copyFailed", "تعذر النسخ — انسخ الرابط من شريط العنوان"),
      );
    }
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/70 bg-card">
          {/* One header: where you are + how to move + how to share. */}
          <div className="flex shrink-0 items-center gap-1 border-b border-border/70 px-1.5 py-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 min-w-0 max-w-[75%] justify-start gap-1.5 px-1.5"
                  aria-label={t("agentProfiles.chat.historyTitle", "المحادثات")}
                >
                  <History className="size-3.5 shrink-0 text-muted-foreground" />
                  <span
                    className="truncate text-[11px] font-semibold text-foreground"
                    dir="auto"
                    title={activeId || undefined}
                  >
                    {activeSession?.title || t("agentProfiles.chat.noConversation", "محادثة جديدة")}
                  </span>
                  <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-72" dir="rtl">
                <DropdownMenuItem onClick={() => applySession(null)} className="gap-1.5 text-xs">
                  <Plus className="size-3.5" />
                  {t("agentProfiles.chat.newChat", "محادثة جديدة")}
                </DropdownMenuItem>
                {sessions.length > 0 && <DropdownMenuSeparator />}
                <div className="max-h-64 overflow-y-auto">
                  {sessions.length === 0 ? (
                    <p className="px-2 py-3 text-center text-[11px] text-muted-foreground">
                      {t("agentProfiles.chat.noHistory", "لا توجد محادثات سابقة")}
                    </p>
                  ) : (
                    sessions.map((session) => (
                      <DropdownMenuItem
                        key={session.id}
                        onClick={() => applySession(session)}
                        className={cn(
                          "gap-1.5 text-xs",
                          session.id === activeId &&
                            "bg-primary/10 font-semibold text-primary focus:bg-primary/15",
                        )}
                      >
                        <span className="flex-1 truncate">{session.title}</span>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {relativeAr(session.updatedAt)} · {session.messageCount} رسالة
                        </span>
                      </DropdownMenuItem>
                    ))
                  )}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              size="sm"
              variant="ghost"
              className="ms-auto h-6 shrink-0 gap-1 px-1.5 text-[10px]"
              onClick={handleCopyLink}
              disabled={!activeId}
              title={t("agentProfiles.chat.copyLinkHint", "انسخ الرابط لمتابعة المحادثة")}
            >
              {linkCopied ? <Check className="size-3" /> : <Link2 className="size-3" />}
              {linkCopied
                ? t("agentProfiles.chat.linkCopiedShort", "تم النسخ")
                : t("agentProfiles.chat.copyLink", "نسخ الرابط")}
            </Button>
          </div>
          {/* Where this thread actually lives. The agent has no WhatsApp transport,
              so the reader must not assume a customer is on the other end. */}
          <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border/70 bg-muted/20 px-2.5 py-1 text-[10px] text-muted-foreground">
            <span className="inline-flex items-center gap-1 rounded border border-border/70 bg-card px-1.5 py-px font-medium">
              <Monitor className="size-2.5" />
              {t("agentProfiles.chat.channelDashboard", "لوحة التحكم")}
            </span>
            {activeSession && (
              <>
                <span>
                  {t("agentProfiles.chat.turnCount", "{{count}} رسالة", {
                    count: activeSession.messageCount,
                  })}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t("agentProfiles.chat.lastUpdate", "آخر تحديث {{when}}", {
                    when: relativeAr(activeSession.updatedAt),
                  })}
                </span>
                <bdi
                  dir="ltr"
                  title={activeSession.id}
                  className="ms-auto max-w-[45%] truncate font-mono text-[9.5px] tabular-nums opacity-70"
                >
                  {activeSession.id}
                </bdi>
              </>
            )}
          </div>
          <div
            ref={scrollRef}
            role="log"
            aria-live="polite"
            aria-label={t("agentProfiles.chat.thread", "الرسائل")}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden p-3 sm:p-4"
          >
            {isEmpty && !sending ? (
              <div className="flex h-full min-h-[180px] flex-col items-center justify-center gap-3 text-center">
                <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <MessageSquare className="size-5" />
                </span>
                <p className="text-sm font-semibold text-foreground">
                  {t("agentProfiles.chat.emptyTitle", "ابدأ محادثة مع {{name}}", { name: agentName })}
                </p>
                <div className="flex max-w-md flex-wrap items-center justify-center gap-1.5">
                  {CHAT_STARTERS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => {
                        setInput(prompt);
                        inputRef.current?.focus();
                      }}
                      className="rounded-full border border-border/70 bg-card px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary active:scale-[0.98]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <AgentChatBubble
                  key={message.id}
                  message={message}
                  agentName={agentName}
                  labels={{
                    you: t("agentProfiles.chat.you", "أنت") || "أنت",
                    system: t("agentProfiles.chat.system", "النظام") || "النظام",
                  }}
                />
              ))
            )}

            {sending && (
              <div className="mx-auto flex w-full max-w-[880px] justify-start">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  {agentName}
                  {elapsed > 0 && (
                    <span className="font-mono text-[10.5px] tabular-nums opacity-70" dir="ltr">
                      {elapsed}s
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>

          <div className="shrink-0 space-y-2 border-t border-border/70 p-2.5 sm:p-3">
            {failedText && !sending && (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">
                <AlertTriangle className="size-3.5 shrink-0" />
                <span className="flex-1 truncate">
                  {t("agentProfiles.chat.retryHint", "الرسالة لم تُرسل")}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 gap-1 border-destructive/40 bg-card px-2 text-[11px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => {
                    const retry = failedText;
                    setFailedText(null);
                    void sendText(retry);
                  }}
                >
                  <RotateCcw className="size-3" />
                  {t("agentProfiles.chat.retry", "إعادة المحاولة")}
                </Button>
                <button
                  type="button"
                  onClick={() => setFailedText(null)}
                  aria-label={t("agentProfiles.chat.dismiss", "تجاهل")}
                  className="shrink-0 opacity-70 hover:opacity-100"
                >
                  <X className="size-3" />
                </button>
              </div>
            )}
            {pending.length > 0 && (
              <div className="space-y-2">
                {pending.map((approval) => (
                  <div
                    key={approval.id}
                    className="rounded-lg border border-warning/40 bg-warning/5 p-2.5"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-foreground">
                            {t("agentProfiles.chat.proposal", "اقتراح تعديل")}
                          </span>
                          {approval.tool && (
                            <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                              {getAgentToolLabel(approval.tool)}
                            </Badge>
                          )}
                        </div>
                        <p className="break-words text-xs text-foreground/90">
                          {describeApproval(approval.tool, approval.args)}
                        </p>
                        {Boolean(approval.args.instructions) && (
                          <pre className="max-h-24 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border/60 bg-card p-2 text-[11px] text-muted-foreground">
                            {String(approval.args.instructions)}
                          </pre>
                        )}
                      </div>
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      <Button
                        size="sm"
                        className="h-7 gap-1 px-2.5 text-xs"
                        disabled={decidingId === approval.id}
                        onClick={() => handleDecision(approval, true)}
                      >
                        {decidingId === approval.id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Check className="size-3.5" />
                        )}
                        {t("agentProfiles.chat.approve", "اعتماد")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 px-2.5 text-xs"
                        disabled={decidingId === approval.id}
                        onClick={() => handleDecision(approval, false)}
                      >
                        <X className="size-3.5" />
                        {t("agentProfiles.chat.reject", "رفض")}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <Textarea
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                // Arabic/Chinese keyboards report Enter while composing; sending
                // then would ship half a word.
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  handleSend();
                }
              }}
              placeholder={t("agentProfiles.chat.placeholder", "اكتب رسالة إلى {{name}}…", {
                name: agentName,
              })}
              aria-label={t("agentProfiles.chat.placeholder", "اكتب رسالة إلى {{name}}…", {
                name: agentName,
              })}
              className="min-h-[72px] resize-y text-base leading-relaxed sm:text-sm"
            />

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                <Sparkles className="size-3" />
                {t("agentProfiles.chat.hint", "Enter يرسل · Shift+Enter سطر جديد")}
              </span>
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs"
                onClick={handleSend}
                disabled={sending || !input.trim()}
              >
                {sending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5" />
                )}
                {t("agentProfiles.chat.send", "إرسال")}
              </Button>
            </div>
          </div>
        </div>
    </div>
  );
}
