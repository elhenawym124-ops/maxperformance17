export interface TeamAgent {
  id: string;
  name: string;
  role: string;
  status: string;
  description?: string | null;
  model?: string | null;
  templateSlug?: string | null;
  category?: string | null;
}

export interface TeamPlanStep {
  id: string;
  title: string;
  status: "pending" | "running" | "done" | "failed" | "stopped";
  agentId?: string;
  agentName?: string;
  role?: string;
  subtask?: string;
  dependsOn?: string[];
  wave?: number;
  activeTool?: string | null;
  durationMs?: number;
  toolCount?: number;
  enabled?: boolean;
}

export interface TeamAgentContribution {
  agentId: string;
  agentName: string;
  role?: string;
  subtask?: string;
  summary: string;
  failed?: boolean;
  stopped?: boolean;
  error?: string | null;
  toolsUsed?: string[];
  durationMs?: number;
  threadId?: string;
}

export interface TeamApprovalDraft {
  id: string;
  draftId?: string;
  tool?: string;
  action_type?: string;
  action_args?: Record<string, unknown>;
  args?: Record<string, unknown>;
  agentId?: string;
  agentName?: string;
  threadId?: string;
  status?: "pending" | "approved" | "rejected" | "failed";
  decisionNote?: string | null;
  decidedAt?: string | null;
}

export interface TeamRun {
  id: string;
  roomId: string;
  goal: string;
  mode: "execute" | "plan";
  status: "planning" | "awaiting_plan" | "running" | "completed" | "stopped" | "failed";
  rationale?: string;
  plan: TeamPlanStep[];
  contributions: TeamAgentContribution[];
  synthesis: string;
  conflicts: string[];
  nextSteps: string[];
  drafts: TeamApprovalDraft[];
  error?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface TeamRoomSummary {
  id: string;
  title: string;
  selectedAgentIds: string[];
  runCount: number;
  lastGoal?: string | null;
  lastStatus?: string | null;
  pendingDraftsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TeamRoomDetail {
  id: string;
  title: string;
  selectedAgentIds: string[];
  runs: TeamRun[];
  createdAt: string;
  updatedAt: string;
}

export interface TeamLiveActivity {
  agentId: string;
  agentName: string;
  activeTool?: string | null;
  toolsUsed: string[];
  streamText: string;
}

export interface TeamLookupItem {
  kind: "order" | "product" | "customer" | "agent" | "campaign";
  id: string;
  title: string;
  detail: string;
  text: string;
}

export type TeamAttachment =
  | {
      type: "image";
      name: string;
      mime_type: string;
      data_url: string;
    }
  | {
      type: "document";
      name: string;
      mime_type: string;
      text: string;
      sizeBytes?: number;
    };

export interface TeamOrgNode {
  id: string;
  name: string;
  role: string;
  status: string;
  model?: string | null;
  templateSlug?: string | null;
  departmentName?: string | null;
  departmentIcon?: string | null;
  managerType?: string | null;
  children?: TeamOrgNode[];
}

export type TeamStreamEvent =
  | { type: "room_created"; roomId: string; runId: string; bundleId: string; title: string }
  | { type: "plan_updated"; bundleId: string; runId?: string; roomId?: string; plan: TeamPlanStep[]; rationale?: string }
  | { type: "plan_ready"; bundleId: string; runId: string; roomId: string; rationale?: string; plan: TeamPlanStep[]; tasks: TeamPlanStep[] }
  | { type: "agent_delegated"; bundleId: string; runId?: string; roomId?: string; fromAgent: string; toAgentId: string; toAgentName: string; subtask: string; wave?: number }
  | { type: "agent_activity"; bundleId: string; runId?: string; roomId?: string; agentId: string; agentName: string; kind: "tool_start" | "tool_end" | "text_delta" | "approval_required"; tool?: string; status?: string; delta?: string; replace?: boolean; draftId?: string }
  | { type: "agent_step_result"; bundleId: string; runId?: string; roomId?: string; agentId: string; agentName: string; role?: string; subtask?: string; summary: string; failed?: boolean; stopped?: boolean; error?: string | null; toolsUsed?: string[]; durationMs?: number; threadId?: string; drafts?: TeamApprovalDraft[] }
  | { type: "synthesis_started"; bundleId: string; runId?: string; roomId?: string }
  | { type: "synthesis_delta"; bundleId: string; runId?: string; roomId?: string; delta: string; replace?: boolean }
  | { type: "synthesis_result"; bundleId: string; runId?: string; roomId?: string; summary: string; conflicts?: string[]; nextSteps?: string[] }
  | { type: "approval_bundle_created"; bundleId: string; runId?: string; roomId?: string; drafts: TeamApprovalDraft[] }
  | { type: "team_finished"; bundleId: string; runId?: string; roomId?: string; plan?: TeamPlanStep[]; summaries: TeamAgentContribution[]; synthesis?: string; conflicts?: string[]; nextSteps?: string[]; drafts: TeamApprovalDraft[]; stopped?: boolean }
  | { type: "team_error"; bundleId?: string; runId?: string; roomId?: string; error: string };
