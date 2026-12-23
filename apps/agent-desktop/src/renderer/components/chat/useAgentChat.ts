import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type {
  ApprovalDecisionRequest,
  ApprovalRecord,
  ChatStreamEvent,
  ChatStreamRequest,
  ChatTransport,
} from "@shared/contract";
import type {
  UnifiedApprovalDraft,
  UnifiedAttachment,
  UnifiedChatMessage,
  UnifiedChatMode,
  UnifiedChatSession,
  UnifiedToolExecution,
} from "./types";

const SELF_EDIT_TOOLS = new Set([
  "manage_agent_skill",
  "update_agent_identity",
  "update_agent_instructions",
  "record_learned_rule",
]);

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

function toolStatus(raw: unknown): UnifiedToolExecution["status"] {
  const status = String(raw || "success").toLowerCase();
  if (status === "awaiting_approval" || status === "pending_approval") return "awaiting_approval";
  if (status === "failed") return "failed";
  return status === "error" || status === "parse_error" ? "error" : "success";
}

function normalizeToolCalls(raw: unknown): UnifiedToolExecution[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const rec = asRecord(item);
      const fn = asRecord(rec.function);
      const name = String(fn.name || rec.tool || rec.name || rec.action_type || "").trim();
      if (!name) return null;
      return {
        name,
        status: toolStatus(rec.status),
        draftId: rec.draft_id ? String(rec.draft_id) : undefined,
      } as UnifiedToolExecution;
    })
    .filter((item): item is UnifiedToolExecution => item !== null);
}

export interface UseAgentChatOptions {
  agentId: string;
  agentName: string;
  /** All network access goes through the main process via this bridge. */
  transport: ChatTransport;
  storagePrefix?: string;
  /** Session pinned from outside (replaces the web `?chat=` deep link). */
  initialSessionId?: string | null;
  onSessionIdChange?: (sessionId: string | null) => void;
}

export type AgentChatController = ReturnType<typeof useAgentChat>;

