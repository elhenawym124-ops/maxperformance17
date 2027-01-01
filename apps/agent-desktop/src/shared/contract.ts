// Contract between the renderer (React), the preload bridge and the main process.
// Shapes mirror the backend routes under /api/v1 that Agent Studio talks to.

// ── Auth ──────────────────────────────────────────────────────────────────────
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  companyId: string;
  companyName?: string;
}

/** A company this user is a member of (GET /auth/companies). */
export interface CompanyOption {
  id: string;
  name: string;
  logo: string | null;
}

export interface LoginPayload {
  email: string;
  password: string;
  serverUrl: string;
}

export interface AuthState {
  isLoggedIn: boolean;
  user: AuthUser | null;
  serverUrl: string;
}

export type AuthFailureReason = 'INVALID_CREDENTIALS' | 'NETWORK' | 'DEVICE_BLOCKED' | 'UNKNOWN';

export interface LoginResult {
  success: boolean;
  user?: AuthUser;
  error?: string;
  reason?: AuthFailureReason;
}

// ── Company branding (GET /public/portal/branding) ───────────────────────────
export interface CompanyBranding {
  name: string;
  logo: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  themeMode: 'light' | 'dark' | string | null;
  companyId?: string | null;
  slug?: string | null;
}

// ── Agents (GET /ai-sandbox/agents) ──────────────────────────────────────────
export interface AgentRecord {
  id: string;
  name: string;
  role: string;
  category?: string | null;
  icon?: string | null;
  description?: string | null;
  model?: string | null;
  status?: string | null;
  templateSlug?: string | null;
  departmentId?: string | null;
  departmentKey?: string | null;
  departmentName?: string | null;
  departmentIcon?: string | null;
  managerType?: string | null;
  skills?: string[];
  allowedTools?: string[];
  config?: Record<string, unknown>;
}

/** A hireable agent template (GET /api/v1/agent-manager/profiles). */
export interface AgentTemplate {
  slug: string;
  name: string;
  role: string;
  description?: string | null;
}

/** Rich marketplace agent card (GET /api/v1/agent-manager/catalog). */
export interface AgentCatalogEntry {
  slug: string;
  name: string;
  role: string;
  category: string;
  position?: string | null;
  summary?: string | null;
  description?: string | null;
  capabilities: string[];
  tier: 'free' | 'pro';
  priceMonthly: number;
  isHired: boolean;
  featured?: boolean;
}

export interface AgentCatalogCategory {
  id: string;
  label: string;
}

export interface AgentCatalogOverview {
  agents: AgentCatalogEntry[];
  categories: AgentCatalogCategory[];
  walletBalance: number | null;
}

/** POST /api/v1/agent/agents: the same body the website's «إضافة وكيل» sends. */
export interface CreateAgentInput {
  name: string;
  templateSlug?: string | null;
  role?: string;
  description?: string | null;
  model?: string | null;
  config?: Record<string, unknown>;
  allowedTools?: string[];
}

export interface AgentModelOption {
  id: string;
  label: string;
  provider: string;
  providerLabel: string;
  isPreferred?: boolean;
}

export interface AgentToolCatalogItem {
  name: string;
  description: string;
  group: string;
}

export interface AgentProfileMeta {
  model: string | null;
  config: Record<string, unknown>;
  allowedTools: string[];
  runtimeTools: string[];
}

export interface AgentSaveFilesPayload {
  files?: Partial<Record<'SOUL.md' | 'AGENTS.md' | 'TOOLS.md' | 'PERSONA.md' | 'MERCHANT_RULES.md', string>>;
  allowedSkills?: string[];
  allowedTools?: string[];
  name?: string;
  role?: string;
  model?: string | null;
  config?: Record<string, unknown>;
}

/** The agent's own files (GET /ai-sandbox/agents/:agentId/profile). */
export interface AgentInstructions {
  SOUL: string;
  AGENTS: string;
  TOOLS: string;
  PERSONA: string;
  MERCHANT_RULES?: string;
}

/** Live runtime configuration & template policy (GET /ai-sandbox/agents/:agentId/profile). */
export interface AgentRuntimeConfig {
  model?: string | null;
  config: Record<string, unknown>;
  modelPolicy?: Record<string, unknown> | null;
}

/** Per-turn diagnostic telemetry emitted ONLY on manager/dashboard chats. */
export interface AgentTurnTelemetry {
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
  memoryRecalledCount?: number;
  memoryRecallSkipped?: boolean;
}

/** One conversation in the list of all agents' (GET /ai-sandbox/chat/recent or /chat/search). */
export interface RecentChat {
  id: string;
  agentId: string;
  title: string;
  updatedAt: string;
  /** Its last line, or a matched snippet when returned from search. */
  preview: string;
  /** Who started it, when it was someone else: only the company's owner is shown those. */
  startedBy?: string;
}

// ── Knowledge questions (GET /ai/knowledge-questions) ────────────────────────
export interface KnowledgeQuestionItem {
  id: string;
  company_id: string;
  companyName?: string;
  elsewhere?: boolean;
  conversation_id?: string | null;
  channel?: string | null;
  customer_question: string;
  status: 'pending' | 'answered' | 'rejected' | string;
  merchant_answer?: string | null;
  created_at?: string | null;
  answered_at?: string | null;
  context?: Record<string, unknown> | null;
}

export interface KnowledgeOverview {
  questions: KnowledgeQuestionItem[];
  missing: string[];
}

// ── Hermes learned rules & conflicts ─────────────────────────────────────────
export interface LearnedRuleItem {
  id: string;
  category?: string;
  ruleTitle: string;
  ruleInstructions: string;
  previousInstructions?: string | null;
  origin?: string | null;
  enabled: boolean;
  status?: string;
  createdAt?: string | null;
}

export type MemoryFactScope = 'AGENT_NOTE' | 'USER_PROFILE' | 'EPISODIC';

