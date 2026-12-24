import type { ApprovalRecord } from "@shared/contract";
import type { UnifiedApprovalDraft } from "./types";

/** The server writes an approval's outcome into the history as if the agent had said it. */
export const APPROVAL_NOTE = "[بوابة الموافقات]";

const SELF_EDIT_TOOLS = new Set([
  "manage_agent_skill",
  "update_agent_identity",
  "update_agent_instructions",
  "record_learned_rule",
]);

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const approvalTool = (row: ApprovalRecord): string => String(row.action_type || row.toolName || "").toLowerCase();

/** The agent that asked, when the server knows it. */
export const approvalOwner = (row: ApprovalRecord): string =>
  String(row.agentId || row.agent_id || asRecord(row.action_args).agent_id || asRecord(row.params).agent_id || "").trim();

/** Whether an approval's card shows in this agent's chat. Ownerless self-edits show in every agent's. */
export function approvalBelongsTo(row: ApprovalRecord, agentId: string): boolean {
  const owner = approvalOwner(row);
  return owner ? owner === agentId : SELF_EDIT_TOOLS.has(approvalTool(row));
}

export function toDraft(row: ApprovalRecord): UnifiedApprovalDraft {
  const when = (value: unknown) => (value ? String(value) : null);
  return {
    id: String(row.id || row.draft_id || ""),
    tool: approvalTool(row),
    args: asRecord(row.action_args || row.params),
    reason: String(row.reasoning || "").trim(),
    createdAt: when(row.created_at),
    expiresAt: when(row.expiresAt),
    status: String(row.status || "pending").toLowerCase(),
    decidedAt: when(row.decided_at),
  };
}
