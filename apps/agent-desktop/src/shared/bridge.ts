import type {
  AgentChatSession,
  AgentInstructions,
  AgentRecord,
  AppSettings,
  ApprovalDecision,
  ApprovalDecisionRequest,
  ApprovalRecord,
  ApprovalsChangedPayload,
  ApprovalsOverview,
  AuthState,
  AuthUser,
  ChatFeedback,
  ChatSendResult,
  ChatStreamEndEnvelope,
  ChatStreamEventEnvelope,
  ChatStreamRequest,
  CompanyBranding,
  CompanyOption,
  LoginPayload,
  LoginResult,
  LookupItem,
  RecentChat,
  ReportItem,
  ScheduleItem,
  ScheduleSource,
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
    /** False when another program holds the quick question shortcut. */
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
  companies: {
    list(): Promise<Result<{ companies: CompanyOption[] }>>;
    /** Everything the app asks for from then on is that company's. */
    switchTo(companyId: string): Promise<Result<{ user: AuthUser }>>;
  };
  agents: {
    list(): Promise<Result<{ agents: AgentRecord[] }>>;
    instructions(agentId: string): Promise<Result<{ files: AgentInstructions }>>;
    sessions(agentId: string, pinnedSessionId?: string | null): Promise<Result<{ sessions: AgentChatSession[] }>>;
    recentChats(): Promise<Result<{ chats: RecentChat[] }>>;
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
    /** The open company's requests. */
    list(status?: string): Promise<Result<{ approvals: ApprovalRecord[] }>>;
    listAll(status?: string): Promise<Result<ApprovalsOverview>>;
    decide(request: ApprovalDecisionRequest): Promise<ApprovalDecision>;
    onChanged(callback: (payload: ApprovalsChangedPayload) => void): Unsubscribe;
  };
  branding: {
    get(): Promise<Result<{ branding: CompanyBranding }>>;
  };
  schedules: {
    list(): Promise<Result<{ schedules: ScheduleItem[] }>>;
    setEnabled(source: ScheduleSource, id: string, enabled: boolean): Promise<Result<Record<string, never>>>;
    /** Starts it and returns; the result shows in the list later. */
    run(source: ScheduleSource, id: string): Promise<Result<Record<string, never>>>;
  };
  reports: {
    list(): Promise<Result<{ reports: ReportItem[] }>>;
    /** The page of a report, as HTML nobody has checked. */
    page(id: string): Promise<Result<{ html: string }>>;
  };
  search: {
    /** Orders, products and customers matching a few typed characters. */
    lookup(query: string): Promise<Result<{ items: LookupItem[] }>>;
  };
  voice: {
    /** A recording as an audio data URL, back as text. */
    transcribe(audio: string): Promise<Result<{ text: string }>>;
  };
  /** The small window opened by the global shortcut. */
  quick: {
    dismiss(working: boolean): Promise<void>;
    /** Carries on in the main window, as clicking a notification with this payload would. */
    continueInMain(payload: Record<string, unknown>): Promise<void>;
    onDismiss(callback: () => void): Unsubscribe;
  };
  os: {
    captureScreen(): Promise<Result<{ dataUrl: string }>>;
    openExternal(url: string): Promise<Result<Record<string, never>>>;
    notify(payload: NotifyPayload): Promise<Result<Record<string, never>>>;
    /** Asks where to save it. `saved` is false when the user changed their mind. */
    savePage(name: string, html: string): Promise<Result<{ saved: boolean }>>;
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
