export interface TabContext {
  title: string;
  url: string;
  favIconUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  tabContext?: TabContext;
  status?: 'sending' | 'success' | 'error';
}

export interface ExtensionAgent {
  id: string;
  slug: string;
  name: string;
  role: string;
  badge: string;
  description: string;
  suggestedPrompts: string[];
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

export interface ExtensionSettings {
  serverUrl: string;
  selectedAgentSlug: string;
  includeTabContextByDefault: boolean;
}

export type MultiDeviceMode = 'multi' | 'exclusive';

export interface PairedNodeState {
  nodeId: string;
  nodeToken: string;
  label: string;
  deviceName?: string | null;
  browserType: string;
  isDefault?: boolean;
  remoteControlEnabled?: boolean;
  multiDeviceMode?: MultiDeviceMode;
  allowedDomains: string[];
  capabilities: string[];
  serverUrl: string;
  pairedAt: string;
}

export interface RemoteBrowserNode {
  id: string;
  label: string;
  deviceName?: string | null;
  browserType: string;
  status: 'ONLINE' | 'OFFLINE' | 'REVOKED';
  isDefault?: boolean;
  remoteControlEnabled?: boolean;
  multiDeviceMode?: MultiDeviceMode;
  isBusy?: boolean;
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
  sessionReplaced?: boolean;
  lastHeartbeatAt: number | null;
  lastError: string | null;
  pairedNode: PairedNodeState | null;
  commandFeed: CommandFeedItem[];
}
