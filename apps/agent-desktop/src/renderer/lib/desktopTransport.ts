import type { ElectronAPI, Result } from '@shared/bridge';
import type {
  ApprovalRecord,
  ApprovalDecision,
  ApprovalDecisionRequest,
  AgentChatSession,
  ChatSendResult,
  ChatStreamEndEnvelope,
  ChatStreamEvent,
  ChatStreamEventEnvelope,
  ChatStreamRequest,
  ChatTransport,
  TurnFailure,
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

function streamFailure({ error, fallback, uncertain }: ChatStreamEndEnvelope): TurnFailure {
  return Object.assign(new Error(error), { fallback, uncertain });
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

  async sendFeedback(payload) {
    return unwrap(await bridge().chat.feedback(payload));
  },

  async stopTurn(agentId, sessionId): Promise<boolean> {
    return unwrap(await bridge().chat.stop(agentId, sessionId)).stopped;
  },

  stream(request: ChatStreamRequest, onEvent: (event: ChatStreamEvent) => void): Promise<void> {
    const api = bridge();
    return new Promise<void>((resolve, reject) => {
      let requestId = '';
      let starting = true;
      let settled = false;
      // The main process starts streaming before its invoke reply reaches us; the
      // first frames (session_ready, even run_finished on a fast answer) can arrive
      // before requestId is known. Buffer them instead of dropping them as foreign.
      const earlyEvents: ChatStreamEventEnvelope[] = [];
      const earlyEnds: ChatStreamEndEnvelope[] = [];

      const offEvent = api.chat.onEvent((envelope) => {
        if (starting) {
          earlyEvents.push(envelope);
          return;
        }
        if (envelope.requestId === requestId) onEvent(envelope.event);
      });
      const settleEnd = (envelope: ChatStreamEndEnvelope) => {
        if (envelope.error) finish(() => reject(streamFailure(envelope)));
        else finish(() => resolve());
      };
      const offEnd = api.chat.onEnd((envelope) => {
        if (starting) {
          earlyEnds.push(envelope);
          return;
        }
        if (envelope.requestId === requestId) settleEnd(envelope);
      });
      const finish = (settle: () => void) => {
        if (settled) return;
        settled = true;
        offEvent();
        offEnd();
        settle();
      };

      api.chat
        .streamStart(request)
        .then((start) => {
          if (settled) return;
          if (!start.success) {
            starting = false;
            finish(() => reject(new Error(start.error)));
            return;
          }
          requestId = start.requestId;
          starting = false;
          for (const envelope of earlyEvents) {
            if (envelope.requestId === requestId) onEvent(envelope.event);
          }
          earlyEvents.length = 0;
          const finalEnvelope = earlyEnds.find((envelope) => envelope.requestId === requestId);
          earlyEnds.length = 0;
          if (finalEnvelope) settleEnd(finalEnvelope);
        })
        .catch((err: unknown) => finish(() => reject(err instanceof Error ? err : new Error(String(err)))));
    });
  },

  async send(request): Promise<ChatSendResult> {
    const result = await bridge().chat.send(request);
    return { ...result, success: result.success !== false };
  },
};
