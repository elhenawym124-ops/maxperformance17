export type TeamEffortLevel = "fast" | "standard" | "deep";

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
  status: "pending" | "running" | "done" | "failed" | "stopped" | "skipped";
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
  isVerification?: boolean;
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
  conflictGroupId?: string | null;
  conflictWarning?: string | null;
}

export interface TeamTelemetrySpan {
  name: string;
  status: string;
  durationMs: number;
  tokens?: number;
  agentId?: string;
  detail?: string;
  ts?: string;
}

export interface TeamTelemetry {
  traceId?: string;
  effort?: TeamEffortLevel | string;
  budgetTokens?: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  estimatedCostUsd?: number;
  budgetExceeded?: boolean;
  replanCount?: number;
  verificationRounds?: number;
  spans?: TeamTelemetrySpan[];
}

export interface TeamBlackboardEntry {
  agentId: string;
  agentName: string;
  role?: string;
  wave?: number;
  failed?: boolean;
  zeroStock?: boolean;
  entities?: string[];
  metrics?: Record<string, string>;
  keyFacts?: string[];
  toolsUsed?: string[];
  draftIds?: string[];
}

export interface TeamBlackboard {
  version?: number;
  updatedAt?: string | null;
  signals?: {
    zeroStockDetected?: boolean;
    blockers?: string[];
  };
  entities?: string[];
  entries?: TeamBlackboardEntry[];
  approvedDecisions?: Array<{
    draftId: string;
    actionType?: string;
    status: string;
    note?: string;
  }>;
}

export interface TeamWaveDecision {
  waveIndex?: number;
  action:
    | "continue"
    | "adjust"
    | "adjust_tasks"
    | "skip_tasks"
    | "spawn_agent"
    | "halt_early"
    | "peer_verify"
    | "checkpoint_pause";
  reason?: string;
  skipAgentIds?: string[];
  updatedAgentIds?: string[];
  spawnedAgentId?: string | null;
  verifierAgentId?: string | null;
  source?: string;
  ts?: string;
}