export function useAgentChat({
  agentId,
  transport,
  storagePrefix,
  initialSessionId = null,
  onSessionIdChange,
}: UseAgentChatOptions) {
  const [sessions, setSessions] = useState<UnifiedChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UnifiedChatMessage[]>([]);
  const [pending, setPending] = useState<UnifiedApprovalDraft[]>([]);
  const [mode, setMode] = useState<UnifiedChatMode>("manager");
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<UnifiedAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [historyReady, setHistoryReady] = useState(false);
  const [failedText, setFailedText] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  /** The pinned session could not be opened: it does not exist, or the list failed to load. */
  const [linkProblem, setLinkProblem] = useState<"missing" | "failed" | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const initialSessionRef = useRef<string | null>(initialSessionId);
  const onSessionIdChangeRef = useRef(onSessionIdChange);
  useEffect(() => {
    onSessionIdChangeRef.current = onSessionIdChange;
  }, [onSessionIdChange]);

  const storageKey = `${storagePrefix || "agent-chat"}-session:${agentId}`;

  const notifySessionId = useCallback((sessionId: string | null) => {
    onSessionIdChangeRef.current?.(sessionId);
  }, []);

  const applySession = useCallback(
    (session: UnifiedChatSession | null) => {
      setActiveId(session?.id ?? null);
      setMessages(
        (session?.messages ?? []).map((msg) => ({
          id: msg.id,
          role: msg.role,
          text: msg.text,
          at: msg.createdAt ?? null,
          toolCalls: normalizeToolCalls(msg.toolCalls),
        })),
      );
      setLinkProblem(null);
      if (session?.id) localStorage.setItem(storageKey, session.id);
      else localStorage.removeItem(storageKey);
      notifySessionId(session?.id ?? null);
    },
    [notifySessionId, storageKey],
  );

  const loadSessions = useCallback(
    async (pinnedSessionId?: string | null): Promise<UnifiedChatSession[] | null> => {
      try {
        const list = await transport.listSessions(agentId, pinnedSessionId ?? null);
        return (list || []) as UnifiedChatSession[];
      } catch {
        return null;
      }
    },
    [agentId, transport],
  );

  const refreshSessions = useCallback(
    async (pinnedSessionId?: string | null): Promise<UnifiedChatSession[] | null> => {
      const list = await loadSessions(pinnedSessionId);
      if (list) setSessions(list);
      return list;
    },
    [loadSessions],
  );

  // Restore session on agent switch
  useEffect(() => {
    let alive = true;
    setHistoryReady(false);
    setPending([]);
    setFailedText(null);
    setLinkProblem(null);
    refreshSessions(initialSessionRef.current).then((loaded) => {
      if (!alive) return;
      const list = loaded ?? [];
      setSessions(list);
      const pinned = initialSessionRef.current;
      const wanted = pinned || localStorage.getItem(storageKey);
      const found = list.find((s) => s.id === wanted) || null;
      if (pinned && !found) {
        // Never swap in another conversation: say so and keep the pin as it was.
        setActiveId(null);
        setMessages([]);
        setLinkProblem(loaded ? "missing" : "failed");
      } else {
        applySession(found || list[0] || null);
      }
      // The pinned session belongs to the first agent opened, not to every agent picked after it.
      if (loaded) initialSessionRef.current = null;
      setHistoryReady(true);
    });
    return () => {
      alive = false;
    };
  }, [agentId, applySession, refreshSessions, reloadKey, storageKey]);

  // Turn elapsed timer
  useEffect(() => {
    if (!sending) {
      setElapsed(0);
      return;
    }
    const t0 = Date.now();
    const id = window.setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [sending]);

  // Load pending approvals scoped to this agent (survives reload for ALL write tools via agentId)
  const loadPending = useCallback(async () => {
    try {
      const rows: ApprovalRecord[] = (await transport.listPendingApprovals()) || [];
      const forAgent: UnifiedApprovalDraft[] = rows
        .map((row) => ({
          id: String(row.id || row.draft_id || ""),
          tool: String(row.action_type || row.toolName || "").toLowerCase(),
          args: asRecord(row.action_args || row.params),
          ownerAgent: String(
            row.agentId || row.agent_id || asRecord(row.action_args).agent_id || asRecord(row.params).agent_id || "",
          ).trim(),
        }))
        .filter((row: { id: string; tool: string; ownerAgent: string }) => {
          if (!row.id) return false;
          if (row.ownerAgent) return row.ownerAgent === agentId;
          return SELF_EDIT_TOOLS.has(row.tool);
        })
        .map(({ id, tool, args }: { id: string; tool: string; args: Record<string, unknown> }) => ({
          id,
          tool,
          args,
        }));
      setPending(forAgent);
    } catch {
      // best-effort
    }
  }, [agentId, transport]);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  const stopGeneration = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setSending(false);
    setMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false, text: m.text || "تم إيقاف الرد." } : m)),
    );
    toast.info("تم إيقاف تنفيذ الطلب");
  }, []);

  const mergeApprovals = useCallback((fresh: UnifiedApprovalDraft[]) => {
    if (!fresh.length) return;
    setPending((prev) => {
      const unique = fresh.filter((a) => !prev.some((p) => p.id === a.id));
      return unique.length ? [...prev, ...unique] : prev;
    });
  }, []);

  const sendMessage = useCallback(
    async (rawText?: string) => {
      const text = String(rawText ?? input).trim();
      if ((!text && attachments.length === 0) || sending) return;

      const currentAttachments = [...attachments];
      setAttachments([]);
      setFailedText(null);
      setInput("");
      setSending(true);

      const userMsgId = uid();
      const agentMsgId = uid();
      const nowIso = new Date().toISOString();

      setMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          role: "user",
          text: text || "مرفق للمراجعة",
          at: nowIso,
          attachments: currentAttachments.length ? currentAttachments : undefined,
        },
        {
          id: agentMsgId,
          role: "agent",
          text: "",
          at: nowIso,
          streaming: true,
          toolCalls: [],
        },
      ]);

      const ac = new AbortController();
      abortRef.current = ac;

      const payload: ChatStreamRequest = {
        agentId,
        sessionId: activeId || undefined,
        message: text,
        mode,
        attachments: currentAttachments.length
          ? currentAttachments.map((a) => ({
              type: a.type,
              mimeType: a.mimeType,
              dataUrl: a.dataUrl,
              name: a.name,
            }))
          : undefined,
      };

      let streamedText = "";
      const turnApprovals: UnifiedApprovalDraft[] = [];
      let gotFinished = false;

      const handleEvent = (evt: ChatStreamEvent) => {
        // After stop() the turn is over: a late event from the bridge must not touch the transcript.
        if (ac.signal.aborted) return;
        if (evt.type === "session_ready" && evt.sessionId) {
          setActiveId(evt.sessionId);
          localStorage.setItem(storageKey, evt.sessionId);
          notifySessionId(evt.sessionId);
        } else if (evt.type === "tool_call_start" && evt.tool) {
          const step: UnifiedToolExecution = {
            name: String(evt.tool),
            status: "running",
            callId: String(evt.call_id || ""),
          };
          setMessages((prev) =>
            prev.map((m) => (m.id === agentMsgId ? { ...m, toolCalls: [...(m.toolCalls ?? []), step] } : m)),
          );
        } else if (evt.type === "tool_call_end") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === agentMsgId
                ? {
                    ...m,
                    toolCalls: m.toolCalls?.map((step) =>
                      step.callId === evt.call_id ? { ...step, status: toolStatus(evt.status) } : step,
                    ),
                  }
                : m,
            ),
          );
        } else if (evt.type === "approval_required" && evt.draft_id) {
          turnApprovals.push({
            id: String(evt.draft_id),
            tool: String(evt.action_type || "").toLowerCase(),
            args: parseArgs(evt.action_args),
          });
        } else if (evt.type === "text_delta" && typeof evt.delta === "string") {
          // "replace" starts the text over: the draft shown so far was not the reply.
          streamedText = evt.replace ? evt.delta : streamedText + evt.delta;
          setMessages((prev) =>
            prev.map((m) => (m.id === agentMsgId ? { ...m, text: streamedText } : m)),
          );
        } else if (evt.type === "run_finished") {
          gotFinished = true;
          // Only the server's reply counts: an empty one means the live draft was refused.
          const finalReply = String(evt.reply ?? streamedText).trim();
          const finalTools = normalizeToolCalls(evt.tool_calls);
          const status = String(evt.status || "ok");
          setMessages((prev) =>
            prev.map((m) =>
              m.id === agentMsgId
                ? {
                    ...m,
                    role: finalReply ? "agent" : status === "awaiting_approval" ? "note" : "error",
                    text:
                      finalReply ||
                      (status === "awaiting_approval"
                        ? "اقتراح تعديل مستني موافقتك"
                        : String(evt.error || "الوكيل لم يرد هذه المرة — أعد المحاولة.")),
                    streaming: false,
                    toolCalls: finalTools,
                  }
                : m,
            ),
          );
          if (!finalReply && status !== "awaiting_approval") setFailedText(text);
        } else if (evt.type === "run_error") {
          gotFinished = true;
          const errMsg = String(evt.error || "تعذر إرسال الرسالة للوكيل");
          setMessages((prev) =>
            prev.map((m) =>
              m.id === agentMsgId ? { ...m, role: "error", text: errMsg, streaming: false } : m,
            ),
          );
          setFailedText(text);
        }
      };

      try {
        try {
          await transport.stream(payload, handleEvent, ac.signal);
        } catch (streamErr: unknown) {
          if ((streamErr as { name?: string })?.name === "AbortError") throw streamErr;
          if ((streamErr as { fallback?: boolean })?.fallback === true) {
            // The transport decided the live stream cannot be used (it marks this by
            // rejecting with `{ fallback: true }`): render the non-streaming result instead.
            const fallback = await transport.send(payload);
            if (!fallback?.success) {
              throw new Error(String(fallback?.message || fallback?.error || "تعذر إرسال الرسالة"));
            }
            if (fallback.sessionId) {
              setActiveId(fallback.sessionId);
              localStorage.setItem(storageKey, fallback.sessionId);
              notifySessionId(fallback.sessionId);
            }
            const reply = String(fallback.reply || "").trim();
            const tools = normalizeToolCalls(fallback.toolCalls);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === agentMsgId
                  ? {
                      ...m,
                      role: reply ? "agent" : fallback.status === "awaiting_approval" ? "note" : "error",
                      text: reply || (fallback.status === "awaiting_approval" ? "اقتراح تعديل مستني موافقتك" : fallback.error || "الوكيل لم يرد هذه المرة — أعد المحاولة."),
                      streaming: false,
                      toolCalls: tools,
                    }
                  : m,
              ),
            );
            if (!reply && fallback.status !== "awaiting_approval") setFailedText(text);
            const drafts: UnifiedApprovalDraft[] = Array.isArray(fallback.drafts)
              ? fallback.drafts.map((d) => ({ id: String(d.id), tool: String(d.tool || ""), args: parseArgs(d.args) }))
              : [];
            mergeApprovals(drafts);
            refreshSessions().then((list) => list && setSessions(list));
            return;
          }
          throw streamErr;
        }

        if (!gotFinished) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === agentMsgId
                ? { ...m, streaming: false, text: streamedText || "الوكيل لم يُكمل الرد — أعد المحاولة." }
                : m,
            ),
          );
          setFailedText(text);
        }
        mergeApprovals(turnApprovals);
        refreshSessions().then((list) => list && setSessions(list));
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === "AbortError") return;
        const raw = err instanceof Error ? err.message : "";
        const readable = raw && !/failed to fetch|network ?error|load failed/i.test(raw);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === agentMsgId
              ? { ...m, role: "error", text: readable ? raw : "تعذر إرسال الرسالة للوكيل", streaming: false }
              : m,
          ),
        );
        setFailedText(text);
      } finally {
        abortRef.current = null;
        setSending(false);
      }
    },
    [activeId, agentId, attachments, input, mergeApprovals, mode, notifySessionId, refreshSessions, sending, storageKey, transport],
  );

  const decideApproval = useCallback(
    async (approval: UnifiedApprovalDraft, approved: boolean, customReason?: string): Promise<boolean> => {
      setDecidingId(approval.id);
      try {
        const request: ApprovalDecisionRequest = {
          id: approval.id,
          approved,
          reason:
            customReason?.trim() ||
            (approved ? "اعتماد من محادثة الوكيل" : "رفض من محادثة الوكيل"),
          threadId: activeId,
          tool: approval.tool,
          agentId,
        };
        const res = await transport.decideApproval(request);
        if (!res.success) {
          throw new Error(String(res.error || res.note || "تعذر تنفيذ القرار"));
        }
        setMessages((prev) => [
          ...prev,
          {
            id: uid(),
            role: "note",
            text: String(res.note || (approved ? "تم اعتماد التعديل وتطبيقه" : "تم رفض التعديل ولم يُطبَّق")),
            at: new Date().toISOString(),
          },
        ]);
        setPending((prev) => prev.filter((item) => item.id !== approval.id));
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "تعذر تنفيذ القرار";
        toast.error(msg);
        return false;
      } finally {
        setDecidingId(null);
      }
    },
    [activeId, agentId, transport],
  );

  const renameSession = useCallback(
    async (sessionId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      await transport.renameSession(agentId, sessionId, clean);
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, title: clean } : s)));
      toast.success("تم تحديث عنوان المحادثة");
    },
    [agentId, transport],
  );

  const deleteSession = useCallback(
    async (sessionId: string) => {
      await transport.deleteSession(agentId, sessionId);
      setSessions((prev) => {
        const next = prev.filter((s) => s.id !== sessionId);
        if (activeId === sessionId) applySession(next[0] || null);
        return next;
      });
      toast.success("تم حذف المحادثة");
    },
    [activeId, agentId, applySession, transport],
  );

  const sendFeedback = useCallback(
    async (messageId: string, rating: "up" | "down", comment?: string) => {
      await transport.sendFeedback({ agentId, sessionId: activeId, messageId, rating, comment });
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, feedback: rating } : m)));
      if (rating === "up") {
        toast.success("تم تسجيل التقييم");
      }
    },
    [activeId, agentId, transport],
  );

  // Stable identities: the desktop shell mirrors these in effects keyed on them.
  const newSession = useCallback(() => applySession(null), [applySession]);

  return {
    sessions,
    activeId,
    activeSession: sessions.find((s) => s.id === activeId) || null,
    messages,
    pending,
    mode,
    setMode,
    input,
    setInput,
    attachments,
    setAttachments,
    sending,
    activeToolName:
      messages.find((m) => m.streaming)?.toolCalls?.find((step) => step.status === "running")?.name ?? null,
    decidingId,
    historyReady,
    failedText,
    elapsed,
    linkProblem,
    retryLink: () => setReloadKey((key) => key + 1),
    applySession,
    sendMessage,
    stopGeneration,
    decideApproval,
    renameSession,
    deleteSession,
    sendFeedback,
    refreshSessions,
    // Convenience aliases for the desktop shell (same behaviour as the originals above).
    stop: stopGeneration,
    selectSession: applySession,
    newSession,
  };
}
