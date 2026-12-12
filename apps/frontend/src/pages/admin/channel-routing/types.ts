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

/** Reply-timing values edited in the per-channel dialog, staged for the page save. */
export interface ChannelTimingSettings {
  replyDelaySeconds: number;
  humanPauseMinutes: number;
  followUpMinutes: number;
  workingHoursEnabled: boolean;
  workingHours: Record<string, { enabled: boolean; start: string | null; end: string | null } | string> | null;
}

/** Server truth: does this channel have an account attached at all? */
export interface ChannelConnection {
  connected: boolean;
  count?: number;
  detail?: string | null;
}

/** Full page state used for dirty-detection and undo. */
export interface Snapshot {
  configs: ChannelConfig[];
  sessions: WhatsAppSessionRouting[];
  channelReply: Record<string, boolean>;
  autoReplyEnabled: boolean;
  agentPaused: boolean;
  pauseReason: string;
  timingDrafts: Record<string, ChannelTimingSettings>;
}
