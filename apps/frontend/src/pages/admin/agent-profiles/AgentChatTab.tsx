import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Check,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { getAgentToolLabel } from "@/lib/agentLabels";
import tokenManager from "../../../utils/tokenManager";
import { buildApiUrl } from "../../../utils/urlHelper";

/** Tools whose approval rewrites the agent's own behaviour. */
const SELF_EDIT_TOOLS = new Set([
  "manage_agent_skill",
  "update_agent_identity",
  "record_learned_rule",
]);

interface AgentChatTabProps {
  agentId: string;
  agentName: string;
  agentRole?: string;
}

type ChatRole = "user" | "agent" | "note" | "error";

interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
}

interface PendingApproval {
  id: string;
  tool: string;
  args: Record<string, unknown>;
}

const uid = () => `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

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
      const args = parseArgs(fn.arguments ?? record.arguments ?? record.args);
      return { tool: tool.toLowerCase(), args };
    })
    .filter((call) => call.tool);
  if (!calls.length) return null;
  return calls.filter((call) => SELF_EDIT_TOOLS.has(call.tool)).pop() || calls[calls.length - 1];
}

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
  if (tool === "record_learned_rule") {
    return `تثبيت قاعدة تشغيلية${name ? `: «${name}»` : ""}`;
  }
  return getAgentToolLabel(tool) || tool;
}

export default function AgentChatTab({ agentId, agentName }: AgentChatTabProps) {
  const { t } = useTranslation();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<PendingApproval[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [threadId, setThreadId] = useState(() => `agent-profile-${agentId}-${Date.now()}`);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages([]);
    setPending([]);
    setThreadId(`agent-profile-${agentId}-${Date.now()}`);
  }, [agentId]);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, pending, sending]);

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
        .filter((row: PendingApproval) => row.id && SELF_EDIT_TOOLS.has(row.tool))
        .filter((row: PendingApproval) => {
          const owner = String(row.args.agent_id || row.args.agentId || "").trim();
          return !owner || owner === agentId;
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
    setMessages((prev) => [...prev, { id: uid(), role, text }]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;
    append("user", text);
    setInput("");
    setSending(true);
    try {
      const res = await fetch(buildApiUrl("proxy/ai-service/agents/chat"), {
        method: "POST",
        headers: {
          ...tokenManager.createAuthHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ agentId, message: text, threadId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.error) {
        throw new Error(String(data?.error || data?.message || `HTTP ${res.status}`));
      }
      append("agent", String(data.reply || "…"));

      if (data.status === "awaiting_approval" && data.draft_id) {
        const call = pickToolCall(data.tool_calls);
        setPending((prev) => {
          const next: PendingApproval = {
            id: String(data.draft_id),
            tool: call?.tool || "",
            args: call?.args || {},
          };
          return prev.some((item) => item.id === next.id) ? prev : [...prev, next];
        });
      }
    } catch (error) {
      // Failures belong inside the thread: a floating toast over the page header
      // hides the agent you were talking to and cannot be re-read.
      append(
        "error",
        error instanceof Error
          ? error.message
          : t("agentProfiles.chat.sendFailed", "تعذر إرسال الرسالة"),
      );
    } finally {
      setSending(false);
    }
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
            threadId,
            tool: approval.tool,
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

  return (
    <div className="max-w-4xl space-y-3">
      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <div
          ref={scrollRef}
          className="max-h-[46vh] min-h-[240px] space-y-3 overflow-y-auto overflow-x-hidden p-3 sm:p-4"
        >
          {isEmpty && !sending ? (
            <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2.5 text-center">
              <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <MessageSquare className="size-5" />
              </span>
              <p className="text-sm font-semibold text-foreground">
                {t("agentProfiles.chat.emptyTitle", "ابدأ محادثة مع {{name}}", { name: agentName })}
              </p>
            </div>
          ) : (
            messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  "flex",
                  message.role === "user" ? "justify-end" : "justify-start",
                  (message.role === "note" || message.role === "error") && "w-full",
                )}
              >
                <div
                  className={cn(
                    "whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-[13px] leading-relaxed",
                    message.role === "user" &&
                      "max-w-[75%] bg-primary text-primary-foreground",
                    message.role === "agent" &&
                      "max-w-[80%] border border-border/70 bg-muted/40 text-foreground",
                    message.role === "note" &&
                      "w-full border border-success/30 bg-success/10 text-xs text-foreground",
                    message.role === "error" &&
                      "w-full border border-destructive/30 bg-destructive/10 text-xs text-destructive",
                  )}
                >
                  {message.text}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex justify-start">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                {agentName}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-2 border-t border-border/70 p-2.5 sm:p-3">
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
                          <Badge variant="outline" className="h-4 px-1.5 font-mono text-[10px]">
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
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                handleSend();
              }
            }}
            placeholder={t(
              "agentProfiles.chat.placeholder",
              "اكتب رسالة إلى {{name}}…",
              { name: agentName },
            )}
            className="min-h-[72px] resize-y text-base leading-relaxed sm:text-sm"
            disabled={sending}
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
