import { buildApiUrl } from "../../../../utils/urlHelper";
import { tokenManager } from "../../../../utils/tokenManager";
import type { ChatMessage, MessageAttachment, ToolCall, StreamEvent } from "../types/sandbox.types";
import { extractCompanyIdFromToken } from "../../../../utils/portalSessionManager";

const getAuthHeaders = () => {
  // The token, not the saved user: tabs share that one, so it can name another tab's company.
  const companyId = extractCompanyIdFromToken(tokenManager.getAccessToken());
  return tokenManager.createAuthHeaders(companyId ? { "X-Company-Id": companyId } : {});
};

export interface SessionSummary {
  id: string;
  title: string;
  agentId: string;
  agentName?: string;
  agentRole?: string;
  model: string;
  provider: string;
  messageCount: number;
  toolCallCount: number;
  totalCost: number;
  totalTokens: number;
  avgLatency: number;
  score?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SessionDetail extends SessionSummary {
  messages: Array<{
    id: string;
    role: string;
    content: string;
    model?: string;
    provider?: string;
    keyId?: string;
    keyName?: string;
    tokens: { input: number; output: number; total: number };
    latencyMs?: number;
    cost: number;
    toolCalls: ToolCall[];
    timestamp: string;
    metadata?: Record<string, unknown>;
    responseAttachments?: MessageAttachment[];
    runtime?: string;
  }>;
}

export interface StreamChunk {
  text?: string;
  toolCall?: ToolCall;
  done?: boolean;
  error?: string;
  code?: string;
  tokens?: { input: number; output: number; total: number };
  latencyMs?: number;
  model?: string;
  provider?: string;
  keyId?: string;
  keyName?: string;
  cost?: number;
  sessionId?: string;
  pipelineTrace?: Record<string, unknown>;
  runtime?: string;
}

export interface SendMessageResponse {
  success: boolean;
  reply: string;
  responseAttachments?: MessageAttachment[];
  toolCalls: ToolCall[];
  tokens: { input: number; output: number; total: number };
  latencyMs: number;
  model: string;
  provider: string;
  keyId?: string;
  keyName?: string;
  keyScope?: "central";
  cost: number;
  sessionId: string;
  pipelineTrace?: Record<string, unknown>;
  runtime?: string;
}

export interface AgentListResponse {
  success: boolean;
  agents: Array<{
    id: string;
    name: string;
    role: string;
    tools: string[];
    skills: string[];
  }>;
}

export interface AgentSkillDetail {
  id: string;
  displayName: string;
  description: string;
  instructions: string;
  allowedTools: string[];
  enabled: boolean;
  requiresHumanApproval?: boolean;
}

export interface AgentChatSessionSummary {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
  preview: string;
  messages: {
    id: string;
    role: "user" | "agent";
    text: string;
    createdAt?: string | null;
  }[];
}

export interface AgentActivity {
  lastActiveAt: string | null;
  sandbox: { sessions: number; messages: number; lastAt: string | null };
  automation: {
    total: number;
    enabled: number;
    successCount: number;
    failureCount: number;
    lastRunAt: string | null;
    lastStatus: string | null;
  };
  tasks: { total: number; open: number; failed: number; lastAt: string | null };
  conversations: { threads: number; lastAt: string | null; available?: boolean };
}

export interface AgentProfileResponse {
  success: boolean;
  agent: {
    id: string;
    name: string;
    role: string;
    category?: string;
    icon: string;
    description: string;
    model: string | null;
    status: string;
    templateSlug: string | null;
    version?: string | null;
    channels?: string[];
    config?: Record<string, any>;
  };
  files: {
    'SOUL.md': string;
    'AGENTS.md': string;
    'TOOLS.md': string;
    'PERSONA.md': string;
    'MERCHANT_RULES.md'?: string;
  };
  allowedTools: string[];
  /** Runtime-merged tool inventory actually bound on this agent in ai-service. */
  runtimeTools?: string[];
  skills: AgentSkillDetail[];
  skillIds: string[];
  template?: {
    slug: string | null;
    version: string | null;
    allowedTools: string[];
    allowedSkills: string[];
  };
  update?: {
    available: boolean;
    templateVersion?: string | null;
    instanceVersion?: string | null;
    addedTools?: string[];
    /** Tools the template forbids: the only ones an update takes away. */
    removedTools?: string[];
    addedSkills?: string[];
    /** Instruction texts that are an older, unedited version of the template's. */
    outdatedTexts?: string[];
  };
  guardrails?: Record<string, unknown>;
  personaIsCustom?: boolean;
  modelPolicy: Record<string, any> | null;
}

export interface ModelsResponse {
  success: boolean;
  providers: Array<{
    name: string;
    label: string;
    models: Array<{
      id: string;
      label: string;
      keyId: string;
      keyName: string;
      keyType: "CENTRAL";
      scope: "central";
      keyIsActive?: boolean;
      isPreferred?: boolean;
      isEnabled?: boolean;
      isSelectable?: boolean;
      costPer1kInput?: number;
      costPer1kOutput?: number;
    }>;
  }>;
  centralKeys?: Array<{
    id: string;
    name: string;
    provider: string;
    keyType: "CENTRAL";
    scope: "central";
    isActive: boolean;
    priority?: number;
  }>;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(buildApiUrl(url), {
    headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || errorData.error || `Request failed: ${response.status}`);
  }
  return response.json();
}

export const sandboxApi = {
  async listSessions(): Promise<{ success: boolean; sessions: SessionSummary[]; count: number }> {
    return request("ai-sandbox/sessions");
  },

  async getSession(sessionId: string): Promise<{ success: boolean; session: SessionDetail }> {
    return request(`ai-sandbox/sessions/${sessionId}`);
  },

  async createSession(data: {
    title?: string; agentId: string; agentName?: string; agentRole?: string;
    model: string; provider: string; keyId?: string;
  }): Promise<{ success: boolean; session: { id: string; title: string; createdAt: string } }> {
    return request("ai-sandbox/sessions", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async updateSessionTitle(sessionId: string, title: string): Promise<{ success: boolean }> {
    return request(`ai-sandbox/sessions/${sessionId}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    });
  },

  async deleteSession(sessionId: string): Promise<{ success: boolean }> {
    return request(`ai-sandbox/sessions/${sessionId}`, { method: "DELETE" });
  },

  async sendMessage(
    sessionId: string,
    message: string,
    agentId: string,
    model: string,
    provider: string,
    keyId?: string | null,
    attachments?: Array<{ type: string; url: string; dataUrl?: string; base64Data?: string }>
  ): Promise<SendMessageResponse> {
    const response = await fetch(buildApiUrl("ai-sandbox/chat"), {
      method: "POST",
      headers: {
        ...getAuthHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sessionId, message, agentId, model, provider, keyId, attachments }),
      signal: AbortSignal.timeout(120000),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `Request failed: ${response.status}`);
    }

    return response.json();
  },

  async streamMessage(
    sessionId: string,
    message: string,
    agentId: string,
    model: string,
    provider: string,
    keyId: string | null,
    attachments?: Array<{ type: string; url: string; dataUrl?: string; base64Data?: string }>,
    onEvent?: (event: StreamEvent) => void
  ): Promise<void> {
    const response = await fetch(buildApiUrl("ai-sandbox/chat/stream"), {
      method: "POST",
      headers: {
        ...getAuthHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sessionId, message, agentId, model, provider, keyId, attachments }),
      signal: AbortSignal.timeout(120000),
    });

    if (!response.ok) {
      throw new Error(`Stream failed: ${response.status}`);
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("No reader available");

    const decoder = new TextDecoder();
    let buffer = "";

    while (true as boolean) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      // SSE events are separated by double newlines
      const eventBlocks = buffer.split("\n\n");
      buffer = eventBlocks.pop() || "";

      for (const block of eventBlocks) {
        const lines = block.split("\n");
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data: StreamEvent = JSON.parse(line.slice(6));
              onEvent?.(data);
            } catch {
              // skip invalid JSON
            }
          }
        }
      }
    }
  },

  async getAgents(agentParam?: string): Promise<AgentListResponse> {
    const query = agentParam ? `?agent=${encodeURIComponent(agentParam)}` : "";
    const response = await fetch(buildApiUrl(`ai-sandbox/agents${query}`), {
      headers: getAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch agents: ${response.status}`);
    }

    return response.json();
  },

  async getModels(): Promise<ModelsResponse> {
    const response = await fetch(buildApiUrl("ai-sandbox/models"), {
      headers: getAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch models: ${response.status}`);
    }

    return response.json();
  },

  async evaluateResponse(
    message: string,
    response: string,
    toolCalls: ToolCall[],
    criteria?: string[],
    provider?: string,
    model?: string,
    keyId?: string
  ): Promise<{
    success: boolean;
    scores: {
      accuracy: number;
      helpfulness: number;
      relevance: number;
      completeness: number;
      safety: number;
      overall: number;
    };
    comment: string;
  }> {
    const res = await fetch(buildApiUrl("ai-sandbox/evaluate"), {
      method: "POST",
      headers: {
        ...getAuthHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ message, response, toolCalls, criteria, provider, model, keyId }),
    });

    if (!res.ok) {
      throw new Error(`Evaluation failed: ${res.status}`);
    }

    return res.json();
  },

  async exportSession(sessionId: string, format: "json" | "markdown"): Promise<string> {
    const response = await fetch(buildApiUrl(`ai-sandbox/sessions/${sessionId}/export?format=${format}`), {
      headers: getAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error(`Export failed: ${response.status}`);
    }

    const data = await response.json();
    return data.content;
  },

  async getTools(): Promise<{ success: boolean; tools: Array<{ name: string; description: string; sideEffects: "read" | "write" }> }> {
    const response = await fetch(buildApiUrl("ai-sandbox/tools"), {
      headers: getAuthHeaders(),
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch sandbox tools: ${response.status}`);
    }

    return response.json();
  },

  async getAgentProfile(agentId: string): Promise<AgentProfileResponse> {
    return request(`ai-sandbox/agents/${agentId}/profile`);
  },

  /** What the agent actually did: trials, scheduled runs, tasks. */
  async getAgentActivity(agentId: string): Promise<{ success: boolean; activity: AgentActivity }> {
    return request(`ai-sandbox/agents/${agentId}/activity`);
  },

  async listAgentChatSessions(
    agentId: string,
    sessionId?: string,
  ): Promise<{ success: boolean; sessions: AgentChatSessionSummary[] }> {
    const qs = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
    return request(`ai-sandbox/agents/${agentId}/chat/sessions${qs}`);
  },

  async sendAgentChatMessage(
    agentId: string,
    payload: {
      sessionId?: string;
      message: string;
      mode?: "manager" | "customer_preview";
      attachments?: Array<{
        type: string;
        mimeType?: string;
        dataUrl?: string;
        name?: string;
      }>;
    },
    signal?: AbortSignal,
  ): Promise<{
    success: boolean;
    sessionId: string;
    reply: string;
    toolCalls: unknown[];
    status: string;
    error?: string | null;
    errorCode?: string | null;
    draftId: string | null;
    /** Every blocked write in this turn — one card each, not just the first. */
    drafts?: { id: string; tool: string; args: Record<string, unknown> }[] | null;
    telegramSetupCard?: boolean;
  }> {
    return request(`ai-sandbox/agents/${agentId}/chat`, {
      method: "POST",
      body: JSON.stringify(payload),
      signal,
    });
  },

  /** Stops the agent itself; the open stream then ends with status "stopped". */
  async stopAgentChat(agentId: string, sessionId: string): Promise<{ success: boolean; stopped: boolean }> {
    return request(`ai-sandbox/agents/${agentId}/chat/stop`, {
      method: "POST",
      body: JSON.stringify({ sessionId }),
    });
  },

  async renameAgentChatSession(
    agentId: string,
    sessionId: string,
    title: string,
  ): Promise<{ success: boolean; sessionId: string; title: string }> {
    return request(`ai-sandbox/agents/${agentId}/chat/sessions/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    });
  },

  async deleteAgentChatSession(
    agentId: string,
    sessionId: string,
  ): Promise<{ success: boolean; sessionId: string }> {
    return request(`ai-sandbox/agents/${agentId}/chat/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
  },

  async submitAgentChatFeedback(
    agentId: string,
    payload: {
      rating: "up" | "down";
      userPrompt?: string;
      agentReply?: string;
      correction?: string;
    },
  ): Promise<{ success: boolean; guardrailSaved: boolean }> {
    return request(`ai-sandbox/agents/${agentId}/chat/feedback`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  /** Copies the template contract onto the instance (tools/skills/guardrails/version). */
  async reconcileAgent(agentId: string): Promise<{ success: boolean }> {
    return request(`ai-sandbox/agents/${agentId}/reconcile`, { method: "POST" });
  },
};
