export interface AgentSummary {
  id: string;
  slug?: string;
  name: string;
  role: string;
  status: string;
  allowedChannels: string[];
  allowedTools: string[];
}

export interface AgentOption {
  id: string;
  name: string;
}

export interface WhatsAppSessionRouting {
  id: string;
  name: string;
  phoneNumber: string | null;
  status: string;
  agentId: string | null;
  autoReply: boolean;
  aiEnabled: boolean;
  isDefault: boolean;
  provider?: string;
}

export interface ChannelConfig {
  channel: string;
  agentId: string | null;
}

/** Full page state used for dirty-detection and undo. */
export interface Snapshot {
  configs: ChannelConfig[];
  sessions: WhatsAppSessionRouting[];
  channelReply: Record<string, boolean>;
  autoReplyEnabled: boolean;
  agentPaused: boolean;
  pauseReason: string;
}