export interface TeamRun {
  id: string;
  roomId: string;
  goal: string;
  mode: "execute" | "plan";
  status: "planning" | "awaiting_plan" | "awaiting_approval" | "running" | "completed" | "stopped" | "failed";
  traceId?: string | null;
  rationale?: string;
  plan: TeamPlanStep[];
  contributions: TeamAgentContribution[];
  synthesis: string;
  conflicts: string[];
  nextSteps: string[];
  drafts: TeamApprovalDraft[];
  blackboard?: TeamBlackboard;
  telemetry?: TeamTelemetry;
  waveDecisions?: TeamWaveDecision[];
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
  | { type: "room_created"; roomId: string; runId: string; bundleId: string; title: string; traceId?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "plan_updated"; bundleId: string; runId?: string; roomId?: string; plan: TeamPlanStep[]; rationale?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "plan_ready"; bundleId: string; runId: string; roomId: string; rationale?: string; plan: TeamPlanStep[]; tasks: TeamPlanStep[]; telemetry?: TeamTelemetry; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "agent_delegated"; bundleId: string; runId?: string; roomId?: string; fromAgent: string; toAgentId: string; toAgentName: string; subtask: string; wave?: number; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "agent_activity"; bundleId: string; runId?: string; roomId?: string; agentId: string; agentName: string; kind: "tool_start" | "tool_end" | "text_delta" | "approval_required"; tool?: string; status?: string; delta?: string; replace?: boolean; draftId?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "agent_step_result"; bundleId: string; runId?: string; roomId?: string; agentId: string; agentName: string; role?: string; subtask?: string; summary: string; failed?: boolean; stopped?: boolean; error?: string | null; toolsUsed?: string[]; durationMs?: number; threadId?: string; isVerification?: boolean; drafts?: TeamApprovalDraft[]; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "wave_decision"; bundleId: string; runId?: string; roomId?: string; waveIndex?: number; action: TeamWaveDecision["action"]; reason?: string; skipAgentIds?: string[]; updatedAgentIds?: string[]; spawnedAgentId?: string | null; verifierAgentId?: string | null; source?: string; ts?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "blackboard_updated"; bundleId: string; runId?: string; roomId?: string; blackboard: TeamBlackboard; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "budget_updated"; bundleId: string; runId?: string; roomId?: string; telemetry: TeamTelemetry; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "checkpoint_paused"; bundleId: string; runId?: string; roomId?: string; waveIndex?: number; pendingDraftCount?: number; remainingTasksCount?: number; plan?: TeamPlanStep[]; drafts?: TeamApprovalDraft[]; blackboard?: TeamBlackboard; telemetry?: TeamTelemetry; waveDecisions?: TeamWaveDecision[]; traceId?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "synthesis_started"; bundleId: string; runId?: string; roomId?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "synthesis_delta"; bundleId: string; runId?: string; roomId?: string; delta: string; replace?: boolean; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "synthesis_result"; bundleId: string; runId?: string; roomId?: string; summary: string; conflicts?: string[]; nextSteps?: string[]; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "approval_bundle_created"; bundleId: string; runId?: string; roomId?: string; drafts: TeamApprovalDraft[]; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "resync_required"; bundleId?: string; runId?: string; roomId?: string; reason?: string; status?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "team_finished"; bundleId: string; runId?: string; roomId?: string; traceId?: string; plan?: TeamPlanStep[]; summaries: TeamAgentContribution[]; synthesis?: string; conflicts?: string[]; nextSteps?: string[]; drafts: TeamApprovalDraft[]; blackboard?: TeamBlackboard; telemetry?: TeamTelemetry; waveDecisions?: TeamWaveDecision[]; stopped?: boolean; eventId?: string | number; seq?: number; epoch?: number }
  | { type: "team_error"; bundleId?: string; runId?: string; roomId?: string; error: string; eventId?: string | number; seq?: number; epoch?: number };

export type TeamScheduleCadence = "daily" | "weekly" | "monthly";

export interface TeamRoomSchedule {
  id: string;
  companyId: string;
  userId?: string | null;
  title: string;
  goal: string;
  cadence: TeamScheduleCadence;
  timeOfDay: string;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  agentIds: string[];
  effort: TeamEffortLevel;
  peerReview: boolean;
  pauseForApprovals: boolean;
  enabled: boolean;
  nextRunAt?: string | null;
  lastRunAt?: string | null;
  lastRunId?: string | null;
  lastRoomId?: string | null;
  lastStatus?: string | null;
  lastError?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface TeamRoomTelemetryRecentRun {
  id: string;
  roomId: string;
  companyId: string;
  goal: string;
  status: string;
  traceId?: string | null;
  effort: string;
  totalTokens: number;
  budgetTokens: number;
  estimatedCostUsd: number;
  budgetExceeded: boolean;
  draftsCount: number;
  waveDecisionsCount: number;
  createdAt: string;
}

export interface TeamRoomTelemetrySummary {
  days: number;
  scope: "company" | "all";
  companyId?: string | null;
  totals: {
    totalRuns: number;
    completed: number;
    stopped: number;
    failed: number;
    awaitingApproval: number;
    running: number;
    totalTokens: number;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
    avgTokensPerRun: number;
    budgetExceededCount: number;
    totalDrafts: number;
    pendingDrafts: number;
    approvedDrafts: number;
    rejectedDrafts: number;
    verificationRounds: number;
    replanCount: number;
  };
  byEffort: { fast: number; standard: number; deep: number };
  byWaveAction: {
    halt_early: number;
    adjust: number;
    spawn_agent: number;
    peer_verify: number;
    checkpoint_pause: number;
  };
  recentRuns: TeamRoomTelemetryRecentRun[];
}
