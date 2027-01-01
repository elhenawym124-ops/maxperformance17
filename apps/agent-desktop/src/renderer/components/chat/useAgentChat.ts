import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type {
  ApprovalDecisionRequest,
  ApprovalRecord,
  ChatStreamEvent,
  ChatStreamRequest,
  ChatTransport,
  ClarifyBatchPayload,
  TodoPlanSnapshot,
  TurnFailure,
} from "@shared/contract";
import { APPROVAL_NOTE, approvalBelongsTo, toDraft } from "./approvalRows";
import { settleDecision } from "./decide";
import { savePromptToHistory } from "./promptSuggestions";
import type { QueuedPrompt } from "./PromptQueuePanel";
import { extractTodoPlanFromMessages, normalizeTodoPlan, shouldAcceptTodoUpdate } from "./todoPlan";
import type {
  UnifiedApprovalDraft,
  UnifiedAttachment,
  UnifiedChatMessage,
  UnifiedChatMode,
  UnifiedChatSession,
  UnifiedToolExecution,
} from "./types";

const approvalNoteRole = (text: string): "note" | "error" => (text.includes("لكن التنفيذ فشل") ? "error" : "note");

/** Sent after an approval succeeds so the agent resumes the paused task automatically. */
const RESUME_AFTER_APPROVAL_TEXT = "كمّل بعد الاعتماد";

/** Unsent text and files, kept in memory + text persisted on disk so drafts survive app restarts. */
const drafts = new Map<string, { input: string; attachments: UnifiedAttachment[] }>();
const DISK_DRAFTS_KEY = "maxp-agent-studio:disk-drafts:v1";
const MAX_DISK_DRAFTS = 30;

function readDiskDraft(key: string): string {
  try {
    const raw = localStorage.getItem(DISK_DRAFTS_KEY);
    if (!raw) return "";
    const parsed = JSON.parse(raw) as Record<string, string>;
    return typeof parsed?.[key] === "string" ? parsed[key] : "";
  } catch {
    return "";
  }
}

