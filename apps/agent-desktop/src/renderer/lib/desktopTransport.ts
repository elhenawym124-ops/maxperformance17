import type { ElectronAPI, Result } from '@shared/bridge';
import type {
  ApprovalRecord,
  ApprovalDecision,
  ApprovalDecisionRequest,
  AgentChatSession,
  ChatSendResult,
  ChatStreamEndEnvelope,
  ChatStreamEvent,
  ChatStreamRequest,
  ChatTransport,
} from '@shared/contract';

/** The renderer's only way out: the contextBridge API exposed by the preload script. */
export function bridge(): ElectronAPI {
  const api = window.electronAPI;
  if (!api) throw new Error('Desktop bridge is unavailable');
  return api;
}

type WithData<T> = Extract<Result<T>, { success: true }>;

function unwrap<T>(result: Result<T>): WithData<T> {
  if (!result.success) throw new Error(result.error);
  return result as WithData<T>;
}

export function abortError(): Error {
  return Object.assign(new Error('Aborted'), { name: 'AbortError' });
}

/** A stream the main process could not open as SSE: the hook retries through `send`. */
export function fallbackError(message: string): Error & { fallback: boolean } {
  return Object.assign(new Error(message || 'تعذر فتح البث الحي مع الوكيل'), { fallback: true });
}

function streamFailure(envelope: ChatStreamEndEnvelope): Error {
  return envelope.fallback ? fallbackError(envelope.error || '') : new Error(envelope.error || 'تعذر إرسال الرسالة للوكيل');
}

/**
 * `ChatTransport` over IPC. The main process owns the network: it opens the SSE request with the
 * session token and forwards each frame as `chat:stream:event` tagged with our request id.
 */
export const desktopTransport: ChatTransport = {
  async listSessions(agentId, pinnedSessionId): Promise<AgentChatSession[]> {
    return unwrap(await bridge().agents.sessions(agentId, pinnedSessionId ?? null)).sessions;
  },

  async renameSession(agentId, sessionId, title): Promise<void> {
    unwrap(await bridge().agents.renameSession(agentId, sessionId, title));
  },

  async deleteSession(agentId, sessionId): Promise<void> {
    unwrap(await bridge().agents.deleteSession(agentId, sessionId));
  },

  async listPendingApprovals(): Promise<ApprovalRecord[]> {
    return unwrap(await bridge().approvals.list('pending')).approvals;
  },

  decideApproval(request: ApprovalDecisionRequest): Promise<ApprovalDecision> {
    return bridge().approvals.decide(request);
  },

  async sendFeedback(payload): Promise<void> {
    unwrap(await bridge().chat.feedback(payload as unknown as Record<string, string>));
  },

  stream(request: ChatStreamRequest, onEvent: (event: ChatStreamEvent) => void, signal: AbortSignal): Promise<void> {
    const api = bridge();
    return new Promise<void>((resolve, reject) => {
      let requestId = '';
      let settled = false;

      const offEvent = api.chat.onEvent((envelope) => {
        if (envelope.requestId === requestId) onEvent(envelope.event);
      });
      const offEnd = api.chat.onEnd((envelope) => {
        if (envelope.requestId !== requestId) return;
        if (envelope.error) finish(() => reject(streamFailure(envelope)));
        else finish(() => resolve());
      });
      const onAbort = () => {
        if (requestId) void api.chat.streamAbort(requestId);
        finish(() => reject(abortError()));
      };

      const finish = (settle: () => void) => {
        if (settled) return;
        settled = true;
        offEvent();
        offEnd();
        signal.removeEventListener('abort', onAbort);
        settle();
      };

      signal.addEventListener('abort', onAbort, { once: true });
      if (signal.aborted) {
        onAbort();
        return;
      }

      api.chat
        .streamStart(request)
        .then((start) => {
          if (!start.success) {
            finish(() => reject(new Error(start.error)));
            return;
          }
          requestId = start.requestId;
        })
        .catch((err: unknown) => finish(() => reject(err instanceof Error ? err : new Error(String(err)))));
    });
  },

  async send(request): Promise<ChatSendResult> {
    const result = await bridge().chat.send(request);
    return { ...result, success: result.success !== false };
  },
};
