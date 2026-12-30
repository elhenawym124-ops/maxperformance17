export interface TabContext {
  title: string;
  url: string;
  favIconUrl?: string;
  tabId?: number;
}

/** A single page/tab action the agent requested via a ```maxp-action block. */
export interface AgentAction {
  action: string;
  params?: Record<string, any>;
  reason?: string;
}

export type ActionState =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'rejected'
  | 'blocked';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  tabContext?: TabContext;
  status?: 'sending' | 'success' | 'error';
  /** 'action' = assistant action card, 'observation' = local execution result fed back to the agent */
  kind?: 'action' | 'observation' | 'site-request';
  action?: AgentAction;
  actionState?: ActionState;
  actionError?: string;
  /** Domain the user must allow before the turn can continue (kind === 'site-request') */
  requestDomain?: string;
  /** Original user text to replay once the site is allowed */
  replayText?: string;
}

export interface ExtensionAgent {
  id: string;
  slug: string;
  name: string;
  role: string;
  badge: string;
  description: string;
  suggestedPrompts: string[];
  /** true when the agent comes from the company's live ai.agents rows */
  live?: boolean;
}

export interface UserSession {
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    companyId?: string;
  };
}

export type ApprovalMode = 'ask' | 'auto';

export interface ExtensionSettings {
  serverUrl: string;
  selectedAgentSlug: string;
  includeTabContextByDefault: boolean;
  /** Sites the assistant may read/act on from the side panel (local agent mode) */
  agentSites: string[];
  /** 'ask' = approve every write action, 'auto' = run without confirmation */
  approvalMode: ApprovalMode;
  /** Whether the agent may request page actions at all */
  agentActionsEnabled: boolean;
}

export interface ChatSession {
  id: string;
  title?: string;
  updatedAt?: string | number;
  createdAt?: string | number;
  messageCount?: number;
}

export interface Shortcut {
  id: string;
  name: string;
  prompt: string;
}

export interface PairedNodeState {
  nodeId: string;
  nodeToken: string;
  label: string;
  browserType: string;
  allowedDomains: string[];
  capabilities: string[];
  serverUrl: string;
  pairedAt: string;
}

export interface RemoteBrowserNode {
  id: string;
  label: string;
  browserType: string;
  status: 'ONLINE' | 'OFFLINE' | 'REVOKED';
  allowedDomains: string[];
  capabilities: string[];
  lastSeenAt?: string | null;
  activeTabsSummary?: Array<{ id?: number; title?: string; url?: string; active?: boolean }>;
}

export interface CommandFeedItem {
  commandId: string;
  actionType: string;
  tier: number;
  targetUrl?: string | null;
  status: 'RUNNING' | 'SUCCESS' | 'BLOCKED' | 'FAILED' | 'ABORTED';
  errorCode?: string | null;
  durationMs?: number;
  timestamp: number;
}

export interface BridgeRuntimeState {
  connected: boolean;
  killSwitchActive: boolean;
  lastHeartbeatAt: number | null;
  lastError: string | null;
  pairedNode: PairedNodeState | null;
  commandFeed: CommandFeedItem[];
}