function writeDiskDraft(key: string, text: string): void {
  try {
    const raw = localStorage.getItem(DISK_DRAFTS_KEY);
    const parsed: Record<string, string> = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    if (text.trim()) {
      delete parsed[key];
      parsed[key] = text.slice(0, 12_000);
      const keys = Object.keys(parsed);
      while (keys.length > MAX_DISK_DRAFTS) {
        const oldest = keys.shift();
        if (oldest) delete parsed[oldest];
      }
    } else {
      delete parsed[key];
    }
    localStorage.setItem(DISK_DRAFTS_KEY, JSON.stringify(parsed));
  } catch {
    // storage quota or unavailable
  }
}
/** Instant in-memory session cache so switching between recent agents never flashes blank. */
const sessionsCache = new Map<string, UnifiedChatSession[]>();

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
  const [liveTodoPlan, setLiveTodoPlan] = useState<TodoPlanSnapshot | null>(null);
  const [clarifyBatch, setClarifyBatch] = useState<ClarifyBatchPayload | null>(null);
  const [queuedPrompts, setQueuedPrompts] = useState<QueuedPrompt[]>([]);
  const pendingSteerRef = useRef<string | null>(null);
  /** True between auto-resume attempts after a dropped connection. */
  const [reconnecting, setReconnecting] = useState(false);
  /** True when auto-resume is waiting for device internet connectivity to come back. */
  const [waitingForNetwork, setWaitingForNetwork] = useState(false);
  /** The connection dropped while the agent may have been working: check before sending again. */
  const [interrupted, setInterrupted] = useState<{ text: string; hasAttachments: boolean } | null>(null);
  /** The conversation the agent is working in, known once its turn has started. */
  const runningIdRef = useRef<string | null>(null);
  const stopAskedRef = useRef(false);
  /** Moves when another conversation is opened or a new turn starts, so an older turn knows it is off screen. */
  const viewRef = useRef(0);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;
  const sendingRef = useRef(false);
  const pendingRef = useRef<UnifiedApprovalDraft[]>([]);
  pendingRef.current = pending;
  const resumedApprovalIdsRef = useRef<Set<string>>(new Set());

  const initialSessionRef = useRef<string | null>(initialSessionId);
  const onApprovalRaisedRef = useRef(onApprovalRaised);
  onApprovalRaisedRef.current = onApprovalRaised;
  const onSessionIdChangeRef = useRef(onSessionIdChange);
  useEffect(() => {
    onSessionIdChangeRef.current = onSessionIdChange;
  }, [onSessionIdChange]);

  /** What is in the composer now, for the restore below. */
  const composerRef = useRef({ input, attachments });
  composerRef.current = { input, attachments };

  const storageKey = `${storagePrefix || "agent-chat"}-session:${agentId}`;
  const draftKey = useCallback((sessionId: string | null) => `${storageKey}:${sessionId ?? "new"}`, [storageKey]);

  useEffect(() => {
    if (!historyReady) return;
    const key = draftKey(activeId);
    if (input || attachments.length) drafts.set(key, { input, attachments });
    else drafts.delete(key);
    writeDiskDraft(key, input);
  }, [activeId, attachments, draftKey, historyReady, input]);

  const notifySessionId = useCallback((sessionId: string | null) => {
    onSessionIdChangeRef.current?.(sessionId);
  }, []);

  const applySession = useCallback(
    (session: UnifiedChatSession | null) => {
      viewRef.current += 1;
      setFailedText(null);
      setInterrupted(null);
      // An unsent draft or file belongs to the conversation it was written in (restored from memory or disk).
      const key = draftKey(session?.id ?? null);
      const draft = drafts.get(key);
      setInput(draft?.input ?? readDiskDraft(key));
      setAttachments(draft?.attachments ?? []);
      setActiveId(session?.id ?? null);
      const hydratedMessages: UnifiedChatMessage[] = (session?.messages ?? []).map((msg) => ({
        id: msg.id,
        role: msg.role,
        text: msg.text,
        at: msg.createdAt,
        toolCalls: normalizeToolCalls(msg.toolCalls),
        attachments: normalizeAttachments(msg.attachments),
      }));
      setLiveTodoPlan(extractTodoPlanFromMessages(hydratedMessages));
      setClarifyBatch(null);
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
      if (list) {
        sessionsCache.set(storageKey, list);
        setSessions(list);
      }
      return list;
    },
    [loadSessions, storageKey],
  );

  // Restore session on agent switch (instant warm paint from cache if previously visited in this session)
  useEffect(() => {
    let alive = true;
    const savedId = localStorage.getItem(storageKey);
    const cached = savedId ? sessionsCache.get(storageKey) : undefined;
    if (cached && !initialSessionRef.current) {
      const hit = cached.find((s) => s.id === savedId);
      if (hit) {
        setSessions(cached);
        applySession(hit);
      }
    }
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
        const typed = composerRef.current;
        applySession(found || list[0] || null);
        // Opening the conversation fills in its saved draft: what was written while it loaded stays.
        setInput((draft) => (draft.includes(typed.input) ? draft : [draft, typed.input].filter(Boolean).join("\n")));
        setAttachments((draft) => [...draft, ...typed.attachments.filter((file) => !draft.includes(file))]);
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
        .map(toDraft)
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
    async (rawText?: string, options?: { keepDraft?: boolean }) => {
      const keepDraft = Boolean(options?.keepDraft);
      const text = String(rawText ?? (keepDraft ? "" : input)).trim();
      const currentAttachments = keepDraft ? [] : [...attachments];
      if ((!text && currentAttachments.length === 0) || sendingRef.current) return;

      if (!keepDraft) {
        setAttachments([]);
        setInput("");
        savePromptToHistory(text);
      }
      setFailedText(null);
      setInterrupted(null);
      sendingRef.current = true;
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
      /** Restores a failed turn's files so the composer can resend them. */
      const markFailed = () => {
        if (!onScreen()) return;
        setFailedText(text);
        if (!keepDraft && currentAttachments.length) {
          setAttachments((now) => (now.length ? now : currentAttachments));
        }
      };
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
        if (!keepDraft) drafts.delete(draftKey(null));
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
        } else if (evt.type === "reconnecting") {
          setReconnecting(true);
          setWaitingForNetwork(Boolean(evt.waitingForNetwork));
        } else if (evt.type === "tool_call_start" && evt.tool) {
          const step: UnifiedToolExecution = {
            name: String(evt.tool),
            status: "running",
            callId: String(evt.call_id || ""),
            ...(evt.args_preview ? { argsPreview: evt.args_preview } : {}),
          };
          setMessages((prev) =>
            prev.map((m) => (m.id === agentMsgId ? { ...m, toolCalls: [...(m.toolCalls ?? []), step] } : m)),
          );
        } else if (evt.type === "tool_call_end") {
          if ("todo_plan" in evt) {
            const normalized = evt.todo_plan === null ? null : normalizeTodoPlan(evt.todo_plan);
            setLiveTodoPlan((prev) => (shouldAcceptTodoUpdate(prev, normalized) ? normalized : prev));
          }
          if (evt.clarify_batch && Array.isArray(evt.clarify_batch.questions) && evt.clarify_batch.questions.length > 0) {
            setClarifyBatch(evt.clarify_batch);
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === agentMsgId
                ? {
                    ...m,
                    toolCalls: m.toolCalls?.map((step) =>
                      step.callId === evt.call_id
                        ? {
                            ...step,
                            status: toolStatus(evt.status),
                            ...(typeof evt.duration_ms === "number" ? { durationMs: evt.duration_ms } : {}),
                            ...(evt.result_summary ? { resultSummary: evt.result_summary } : {}),
                          }
                        : step,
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
          setReconnecting(false);
          setWaitingForNetwork(false);
          // Only the server's reply counts: an empty one means the live draft was refused.
          const finalReply = String(evt.reply ?? streamedText).trim();
          const finalTools = normalizeToolCalls(evt.tool_calls);
          const status = String(evt.status || "ok");
          setMessages((prev) =>
            prev.map((m) =>
              m.id === agentMsgId
                ? {
                    ...m,
                    role: finalReply
                      ? "agent"
                      : status === "awaiting_approval" || status === "stopped"
                        ? "note"
                        : "error",
                    text:
                      finalReply ||
                      (status === "awaiting_approval"
                        ? "اقتراح تعديل مستني موافقتك"
                        : status === "stopped"
                          ? "أوقفت هذا الطلب"
                          : readable(evt.error, "الوكيل لم يرد هذه المرة — أعد المحاولة.")),
                    streaming: false,
                    toolCalls: finalTools,
                    ...(evt.telemetry ? { telemetry: evt.telemetry } : {}),
                  }
                : m,
            ),
          );
          if (status === "stopped") toast.info("تم إيقاف تنفيذ الطلب");
          if (!finalReply && status !== "awaiting_approval" && status !== "stopped") markFailed();
        } else if (evt.type === "run_error") {
          gotFinished = true;
          setReconnecting(false);
          setWaitingForNetwork(false);
          patchReply({ role: "error", text: readable(evt.error, "تعذر إرسال الرسالة للوكيل"), streaming: false });
          markFailed();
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
          ...(result.telemetry ? { telemetry: result.telemetry } : {}),
        });
        if (!reply && !awaiting) markFailed();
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
          markFailed();
        }
      } finally {
        runningIdRef.current = null;
        stopAskedRef.current = false;
        setStopping(false);
        setReconnecting(false);
        setWaitingForNetwork(false);
        sendingRef.current = false;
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
      stopGeneration,
      storageKey,
      transport,
    ],
  );

  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;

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
        const outcome = await settleDecision(request, transport.decideApproval, () => loadPending());
        if (outcome.kind === "refused") throw new Error(outcome.text);
        setMessages((prev) => [
          ...prev,
          { id: uid(), role: outcome.kind === "failed" ? "error" : "note", text: outcome.text, at: new Date().toISOString() },
        ]);
        // A failed run may be back in the queue: only the server knows.
        if (outcome.kind !== "failed" || !(await loadPending())) {
          pendingRef.current = pendingRef.current.filter((item) => item.id !== approval.id);
          setPending((prev) => prev.filter((item) => item.id !== approval.id));
        }
        const shouldResume =
          approved &&
          outcome.kind === "done" &&
          Boolean(approval.threadId) &&
          approval.threadId === activeIdRef.current &&
          !pendingRef.current.some((item) => item.threadId === approval.threadId) &&
          !sendingRef.current &&
          !runningIdRef.current &&
          !resumedApprovalIdsRef.current.has(approval.id);
        if (shouldResume) {
          resumedApprovalIdsRef.current.add(approval.id);
          void sendMessageRef.current(RESUME_AFTER_APPROVAL_TEXT, { keepDraft: true });
        }
        return outcome.kind !== "failed";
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
        if (correction && !guardrailSaved) throw new Error("تعذر حفظ القاعدة — أعد المحاولة");
      } catch (err) {
        // The server may refuse the rule for a reason worth reading, such as the role.
        toast.error(correction && err instanceof Error ? err.message : "تعذر تسجيل التقييم");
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

  const enqueuePrompt = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const queuedAtts = attachments.length
        ? attachments.map((a) => ({ name: a.name, previewUrl: a.type === "image" ? a.dataUrl : undefined }))
        : undefined;
      setQueuedPrompts((prev) => [...prev, { id: uid(), text: clean, attachments: queuedAtts }]);
      setInput("");
    },
    [attachments],
  );

  const removeQueuedPrompt = useCallback((id: string) => {
    setQueuedPrompts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearQueue = useCallback(() => setQueuedPrompts([]), []);

  const steerNow = useCallback(
    (text: string, removeQueueId?: string) => {
      const clean = text.trim();
      if (!clean) return;
      if (removeQueueId) setQueuedPrompts((prev) => prev.filter((item) => item.id !== removeQueueId));
      else setInput("");
      if (sendingRef.current) {
        pendingSteerRef.current = clean;
        void stopGeneration();
      } else {
        void sendMessage(clean, { keepDraft: false });
      }
    },
    [sendMessage, stopGeneration],
  );

  // Automatically dispatch a pending steer (highest priority) or the next queued prompt when the current turn ends.
  useEffect(() => {
    if (sending) return;
    if (pendingSteerRef.current) {
      const nextSteer = pendingSteerRef.current;
      pendingSteerRef.current = null;
      void sendMessage(nextSteer, { keepDraft: false });
      return;
    }
    if (failedText || interrupted || queuedPrompts.length === 0) return;
    const [head, ...rest] = queuedPrompts;
    setQueuedPrompts(rest);
    void sendMessage(head.text, { keepDraft: false });
  }, [failedText, interrupted, queuedPrompts, sendMessage, sending]);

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
    reconnecting,
    waitingForNetwork,
    interrupted: interrupted !== null,
    checkInterrupted,
    reloadPending: loadPending,
    decidingId,
    historyReady,
    failedText,
    elapsed,
    linkProblem,
    queuedPrompts,
    liveTodoPlan,
    clearLiveTodoPlan: () => setLiveTodoPlan(null),
    clarifyBatch,
    clearClarifyBatch: () => setClarifyBatch(null),
    enqueuePrompt,
    removeQueuedPrompt,
    clearQueue,
    steerNow,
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
