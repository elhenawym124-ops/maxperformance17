import type {
  AgentChatSession,
  AgentInstructions,
  AgentRecord,
  AppSettings,
  ApprovalDecision,
  ApprovalDecisionRequest,
  ApprovalRecord,
  ApprovalsChangedPayload,
  AuthState,
  ChatFeedback,
  ChatSendResult,
  ChatStreamEndEnvelope,
  ChatStreamEventEnvelope,
  ChatStreamRequest,
  CompanyBranding,
  LoginPayload,
  LoginResult,
  UpdateStatusPayload,
} from './contract';

export type Unsubscribe = () => void;

export type Result<T> = ({ success: true } & T) | { success: false; error: string; code?: string };

export interface NotifyPayload {
  title: string;
  body: string;
  /** Handed back when the toast is clicked so the renderer knows where to go. */
  clickPayload?: Record<string, unknown>;
}

/**
 * The only surface the renderer gets from the main process (exposed as `window.electronAPI`).
 * Keys mirror the IPC channels in contract.ts; the preload script implements it.
 */
export interface ElectronAPI {
  app: {
    getVersion(): Promise<string>;
    getPlatform(): Promise<string>;
    /** False when another program holds the show/hide shortcut. */
    isShortcutActive(): Promise<boolean>;
    /** Whether the last request got an answer from the server. */
    onServerReachable(callback: (reachable: boolean) => void): Unsubscribe;
  };
  settings: {
    get(): Promise<AppSettings>;
    set(patch: Partial<AppSettings>): Promise<AppSettings | { success: false; error: string }>;
  };
  auth: {
    login(payload: LoginPayload): Promise<LoginResult>;
    logout(): Promise<void>;
    getState(): Promise<AuthState>;
    onExpired(callback: () => void): Unsubscribe;
  };
  agents: {
    list(): Promise<Result<{ agents: AgentRecord[] }>>;
    instructions(agentId: string): Promise<Result<{ files: AgentInstructions }>>;
    sessions(agentId: string, pinnedSessionId?: string | null): Promise<Result<{ sessions: AgentChatSession[] }>>;
    renameSession(agentId: string, sessionId: string, title: string): Promise<Result<Record<string, never>>>;
    deleteSession(agentId: string, sessionId: string): Promise<Result<Record<string, never>>>;
  };
  chat: {
    streamStart(request: ChatStreamRequest): Promise<Result<{ requestId: string }>>;
    stop(agentId: string, sessionId: string): Promise<Result<{ stopped: boolean }>>;
    send(request: ChatStreamRequest): Promise<ChatSendResult>;
    feedback(payload: ChatFeedback): Promise<Result<{ guardrailSaved: boolean }>>;
    onEvent(callback: (envelope: ChatStreamEventEnvelope) => void): Unsubscribe;
    onEnd(callback: (envelope: ChatStreamEndEnvelope) => void): Unsubscribe;
  };
  approvals: {
    list(status?: string): Promise<Result<{ approvals: ApprovalRecord[] }>>;
    decide(request: ApprovalDecisionRequest): Promise<ApprovalDecision>;
    onChanged(callback: (payload: ApprovalsChangedPayload) => void): Unsubscribe;
  };
  branding: {
    get(): Promise<Result<{ branding: CompanyBranding }>>;
  };
  os: {
    captureScreen(): Promise<Result<{ dataUrl: string }>>;
    openExternal(url: string): Promise<Result<Record<string, never>>>;
    notify(payload: NotifyPayload): Promise<Result<Record<string, never>>>;
    onNotificationClicked(callback: (payload: Record<string, unknown>) => void): Unsubscribe;
  };
  window: {
    minimize(): Promise<boolean>;
    toggleMaximize(): Promise<boolean>;
    close(): Promise<boolean>;
    isMaximized(): Promise<boolean>;
  };
  updates: {
    check(): Promise<Result<{ updateInfo: unknown }>>;
    quitAndInstall(): Promise<void>;
    onStatus(callback: (payload: UpdateStatusPayload) => void): Unsubscribe;
  };
}
