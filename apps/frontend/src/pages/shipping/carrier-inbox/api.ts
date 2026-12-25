import type {
  AgentSettings,
  AutonomousAgentOption,
  ThreadDetailResponse,
  ThreadsQuery,
  ThreadsResponse,
} from './types';
import { tokenManager } from '../../../utils/tokenManager';

const BASE = '/api/v1/shipping-agent';

export class CarrierInboxError extends Error {
  code?: string;
  status?: number;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'CarrierInboxError';
    this.status = status;
    this.code = code;
  }
}

function authHeaders(): Record<string, string> {
  const token = tokenManager.getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      credentials: 'include',
      ...init,
      headers: {
        ...authHeaders(),
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw new CarrierInboxError('تعذر الاتصال بالسيرفر');
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok || (payload && payload.success === false)) {
    if (response.status === 401) {
      throw new CarrierInboxError('انتهت صلاحية الجلسة، أعد تسجيل الدخول', 401, payload?.code);
    }
    throw new CarrierInboxError(
      payload?.error || payload?.message || `فشل الطلب (${response.status})`,
      response.status,
      payload?.code,
    );
  }

  return payload as T;
}

export const carrierInboxApi = {
  listThreads(query: ThreadsQuery): Promise<ThreadsResponse> {
    const params = new URLSearchParams();
    if (query.status && query.status !== 'all') params.set('status', query.status);
    if (query.providerKey && query.providerKey !== 'all') params.set('providerKey', query.providerKey);
    if (query.unreadOnly) params.set('unreadOnly', 'true');
    if (query.search) params.set('search', query.search);
    params.set('limit', String(query.limit));
    if (query.cursor) params.set('cursor', query.cursor);
    return request<ThreadsResponse>(`/threads?${params.toString()}`);
  },

  getThread(threadId: string): Promise<ThreadDetailResponse> {
    return request<ThreadDetailResponse>(`/threads/${encodeURIComponent(threadId)}`);
  },

  markRead(threadId: string): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`/threads/${encodeURIComponent(threadId)}/read`, {
      method: 'POST',
    });
  },

  reply(threadId: string, message: string): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`/threads/${encodeURIComponent(threadId)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  },

  close(threadId: string): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(`/threads/${encodeURIComponent(threadId)}/close`, {
      method: 'POST',
    });
  },

  sync(payload: { threadId?: string; discover?: boolean }): Promise<{
    success: boolean;
    scanned?: number;
    created?: number;
    newMessagesCount?: number;
    totalNewMessages?: number;
    syncedThreads?: number;
  }> {
    return request(`/threads/sync`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listAgents(): Promise<{ success: boolean; agents: AutonomousAgentOption[] }> {
    return request<{ success: boolean; agents: AutonomousAgentOption[] }>(`/agents`);
  },

  getSettings(): Promise<{ success: boolean; settings: AgentSettings }> {
    return request<{ success: boolean; settings: AgentSettings }>(`/settings`);
  },

  updateSettings(patch: Partial<AgentSettings>): Promise<{ success: boolean; settings: AgentSettings }> {
    return request<{ success: boolean; settings: AgentSettings }>(`/settings`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  runAutonomous(payload: { discover?: boolean } = {}): Promise<{
    success: boolean;
    skipped?: boolean;
    reason?: string;
    agentName?: string;
    processed?: { returns: number; shipmentConversations: number; tickets: number };
    reply?: string;
  }> {
    return request(`/run-autonomous`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
