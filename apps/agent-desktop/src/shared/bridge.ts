import type {
  ActivityEntry,
  AgentCatalogOverview,
  AgentChatSession,
  AgentConflictItem,
  AgentGuardrailRule,
  AgentInstructions,
  AgentModelOption,
  AgentPauseState,
  AgentProfileMeta,
  AgentRecord,
  AgentRuntimeConfig,
  AgentSaveFilesPayload,
  AgentToolCatalogItem,
  AiCreditsSummary,
  AppSettings,
  ApprovalDecision,
  ApprovalDecisionRequest,
  ApprovalRecord,
  ApprovalsChangedPayload,
  ApprovalsOverview,
  AuditFindingItem,
  AuthState,
  AuthUser,
  BrowserA11ySnapshot,
  BrowserAgentActivityPayload,
  BrowserBatchStep,
  BrowserBookmark,
  BrowserNodesRoutingSummary,
  BrowserOtpRequest,
  BrowserRecordingState,
  ChannelReplyMap,
  ChatFeedback,
  ChatSendResult,
  ChatStreamEndEnvelope,
  ChatStreamEventEnvelope,
  ChatStreamRequest,
  ClipboardPeekResult,
  CompanyBranding,
  CompanyConnectionItem,
  CompanyOption,
  ConnectionProvider,
  CopyAgentPreview,
  CrashRecoveryInfo,
  CreateScheduleInput,
  CreateTrustPolicyInput,
  DesktopBrowserProfileInfo,
  DesktopDeviceBridgeInfo,
  DesktopRoutingSummary,
  EmbeddedBrowserBounds,
  EmbeddedBrowserState,
  InboundEmailRecord,
  KnowledgeOverview,
  LearnedRuleItem,
  LocalMcpServerConfig,
  LocalMcpToolInfo,
  LocalWorkspaceFile,
  LoginPayload,
  LoginResult,
  LookupItem,
  MemoryFactItem,
  MemoryFactScope,
  MemoryListOverview,
  MultiDeviceMode,
  OpenNewWindowOptions,
  OpenWindowInfo,
  PairedBrowserNodeInfo,
  RealtimeEventPayload,
  RecentChat,
  ReportItem,
  SavedBrowserMacro,
  ScheduleChanges,
  ScheduleItem,
  ScheduleSource,
  ScreenDisplayInfo,
  ScreenRegion,
  SkillCatalogItem,
  SkillImportReport,
  SystemDiagnosticReport,
  TeamRoomDetail,
  TeamRoomSchedule,
  TeamRoomSummary,
  TeamScheduleCreateInput,
  TeamStreamEndEnvelope,
  TeamStreamEventEnvelope,
  TeamStreamRequest,
  AutomaticOverview,
  TrustPolicyItem,
  UpdateStatusPayload,
  VaultAutofillResult,
  VaultItemInput,
  VaultItemSummary,
  WorkspaceFileDetectedPayload,
  AgentTemplate,
  CreateAgentInput,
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
    /** Opens the folder of the error log, with the file selected. */
    showLog(): Promise<Result<Record<string, never>>>;
    /** Non-null when the previous run ended abnormally or recovered from a crash. */
    getCrashState?(): Promise<Result<{ crash: CrashRecoveryInfo | null }>>;
    dismissCrash?(): Promise<Result<Record<string, never>>>;
    onCrashDetected?(callback: (crash: CrashRecoveryInfo) => void): Unsubscribe;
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
    profile?(agentId: string): Promise<Result<{ profile: AgentProfileMeta }>>;
    runtimeConfig?(agentId: string): Promise<Result<AgentRuntimeConfig>>;
    listModels?(): Promise<Result<{ models: AgentModelOption[] }>>;
    listToolsCatalog?(): Promise<Result<{ tools: AgentToolCatalogItem[] }>>;
    saveFiles(agentId: string, payload: AgentSaveFilesPayload): Promise<Result<Record<string, never>>>;
    listGuardrails(agentId: string): Promise<Result<{ rules: AgentGuardrailRule[] }>>;
    toggleGuardrail(agentId: string, ruleId: string, enabled: boolean): Promise<Result<Record<string, never>>>;
    deleteGuardrail(agentId: string, ruleId: string): Promise<Result<Record<string, never>>>;
    previewCopy(agentId: string, targetCompanyId: string): Promise<Result<{ preview: CopyAgentPreview }>>;
    copyToCompany(agentId: string, targetCompanyId: string, name?: string): Promise<Result<{ agentId?: string }>>;
    templates(): Promise<Result<{ templates: AgentTemplate[] }>>;
    catalog?(): Promise<Result<AgentCatalogOverview>>;
    create(input: CreateAgentInput): Promise<Result<{ agent: AgentRecord }>>;
    sessions(agentId: string, pinnedSessionId?: string | null): Promise<Result<{ sessions: AgentChatSession[] }>>;
    recentChats(): Promise<Result<{ chats: RecentChat[] }>>;
    renameSession(agentId: string, sessionId: string, title: string): Promise<Result<Record<string, never>>>;
    deleteSession(agentId: string, sessionId: string): Promise<Result<Record<string, never>>>;
  };
  control: {
    getPause(): Promise<Result<AgentPauseState>>;
    setPause(paused: boolean, reason?: string): Promise<Result<AgentPauseState>>;
    getChannels(): Promise<Result<{ channels: ChannelReplyMap }>>;
    setChannels(channels: ChannelReplyMap): Promise<Result<{ channels: ChannelReplyMap }>>;
    getCredits(): Promise<Result<{ credits: AiCreditsSummary }>>;
    listSkills(): Promise<Result<{ skills: SkillCatalogItem[] }>>;
    previewSkillImport(input: { markdown?: string; url?: string }): Promise<Result<{ report: SkillImportReport }>>;
    commitSkillImport(input: { markdown?: string; url?: string; name?: string }): Promise<Result<{ report: SkillImportReport }>>;
    listAutomatic(): Promise<Result<AutomaticOverview>>;
    createTrustPolicy(input: CreateTrustPolicyInput, companyId?: string): Promise<Result<{ policy: TrustPolicyItem }>>;
    toggleTrustPolicy(id: string, enabled: boolean, companyId?: string): Promise<Result<Record<string, never>>>;
    deleteTrustPolicy(id: string, companyId?: string): Promise<Result<Record<string, never>>>;
    listConnections(): Promise<Result<{ connections: CompanyConnectionItem[] }>>;
    saveConnection(input: { id?: string; provider: ConnectionProvider; label: string; config: Record<string, unknown>; enabled?: boolean }): Promise<Result<{ connection: CompanyConnectionItem }>>;
    deleteConnection(id: string): Promise<Result<Record<string, never>>>;
    getInboundEmails(): Promise<Result<{ forwardingAddress: string; emails: InboundEmailRecord[] }>>;
    pingRemoteMcp(url: string): Promise<Result<{ status: number; latencyMs: number }>>;
    onRealtimeEvent(callback: (event: RealtimeEventPayload) => void): Unsubscribe;
  };
  knowledge: {
    listAll(status?: string): Promise<Result<KnowledgeOverview>>;
    answer(questionId: string, answer: string, companyId?: string): Promise<Result<Record<string, never>>>;
    reject(questionId: string, companyId?: string): Promise<Result<Record<string, never>>>;
    listLearned(): Promise<Result<{ rules: LearnedRuleItem[] }>>;
    decideLearned(ruleId: string, approved: boolean): Promise<Result<Record<string, never>>>;
    toggleLearned(ruleId: string, enabled: boolean, companyId?: string): Promise<Result<Record<string, never>>>;
    listConflicts(): Promise<Result<{ conflicts: AgentConflictItem[] }>>;
    resolveConflict(conflictId: string, resolution?: string): Promise<Result<Record<string, never>>>;
    listAuditFindings(): Promise<Result<{ findings: AuditFindingItem[] }>>;
  };
  chat: {
    streamStart(request: ChatStreamRequest): Promise<Result<{ requestId: string }>>;
    stop(agentId: string, sessionId: string): Promise<Result<{ stopped: boolean }>>;
    send(request: ChatStreamRequest): Promise<ChatSendResult>;
    feedback(payload: ChatFeedback): Promise<Result<{ guardrailSaved: boolean }>>;
    onEvent(callback: (envelope: ChatStreamEventEnvelope) => void): Unsubscribe;
    onEnd(callback: (envelope: ChatStreamEndEnvelope) => void): Unsubscribe;
  };
  team: {
    streamStart(request: TeamStreamRequest): Promise<Result<{ requestId: string }>>;
    streamReconnect?(runId: string, lastEventId?: string | number): Promise<Result<{ requestId: string }>>;
    streamStop(requestId: string, runId?: string | null): Promise<Result<{ stopped: boolean }>>;
    cancelRun(runId: string): Promise<Result<{ cancelled: boolean }>>;
    listRooms(): Promise<Result<{ rooms: TeamRoomSummary[] }>>;
    getRoom(roomId: string): Promise<Result<{ room: TeamRoomDetail }>>;
    renameRoom(roomId: string, title: string): Promise<Result<{ room: TeamRoomSummary }>>;
    deleteRoom(roomId: string): Promise<Result<Record<string, never>>>;
    syncDraftDecision(runId: string, draftId: string, status: 'approved' | 'rejected' | 'failed', note?: string): Promise<Result<Record<string, never>>>;
    listSchedules?(): Promise<Result<{ schedules: TeamRoomSchedule[] }>>;
    createSchedule?(input: TeamScheduleCreateInput): Promise<Result<{ schedule: TeamRoomSchedule }>>;
    updateSchedule?(scheduleId: string, patch: Partial<TeamScheduleCreateInput>): Promise<Result<{ schedule: TeamRoomSchedule }>>;
    deleteSchedule?(scheduleId: string): Promise<Result<Record<string, never>>>;
    runScheduleNow?(scheduleId: string): Promise<Result<{ started: boolean; roomId?: string | null; alreadyRunning?: boolean }>>;
    onEvent(callback: (envelope: TeamStreamEventEnvelope) => void): Unsubscribe;
    onEnd(callback: (envelope: TeamStreamEndEnvelope) => void): Unsubscribe;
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
    create(input: CreateScheduleInput): Promise<Result<{ schedule: ScheduleItem }>>;
    setEnabled(source: ScheduleSource, id: string, enabled: boolean): Promise<Result<Record<string, never>>>;
    /** Starts it and returns; the result shows in the list later. */
    run(source: ScheduleSource, id: string): Promise<Result<Record<string, never>>>;
    update(source: ScheduleSource, id: string, changes: ScheduleChanges): Promise<Result<Record<string, never>>>;
    remove(source: ScheduleSource, id: string): Promise<Result<Record<string, never>>>;
  };
  reports: {
    list(): Promise<Result<{ reports: ReportItem[] }>>;
    /** The page of a report, as HTML nobody has checked. */
    page(id: string): Promise<Result<{ html: string }>>;
  };
  search: {
    /** Orders, products and customers matching a few typed characters. */
    lookup(query: string): Promise<Result<{ items: LookupItem[] }>>;
    /** Full-text search across visible agent chat sessions. */
    chats(query: string): Promise<Result<{ chats: RecentChat[] }>>;
  };
  voice: {
    /** A recording as an audio data URL, back as text (with optional custom vocabulary hint). */
    transcribe(audio: string, vocabularyPrompt?: string): Promise<Result<{ text: string }>>;
  };
  memory?: {
    list(opts?: { q?: string; scope?: string; limit?: number }): Promise<Result<MemoryListOverview>>;
    create(input: { content: string; scope?: MemoryFactScope; agentId?: string | null; importance?: number }): Promise<Result<{ fact: MemoryFactItem | null }>>;
    update(id: string, input: { content: string; oldText?: string | null }): Promise<Result<{ fact: { id: string; before?: string; content: string } | null }>>;
    remove(id: string): Promise<Result<{ id: string }>>;
  };
  diagnostics?: {
    run(): Promise<Result<{ report: SystemDiagnosticReport }>>;
  };
  vault?: {
    list(): Promise<Result<{ items: VaultItemSummary[] }>>;
    save(input: VaultItemInput): Promise<Result<{ item: VaultItemSummary }>>;
    remove(id: string): Promise<Result<{ id: string }>>;
    autofillEmbedded(itemId: string): Promise<Result<VaultAutofillResult>>;
    copyTotp(itemId: string): Promise<Result<{ copied: boolean; expiresInSeconds: number }>>;
  };
  /** The small window opened by the global shortcut. */
  quick: {
    dismiss(working: boolean): Promise<void>;
    /** Carries on in the main window, as clicking a notification with this payload would. */
    continueInMain(payload: Record<string, unknown>): Promise<void>;
    setPinned?(pinned: boolean): Promise<Result<{ pinned: boolean }>>;
    onDismiss(callback: () => void): Unsubscribe;
  };
  os: {
    listScreens(): Promise<Result<{ displays: ScreenDisplayInfo[] }>>;
    listWindows?(): Promise<Result<{ windows: OpenWindowInfo[] }>>;
    captureScreen(displayId?: string): Promise<Result<{ dataUrl: string; displayId?: string }>>;
    captureWindow?(sourceId: string): Promise<Result<{ dataUrl: string; name: string }>>;
    captureRegion(region: ScreenRegion): Promise<Result<{ dataUrl: string }>>;
    peekClipboard(): Promise<Result<ClipboardPeekResult>>;
    openExternal(url: string): Promise<Result<Record<string, never>>>;
    notify(payload: NotifyPayload): Promise<Result<Record<string, never>>>;
    /** Asks where to save it. `saved` is false when the user changed their mind. */
    savePage(name: string, html: string): Promise<Result<{ saved: boolean }>>;
    /** Prints sanitized report HTML into a PDF file via Chromium's printToPDF. */
    savePdf(name: string, html: string): Promise<Result<{ saved: boolean }>>;
    /** Saves tabular data as a UTF-8 BOM CSV file that opens cleanly in Excel. */
    saveCsv(name: string, headers: string[], rows: string[][]): Promise<Result<{ saved: boolean }>>;
    /** Saves a rendered chat export (PNG image or PDF) where the user chooses. */
    saveExport(name: string, extension: 'png' | 'pdf', dataUrl: string): Promise<Result<{ saved: boolean }>>;
    onNotificationClicked(callback: (payload: Record<string, unknown>) => void): Unsubscribe;
  };
  localWorkspace: {
    pickFolder(): Promise<Result<{ folderPath: string | null }>>;
    listFiles(): Promise<Result<{ files: LocalWorkspaceFile[] }>>;
    readFile(relativePath: string): Promise<Result<{ kind: 'text' | 'image'; name: string; content: string; totalLines?: number; truncated?: boolean; sheetNames?: string[]; activeSheet?: string }>>;
    openFile?(relativePath: string, mode?: 'open' | 'folder'): Promise<Result<{ opened: boolean }>>;
    onFileAdded?(callback: (file: WorkspaceFileDetectedPayload) => void): Unsubscribe;
  };
  localMcp: {
    ping(server: LocalMcpServerConfig): Promise<Result<{ ok: boolean; detail: string }>>;
    listTools(server: LocalMcpServerConfig): Promise<Result<{ tools: LocalMcpToolInfo[] }>>;
    callTool(server: LocalMcpServerConfig, toolName: string, args?: Record<string, unknown>): Promise<Result<{ output: string }>>;
  };
  browser?: {
    openProfile(profileId: string, url: string): Promise<Result<{ profileId: string; url: string; title: string }>>;
    listProfiles(): Promise<Result<{ profiles: DesktopBrowserProfileInfo[] }>>;
    closeProfile(profileId: string): Promise<Result<{ closed: boolean }>>;
    submitOtp?(requestId: string, code: string | null): Promise<Result<Record<string, never>>>;
    onOtpRequested?(callback: (request: BrowserOtpRequest) => void): Unsubscribe;
    getEmbedPartition?(profileId: string): Promise<Result<{ profileId: string; partition: string }>>;
    captureGuest?(
      guestWebContentsId: number,
      rect?: { x: number; y: number; width: number; height: number },
    ): Promise<Result<{ dataUrl: string }>>;
    registerEmbedGuest?(profileId: string, guestWebContentsId: number | null): Promise<Result<{ registered: boolean }>>;
    setTakeover?(profileId: string, paused: boolean): Promise<Result<{ paused: boolean }>>;
    onAgentActivity?(callback: (payload: BrowserAgentActivityPayload) => void): Unsubscribe;
    embedAttach?(profileId: string, initialUrl?: string): Promise<Result<{ state: EmbeddedBrowserState }>>;
    embedSetBounds?(bounds: EmbeddedBrowserBounds): Promise<Result<Record<string, never>>>;
    embedSetOverlayHidden?(hidden: boolean): Promise<Result<Record<string, never>>>;
    embedNavigate?(url: string): Promise<Result<{ url: string }>>;
    embedBack?(): Promise<Result<Record<string, never>>>;
    embedForward?(): Promise<Result<Record<string, never>>>;
    embedReload?(): Promise<Result<Record<string, never>>>;
    embedStop?(): Promise<Result<Record<string, never>>>;
    embedCapture?(rect?: { x: number; y: number; width: number; height: number }): Promise<Result<{ dataUrl: string; url: string; title: string }>>;
    embedSnapshot?(opts?: { maxChars?: number; interactiveOnly?: boolean }): Promise<Result<{ snapshot: BrowserA11ySnapshot }>>;
    embedNewTab?(url?: string): Promise<Result<{ state: EmbeddedBrowserState }>>;
    embedActivateTab?(tabId: string): Promise<Result<{ state: EmbeddedBrowserState }>>;
    embedCloseTab?(tabId: string): Promise<Result<{ state: EmbeddedBrowserState }>>;
    embedDetach?(): Promise<Result<Record<string, never>>>;
    onEmbedState?(callback: (state: EmbeddedBrowserState) => void): Unsubscribe;
    setProfileProxy?(profileId: string, proxyRules: string | null): Promise<Result<{ profileId: string; proxyRules: string | null }>>;
    clearProfileData?(profileId: string): Promise<Result<{ cleared: boolean }>>;
    setKillSwitch?(enabled: boolean): Promise<Result<{ killSwitchActive: boolean }>>;
    addBookmark?(profileId: string, input: { label: string; url: string }): Promise<Result<{ bookmarks: BrowserBookmark[] }>>;
    removeBookmark?(profileId: string, bookmarkId: string): Promise<Result<{ bookmarks: BrowserBookmark[] }>>;
    revealDownload?(profileId: string, downloadId: string): Promise<Result<{ revealed: boolean }>>;
    recordStart?(): Promise<Result<{ recording: BrowserRecordingState }>>;
    recordStop?(): Promise<Result<{ recording: BrowserRecordingState; batchSteps: Array<Record<string, unknown>> }>>;
    recordClear?(): Promise<Result<{ recording: BrowserRecordingState }>>;
    saveMacro?(
      profileId: string,
      name: string,
      steps?: BrowserBatchStep[],
    ): Promise<Result<{ macro: SavedBrowserMacro; macros: SavedBrowserMacro[] }>>;
    deleteMacro?(profileId: string, macroId: string): Promise<Result<{ macros: SavedBrowserMacro[] }>>;
    runMacro?(
      profileId: string,
      macroId: string,
    ): Promise<
      Result<{
        macroId: string;
        macroName: string;
        completedSteps: number;
        totalSteps: number;
        failedAtStep?: number;
        error?: string;
        loginRequired?: boolean;
        loginReason?: string | null;
      }>
    >;
  };
  devices?: {
    status(): Promise<
      Result<{
        currentDeviceId: string;
        currentDeviceName: string;
        bridges: DesktopDeviceBridgeInfo[];
        routing: DesktopRoutingSummary | null;
      }>
    >;
    update(
      deviceId: string,
      patch: { deviceName?: string; isDefault?: boolean; remoteControlEnabled?: boolean; multiDeviceMode?: MultiDeviceMode },
    ): Promise<Result<{ device: DesktopDeviceBridgeInfo | null; bridges: DesktopDeviceBridgeInfo[]; routing: DesktopRoutingSummary | null }>>;
    setPolicy(
      multiDeviceMode: MultiDeviceMode,
      activeDeviceId?: string | null,
    ): Promise<Result<{ multiDeviceMode: MultiDeviceMode; activeDeviceId: string | null; bridges: DesktopDeviceBridgeInfo[]; routing: DesktopRoutingSummary | null }>>;
    listBrowserNodes(): Promise<Result<{ nodes: PairedBrowserNodeInfo[]; routing: BrowserNodesRoutingSummary | null }>>;
    updateBrowserNode(
      nodeId: string,
      patch: { label?: string; deviceName?: string | null; isDefault?: boolean; remoteControlEnabled?: boolean; multiDeviceMode?: MultiDeviceMode },
    ): Promise<Result<{ node: PairedBrowserNodeInfo }>>;
    setBrowserPolicy(
      multiDeviceMode: MultiDeviceMode,
      activeNodeId?: string | null,
    ): Promise<Result<{ multiDeviceMode: MultiDeviceMode; activeNodeId: string | null; nodes: PairedBrowserNodeInfo[] }>>;
  };
  activity: {
    list(): Promise<Result<{ entries: ActivityEntry[] }>>;
    onChanged(callback: () => void): Unsubscribe;
  };
  window: {
    minimize(): Promise<boolean>;
    toggleMaximize(): Promise<boolean>;
    close(): Promise<boolean>;
    isMaximized(): Promise<boolean>;
    openNew?(opts?: OpenNewWindowOptions): Promise<Result<{ opened: boolean }>>;
  };
  updates: {
    check(): Promise<Result<{ updateInfo: unknown }>>;
    quitAndInstall(): Promise<void>;
    onStatus(callback: (payload: UpdateStatusPayload) => void): Unsubscribe;
  };
}
