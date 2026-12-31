import type { AgentTurnTelemetry } from "@shared/contract";

export type UnifiedChatRole = "user" | "agent" | "note" | "error";

export type UnifiedChatMode = "manager" | "customer_preview";

export interface UnifiedToolExecution {
  name: string;
  status: "running" | "success" | "failed" | "awaiting_approval" | "error";
  draftId?: string;
  /** Pairs a live step's start with its end. */
  callId?: string;
  /** AG-UI redacted tool arguments preview. */
  argsPreview?: Record<string, unknown>;
  /** Execution duration in milliseconds. */
  durationMs?: number;
  /** Short merchant-readable summary of the tool result. */
  resultSummary?: string;
}

export interface UnifiedAttachment {
  id: string;
  type: "image" | "audio" | "pdf" | "excel" | "word";
  mimeType: string;
  name: string;
  dataUrl: string;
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
  telemetry?: AgentTurnTelemetry | null;
}

export interface UnifiedApprovalDraft {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  /** The conversation that raised it, when it was raised here: its history gets the outcome. */
  threadId?: string | null;
  /** Why the agent asked, and how long the request stays open. */
  reason?: string;
  createdAt?: string | null;
  expiresAt?: string | null;
  status?: string;
  decidedAt?: string | null;
}

export interface UnifiedInstructionSnapshot {
  SOUL?: string;
  AGENTS?: string;
  TOOLS?: string;
  PERSONA?: string;
}

export interface UnifiedChatSession {
  id: string;
  /** Who started it, when it was someone else. */
  startedBy?: string;
  title: string;
  updatedAt: string;
  messageCount: number;
  preview: string;
  messages: Array<{
    id: string;
    role: "user" | "agent";
    text: string;
    toolCalls?: unknown[];
    attachments?: Array<{
      id?: string;
      type?: string;
      mimeType?: string;
      name?: string;
      dataUrl?: string;
    }>;
    createdAt?: string | null;
  }>;
}
