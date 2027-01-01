export type UnifiedChatRole = "user" | "agent" | "note" | "error";

export type UnifiedChatMode = "manager" | "customer_preview";

export interface UnifiedToolExecution {
  name: string;
  status: "running" | "success" | "failed" | "awaiting_approval" | "error";
  draftId?: string;
  /** Pairs a live step's start with its end. */
  callId?: string;
  /** AG-UI redacted argument preview. */
  argsPreview?: Record<string, string>;
  /** Execution duration in milliseconds. */
  durationMs?: number;
  /** Short summary of tool outcome. */
  resultSummary?: string;
}

export interface UnifiedAttachment {
  id: string;
  type: "image" | "video" | "audio" | "pdf" | "excel" | "word";
  mimeType: string;
  name: string;
  dataUrl: string;
  url?: string;
}

export interface UnifiedTurnTelemetry {
  model?: string | null;
  provider?: string | null;
  reasoningEffort?: string | null;
  reasoningContent?: string | null;
  promptTokens?: number | null;
  outputTokens?: number | null;
  cachedTokens?: number | null;
  cacheHitRatio?: number | null;
  tokenBudget?: number | null;
  historyCompacted?: boolean;
  historyDroppedCount?: number;
  toolCount?: number;
  offeredToolCount?: number;
}

export interface UnifiedChatMessage {
  id: string;
  role: UnifiedChatRole;
  text: string;
  at?: string | null;
  streaming?: boolean;
  toolCalls?: UnifiedToolExecution[];
  attachments?: UnifiedAttachment[];
  feedback?: "up" | "down" | null;
  telemetry?: UnifiedTurnTelemetry | null;
}

export interface UnifiedApprovalDraft {
  /** The chat this card came up in. Missing when it was loaded from the list: then nobody knows. */
  sessionId?: string;
  id: string;
  tool: string;
  args: Record<string, unknown>;
  /** Why the agent asked, and when the request closes. */
  reason?: string;
  expiresAt?: string | null;
}

export interface UnifiedInstructionSnapshot {
  SOUL?: string;
  AGENTS?: string;
  TOOLS?: string;
  PERSONA?: string;
}

export interface UnifiedChatSession {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
  preview: string;
  messages: Array<{
    id: string;
    role: "user" | "agent";
    text: string;
    toolCalls?: unknown[];
    attachments?: UnifiedAttachment[];
    createdAt?: string | null;
  }>;
}

/** What the page sidebar needs to list and open this agent's conversations. */
export interface AgentChatNav {
  ready: boolean;
  sessions: UnifiedChatSession[];
  activeId: string | null;
  /** null starts a new conversation. */
  open: (session: UnifiedChatSession | null) => void;
  rename: (sessionId: string, title: string) => Promise<void>;
  remove: (sessionId: string) => Promise<void>;
}
