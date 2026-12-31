/**
 * Agentic chat loop for the side panel ("Local Agent Mode").
 *
 * user turn ─▶ read page ─▶ agent reply ─▶ [action card] ─▶ (approve) ─▶ execute
 *      ▲                                                              │
 *      └──────────────── observation + fresh page state ◀────────────┘   (≤ MAX_AGENT_STEPS)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AgentAction,
  ChatMessage,
  ChatSession,
  ExtensionAgent,
  ExtensionSettings,
  TabContext,
  UserSession,
} from '../types/extension';
import { HistoryEntry, fetchSessionHistory, fetchSessions, sendAgentMessage } from '../services/api';
import {
  PendingPrompt,
  bridgeRuntime,
  chromeStorage,
  consumePendingPrompt,
  onPendingPrompt,
} from '../services/chrome';
import {
  ActionAck,
  MAX_AGENT_STEPS,
  PageSnapshot,
  actionTier,
  blockedDomain,
  buildObservationText,
  buildOutboundMessage,
  extractUserText,
  isObservation,
  observationDisplay,
  parseAgentReply,
  runLocalAction,
  stopLocalAgent,
} from '../services/agentRuntime';


interface Options {
  session: UserSession | null;
  currentAgent: ExtensionAgent;
  settings: ExtensionSettings;
  activeTab: TabContext | null;
  includeContext: boolean;
  onUnauthorized?: () => void;
  onAgentSitesChanged?: (sites: string[]) => void;
}

export interface SendOptions {
  targetTabId?: number;
  attachScreenshot?: boolean;
}

const uid = (p: string) => `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

function toHistoryMessage(h: HistoryEntry): ChatMessage | null {
  const ts = h.createdAt ? new Date(h.createdAt).getTime() : Date.now();
  if (h.role === 'system') return null;
  if (isObservation(h.content)) {
    return { id: uid('obs'), role: 'system', kind: 'observation', content: h.content.split('\n')[0], timestamp: ts, status: 'success' };
  }
  if (h.role === 'user') {
    const text = extractUserText(h.content);
    return text ? { id: uid('user'), role: 'user', content: text, timestamp: ts, status: 'success' } : null;
  }
  const { text } = parseAgentReply(h.content);
  return text ? { id: uid('bot'), role: 'assistant', content: text, timestamp: ts, status: 'success' } : null;
}

export function useAgentChat({
  session,
  currentAgent,
  settings,
  activeTab,
  includeContext,
  onUnauthorized,
  onAgentSitesChanged,
}: Options) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [isActing, setIsActing] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [runSteps, setRunSteps] = useState(0);

  const sessionIdRef = useRef<string | null>(null);
  const stepsRef = useRef(0);
  const stopRef = useRef(false);
  const busyRef = useRef(false);
  const latest = useRef({ currentAgent, settings, activeTab, includeContext, messages });
  latest.current = { currentAgent, settings, activeTab, includeContext, messages };

  const patch = useCallback((id: string, p: Partial<ChatMessage>) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...p } : m)));
  }, []);
  const push = useCallback((m: ChatMessage) => {
    setMessages((prev) => [...prev, m]);
  }, []);
  const pushCard = useCallback((action: AgentAction): string => {
    const id = uid('act');
    setMessages((prev) => [...prev, { id, role: 'assistant', kind: 'action', content: '', action, actionState: 'pending', timestamp: Date.now(), status: 'success' }]);
    return id;
  }, []);

  const ensureSession = useCallback(async (): Promise<string> => {
    if (sessionIdRef.current) return sessionIdRef.current;
    const id = `ext_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    sessionIdRef.current = id;
    setSessionId(id);
    await chromeStorage.saveLastSession({ id, agentSlug: latest.current.currentAgent.slug });
    return id;
  }, []);

  const ask = useCallback(
    async (outbound: string, images?: string[]): Promise<{ text: string; action: AgentAction | null }> => {
      const sid = await ensureSession();
      setIsThinking(true);
      let reply = '';
      try {
        reply = await sendAgentMessage(outbound, {
          agentSlug: latest.current.currentAgent.slug,
          sessionId: sid,
          images,
        });
      } finally {
        setIsThinking(false);
      }
      if (stopRef.current) return { text: '', action: null };
      const { text, actions } = parseAgentReply(reply);
      return { text, action: actions[0] || null };
    },
    [ensureSession]
  );

  /** Executes an approved action, reports the observation to the agent and continues the loop. */
  const continueWithAction = useCallback(
    async (cardId: string, action: AgentAction, tabId?: number) => {
      patch(cardId, { actionState: 'running' });
      setIsActing(true);
      let ack: ActionAck;
      try {
        ack = await runLocalAction(action, tabId);
      } catch (err: any) {
        ack = { ok: false, errorCode: 'LOCAL_DISPATCH_FAILED', error: String(err?.message || err) };
      } finally {
        setIsActing(false);
      }

      const domain = blockedDomain(ack, tabId === undefined ? latest.current.activeTab?.url : undefined);
      if (domain) {
        patch(cardId, { actionState: 'blocked', actionError: String(ack.errorCode || 'DOMAIN_NOT_ALLOWED'), requestDomain: domain });
        return;
      }

      patch(cardId, {
        actionState: ack.ok ? 'done' : 'failed',
        actionError: ack.ok ? undefined : String(ack.errorCode || 'ACTION_FAILED'),
      });
      push({ id: uid('obs'), role: 'system', kind: 'observation', content: observationDisplay(action, ack), timestamp: Date.now(), status: 'success' });

      stepsRef.current += 1;
      setRunSteps(stepsRef.current);
      if (stopRef.current) return;
      if (stepsRef.current >= MAX_AGENT_STEPS) {
        push({ id: uid('sys'), role: 'system', kind: 'observation', content: `بلغت الحد الأقصى لخطوات التنفيذ (${MAX_AGENT_STEPS}). ابدأ طلبًا جديدًا للمتابعة.`, timestamp: Date.now(), status: 'success' });
        return;
      }

      let fresh: PageSnapshot | null = null;
      let images: string[] | undefined;
      if (action.action === 'screenshot' && ack.ok && ack.data?.dataUrl) {
        images = [ack.data.dataUrl];
      } else if (action.action !== 'close_tab' && action.action !== 'list_tabs') {
        await new Promise((r) => setTimeout(r, 900));
        const read = await runLocalAction({ action: 'read_page', params: { maxChars: 2500 } }, tabId);
        if (read.ok) fresh = read.data;
      }

      try {
        const { text, action: next } = await ask(buildObservationText(action, ack, fresh), images);
        if (text) push({ id: uid('bot'), role: 'assistant', content: text, timestamp: Date.now(), status: 'success' });
        if (next) {
          const nextId = pushCard(next);
          if (actionTier(next.action) === 'read' || latest.current.settings.approvalMode === 'auto') {
            await continueWithAction(nextId, next, tabId);
          }
        }
      } catch (err: any) {
        if (err?.message === 'UNAUTHORIZED') onUnauthorized?.();
        else push({ id: uid('err'), role: 'assistant', content: `حدث خطأ أثناء معالجة الطلب: ${err.message}`, timestamp: Date.now(), status: 'error' });
      }
    },
    [ask, onUnauthorized, patch, push, pushCard]
  );

  const requestSite = useCallback((domain: string, replayText?: string) => {
    push({ id: uid('site'), role: 'system', kind: 'site-request', content: `المساعد يحتاج إذنك للوصول إلى ${domain}`, requestDomain: domain, replayText, timestamp: Date.now(), status: 'success' });
  }, [push]);

  const send = useCallback(
    async (text: string, opts: SendOptions = {}) => {
      if (!text.trim() || busyRef.current) return;
      busyRef.current = true;
      stepsRef.current = 0;
      setRunSteps(0);
      stopRef.current = false;
      setMessages((prev) => prev.map((m) => (m.kind === 'action' && m.actionState === 'pending' ? { ...m, actionState: 'rejected' } : m)));

      try {
        const { activeTab: tab, includeContext: withCtx, settings: cfg } = latest.current;
        const tabId = opts.targetTabId ?? tab?.tabId;
        push({ id: uid('user'), role: 'user', content: text, timestamp: Date.now(), status: 'success', tabContext: withCtx && tab ? tab : undefined });

        let snapshot: PageSnapshot | null = null;
        let images: string[] | undefined;
        if (withCtx && tabId !== undefined) {
          const read = await runLocalAction({ action: 'read_page', params: { maxChars: 6000 } }, tabId);
          if (read.ok) snapshot = read.data;
          else {
            const domain = blockedDomain(read, tab?.url);
            if (domain) {
              requestSite(domain, text);
              return;
            }
          }
        }
        if (opts.attachScreenshot) {
          const shot = await runLocalAction({ action: 'screenshot' }, tabId);
          if (shot.ok && shot.data?.dataUrl) images = [shot.data.dataUrl];
          else {
            const domain = blockedDomain(shot, tab?.url);
            if (domain) {
              requestSite(domain, text);
              return;
            }
          }
        }

        const { text: replyText, action } = await ask(buildOutboundMessage(text, snapshot, { actionsEnabled: cfg.agentActionsEnabled }), images);
        if (replyText) push({ id: uid('bot'), role: 'assistant', content: replyText, timestamp: Date.now(), status: 'success' });
        if (action) {
          const cardId = pushCard(action);
          if (actionTier(action.action) === 'read' || cfg.approvalMode === 'auto') {
            await continueWithAction(cardId, action, tabId);
          }
        }
      } catch (err: any) {
        if (err?.message === 'UNAUTHORIZED') onUnauthorized?.();
        else push({ id: uid('err'), role: 'assistant', content: `حدث خطأ أثناء معالجة الطلب: ${err.message}`, timestamp: Date.now(), status: 'error', replayText: text });
      } finally {
        busyRef.current = false;
      }
    },
    [ask, continueWithAction, onUnauthorized, push, pushCard, requestSite]
  );

  const approve = useCallback(
    async (messageId: string) => {
      if (busyRef.current) return;
      const card = latest.current.messages.find((m) => m.id === messageId && m.kind === 'action' && m.action);
      if (!card || !card.action) return;
      busyRef.current = true;
      stopRef.current = false;
      try {
        await continueWithAction(messageId, card.action);
      } finally {
        busyRef.current = false;
      }
    },
    [continueWithAction]
  );

  const reject = useCallback((messageId: string) => patch(messageId, { actionState: 'rejected' }), [patch]);

  const stop = useCallback(() => {
    stopRef.current = true;
    stopLocalAgent();
    push({ id: uid('sys'), role: 'system', kind: 'observation', content: 'تم إيقاف التنفيذ.', timestamp: Date.now(), status: 'success' });
  }, [push]);

  /** Grants the assistant access to a site (Chrome permission + agentSites), then resumes the blocked turn. */
  const allowSite = useCallback(
    async (domain: string, retry?: { text?: string; messageId?: string }) => {
      const granted = await bridgeRuntime.requestHostPermission(domain);
      if (!granted) {
        push({ id: uid('sys'), role: 'system', kind: 'observation', content: `لم يُمنح إذن الوصول إلى ${domain}.`, timestamp: Date.now(), status: 'success' });
        return;
      }
      const sites = Array.from(new Set([...latest.current.settings.agentSites, domain]));
      await chromeStorage.saveSettings({ agentSites: sites });
      onAgentSitesChanged?.(sites);

      if (retry?.messageId) {
        const card = latest.current.messages.find((m) => m.id === retry.messageId && m.action);
        if (card?.action) {
          patch(retry.messageId, { actionState: 'pending', requestDomain: undefined, actionError: undefined });
          if (!busyRef.current) {
            busyRef.current = true;
            stopRef.current = false;
            try {
              await continueWithAction(retry.messageId, card.action);
            } finally {
              busyRef.current = false;
            }
          }
        }
        return;
      }
      if (retry?.text) await send(retry.text);
    },
    [continueWithAction, onAgentSitesChanged, patch, push, send]
  );

  const refreshSessions = useCallback(async () => {
    try {
      setSessions(await fetchSessions());
    } catch {
      /* non-blocking */
    }
  }, []);

  const openSession = useCallback(
    async (id: string) => {
      if (busyRef.current) return;
      setIsLoadingHistory(true);
      try {
        const history = await fetchSessionHistory(id);
        sessionIdRef.current = id;
        setSessionId(id);
        setMessages(history.map(toHistoryMessage).filter((m): m is ChatMessage => Boolean(m)));
        await chromeStorage.saveLastSession({ id, agentSlug: latest.current.currentAgent.slug });
      } catch (err: any) {
        if (err?.message === 'UNAUTHORIZED') onUnauthorized?.();
      } finally {
        setIsLoadingHistory(false);
      }
    },
    [onUnauthorized]
  );

  const newChat = useCallback(async () => {
    if (busyRef.current) return;
    sessionIdRef.current = null;
    setSessionId(null);
    setMessages([]);
    await chromeStorage.saveLastSession(null);
  }, []);

  const retry = useCallback((msg: ChatMessage) => send(msg.replayText ?? msg.content), [send]);

  // Restore the last session + refresh the session list whenever the auth session changes.
  const token = session?.token || null;
  useEffect(() => {
    if (!token) {
      setMessages([]);
      sessionIdRef.current = null;
      setSessionId(null);
      setSessions([]);
      return;
    }
    let cancelled = false;
    (async () => {
      await refreshSessions();
      const last = await chromeStorage.getLastSession();
      if (!cancelled && last?.id) await openSession(last.id);
    })();
    return () => {
      cancelled = true;
    };
  }, [token, openSession, refreshSessions]);

  // Right-click → "Ask MaxP": pick up the queued prompt (also any prompt queued before login).
  useEffect(() => {
    if (!token) return;
    const unsub = onPendingPrompt((p: PendingPrompt) => {
      void send(p.prompt, { targetTabId: p.tabId ?? undefined });
    });
    void consumePendingPrompt().then((p) => {
      if (p) void send(p.prompt, { targetTabId: p.tabId ?? undefined });
    });
    return unsub;
  }, [token, send]);

  return {
    messages,
    isThinking,
    isActing,
    isBusy: isThinking || isActing,
    sessionId,
    sessions,
    isLoadingHistory,
    runSteps,
    send,
    approve,
    reject,
    stop,
    allowSite,
    openSession,
    newChat,
    refreshSessions,
    retry,
  };
}