export interface MemoryFactItem {
  id: string;
  companyId?: string;
  customerId?: string;
  type: MemoryFactScope | string;
  content: string;
  confidence?: number;
  importance?: number;
  metadata?: Record<string, unknown>;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface MemoryCapacitySummary {
  agentNotesChars: number;
  userProfileChars: number;
  memoryCharLimit: number;
  userCharLimit: number;
  totalFacts: number;
}

export interface MemoryListOverview {
  facts: MemoryFactItem[];
  capacity: MemoryCapacitySummary | null;
}

export type DiagnosticStatus = 'ok' | 'warn' | 'error';

export interface SystemDiagnosticCheck {
  id: string;
  label: string;
  status: DiagnosticStatus;
  detail: string;
  latencyMs?: number;
}

export interface SystemDiagnosticReport {
  checkedAt: string;
  appVersion: string;
  platform: string;
  serverUrl: string;
  checks: SystemDiagnosticCheck[];
}

export interface VaultItemSummary {
  id: string;
  label: string;
  origin: string;
  identifier: string;
  hasPassword: boolean;
  hasTotp: boolean;
  updatedAt: string;
}

export interface VaultItemInput {
  id?: string;
  label: string;
  origin: string;
  identifier: string;
  password?: string;
  totpSecret?: string;
}

export interface VaultAutofillResult {
  label: string;
  filledIdentifier: boolean;
  filledPassword: boolean;
  filledTotp: boolean;
}

export interface AgentConflictItem {
  id: string;
  title?: string;
  description?: string;
  severity?: string;
  status?: string;
  createdAt?: string | null;
}

// ── Agent control: pause, channels, guardrails, skills, credits, copy ────────
export interface AgentPauseState {
  paused: boolean;
  pauseReason: string | null;
}

export type ChannelReplyMap = Record<string, boolean>;

export interface AgentGuardrailRule {
  id: string;
  title?: string;
  rule?: string;
  instruction?: string;
  category?: string;
  enabled: boolean;
}

export interface SkillCatalogItem {
  id: string;
  name: string;
  displayName?: string;
  description?: string;
  vertical?: string;
  allowedTools?: string[];
  source: 'platform' | 'company';
  enabled?: boolean;
  appSlug?: string | null;
}

export interface AiCreditsSummary {
  balance: number;
  dailyLimit: number | null;
  usedToday: number;
  lowBalance: boolean;
  currency: string;
}

export interface CopyAgentPreview {
  agentName?: string;
  targetCompanyName?: string;
  monthlyPrice?: number | null;
  warnings?: string[];
  alreadyExists?: boolean;
}

// ── Sessions (GET /ai-sandbox/agents/:agentId/chat/sessions) ─────────────────
export interface AgentChatMessage {
  id: string;
  role: 'agent' | 'user';
  text: string;
  toolCalls?: unknown[];
  /** Stored image/audio/file attachments returned with the session history. */
  attachments?: Array<{
    id?: string;
    type?: string;
    mimeType?: string;
    name?: string;
    dataUrl?: string;
  }>;
  createdAt?: string | null;
}

export interface AgentChatSession {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
  preview: string;
  messages: AgentChatMessage[];
  startedBy?: string;
}

// ── Chat (POST /ai-sandbox/agents/:agentId/chat[/stream]) ────────────────────
export type ChatMode = 'manager' | 'customer_preview';

export interface ChatAttachment {
  type: 'image' | 'audio' | 'pdf' | 'excel' | 'word';
  mimeType: string;
  name: string;
  dataUrl: string;
}

export interface ChatStreamRequest {
  agentId: string;
  sessionId?: string | null;
  message: string;
  mode: ChatMode;
  attachments?: ChatAttachment[];
}

export type TodoTaskStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'BLOCKED';

export interface TodoPlanItem {
  id: number;
  title: string;
  status: TodoTaskStatus;
  parent?: number | null;
}

export interface TodoPlanSnapshot {
  title: string;
  tasks: TodoPlanItem[];
  total_tasks: number;
  completed_tasks: number;
  in_progress_tasks?: number;
  blocked_tasks?: number;
  revision?: number;
  conversation_id?: string | null;
}

export interface ClarifyQuestionItem {
  id: string;
  question: string;
  choices?: string[];
  multi_select?: boolean;
}

export interface ClarifyBatchPayload {
  title: string;
  questions: ClarifyQuestionItem[];
}

/** SSE frames emitted by the backend stream endpoint. Unknown types pass through. */
export type ChatStreamEvent =
  | { type: 'session_ready'; sessionId: string; mode?: ChatMode }
  | { type: 'run_started'; thread_id?: string; run_id?: string }
  | { type: 'tool_call_start'; tool: string; call_id?: string; args_preview?: Record<string, unknown> }
  | { type: 'tool_call_end'; call_id?: string; tool?: string; status?: string; duration_ms?: number; result_summary?: string; todo_plan?: TodoPlanSnapshot | null; clarify_batch?: ClarifyBatchPayload | null }
  | { type: 'text_delta'; delta: string; replace?: boolean }
  | { type: 'approval_required'; draft_id: string; action_type?: string; action_args?: unknown }
  | { type: 'run_finished'; reply?: string; tool_calls?: unknown[]; status?: string; error?: string; telemetry?: AgentTurnTelemetry | null }
  | { type: 'run_error'; error: string }
  /** Local (main-process) notice between resume attempts, never from the server. */
  | { type: 'reconnecting'; attempt: number; waitingForNetwork?: boolean }
  | { type: 'unknown'; event: string; data: Record<string, unknown> };

/** POST /ai-sandbox/agents/:agentId/chat/feedback */
export interface ChatFeedback {
  agentId: string;
  rating: 'up' | 'down';
  userPrompt?: string;
  agentReply?: string;
  correction?: string;
}

/** Why a turn could not be streamed, and what that says about sending it again. */
export interface TurnFailure extends Error {
  /** The stream route does not exist on this server: the non-stream route is safe to use. */
  fallback?: boolean;
  /** The agent may already be working on the message: sending it again could run it twice. */
  uncertain?: boolean;
}

export interface ApprovalDraftDto {
  id: string;
  tool: string;
  args: unknown;
}

export interface ChatSendResult {
  success: boolean;
  sessionId?: string;
  reply?: string;
  toolCalls?: unknown[];
  status?: string;
  error?: string;
  message?: string;
  code?: string;
  drafts?: ApprovalDraftDto[];
  telemetry?: AgentTurnTelemetry | null;
}

// ── Mentions (GET /orders-new/simple, /products, /customers/search, agents, campaigns, shipments)
/** Something of the company's a message can point at with "@". */
export interface LookupItem {
  kind: 'order' | 'product' | 'customer' | 'agent' | 'campaign' | 'shipment';
  id: string;
  title: string;
  detail: string;
  /** How the message names it, so the agent can find the same one. */
  text: string;
}

// ── Team Room Multi-Agent Orchestrator (POST /agent/agents/orchestrate/stream)
export type TeamEffortLevel = 'fast' | 'standard' | 'deep';

export interface TeamPlanStep {
  id: string;
  title: string;
  status: 'pending' | 'running' | 'done' | 'failed' | 'stopped' | 'skipped';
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
  args?: Record<string, unknown>;
  action_args?: Record<string, unknown>;
  agentId?: string;
  agentName?: string;
  threadId?: string;
  status?: 'pending' | 'approved' | 'rejected' | 'failed';
  decisionNote?: string | null;
  decidedAt?: string | null;
  conflictGroupId?: string | null;
  conflictWarning?: string | null;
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
  spans?: Array<{ name: string; status: string; durationMs: number; tokens?: number; agentId?: string; detail?: string }>;
}

export interface TeamBlackboard {
  version?: number;
  updatedAt?: string | null;
  signals?: {
    zeroStockDetected?: boolean;
    blockers?: string[];
  };
  entities?: string[];
  entries?: Array<{
    agentId: string;
    agentName: string;
    role?: string;
    wave?: number;
    failed?: boolean;
    zeroStock?: boolean;
    entities?: string[];
    metrics?: Record<string, string>;
    keyFacts?: string[];
  }>;
  approvedDecisions?: Array<{ draftId: string; actionType?: string; status: string; note?: string }>;
}

export interface TeamWaveDecision {
  waveIndex?: number;
  action:
    | 'continue'
    | 'adjust'
    | 'adjust_tasks'
    | 'skip_tasks'
    | 'spawn_agent'
    | 'halt_early'
    | 'peer_verify'
    | 'checkpoint_pause';
  reason?: string;
  skipAgentIds?: string[];
  updatedAgentIds?: string[];
  spawnedAgentId?: string | null;
  verifierAgentId?: string | null;
  source?: string;
  ts?: string;
}

export interface TeamRunRecord {
  id: string;
  roomId: string;
  goal: string;
  mode: 'execute' | 'plan';
  status: 'planning' | 'awaiting_plan' | 'awaiting_approval' | 'running' | 'completed' | 'stopped' | 'failed';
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
  runs: TeamRunRecord[];
  createdAt: string;
  updatedAt: string;
}

export type TeamScheduleCadence = 'daily' | 'weekly' | 'monthly';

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

export interface TeamScheduleCreateInput {
  title: string;
  goal: string;
  cadence: TeamScheduleCadence;
  timeOfDay: string;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  agentIds?: string[];
  effort?: TeamEffortLevel;
  peerReview?: boolean;
  pauseForApprovals?: boolean;
  enabled?: boolean;
}

export type TeamAttachment =
  | {
      type: 'image';
      name: string;
      mime_type: string;
      data_url: string;
    }
  | {
      type: 'document';
      name: string;
      mime_type: string;
      text: string;
      sizeBytes?: number;
    };

export interface TeamStreamRequest {
  clientRunId?: string;
  goal?: string;
  agentIds?: string[];
  roomId?: string | null;
  mode?: 'execute' | 'plan';
  peerReview?: boolean;
  effort?: TeamEffortLevel;
  budgetTokens?: number;
  pauseForApprovals?: boolean;
  approvedPlan?: TeamPlanStep[];
  resumeRunId?: string | null;
  resumeCheckpointRunId?: string | null;
  retryRunId?: string | null;
  retryAgentId?: string | null;
  attachments?: TeamAttachment[];
}

export type TeamStreamEvent =
  | { type: 'room_created'; roomId: string; runId: string; bundleId: string; title: string; traceId?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'plan_updated'; bundleId: string; runId?: string; roomId?: string; plan: TeamPlanStep[]; rationale?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'plan_ready'; bundleId: string; runId: string; roomId: string; rationale?: string; plan: TeamPlanStep[]; tasks: TeamPlanStep[]; telemetry?: TeamTelemetry; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'agent_delegated'; bundleId: string; runId?: string; roomId?: string; fromAgent: string; toAgentId: string; toAgentName: string; subtask: string; wave?: number; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'agent_activity'; bundleId: string; runId?: string; roomId?: string; agentId: string; agentName: string; kind: 'tool_start' | 'tool_end' | 'text_delta' | 'approval_required'; tool?: string; status?: string; delta?: string; replace?: boolean; draftId?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'agent_step_result'; bundleId: string; runId?: string; roomId?: string; agentId: string; agentName: string; role?: string; subtask?: string; summary: string; failed?: boolean; stopped?: boolean; error?: string | null; toolsUsed?: string[]; durationMs?: number; threadId?: string; isVerification?: boolean; drafts?: TeamApprovalDraft[]; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'wave_decision'; bundleId: string; runId?: string; roomId?: string; waveIndex?: number; action: TeamWaveDecision['action']; reason?: string; skipAgentIds?: string[]; updatedAgentIds?: string[]; spawnedAgentId?: string | null; verifierAgentId?: string | null; source?: string; ts?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'blackboard_updated'; bundleId: string; runId?: string; roomId?: string; blackboard: TeamBlackboard; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'budget_updated'; bundleId: string; runId?: string; roomId?: string; telemetry: TeamTelemetry; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'checkpoint_paused'; bundleId: string; runId?: string; roomId?: string; waveIndex?: number; pendingDraftCount?: number; remainingTasksCount?: number; plan?: TeamPlanStep[]; drafts?: TeamApprovalDraft[]; blackboard?: TeamBlackboard; telemetry?: TeamTelemetry; waveDecisions?: TeamWaveDecision[]; traceId?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'synthesis_started'; bundleId: string; runId?: string; roomId?: string; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'synthesis_delta'; bundleId: string; runId?: string; roomId?: string; delta: string; replace?: boolean; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'synthesis_result'; bundleId: string; runId?: string; roomId?: string; summary: string; conflicts?: string[]; nextSteps?: string[]; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'approval_bundle_created'; bundleId: string; runId?: string; roomId?: string; drafts: TeamApprovalDraft[]; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'team_finished'; bundleId: string; runId?: string; roomId?: string; traceId?: string; plan?: TeamPlanStep[]; summaries: TeamAgentContribution[]; synthesis?: string; conflicts?: string[]; nextSteps?: string[]; drafts: TeamApprovalDraft[]; blackboard?: TeamBlackboard; telemetry?: TeamTelemetry; waveDecisions?: TeamWaveDecision[]; stopped?: boolean; eventId?: string | number; seq?: number; epoch?: number }
  | { type: 'team_error'; bundleId?: string; runId?: string; roomId?: string; error: string; eventId?: string | number; seq?: number; epoch?: number };

export interface TeamStreamEventEnvelope {
  requestId: string;
  event: TeamStreamEvent;
}

export interface TeamStreamEndEnvelope {
  requestId: string;
  error?: string;
  aborted?: boolean;
}

// ── Scheduled work (GET /agent/schedules, /broadcast/campaigns) ─────────────
export type ScheduleSource = 'agent' | 'job' | 'broadcast' | 'event';

/** Something that runs on a timetable or event trigger: an agent's own schedule, company job, broadcast, or event trigger. */
export interface ScheduleItem {
  source: ScheduleSource;
  id: string;
  agentId: string | null;
  taskType: string;
  /** What it was asked to do, or the message it sends. */
  instruction: string | null;
  scheduleType: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'INTERVAL' | 'CRON' | 'ONCE' | 'EVENT';
  eventType?: string;
  threshold?: number;
  /** Every how many days, weeks or months. */
  every?: number;
  /** HH:MM, Cairo time. */
  targetTime?: string | null;
  /** SUNDAY..SATURDAY for a weekly task. */
  dayOfWeek?: string | null;
  intervalMinutes?: number;
  cronExpression?: string;
  enabled: boolean;
  running?: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastFailed?: boolean;
  lastResult?: string | null;
  /** The most customers one run of a broadcast reaches. */
  maxRecipients?: number;
}

export type ScheduleChanges = Partial<{
  instruction: string;
  targetTime: string;
  dayOfWeek: string;
  intervalMinutes: number;
  threshold: number | null;
}>;

export interface CreateScheduleInput {
  scheduleType: 'DAILY' | 'INTERVAL' | 'EVENT';
  agentId?: string | null;
  taskType?: string;
  eventType?: string;
  threshold?: number;
  targetTime?: string;
  intervalMinutes?: number;
  instruction: string;
}

export interface CreateTrustPolicyInput {
  tool: string;
  agentId?: string | null;
  maxValue?: number | null;
  maxPercent?: number | null;
  dailyAmountLimit?: number | null;
  dailyLimit?: number | null;
  unlimitedDaily?: boolean;
  allowAllTools?: boolean;
  allowedDomains?: string[] | null;
  expiresInDays?: number | null;
  expiresInMinutes?: number | null;
}

export interface TrustPolicyItem {
  id: string;
  companyId: string;
  agentId?: string | null;
  tool: string;
  maxValue?: number | null;
  maxPercent?: number | null;
  dailyAmountLimit?: number | null;
  dailyLimit: number | null;
  allowAllTools?: boolean;
  allowedDomains?: string[] | null;
  enabled: boolean;
  expiresAt?: string | null;
  createdAt?: string;
  /** Named when the user works in several. */
  companyName?: string;
  elsewhere?: boolean;
}

/** A playbook of rules the agents learned or were given, and follow in every reply. */
export interface StandingRuleItem {
  id: string;
  name: string;
  instructions: string;
  enabled: boolean;
  companyId: string;
  companyName?: string;
  elsewhere?: boolean;
}

/** What agents do without asking, in every company of the user. */
export interface AutomaticOverview {
  policies: TrustPolicyItem[];
  rules: StandingRuleItem[];
  /** Companies that could not be read in full. */
  missing: string[];
}

export interface SkillImportFinding {
  id: string;
  severity: 'high' | 'medium' | 'low';
  message: string;
}

export interface SkillImportReport {
  name: string;
  description: string;
  instructions: string;
  mappedTools: string[];
  unmappedTools: string[];
  findings: SkillImportFinding[];
  riskLevel: 'low' | 'medium' | 'high';
  blocked: boolean;
}

export type ConnectionProvider =
  | 'google_sheets'
  | 'google_drive'
  | 'google_calendar'
  | 'google_ads'
  | 'email_inbound'
  | 'email_smtp'
  | 'remote_mcp';

export interface InboundEmailRecord {
  id: string;
  fromAddress: string;
  subject: string;
  injectionFlagged: boolean;
  receivedAt: string;
}

export interface CompanyConnectionItem {
  id: string;
  companyId: string;
  provider: ConnectionProvider;
  label: string;
  status: string;
  config: Record<string, unknown>;
  enabled: boolean;
  createdAt?: string;
}

export interface LocalWorkspaceFile {
  name: string;
  relativePath: string;
  ext: string;
  size: number;
  updatedAt: string;
}

export interface WorkspaceFileDetectedPayload {
  name: string;
  relativePath: string;
  ext: string;
  size: number;
  detectedAt: string;
}

export interface OpenNewWindowOptions {
  agentId?: string;
  companyId?: string;
}

export interface LocalMcpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface DesktopBrowserProfileInfo {
  profileId: string;
  partition: string;
  url: string;
  title: string;
  proxyRules?: string | null;
  embedded?: boolean;
  open?: boolean;
}

export interface BrowserA11yRef {
  ref: string;
  role: string;
  name: string;
  value?: string;
  description?: string;
  disabled?: boolean;
  checked?: boolean | 'mixed';
  expanded?: boolean;
  selected?: boolean;
  redacted?: boolean;
}

export interface BrowserA11ySnapshot {
  snapshotId: string;
  profileId: string;
  url: string;
  title: string;
  treeText: string;
  refs: BrowserA11yRef[];
  refCount: number;
  redactedFieldCount: number;
  strippedHiddenCount: number;
  untrustedEnvelope: true;
  engine: 'cdp-a11y' | 'dom-fallback';
}

export interface EmbeddedBrowserBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

export interface EmbeddedBrowserTabSummary {
  id: string;
  title: string;
  url: string;
  loading: boolean;
  active: boolean;
}

export interface BrowserActionVerify {
  urlChanged: boolean;
  urlBefore: string;
  urlAfter: string;
  titleAfter: string;
  recentConsoleErrors: string[];
  recentNetworkErrors: string[];
  loginRequired?: boolean;
  loginReason?: string | null;
}

export interface BrowserBookmark {
  id: string;
  label: string;
  url: string;
}

export interface SavedBrowserMacro {
  id: string;
  name: string;
  profileId: string;
  steps: BrowserBatchStep[];
  stepCount: number;
  createdAt: string;
  lastRunAt?: string | null;
}

export interface RecordedBrowserStep {
  id: string;
  action: 'goto' | 'click' | 'type' | 'select' | 'press';
  url?: string;
  selector?: string;
  label?: string;
  text?: string;
  value?: string;
  key?: string;
  redacted?: boolean;
  at: string;
}

export interface BrowserRecordingState {
  recording: boolean;
  profileId: string;
  steps: RecordedBrowserStep[];
}

export interface EmbeddedBrowserState {
  profileId: string;
  partition: string;
  url: string;
  title: string;
  loading: boolean;
  canBack: boolean;
  canForward: boolean;
  proxyRules: string | null;
  killSwitchActive: boolean;
  agentBusy: boolean;
  activeTabId?: string;
  tabs?: EmbeddedBrowserTabSummary[];
  bookmarks?: BrowserBookmark[];
  downloads?: BrowserDownloadRecord[];
  recording?: BrowserRecordingState;
  macros?: SavedBrowserMacro[];
  loginRequired?: boolean;
  loginReason?: string | null;
}

/** One thing an agent ran on this computer. Kept on the computer only. */
export interface ActivityEntry {
  id: string;
  at: string;
  companyId: string;
  kind: 'browser' | 'local_mcp' | 'workspace';
  /** The agent that asked for it, when the server said which. */
  agent?: string;
  action: string;
  target: string;
  where: string;
  /** Characters typed. The text itself is never kept. */
  count?: number;
  ok: boolean;
  error?: string;
}

export interface AuditFindingItem {
  id: string;
  agentId: string;
  agentName?: string;
  title: string;
  description?: string;
  severity?: string;
  status?: string;
  createdAt?: string | null;
}

export interface LocalMcpServerConfig {
  id: string;
  name: string;
  command: string;
  args: string[];
  enabled: boolean;
  env?: Record<string, string>;
  /** Whose server it is: one person in one company. Set by the app, never by the page. */
  scope?: string;
}

export interface ClipboardPeekResult {
  text: string | null;
  hasImage: boolean;
}

export interface ScreenRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScreenDisplayInfo {
  id: string;
  label: string;
  width: number;
  height: number;
  primary: boolean;
}

export interface OpenWindowInfo {
  id: string;
  name: string;
  thumbnail: string;
}

export interface CrashRecoveryInfo {
  hadCrash: boolean;
  reason: string;
  at: string;
}

export interface BrowserOtpRequest {
  requestId: string;
  profileId: string;
  url: string;
  title: string;
  label?: string;
}

export interface BrowserAgentActivityPayload {
  profileId: string;
  action: string;
  url?: string;
  state: 'driving' | 'paused_for_user' | 'idle';
}

export interface BrowserDownloadRecord {
  id: string;
  filename: string;
  relativePath: string | null;
  url: string;
  totalBytes: number;
  receivedBytes: number;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
  savedToWorkspace: boolean;
  updatedAt: string;
}

export interface BrowserBatchStep {
  action:
    | 'open'
    | 'goto'
    | 'navigate'
    | 'back'
    | 'forward'
    | 'reload'
    | 'click'
    | 'type'
    | 'select'
    | 'press'
    | 'hover'
    | 'scroll'
    | 'wait'
    | 'wait_network_idle'
    | 'upload_file'
    | 'otp_prompt'
    | 'snapshot'
    | 'a11y_snapshot'
    | 'extract_table'
    | 'screenshot'
    | 'act_coords';
  url?: string;
  ref?: string;
  selector?: string;
  text?: string;
  value?: string;
  key?: string;
  modifiers?: string[];
  filePath?: string;
  index?: number;
  clear?: boolean;
  pressEnter?: boolean;
  deltaY?: number;
  deltaX?: number;
  x?: number;
  y?: number;
  coordAction?: 'click' | 'double_click' | 'type' | 'scroll';
  ms?: number;
  idleMs?: number;
  timeoutMs?: number;
  relativePath?: string;
  relativePaths?: string[];
  label?: string;
  maxTextChars?: number;
  maxElements?: number;
  maxRows?: number;
}

export interface RealtimeEventPayload {
  type: string;
  companyId?: string;
  timestamp?: string;
  [key: string]: unknown;
}

// ── What agents produced (GET /agent-reports/reports, /agent/schedules/results) ─
export interface ReportItem {
  id: string;
  title: string | null;
  /** The type of report, or the kind of scheduled work it came from. */
  kind: string;
  agentId: string | null;
  createdAt: string;
  summary: string | null;
  /** The whole of a text result; null for a page, which is fetched when it is opened. */
  text: string | null;
}

// ── Approvals (GET /agent-approvals, POST /agent-approvals/:id/approve|reject) ─
export interface ApprovalRecord {
  id: string;
  tool: string;
  args?: unknown;
  thread_id?: string | null;
  agent_id?: string | null;
  created_at?: string | null;
  action_type?: string;
  action_args?: unknown;
  /** The company it waits in, named when the user works in several. */
  company_id?: string;
  companyName?: string;
  /** Another company's than the open one: none of the agents on screen asked for it. */
  elsewhere?: boolean;
  [key: string]: unknown;
}

/** The requests of every company the user works in. */
export interface ApprovalsOverview {
  approvals: ApprovalRecord[];
  /** Companies that did not answer, so their requests are not among these. */
  missing: string[];
}

export interface ApprovalDecisionRequest {
  id: string;
  approved: boolean;
  reason?: string;
  /** The company the request waits in; the open one when absent. */
  companyId?: string;
  /** The backend mirrors the outcome into this chat session's history. */
  threadId?: string | null;
  tool?: string;
  agentId?: string;
}

export interface ApprovalDecision {
  success: boolean;
  /** Approved, but running it failed. */
  failed?: boolean;
  /** No clear answer came back: the action may have run. */
  uncertain?: boolean;
  /** Outcome text the backend wrote into the session ledger (shown as a note). */
  note?: string;
  error?: string;
}

// ── Renderer-side transport the chat hook depends on ──────────────────────────
export interface ChatTransport {
  listSessions(agentId: string, pinnedSessionId?: string | null): Promise<AgentChatSession[]>;
  renameSession(agentId: string, sessionId: string, title: string): Promise<void>;
  deleteSession(agentId: string, sessionId: string): Promise<void>;
  listPendingApprovals(): Promise<ApprovalRecord[]>;
  decideApproval(request: ApprovalDecisionRequest): Promise<ApprovalDecision>;
  /** `guardrailSaved` says whether a correction really became a permanent rule. */
  sendFeedback(payload: ChatFeedback): Promise<{ guardrailSaved: boolean }>;
  /** Streams one turn. Resolves when the stream ends; rejects with a `TurnFailure` otherwise. */
  stream(request: ChatStreamRequest, onEvent: (event: ChatStreamEvent) => void): Promise<void>;
  /** Stops the agent itself; its open stream then ends with status "stopped". False = nothing was running. */
  stopTurn(agentId: string, sessionId: string): Promise<boolean>;
  send(request: ChatStreamRequest): Promise<ChatSendResult>;
}

// ── Generic results ──────────────────────────────────────────────────────────
export interface IpcError {
  message: string;
  status?: number;
  code?: string;
}

export interface IpcResult<T> {
  success: boolean;
  error?: string;
  reason?: AuthFailureReason;
  data?: T;
}

// ── IPC channel names ────────────────────────────────────────────────────────
export const IPC = {
  APP_GET_VERSION: 'app:get-version',
  APP_GET_PLATFORM: 'app:get-platform',
  APP_SHORTCUT_ACTIVE: 'app:shortcut-active',
  APP_SHOW_LOG: 'app:show-log',
  APP_CRASH_STATE: 'app:crash-state',
  APP_DISMISS_CRASH: 'app:dismiss-crash',
  SETTINGS_GET: 'settings:get',
  SETTINGS_SET: 'settings:set',

  AUTH_LOGIN: 'auth:login',
  AUTH_LOGOUT: 'auth:logout',
  AUTH_GET_STATE: 'auth:get-state',

  COMPANIES_LIST: 'companies:list',
  COMPANIES_SWITCH: 'companies:switch',

  AGENTS_LIST: 'agents:list',
  AGENTS_INSTRUCTIONS: 'agents:instructions',
  AGENTS_PROFILE: 'agents:profile',
  AGENTS_RUNTIME_CONFIG: 'agents:runtime-config',
  AGENTS_MODELS: 'agents:models',
  AGENTS_TOOLS_CATALOG: 'agents:tools:catalog',
  AGENTS_SAVE_FILES: 'agents:save-files',
  AGENTS_GUARDRAILS_LIST: 'agents:guardrails:list',
  AGENTS_GUARDRAILS_TOGGLE: 'agents:guardrails:toggle',
  AGENTS_GUARDRAILS_DELETE: 'agents:guardrails:delete',
  AGENTS_COPY_PREVIEW: 'agents:copy:preview',
  AGENTS_COPY: 'agents:copy',
  AGENTS_TEMPLATES: 'agents:templates',
  AGENTS_CATALOG: 'agents:catalog',
  AGENTS_CREATE: 'agents:create',
  AGENTS_SESSIONS: 'agents:sessions',
  AGENTS_RECENT_CHATS: 'agents:recent-chats',
  AGENTS_SESSION_RENAME: 'agents:sessions:rename',
  AGENTS_SESSION_DELETE: 'agents:sessions:delete',

  CONTROL_PAUSE_GET: 'control:pause:get',
  CONTROL_PAUSE_SET: 'control:pause:set',
  CONTROL_CHANNELS_GET: 'control:channels:get',
  CONTROL_CHANNELS_SET: 'control:channels:set',
  CREDITS_SUMMARY: 'credits:summary',
  SKILLS_LIST: 'skills:list',
  SKILLS_IMPORT_PREVIEW: 'skills:import:preview',
  SKILLS_IMPORT_COMMIT: 'skills:import:commit',
  AUTOMATIC_LIST: 'automatic:list',
  TRUST_POLICIES_CREATE: 'trust-policies:create',
  TRUST_POLICIES_TOGGLE: 'trust-policies:toggle',
  TRUST_POLICIES_DELETE: 'trust-policies:delete',
  CONNECTIONS_LIST: 'connections:list',
  CONNECTIONS_SAVE: 'connections:save',
  CONNECTIONS_DELETE: 'connections:delete',
  CONNECTIONS_INBOUND_EMAILS: 'connections:inbound-emails',
  CONNECTIONS_PING_MCP: 'connections:ping-mcp',

  KNOWLEDGE_LIST_ALL: 'knowledge:list-all',
  KNOWLEDGE_ANSWER: 'knowledge:answer',
  KNOWLEDGE_REJECT: 'knowledge:reject',
  LEARNING_LIST: 'learning:list',
  LEARNING_DECIDE: 'learning:decide',
  LEARNING_TOGGLE: 'learning:toggle',
  CONFLICTS_LIST: 'conflicts:list',
  CONFLICTS_RESOLVE: 'conflicts:resolve',
  AUDIT_FINDINGS_LIST: 'audit-findings:list',
  MEMORY_LIST: 'memory:list',
  MEMORY_CREATE: 'memory:create',
  MEMORY_UPDATE: 'memory:update',
  MEMORY_DELETE: 'memory:delete',
  DIAGNOSTICS_RUN: 'diagnostics:run',
  VAULT_LIST: 'vault:list',
  VAULT_SAVE: 'vault:save',
  VAULT_DELETE: 'vault:delete',
  VAULT_AUTOFILL: 'vault:autofill',
  VAULT_COPY_TOTP: 'vault:copy-totp',

  CHAT_STREAM_START: 'chat:stream:start',
  TEAM_STREAM_START: 'team:stream:start',
  TEAM_STREAM_RECONNECT: 'team:stream:reconnect',
  TEAM_STREAM_STOP: 'team:stream:stop',
  TEAM_RUN_CANCEL: 'team:run:cancel',
  TEAM_ROOMS_LIST: 'team:rooms:list',
  TEAM_ROOMS_GET: 'team:rooms:get',
  TEAM_ROOMS_RENAME: 'team:rooms:rename',
  TEAM_ROOMS_DELETE: 'team:rooms:delete',
  TEAM_DRAFT_SYNC: 'team:draft:sync',
  TEAM_SCHEDULES_LIST: 'team:schedules:list',
  TEAM_SCHEDULES_CREATE: 'team:schedules:create',
  TEAM_SCHEDULES_UPDATE: 'team:schedules:update',
  TEAM_SCHEDULES_DELETE: 'team:schedules:delete',
  TEAM_SCHEDULES_RUN_NOW: 'team:schedules:run-now',
  CHAT_STOP: 'chat:stop',
  CHAT_SEND: 'chat:send',
  CHAT_FEEDBACK: 'chat:feedback',

  APPROVALS_LIST: 'approvals:list',
  APPROVALS_LIST_ALL: 'approvals:list-all',
  APPROVALS_DECIDE: 'approvals:decide',

  BRANDING_GET: 'branding:get',

  SCHEDULES_LIST: 'schedules:list',
  SCHEDULES_CREATE: 'schedules:create',
  SCHEDULES_SET: 'schedules:set',
  SCHEDULES_RUN: 'schedules:run',
  SCHEDULES_UPDATE: 'schedules:update',
  SCHEDULES_DELETE: 'schedules:delete',
  REPORTS_LIST: 'reports:list',
  REPORTS_PAGE: 'reports:page',

  SEARCH_LOOKUP: 'search:lookup',
  SEARCH_CHATS: 'search:chats',
  VOICE_TRANSCRIBE: 'voice:transcribe',

  QUICK_DISMISS: 'quick:dismiss',
  QUICK_CONTINUE: 'quick:continue',
  QUICK_SET_PINNED: 'quick:set-pinned',

  OS_LIST_SCREENS: 'os:list-screens',
  OS_LIST_WINDOWS: 'os:list-windows',
  OS_CAPTURE_SCREEN: 'os:capture-screen',
  OS_CAPTURE_WINDOW: 'os:capture-window',
  OS_CAPTURE_REGION: 'os:capture-region',
  OS_CLIPBOARD_PEEK: 'os:clipboard-peek',
  OS_OPEN_EXTERNAL: 'os:open-external',
  OS_NOTIFY: 'os:notify',
  OS_SAVE_PAGE: 'os:save-page',
  OS_SAVE_PDF: 'os:save-pdf',
  OS_SAVE_CSV: 'os:save-csv',
  OS_SAVE_EXPORT: 'os:save-export',

  LOCAL_WORKSPACE_PICK: 'local-workspace:pick',
  LOCAL_WORKSPACE_LIST: 'local-workspace:list',
  LOCAL_WORKSPACE_READ: 'local-workspace:read',
  LOCAL_WORKSPACE_OPEN: 'local-workspace:open',
  LOCAL_MCP_PING: 'local-mcp:ping',
  LOCAL_MCP_LIST_TOOLS: 'local-mcp:list-tools',
  LOCAL_MCP_CALL_TOOL: 'local-mcp:call-tool',
  BROWSER_OPEN_PROFILE: 'browser:open-profile',
  BROWSER_LIST_PROFILES: 'browser:list-profiles',
  BROWSER_CLOSE_PROFILE: 'browser:close-profile',
  BROWSER_SUBMIT_OTP: 'browser:submit-otp',
  BROWSER_GET_EMBED_PARTITION: 'browser:get-embed-partition',
  BROWSER_CAPTURE_GUEST: 'browser:capture-guest',
  BROWSER_REGISTER_EMBED_GUEST: 'browser:register-embed-guest',
  BROWSER_SET_TAKEOVER: 'browser:set-takeover',
  BROWSER_EMBED_ATTACH: 'browser:embed:attach',
  BROWSER_EMBED_BOUNDS: 'browser:embed:bounds',
  BROWSER_EMBED_OVERLAY: 'browser:embed:overlay',
  BROWSER_EMBED_NAVIGATE: 'browser:embed:navigate',
  BROWSER_EMBED_BACK: 'browser:embed:back',
  BROWSER_EMBED_FORWARD: 'browser:embed:forward',
  BROWSER_EMBED_RELOAD: 'browser:embed:reload',
  BROWSER_EMBED_STOP: 'browser:embed:stop',
  BROWSER_EMBED_CAPTURE: 'browser:embed:capture',
  BROWSER_EMBED_SNAPSHOT: 'browser:embed:snapshot',
  BROWSER_EMBED_NEW_TAB: 'browser:embed:new-tab',
  BROWSER_EMBED_ACTIVATE_TAB: 'browser:embed:activate-tab',
  BROWSER_EMBED_CLOSE_TAB: 'browser:embed:close-tab',
  BROWSER_EMBED_DETACH: 'browser:embed:detach',
  BROWSER_PROFILE_SET_PROXY: 'browser:profile:set-proxy',
  BROWSER_PROFILE_CLEAR_DATA: 'browser:profile:clear-data',
  BROWSER_SET_KILL_SWITCH: 'browser:set-kill-switch',
  BROWSER_BOOKMARKS_ADD: 'browser:bookmarks:add',
  BROWSER_BOOKMARKS_REMOVE: 'browser:bookmarks:remove',
  BROWSER_DOWNLOADS_REVEAL: 'browser:downloads:reveal',
  BROWSER_RECORD_START: 'browser:record:start',
  BROWSER_RECORD_STOP: 'browser:record:stop',
  BROWSER_RECORD_CLEAR: 'browser:record:clear',
  BROWSER_MACROS_SAVE: 'browser:macros:save',
  BROWSER_MACROS_DELETE: 'browser:macros:delete',
  BROWSER_MACROS_RUN: 'browser:macros:run',

  DEVICES_STATUS: 'devices:status',
  DEVICES_UPDATE: 'devices:update',
  DEVICES_SET_POLICY: 'devices:set-policy',
  BROWSER_NODES_LIST: 'browser-nodes:list',
  BROWSER_NODES_UPDATE: 'browser-nodes:update',
  BROWSER_NODES_SET_POLICY: 'browser-nodes:set-policy',

  ACTIVITY_LIST: 'activity:list',

  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_TOGGLE_MAXIMIZE: 'window:toggle-maximize',
  WINDOW_CLOSE: 'window:close',
  WINDOW_IS_MAXIMIZED: 'window:is-maximized',
  WINDOW_OPEN_NEW: 'window:open-new',

  UPDATE_CHECK: 'update:check',
  UPDATE_QUIT_AND_INSTALL: 'update:quit-and-install',
} as const;

/** Main → renderer push events. */
export const IPC_EVENTS = {
  CHAT_STREAM_EVENT: 'chat:stream:event',
  CHAT_STREAM_END: 'chat:stream:end',
  TEAM_STREAM_EVENT: 'team:stream:event',
  TEAM_STREAM_END: 'team:stream:end',
  UPDATE_STATUS: 'update:status',
  AUTH_EXPIRED: 'auth:expired',
  SERVER_REACHABLE: 'server:reachable',
  NOTIFICATION_CLICKED: 'notification:clicked',
  APPROVALS_CHANGED: 'approvals:changed',
  REALTIME_EVENT: 'realtime:event',
  ACTIVITY_CHANGED: 'activity:changed',
  QUICK_DISMISS: 'quick:dismissed',
  BROWSER_OTP_REQUESTED: 'browser:otp-requested',
  BROWSER_AGENT_ACTIVITY: 'browser:agent-activity',
  LOCAL_WORKSPACE_FILE_ADDED: 'local-workspace:file-added',
  BROWSER_EMBED_STATE: 'browser:embed-state',
  CRASH_DETECTED: 'app:crash-detected',
} as const;

export interface ChatStreamEventEnvelope {
  requestId: string;
  event: ChatStreamEvent;
}

export interface ChatStreamEndEnvelope {
  requestId: string;
  error?: string;
  code?: string;
  /** See `TurnFailure`. */
  fallback?: boolean;
  uncertain?: boolean;
}

/** Emitted by the main-process watcher; `count` is the number of approvals waiting for the user. */
export interface ApprovalsChangedPayload {
  count: number;
  /** The waiting rows of every company; absent when the server could not be asked. */
  approvals?: ApprovalRecord[];
  missing?: string[];
}

export type UpdateStage = 'checking' | 'available' | 'downloading' | 'up-to-date' | 'downloaded' | 'error';

export interface UpdateStatusPayload {
  stage: UpdateStage;
  version?: string;
  percent?: number;
  message?: string;
}

export type SidebarDensity = 'default' | 'compact' | 'extra-compact';
export type LayoutMode = 'simple' | 'pro';
export type MultiDeviceMode = 'multi' | 'exclusive';

export interface DesktopDeviceBridgeInfo {
  deviceId: string;
  deviceName?: string | null;
  appVersion?: string | null;
  platform?: string | null;
  isDefault?: boolean;
  remoteControlEnabled?: boolean;
  multiDeviceMode?: MultiDeviceMode;
  isBusy?: boolean;
  lastSeenIso?: string | null;
  capabilities?: string[];
}

export interface DesktopRoutingSummary {
  onlineCount: number;
  remoteEnabledOnlineCount: number;
  defaultDeviceId: string | null;
  multiDeviceMode: MultiDeviceMode;
  needsDisambiguation: boolean;
}

export interface PairedBrowserNodeInfo {
  id: string;
  label: string;
  deviceName?: string | null;
  browserType: string;
  status: 'ONLINE' | 'OFFLINE' | 'REVOKED';
  isDefault?: boolean;
  remoteControlEnabled?: boolean;
  multiDeviceMode?: MultiDeviceMode;
  isBusy?: boolean;
  allowedDomains?: string[];
}

export interface BrowserNodesRoutingSummary {
  onlineCount: number;
  remoteEnabledOnlineCount: number;
  defaultNodeId: string | null;
  sameDeviceNodeId: string | null;
  multiDeviceMode: MultiDeviceMode;
  needsDisambiguation: boolean;
}

export interface AppSettings {
  /** Hide to tray instead of quitting when the window is closed. */
  minimizeToTray: boolean;
  launchAtLogin: boolean;
  notificationsEnabled: boolean;
  theme: 'light' | 'dark' | 'system';
  /** Opens the quick question window. */
  globalShortcut: string;
  /** User-approved local sandbox directory for large CSV/Excel sheets and product image folders. */
  localWorkspacePath?: string | null;
  /** Owner/admin configured local stdio MCP servers. */
  localMcpServers?: LocalMcpServerConfig[];
  /** Last app version whose "What's New" dialog the user acknowledged. */
  lastSeenVersion?: string | null;
  /** Sidebar density mode inspired by modern multi-agent workspaces. */
  sidebarDensity?: SidebarDensity;
  /** Resizable secondary sidebar width in pixels (220–380). */
  sidebarWidth?: number;
  /** Simple merchant workspace vs full pro operator workspace. */
  layoutMode?: LayoutMode;
  /** Custom accent hex or `'company'` to follow company branding; null uses default Petrol. */
  accentColor?: string | null;
  /** Subtle background/border canvas tint derived from active accent/company color. */
  tintedCanvas?: boolean;
  /** Completion notification sound volume (0 = muted, 1–100). */
  soundVolume?: number;
  /** Inline next-prompt ghost text and past-prompt autocomplete in composer. */
  promptSuggestions?: boolean;
  /** Offer a dismissible schedule card after a repeatable task finishes. */
  repeatTaskOffers?: boolean;
  /** Independent chat text scale percentage (90–125, default 100). */
  chatTextScale?: number;
  /** Translucent Windows 11 Acrylic/Mica outer frame canvas (opt-in). */
  windowGlass?: boolean;
  /** Subtle tactile surface grain over the outer canvas and sidebar. */
  surfaceGrain?: boolean;
  /** Global navigation rail expanded with labels vs icon-only compact rail. */
  railExpanded?: boolean;
  /** Agent IDs pinned to the top of the Team sidebar list. */
  pinnedAgentIds?: string[];
  /** Agent IDs hidden from the primary sidebar list into the bottom disclosure. */
  hiddenAgentIds?: string[];
  /** Whether the user completed or dismissed the "Make It Yours" appearance onboarding. */
  onboardingCompleted?: boolean;
  /** Watch the approved local workspace folder for newly dropped merchant files. */
  folderWatchEnabled?: boolean;
  /** Automatically send newly dropped text/CSV/image workspace files to the Super Orchestrator / active agent. */
  autoAnalyzeWorkspaceDrops?: boolean;
  /** Enable persistent agent memory notes layer. */
  memoryEnabled?: boolean;
  /** Enable persistent merchant user-profile memory layer. */
  userProfileEnabled?: boolean;
  /** Gate automatic memory updates behind merchant approval before committing. */
  memoryApprovalRequired?: boolean;
  /** Skip episodic vector retrieval on trivial acknowledgements ("تمام", "شكرا"). */
  memorySkipTrivial?: boolean;
  /** Periodic user-turn interval for gentle memory-save nudges (0 = disabled). */
  memoryNudgeInterval?: number;
  /** Automatically read agent replies aloud in voice mode. */
  voiceAutoRead?: boolean;
  /** Spoken TTS playback speed multiplier (0.8–1.4). */
  voiceSpeechRate?: number;
  /** Prefer concise spoken answers during voice interactions. */
  voiceConciseReplies?: boolean;
  /** Max dictation recording duration in seconds (60, 120, or 180). */
  voiceMaxRecordingSeconds?: number;
  /** Comma-separated custom Arabic/English terms (brands, carriers, products) for STT accuracy. */
  voiceCustomVocabulary?: string;
  /** Whether missed scheduled routines should run on catch-up after downtime. */
  schedulesCatchUpMissed?: boolean;
  /** Auto-retention period in days for unpinned local session history (0 = keep forever). */
  sessionRetentionDays?: number;
  /** Percentage threshold (50–95) at which Usage & Budget alerts turn warning. */
  monthlyBudgetAlertPct?: number;
  /** Whether remote agents/devices may execute browser & local MCP commands on this PC. */
  remoteControlEnabled?: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  minimizeToTray: true,
  launchAtLogin: false,
  notificationsEnabled: true,
  theme: 'system',
  globalShortcut: 'Alt+Space',
  localWorkspacePath: null,
  localMcpServers: [],
  lastSeenVersion: null,
  sidebarDensity: 'default',
  sidebarWidth: 272,
  layoutMode: 'pro',
  accentColor: null,
  tintedCanvas: true,
  soundVolume: 40,
  promptSuggestions: true,
  repeatTaskOffers: true,
  chatTextScale: 100,
  windowGlass: false,
  surfaceGrain: true,
  railExpanded: false,
  pinnedAgentIds: [],
  hiddenAgentIds: [],
  onboardingCompleted: false,
  folderWatchEnabled: true,
  autoAnalyzeWorkspaceDrops: false,
  memoryEnabled: true,
  userProfileEnabled: true,
  memoryApprovalRequired: true,
  memorySkipTrivial: true,
  memoryNudgeInterval: 10,
  voiceAutoRead: false,
  voiceSpeechRate: 1,
  voiceConciseReplies: false,
  voiceMaxRecordingSeconds: 180,
  voiceCustomVocabulary: '',
  schedulesCatchUpMissed: true,
  sessionRetentionDays: 0,
  monthlyBudgetAlertPct: 80,
  remoteControlEnabled: true,
};
