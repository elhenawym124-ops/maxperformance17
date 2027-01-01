import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";
import { sandboxApi } from "../../pages/admin/ai-agent-sandbox/services/sandboxApi";
import { isToolRequest } from "./approvalDetails";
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

const TELEGRAM_BOT_TOKEN_INLINE_RE = /\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/;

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

interface UseUnifiedAgentChatOptions {
  agentId: string;
  syncUrl?: boolean;
  onRefresh?: () => void;
}

export function useUnifiedAgentChat({
  agentId,
  syncUrl = true,
  onRefresh,
}: UseUnifiedAgentChatOptions) {
  const [searchParams, setSearchParams] = useSearchParams();
  const chatFromUrl = syncUrl ? searchParams.get("chat") : null;
  const initialChatRef = useRef(chatFromUrl);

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
  /** The ?chat= link could not be opened: it does not exist, or the list failed to load. */
  const [linkProblem, setLinkProblem] = useState<"missing" | "failed" | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [telegramSetupOpen, setTelegramSetupOpen] = useState(false);
  const [telegramSecurityBlocked, setTelegramSecurityBlocked] = useState(false);

  const [stopping, setStopping] = useState(false);
  /** The conversation the agent is working in, known once its turn has started. */
  const runningIdRef = useRef<string | null>(null);
  const stopAskedRef = useRef(false);
  // Resumable streams: the server run id + last SSE sequence let a dropped
  // connection pick up exactly where it stopped instead of losing the turn.
  const runIdRef = useRef<string | null>(null);
  const lastEventIdRef = useRef<number | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const storageKey = `agent-chat-session:${agentId}`;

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
          attachments: Array.isArray(msg.attachments) ? msg.attachments : undefined,
        })),
      );
      setLinkProblem(null);
      if (session?.id) localStorage.setItem(storageKey, session.id);
      else localStorage.removeItem(storageKey);
    },
    [storageKey],
  );

  const refreshSessions = useCallback(
    async (pinnedSessionId?: string): Promise<UnifiedChatSession[] | null> => {
      try {
        const res = await sandboxApi.listAgentChatSessions(agentId, pinnedSessionId);
        return (res.sessions || []) as unknown as UnifiedChatSession[];
      } catch {
        return null;
      }
    },
    [agentId],
  );

  // Restore session on agent switch
  useEffect(() => {
    let alive = true;
    setHistoryReady(false);
    setPending([]);
    setFailedText(null);
    setLinkProblem(null);
    setTelegramSetupOpen(false);
    setTelegramSecurityBlocked(false);
    refreshSessions(initialChatRef.current || undefined).then((loaded) => {
      if (!alive) return;
      const list = loaded ?? [];
      setSessions(list);
      const fromUrl = initialChatRef.current;
      const wanted = fromUrl || localStorage.getItem(storageKey);
      const found = list.find((s) => s.id === wanted) || null;
      if (fromUrl && !found) {
        // Never swap in another conversation: say so and keep the link as it was.
        setActiveId(null);
        setMessages([]);
        setLinkProblem(loaded ? "missing" : "failed");
      } else {
        applySession(found || list[0] || null);
      }
      // The link belongs to the first agent opened, not to every agent picked after it.
      if (loaded) initialChatRef.current = null;
      setHistoryReady(true);
    });
    return () => {
      alive = false;
    };
  }, [agentId, applySession, refreshSessions, reloadKey, storageKey]);

  // Sync ?chat= URL param when full tab mode
  useEffect(() => {
    if (!syncUrl || !historyReady || (linkProblem && !activeId)) return;
    const wanted = activeId || "";
    if ((chatFromUrl || "") === wanted) return;
    const next = new URLSearchParams(searchParams);
    if (wanted) next.set("chat", wanted);
    else next.delete("chat");
    setSearchParams(next, { replace: true });
  }, [activeId, chatFromUrl, historyReady, linkProblem, searchParams, setSearchParams, syncUrl]);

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

  // Load pending approvals scoped to this agent (now survives reload for ALL write tools via agentId!)
  const loadPending = useCallback(async () => {
    try {
      const res = await fetch(buildApiUrl("agent-approvals?status=pending"), {
        headers: tokenManager.createAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      const rows = Array.isArray(data?.approvals) ? data.approvals : [];
      const forAgent: UnifiedApprovalDraft[] = rows
        .map((row: Record<string, unknown>) => ({
          id: String(row.id || row.draft_id || ""),
          tool: String(row.action_type || row.toolName || "").toLowerCase(),
          args: asRecord(row.action_args || row.params),
          reason: String(row.reasoning || "").trim(),
          expiresAt: row.expiresAt ? String(row.expiresAt) : null,
          ownerAgent: String(row.agentId || row.agent_id || asRecord(row.action_args).agent_id || asRecord(row.params).agent_id || "").trim(),
        }))
        .filter((row: { id: string; tool: string; ownerAgent: string }) => {
          if (!row.id) return false;
          if (row.ownerAgent) return row.ownerAgent === agentId;
          return SELF_EDIT_TOOLS.has(row.tool);
        })
        .map(({ ownerAgent: _owner, ...draft }: UnifiedApprovalDraft & { ownerAgent: string }) => draft);
      setPending(forAgent);
    } catch {
      // best-effort
    }
  }, [agentId]);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  // The turn ends when the stream says so, not on the click: until then the agent
  // may still be finishing a change. Asked too early, the stop waits for the start.
  const stopGeneration = useCallback(async () => {
    stopAskedRef.current = true;
    setStopping(true);
    if (!runningIdRef.current) return;
    try {
      await sandboxApi.stopAgentChat(agentId, runningIdRef.current);
    } catch {
      stopAskedRef.current = false;
      setStopping(false);
      toast.error("تعذر إيقاف الوكيل — أعد المحاولة");
    }
  }, [agentId]);

  const mergeApprovals = useCallback((fresh: UnifiedApprovalDraft[]) => {
    if (!fresh.length) return;
    setPending((prev) => {
      const unique = fresh.filter((a) => !prev.some((p) => p.id === a.id));
      const known = prev.map((p) => ({ ...p, sessionId: p.sessionId ?? fresh.find((a) => a.id === p.id)?.sessionId }));
      return [...known, ...unique];
    });
  }, []);

  const sendMessage = useCallback(
    async (rawText?: string, opts?: { keepDraft?: boolean }) => {
      const text = String(rawText ?? input).trim();
      const currentAttachments = opts?.keepDraft ? [] : [...attachments];
      if ((!text && currentAttachments.length === 0) || sending) return;

      if (text && TELEGRAM_BOT_TOKEN_INLINE_RE.test(text)) {
        setInput("");
        setFailedText(null);
        setTelegramSecurityBlocked(true);
        setTelegramSetupOpen(true);
        setMessages((prev) => [
          ...prev,
          {
            id: uid(),
            role: "note",
            text: "🔒 لأمان حسابك، تم منع إرسال توكن بوت تليجرام كنص في المحادثة ولم يُحفظ في السجل. أدخل التوكن في نموذج الربط الآمن المشفر أدناه.",
            at: new Date().toISOString(),
          },
        ]);
        return;
      }

      setFailedText(null);
      if (!opts?.keepDraft) {
        setAttachments([]);
        setInput("");
      }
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

      const payload = {
        sessionId: activeId || undefined,
        message: text,
        mode,
        attachments: currentAttachments.length
          ? currentAttachments.map((a) => {
              const mediaUrl = a.url || (a.dataUrl && !a.dataUrl.startsWith("data:") ? a.dataUrl : undefined);
              return {
                type: a.type,
                mimeType: a.mimeType,
                ...(mediaUrl ? { url: mediaUrl } : {}),
                ...(a.dataUrl && a.dataUrl.startsWith("data:") ? { dataUrl: a.dataUrl } : {}),
                name: a.name,
              };
            })
          : undefined,
      };

      try {
        const streamUrl = buildApiUrl(`ai-sandbox/agents/${encodeURIComponent(agentId)}/chat/stream`);
        const res = await fetch(streamUrl, {
          method: "POST",
          headers: {
            ...tokenManager.createAuthHeaders(),
            "Content-Type": "application/json",
            Accept: "text/event-stream",
          },
          body: JSON.stringify(payload),
        });

        const contentType = res.headers.get("content-type") || "";
        if (!res.ok || !res.body || !contentType.includes("text/event-stream")) {
          // Graceful fallback to non-streaming endpoint if proxy/older backend returned JSON
          const fallback = await sandboxApi.sendAgentChatMessage(agentId, payload);
          if (!fallback?.success) {
            throw new Error(String((fallback as { message?: string })?.message || "تعذر إرسال الرسالة"));
          }
          setActiveId(fallback.sessionId);
          localStorage.setItem(storageKey, fallback.sessionId);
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
            ? fallback.drafts.map((d) => ({ id: String(d.id), tool: String(d.tool || ""), args: parseArgs(d.args), sessionId: fallback.sessionId }))
            : [];
          mergeApprovals(drafts);
          if (
            fallback.telegramSetupCard ||
            tools.some((t) => t.name === "telegram_channel_setup")
          ) {
            setTelegramSecurityBlocked(false);
            setTelegramSetupOpen(true);
          }
          refreshSessions().then((list) => list && setSessions(list));
          return;
        }

        const decoder = new TextDecoder();
        let streamedText = "";
        let finalTools: UnifiedToolExecution[] = [];
        const turnApprovals: UnifiedApprovalDraft[] = [];
        let turnSessionId = activeId || undefined;
        let gotFinished = false;

        const processFrames = (frames: string[]) => {
          for (const frame of frames) {
            const lines = frame.split("\n");
            const dataLine = lines.find((l) => l.startsWith("data: "));
            if (!dataLine) continue;
            const idLine = lines.find((l) => l.startsWith("id: "));
            if (idLine) {
              const seq = parseInt(idLine.slice(4), 10);
              if (Number.isFinite(seq)) lastEventIdRef.current = seq;
            }
            let evt: Record<string, unknown>;
            try {
              evt = JSON.parse(dataLine.slice(6));
            } catch {
              continue;
            }
            const type = String(evt.type || "");
            if (type === "session_ready" && evt.sessionId) {
              const sid = String(evt.sessionId);
              turnSessionId = sid;
              setActiveId(sid);
              localStorage.setItem(storageKey, sid);
            } else if (type === "run_started" && evt.thread_id) {
              runningIdRef.current = String(evt.thread_id);
              if (typeof evt.run_id === "string" && evt.run_id) runIdRef.current = evt.run_id;
              if (stopAskedRef.current) void stopGeneration();
            } else if (type === "tool_call_start" && evt.tool) {
              const step: UnifiedToolExecution = {
                name: String(evt.tool),
                status: "running",
                callId: String(evt.call_id || ""),
                argsPreview: evt.args_preview && typeof evt.args_preview === "object" ? (evt.args_preview as Record<string, string>) : undefined,
              };
              setMessages((prev) =>
                prev.map((m) => (m.id === agentMsgId ? { ...m, toolCalls: [...(m.toolCalls ?? []), step] } : m)),
              );
            } else if (type === "tool_call_end") {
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
                                durationMs: typeof evt.duration_ms === "number" ? evt.duration_ms : step.durationMs,
                                resultSummary: typeof evt.result_summary === "string" && evt.result_summary ? evt.result_summary : step.resultSummary,
                              }
                            : step,
                        ),
                      }
                    : m,
                ),
              );
            } else if (type === "approval_required" && evt.draft_id) {
              turnApprovals.push({
                id: String(evt.draft_id),
                tool: String(evt.action_type || "").toLowerCase(),
                args: parseArgs(evt.action_args),
                sessionId: turnSessionId,
              });
            } else if (type === "telegram_setup_card") {
              setTelegramSecurityBlocked(evt.reason === "token_in_chat_blocked");
              setTelegramSetupOpen(true);
            } else if (type === "text_delta" && typeof evt.delta === "string") {
              // "replace" starts the text over: the draft shown so far was not the reply.
              streamedText = evt.replace ? evt.delta : streamedText + evt.delta;
              setMessages((prev) =>
                prev.map((m) => (m.id === agentMsgId ? { ...m, text: streamedText } : m)),
              );
            } else if (type === "run_finished") {
              gotFinished = true;
              // Only the server's reply counts: an empty one means the live draft was refused.
              const finalReply = String(evt.reply ?? streamedText).trim();
              finalTools = normalizeToolCalls(evt.tool_calls);
              const status = String(evt.status || "ok");
              if (
                evt.telegram_setup_card ||
                finalTools.some((t) => t.name === "telegram_channel_setup")
              ) {
                setTelegramSetupOpen(true);
              }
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
                        ...(evt.telemetry && typeof evt.telemetry === "object"
                          ? { telemetry: evt.telemetry as UnifiedChatMessage["telemetry"] }
                          : {}),
                      }
                    : m,
                ),
              );
              if (status === "stopped") toast.info("تم إيقاف تنفيذ الطلب");
              if (!finalReply && status !== "awaiting_approval") setFailedText(text);
            } else if (type === "run_error") {
              gotFinished = true;
              const errMsg = String(evt.error || "تعذر إرسال الرسالة للوكيل");
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === agentMsgId ? { ...m, role: "error", text: errMsg, streaming: false } : m,
                ),
              );
              setFailedText(text);
            } else if (type === "run_not_found") {
              // The resumed run no longer exists; keep whatever text arrived.
              gotFinished = true;
              setMessages((prev) =>
                prev.map((m) => (m.id === agentMsgId ? { ...m, streaming: false } : m)),
              );
            }
          }
        };

        const readInto = async (reader: ReadableStreamDefaultReader<Uint8Array>) => {
          let buffer = "";
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split("\n\n");
            buffer = frames.pop() || "";
            processFrames(frames);
            if (gotFinished) break;
          }
        };

        await readInto(res.body.getReader());

        // Dropped mid-run? The server kept executing — resume where it stopped.
        let resumeAttempts = 0;
        while (!gotFinished && runIdRef.current && !stopAskedRef.current && resumeAttempts < 3) {
          resumeAttempts += 1;
          setReconnecting(true);
          await new Promise((resolve) => setTimeout(resolve, 1000 * resumeAttempts));
          try {
            const resumeRes = await fetch(streamUrl, {
              method: "POST",
              headers: {
                ...tokenManager.createAuthHeaders(),
                "Content-Type": "application/json",
                Accept: "text/event-stream",
              },
              body: JSON.stringify({
                ...payload,
                sessionId: localStorage.getItem(storageKey) || activeId || undefined,
                resumeRunId: runIdRef.current,
                lastEventId: lastEventIdRef.current ?? 0,
              }),
            });
            const resumeType = resumeRes.headers.get("content-type") || "";
            if (!resumeRes.ok || !resumeRes.body || !resumeType.includes("text/event-stream")) break;
            await readInto(resumeRes.body.getReader());
          } catch {
            break;
          } finally {
            setReconnecting(false);
          }
        }

        if (!gotFinished) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === agentMsgId
                ? { ...m, streaming: false, text: `${streamedText}\n\nانقطع الاتصال قبل اكتمال الرد — أعد المحاولة.`.trim() }
                : m,
            ),
          );
          setFailedText(text);
        }
        mergeApprovals(turnApprovals);
        refreshSessions().then((list) => list && setSessions(list));
      } catch (err: unknown) {
        const raw = err instanceof Error ? err.message : "";
        // Technical errors arrive in English; only a message written for the merchant is shown.
        const readable = /[\u0600-\u06FF]/.test(raw);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === agentMsgId
              ? { ...m, role: "error", text: readable ? raw : "تعذر إرسال الرسالة للوكيل", streaming: false }
              : m,
          ),
        );
        setFailedText(text);
      } finally {
        runningIdRef.current = null;
        stopAskedRef.current = false;
        setStopping(false);
        setSending(false);
      }
    },
    [activeId, agentId, attachments, input, mergeApprovals, mode, refreshSessions, sending, stopGeneration, storageKey],
  );

  // What is open by the time an approval answers, which may not be what was open when it was clicked.
  const latest = useRef({ activeId, mode, pending, sending, sendMessage });
  useEffect(() => {
    latest.current = { activeId, mode, pending, sending, sendMessage };
  }, [activeId, mode, pending, sending, sendMessage]);

  const decideApproval = useCallback(
    async (
      approval: UnifiedApprovalDraft,
      approved: boolean,
      customReason?: string,
      duration?: "task" | "always",
    ) => {
      setDecidingId(approval.id);
      try {
        const res = await fetch(
          buildApiUrl(`agent-approvals/${encodeURIComponent(approval.id)}/${approved ? "approve" : "reject"}`),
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
              reason:
                customReason?.trim() ||
                (approved ? "اعتماد من محادثة الوكيل" : "رفض من محادثة الوكيل"),
              ...(duration && { duration }),
            }),
          },
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data?.success === false) {
          throw new Error(String(data?.message || data?.error || `HTTP ${res.status}`));
        }
        setMessages((prev) => [
          ...prev,
          {
            id: uid(),
            role: "note",
            text: String(
              data?.note || (approved ? "تم اعتماد التعديل وتطبيقه" : "تم رفض التعديل ولم يُطبَّق"),
            ),
            at: new Date().toISOString(),
          },
        ]);
        setPending((prev) => prev.filter((item) => item.id !== approval.id));
        if (approved) onRefresh?.();
        const now = latest.current;
        const sessionId = approval.sessionId ?? (isToolRequest(approval.tool, approval.args) ? approval.args["thread_id"] : undefined);
        // The task goes on by itself once the last card of this chat is approved.
        if (
          approved &&
          data?.approvalStatus === "ok" &&
          sessionId &&
          sessionId === now.activeId &&
          !now.pending.some((item) => item.id !== approval.id && item.sessionId === sessionId) &&
          now.mode === "manager" &&
          !now.sending
        ) {
          void now.sendMessage("كمّل بعد الاعتماد", { keepDraft: true });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "تعذر تنفيذ القرار";
        toast.error(msg);
      } finally {
        setDecidingId(null);
      }
    },
    [activeId, agentId, onRefresh],
  );

  const renameSession = useCallback(
    async (sessionId: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      await sandboxApi.renameAgentChatSession(agentId, sessionId, clean);
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, title: clean } : s)));
      toast.success("تم تحديث عنوان المحادثة");
    },
    [agentId],
  );

  const deleteSession = useCallback(
    async (sessionId: string) => {
      await sandboxApi.deleteAgentChatSession(agentId, sessionId);
      setSessions((prev) => {
        const next = prev.filter((s) => s.id !== sessionId);
        if (activeId === sessionId) applySession(next[0] || null);
        return next;
      });
      toast.success("تم حذف المحادثة");
    },
    [activeId, agentId, applySession],
  );

  const submitFeedback = useCallback(
    async (messageId: string, rating: "up" | "down", correction?: string) => {
      const idx = messages.findIndex((m) => m.id === messageId);
      const target = idx >= 0 ? messages[idx] : null;
      const prevUser = idx > 0 ? [...messages.slice(0, idx)].reverse().find((m) => m.role === "user") : null;
      const res = await sandboxApi.submitAgentChatFeedback(agentId, {
        rating,
        userPrompt: prevUser?.text,
        agentReply: target?.text,
        correction,
      }).catch((err: Error) => {
        toast.error(err.message);
        throw err;
      });
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, feedback: rating } : m)));
      if (rating === "down" && res.guardrailSaved) {
        toast.success("تم حفظ التصحيح كقاعدة دائمة في تبويب قواعد الرد");
        onRefresh?.();
      } else if (rating === "up") {
        toast.success("تم تسجيل التقييم");
      }
    },
    [agentId, messages, onRefresh],
  );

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
    submitFeedback,
    telegramSetupOpen,
    telegramSecurityBlocked,
    closeTelegramSetup: () => {
      setTelegramSetupOpen(false);
      setTelegramSecurityBlocked(false);
    },
  };
}
