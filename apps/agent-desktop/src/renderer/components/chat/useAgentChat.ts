import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type {
  ApprovalDecisionRequest,
  ApprovalRecord,
  ChatStreamEvent,
  ChatStreamRequest,
  ChatTransport,
  TurnFailure,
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

/** The server writes an approval's outcome into the history as if the agent had said it. */
export const APPROVAL_NOTE = "[بوابة الموافقات]";
const approvalNoteRole = (text: string): "note" | "error" => (text.includes("لكن التنفيذ فشل") ? "error" : "note");

/** Unsent text and files, kept per conversation until the app closes. */
const drafts = new Map<string, { input: string; attachments: UnifiedAttachment[] }>();

const uid = () => `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** Technical errors arrive in English; only a message written for the merchant is shown. */
const readable = (raw: unknown, fallback: string): string => (/[\u0600-\u06FF]/.test(String(raw ?? "")) ? String(raw) : fallback);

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

const ATTACHMENT_TYPES = new Set<UnifiedAttachment["type"]>(["image", "audio", "pdf", "excel", "word"]);

/** History rows store the same attachment shape the composer sends; keep only renderable ones. */
function normalizeAttachments(raw: unknown): UnifiedAttachment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const attachments: UnifiedAttachment[] = [];
  raw.forEach((item, index) => {
    const rec = asRecord(item);
    const type = String(rec.type || "image");
    const dataUrl = String(rec.dataUrl || "");
    if (!ATTACHMENT_TYPES.has(type as UnifiedAttachment["type"])) return;
    // Non-image files are replayed by name only; an image without its payload would render broken.
    if (type === "image" && !dataUrl) return;
    attachments.push({
      id: String(rec.id || `att_history_${index}`),
      type: type as UnifiedAttachment["type"],
      mimeType: String(rec.mimeType || "application/octet-stream"),
      name: String(rec.name || "مرفق"),
      dataUrl,
    });
  });
  return attachments.length ? attachments : undefined;
}

const approvalTool = (row: ApprovalRecord): string => String(row.action_type || row.toolName || "").toLowerCase();

/** Whether an approval's card shows in this agent's chat. Ownerless self-edits show in every agent's. */
export function approvalBelongsTo(row: ApprovalRecord, agentId: string): boolean {
  const owner = String(
    row.agentId || row.agent_id || asRecord(row.action_args).agent_id || asRecord(row.params).agent_id || "",
  ).trim();
  return owner ? owner === agentId : SELF_EDIT_TOOLS.has(approvalTool(row));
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
  /** The running turn asked for a decision. */
  onApprovalRaised?: () => void;
}

export type AgentChatController = ReturnType<typeof useAgentChat>;

export function useAgentChat({
  agentId,
  transport,
  storagePrefix,
  initialSessionId = null,
  onSessionIdChange,
  onApprovalRaised,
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

  const [stopping, setStopping] = useState(false);
  /** The connection dropped while the agent may have been working: check before sending again. */
  const [interrupted, setInterrupted] = useState<{ text: string; hasAttachments: boolean } | null>(null);
  /** The conversation the agent is working in, known once its turn has started. */
  const runningIdRef = useRef<string | null>(null);
  const stopAskedRef = useRef(false);
  /** Moves when another conversation is opened or a new turn starts, so an older turn knows it is off screen. */
  const viewRef = useRef(0);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;

  const initialSessionRef = useRef<string | null>(initialSessionId);
  const onApprovalRaisedRef = useRef(onApprovalRaised);
  onApprovalRaisedRef.current = onApprovalRaised;
  const onSessionIdChangeRef = useRef(onSessionIdChange);
  useEffect(() => {
    onSessionIdChangeRef.current = onSessionIdChange;
  }, [onSessionIdChange]);

  const storageKey = `${storagePrefix || "agent-chat"}-session:${agentId}`;
  const draftKey = useCallback((sessionId: string | null) => `${storageKey}:${sessionId ?? "new"}`, [storageKey]);

  useEffect(() => {
    if (!historyReady) return;
    if (input || attachments.length) drafts.set(draftKey(activeId), { input, attachments });
    else drafts.delete(draftKey(activeId));
  }, [activeId, attachments, draftKey, historyReady, input]);

  const notifySessionId = useCallback((sessionId: string | null) => {
    onSessionIdChangeRef.current?.(sessionId);
  }, []);

  const applySession = useCallback(
    (session: UnifiedChatSession | null) => {
      viewRef.current += 1;
      setFailedText(null);
      setInterrupted(null);
      // An unsent draft or file belongs to the conversation it was written in.
      const draft = drafts.get(draftKey(session?.id ?? null));
      setInput(draft?.input ?? "");
      setAttachments(draft?.attachments ?? []);
      setActiveId(session?.id ?? null);
      setMessages(
        (session?.messages ?? []).map((msg) => ({
          id: msg.id,
          role: msg.role === "agent" && msg.text.startsWith(APPROVAL_NOTE) ? approvalNoteRole(msg.text) : msg.role,
          text: msg.text,
          at: msg.createdAt ?? null,
          toolCalls: normalizeToolCalls(msg.toolCalls),
          attachments: normalizeAttachments(msg.attachments),
        })),
      );
      setLinkProblem(null);
      if (session?.id) localStorage.setItem(storageKey, session.id);
      else localStorage.removeItem(storageKey);
      notifySessionId(session?.id ?? null);
    },
    [draftKey, notifySessionId, storageKey],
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
    const viewAtLoad = viewRef.current;
    setHistoryReady(false);
    setPending([]);
    setFailedText(null);
    setLinkProblem(null);
    refreshSessions(initialSessionRef.current).then((loaded) => {
      if (!alive) return;
      const list = loaded ?? [];
      setSessions(list);
      // A turn was started or another conversation opened while the list was loading: keep it on screen.
      if (viewRef.current !== viewAtLoad) {
        if (loaded) initialSessionRef.current = null;
        setHistoryReady(true);
        return;
      }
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

  // Load pending approvals scoped to this agent (survives reload for ALL write tools via agentId).
  // Resolves to the ids still waiting, or null when the server did not say.
  const loadPending = useCallback(async (known?: ApprovalRecord[]): Promise<string[] | null> => {
    try {
      const rows: ApprovalRecord[] = known ?? ((await transport.listPendingApprovals()) || []);
      const forAgent: UnifiedApprovalDraft[] = rows
        .filter((row) => approvalBelongsTo(row, agentId))
        .map((row) => ({
          id: String(row.id || row.draft_id || ""),
          tool: approvalTool(row),
          args: asRecord(row.action_args || row.params),
          reason: String(row.reasoning || "").trim(),
          createdAt: row.created_at,
          expiresAt: row.expiresAt ? String(row.expiresAt) : null,
        }))
        .filter((row) => row.id);
      // A row's own thread_id is not a chat session id: keep the one known here.
      setPending((prev) => forAgent.map((row) => ({ ...row, threadId: prev.find((shown) => shown.id === row.id)?.threadId })));
      return forAgent.map((row) => row.id);
    } catch {
      return null;
    }
  }, [agentId, transport]);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  // The turn ends when the server says so, not on the click: until then the agent may still
  // be finishing a change. Asked too early, the stop waits for the turn to start.
  const stopGeneration = useCallback(async () => {
    stopAskedRef.current = true;
    setStopping(true);
    const sessionId = runningIdRef.current;
    if (!sessionId) return;
    let stopped = false;
    try {
      stopped = await transport.stopTurn(agentId, sessionId);
    } catch {
      toast.error("تعذر إيقاف الوكيل — أعد المحاولة");
    }
    if (!stopped) {
      stopAskedRef.current = false;
      setStopping(false);
    }
  }, [agentId, transport]);

  const mergeApprovals = useCallback((fresh: UnifiedApprovalDraft[]) => {
    if (!fresh.length) return;
    setPending((prev) => {
      const unique = fresh.filter((a) => !prev.some((p) => p.id === a.id));
      // A row the server listed first does not know its conversation; the turn that raised it does.
      return [...prev.map((p) => ({ ...p, threadId: p.threadId ?? fresh.find((a) => a.id === p.id)?.threadId })), ...unique];
    });
  }, []);

  const sendMessage = useCallback(
    async (rawText?: string) => {
      const text = String(rawText ?? input).trim();
      if ((!text && attachments.length === 0) || sending) return;

      const currentAttachments = [...attachments];
      setAttachments([]);
      setFailedText(null);
      setInterrupted(null);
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

      const view = ++viewRef.current;
      const onScreen = () => viewRef.current === view;
      const patchReply = (patch: Partial<UnifiedChatMessage>) =>
        setMessages((prev) => prev.map((m) => (m.id === agentMsgId ? { ...m, ...patch } : m)));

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
      let turnSessionId = activeId;
      let started = false;
      let gotFinished = false;

      /** Pins the turn's conversation, unless the user has opened another one meanwhile. */
      const pinSession = (sessionId: string) => {
        turnSessionId = sessionId;
        drafts.delete(draftKey(null));
        // A new conversation shows in the list as soon as the server confirms it, not when the turn ends.
        void refreshSessions();
        if (!onScreen()) return;
        setActiveId(sessionId);
        localStorage.setItem(storageKey, sessionId);
        notifySessionId(sessionId);
      };

      const handleEvent = (evt: ChatStreamEvent) => {
        if (evt.type === "session_ready" && evt.sessionId) {
          started = true;
          pinSession(evt.sessionId);
        } else if (evt.type === "run_started") {
          runningIdRef.current = evt.thread_id || turnSessionId;
          if (stopAskedRef.current) void stopGeneration();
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
            threadId: turnSessionId,
          });
          mergeApprovals(turnApprovals);
          onApprovalRaisedRef.current?.();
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
                        : readable(evt.error, "الوكيل لم يرد هذه المرة — أعد المحاولة.")),
                    streaming: false,
                    toolCalls: finalTools,
                  }
                : m,
            ),
          );
          if (status === "stopped") toast.info("تم إيقاف تنفيذ الطلب");
          if (!finalReply && status !== "awaiting_approval" && onScreen()) setFailedText(text);
        } else if (evt.type === "run_error") {
          gotFinished = true;
          patchReply({ role: "error", text: readable(evt.error, "تعذر إرسال الرسالة للوكيل"), streaming: false });
          if (onScreen()) setFailedText(text);
        }
      };

      /** The stream route is missing on this server: one plain request instead. */
      const sendWithoutStream = async () => {
        const result = await transport.send(payload);
        if (!result.success) {
          throw Object.assign(new Error(String(result.message || result.error || "")), { uncertain: !result.code });
        }
        gotFinished = true;
        if (result.sessionId) pinSession(result.sessionId);
        const reply = String(result.reply || "").trim();
        const awaiting = result.status === "awaiting_approval";
        patchReply({
          role: reply ? "agent" : awaiting ? "note" : "error",
          text: reply || (awaiting ? "اقتراح تعديل مستني موافقتك" : readable(result.error, "الوكيل لم يرد هذه المرة — أعد المحاولة.")),
          streaming: false,
          toolCalls: normalizeToolCalls(result.toolCalls),
        });
        if (!reply && !awaiting && onScreen()) setFailedText(text);
        for (const draft of result.drafts ?? []) {
          turnApprovals.push({
            id: String(draft.id),
            tool: String(draft.tool || ""),
            args: parseArgs(draft.args),
            threadId: turnSessionId,
          });
        }
      };

      /** The line dropped after the agent may have started: offer a check, never a blind resend. */
      const interrupt = () => {
        patchReply({
          role: streamedText ? "agent" : "error",
          text: `${streamedText}\n\nانقطع الاتصال قبل اكتمال الرد.`.trim(),
          streaming: false,
        });
        if (onScreen()) setInterrupted({ text, hasAttachments: currentAttachments.length > 0 });
      };

      try {
        try {
          await transport.stream(payload, handleEvent);
        } catch (err: unknown) {
          if ((err as TurnFailure).fallback) await sendWithoutStream();
          else if (!gotFinished) throw err;
        }
        if (!gotFinished) interrupt();
      } catch (err: unknown) {
        if (started || (err as TurnFailure).uncertain) {
          interrupt();
        } else {
          const raw = err instanceof Error ? err.message : "";
          patchReply({ role: "error", text: readable(raw, "تعذر إرسال الرسالة للوكيل"), streaming: false });
          if (onScreen()) setFailedText(text);
        }
      } finally {
        runningIdRef.current = null;
        stopAskedRef.current = false;
        setStopping(false);
        setSending(false);
      }

      mergeApprovals(turnApprovals);
      const viewAtEnd = viewRef.current;
      const list = await refreshSessions();
      // Left and came back while the agent was writing: show the finished reply there.
      if (viewAtEnd !== view && viewRef.current === viewAtEnd && activeIdRef.current === turnSessionId) {
        const finished = list?.find((s) => s.id === turnSessionId);
        if (finished) applySession(finished);
      }
    },
    [
      activeId,
      agentId,
      applySession,
      attachments,
      draftKey,
      input,
      mergeApprovals,
      mode,
      notifySessionId,
      refreshSessions,
      sending,
      stopGeneration,
      storageKey,
      transport,
    ],
  );

  /** After a dropped connection: shows what the server has, and offers a resend only if the message never arrived. */
  const checkInterrupted = useCallback(async () => {
    if (!interrupted) return;
    const view = viewRef.current;
    const list = await refreshSessions();
    if (viewRef.current !== view) return;
    if (!list) {
      toast.error("تعذر تحديث المحادثة — أعد المحاولة");
      return;
    }
    // Without an id the message was opening a new conversation, which would now be the latest one.
    const session = activeId ? list.find((s) => s.id === activeId) : list[0];
    const asked = [...(session?.messages ?? [])].reverse().find((m) => m.role === "user");
    const arrived = interrupted.hasAttachments ? Boolean(activeId) : asked?.text.trim() === interrupted.text;
    if (!session || !arrived) {
      setInterrupted(null);
      if (!interrupted.hasAttachments) setFailedText(interrupted.text);
      return;
    }
    applySession(session);
    if (session.messages[session.messages.length - 1]?.role === "user") {
      setInterrupted(interrupted);
      toast.info("لم يصل رد من الوكيل حتى الآن");
    }
  }, [activeId, applySession, interrupted, refreshSessions]);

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
          // Only an approval raised in this hook knows its chat session. A restored
          // approval has a server thread id (not a chat session id), so never
          // substitute the conversation that happens to be open: the server falls
          // back to the approval's own thread and skips the ledger mirror.
          threadId: approval.threadId || undefined,
          tool: approval.tool,
          agentId,
        };
        const res = await transport.decideApproval(request);
        const report = (role: "note" | "error", text: string) =>
          setMessages((prev) => [...prev, { id: uid(), role, text, at: new Date().toISOString() }]);
        if (!res.success) {
          // No clear answer: the list says whether the decision went through, so it is never sent twice blindly.
          const waiting = res.uncertain ? await loadPending() : null;
          if (!waiting) throw new Error(res.error || "تعذر تنفيذ القرار");
          if (waiting.includes(approval.id)) throw new Error("لم يصل رد من الخادم، والطلب ما زال بانتظارك");
          report("note", "سُجّل قرارك، لكن نتيجة التنفيذ لم تصل. راجعها قبل تكرار الطلب.");
          return true;
        }
        if (res.failed) {
          report("error", res.note || "تم الاعتماد، لكن التنفيذ فشل");
          // The server may have put it back in the queue.
          if (!(await loadPending())) setPending((prev) => prev.filter((item) => item.id !== approval.id));
          return false;
        }
        report("note", res.note || (approved ? "تم اعتماد التعديل وتطبيقه" : "تم رفض التعديل ولم يُطبَّق"));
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
    [agentId, loadPending, transport],
  );

  const renameSession = useCallback(
    async (sessionId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      // Reported here, so a failed save never reaches the window as an unhandled rejection.
      try {
        await transport.renameSession(agentId, sessionId, clean);
      } catch {
        toast.error("تعذر حفظ العنوان — أعد المحاولة");
        return;
      }
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, title: clean } : s)));
      toast.success("تم تحديث عنوان المحادثة");
    },
    [agentId, transport],
  );

  const deleteSession = useCallback(
    async (sessionId: string) => {
      try {
        await transport.deleteSession(agentId, sessionId);
      } catch {
        toast.error("تعذر حذف المحادثة — أعد المحاولة");
        return;
      }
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
    async (messageId: string, rating: "up" | "down", correction?: string): Promise<boolean> => {
      const index = messages.findIndex((m) => m.id === messageId);
      const asked = messages.slice(0, Math.max(index, 0)).reverse().find((m) => m.role === "user");
      try {
        const { guardrailSaved } = await transport.sendFeedback({
          agentId,
          rating,
          userPrompt: asked?.text,
          agentReply: messages[index]?.text,
          correction,
        });
        if (correction && !guardrailSaved) throw new Error("the server did not save the rule");
      } catch {
        toast.error(correction ? "تعذر حفظ القاعدة — أعد المحاولة" : "تعذر تسجيل التقييم");
        return false;
      }
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, feedback: rating } : m)));
      toast.success(correction ? "تم حفظ التصحيح كقاعدة دائمة" : "تم تسجيل التقييم");
      return true;
    },
    [agentId, messages, transport],
  );

  /** Opens a conversation by id, also one older than the list shows. */
  const openSession = useCallback(
    async (sessionId: string): Promise<void> => {
      const found = (await refreshSessions(sessionId))?.find((s) => s.id === sessionId);
      if (found) applySession(found);
      else toast.error("تعذر فتح المحادثة");
    },
    [applySession, refreshSessions],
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
    stopping,
    interrupted: interrupted !== null,
    checkInterrupted,
    reloadPending: loadPending,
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
    openSession,
    newSession,
  };
}
