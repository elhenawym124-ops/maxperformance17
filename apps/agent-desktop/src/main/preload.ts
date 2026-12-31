import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import { IPC, IPC_EVENTS } from '../shared/contract';
import type { ElectronAPI, Unsubscribe } from '../shared/bridge';

// Sandboxed preload: only `electron` may be required, so this file is bundled into one piece.
const invoke = (channel: string, ...args: unknown[]): Promise<any> => ipcRenderer.invoke(channel, ...args);

const subscribe = <T>(channel: string, callback: (payload: T) => void): Unsubscribe => {
  const listener = (_event: IpcRendererEvent, payload: unknown) => callback(payload as T);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

const electronAPI: ElectronAPI = {
  app: {
    getVersion: () => invoke(IPC.APP_GET_VERSION),
    getPlatform: () => invoke(IPC.APP_GET_PLATFORM),
    isShortcutActive: () => invoke(IPC.APP_SHORTCUT_ACTIVE),
    showLog: () => invoke(IPC.APP_SHOW_LOG),
    getCrashState: () => invoke(IPC.APP_CRASH_STATE),
    dismissCrash: () => invoke(IPC.APP_DISMISS_CRASH),
    onCrashDetected: (callback) => subscribe(IPC_EVENTS.CRASH_DETECTED, callback),
    onServerReachable: (callback) => subscribe(IPC_EVENTS.SERVER_REACHABLE, callback),
  },
  settings: {
    get: () => invoke(IPC.SETTINGS_GET),
    set: (patch) => invoke(IPC.SETTINGS_SET, patch),
  },
  auth: {
    login: (payload) => invoke(IPC.AUTH_LOGIN, payload),
    logout: () => invoke(IPC.AUTH_LOGOUT),
    getState: () => invoke(IPC.AUTH_GET_STATE),
    onExpired: (callback) => subscribe(IPC_EVENTS.AUTH_EXPIRED, callback),
  },
  companies: {
    list: () => invoke(IPC.COMPANIES_LIST),
    switchTo: (companyId) => invoke(IPC.COMPANIES_SWITCH, companyId),
  },
  agents: {
    list: () => invoke(IPC.AGENTS_LIST),
    instructions: (agentId) => invoke(IPC.AGENTS_INSTRUCTIONS, agentId),
    saveFiles: (agentId, payload) => invoke(IPC.AGENTS_SAVE_FILES, agentId, payload),
    listGuardrails: (agentId) => invoke(IPC.AGENTS_GUARDRAILS_LIST, agentId),
    toggleGuardrail: (agentId, ruleId, enabled) => invoke(IPC.AGENTS_GUARDRAILS_TOGGLE, agentId, ruleId, enabled),
    deleteGuardrail: (agentId, ruleId) => invoke(IPC.AGENTS_GUARDRAILS_DELETE, agentId, ruleId),
    previewCopy: (agentId, targetCompanyId) => invoke(IPC.AGENTS_COPY_PREVIEW, agentId, targetCompanyId),
    copyToCompany: (agentId, targetCompanyId, name) => invoke(IPC.AGENTS_COPY, agentId, targetCompanyId, name),
    templates: () => invoke(IPC.AGENTS_TEMPLATES),
    create: (input) => invoke(IPC.AGENTS_CREATE, input),
    sessions: (agentId, pinnedSessionId) => invoke(IPC.AGENTS_SESSIONS, agentId, pinnedSessionId ?? null),
    recentChats: () => invoke(IPC.AGENTS_RECENT_CHATS),
    renameSession: (agentId, sessionId, title) => invoke(IPC.AGENTS_SESSION_RENAME, agentId, sessionId, title),
    deleteSession: (agentId, sessionId) => invoke(IPC.AGENTS_SESSION_DELETE, agentId, sessionId),
  },
  control: {
    getPause: () => invoke(IPC.CONTROL_PAUSE_GET),
    setPause: (paused, reason) => invoke(IPC.CONTROL_PAUSE_SET, paused, reason),
    getChannels: () => invoke(IPC.CONTROL_CHANNELS_GET),
    setChannels: (channels) => invoke(IPC.CONTROL_CHANNELS_SET, channels),
    getCredits: () => invoke(IPC.CREDITS_SUMMARY),
    listSkills: () => invoke(IPC.SKILLS_LIST),
    previewSkillImport: (input) => invoke(IPC.SKILLS_IMPORT_PREVIEW, input),
    commitSkillImport: (input) => invoke(IPC.SKILLS_IMPORT_COMMIT, input),
    listAutomatic: () => invoke(IPC.AUTOMATIC_LIST),
    createTrustPolicy: (input, companyId) => invoke(IPC.TRUST_POLICIES_CREATE, input, companyId),
    toggleTrustPolicy: (id, enabled, companyId) => invoke(IPC.TRUST_POLICIES_TOGGLE, id, enabled, companyId),
    deleteTrustPolicy: (id, companyId) => invoke(IPC.TRUST_POLICIES_DELETE, id, companyId),
    listConnections: () => invoke(IPC.CONNECTIONS_LIST),
    saveConnection: (input) => invoke(IPC.CONNECTIONS_SAVE, input),
    deleteConnection: (id) => invoke(IPC.CONNECTIONS_DELETE, id),
    getInboundEmails: () => invoke(IPC.CONNECTIONS_INBOUND_EMAILS),
    pingRemoteMcp: (url) => invoke(IPC.CONNECTIONS_PING_MCP, url),
    onRealtimeEvent: (callback) => subscribe(IPC_EVENTS.REALTIME_EVENT, callback),
  },
  knowledge: {
    listAll: (status) => invoke(IPC.KNOWLEDGE_LIST_ALL, status),
    answer: (questionId, answer, companyId) => invoke(IPC.KNOWLEDGE_ANSWER, questionId, answer, companyId),
    reject: (questionId, companyId) => invoke(IPC.KNOWLEDGE_REJECT, questionId, companyId),
    listLearned: () => invoke(IPC.LEARNING_LIST),
    decideLearned: (ruleId, approved) => invoke(IPC.LEARNING_DECIDE, ruleId, approved),
    toggleLearned: (ruleId, enabled, companyId) => invoke(IPC.LEARNING_TOGGLE, ruleId, enabled, companyId),
    listConflicts: () => invoke(IPC.CONFLICTS_LIST),
    resolveConflict: (conflictId, resolution) => invoke(IPC.CONFLICTS_RESOLVE, conflictId, resolution),
    listAuditFindings: () => invoke(IPC.AUDIT_FINDINGS_LIST),
  },
  chat: {
    streamStart: (request) => invoke(IPC.CHAT_STREAM_START, request),
    stop: (agentId, sessionId) => invoke(IPC.CHAT_STOP, agentId, sessionId),
    send: (request) => invoke(IPC.CHAT_SEND, request),
    feedback: (payload) => invoke(IPC.CHAT_FEEDBACK, payload),
    onEvent: (callback) => subscribe(IPC_EVENTS.CHAT_STREAM_EVENT, callback),
    onEnd: (callback) => subscribe(IPC_EVENTS.CHAT_STREAM_END, callback),
  },
  team: {
    streamStart: (request) => invoke(IPC.TEAM_STREAM_START, request),
    onEvent: (callback) => subscribe(IPC_EVENTS.TEAM_STREAM_EVENT, callback),
    onEnd: (callback) => subscribe(IPC_EVENTS.TEAM_STREAM_END, callback),
  },
  approvals: {
    list: (status) => invoke(IPC.APPROVALS_LIST, status),
    listAll: (status) => invoke(IPC.APPROVALS_LIST_ALL, status),
    decide: (request) => invoke(IPC.APPROVALS_DECIDE, request),
    onChanged: (callback) => subscribe(IPC_EVENTS.APPROVALS_CHANGED, callback),
  },
  branding: {
    get: () => invoke(IPC.BRANDING_GET),
  },
  schedules: {
    list: () => invoke(IPC.SCHEDULES_LIST),
    create: (input) => invoke(IPC.SCHEDULES_CREATE, input),
    setEnabled: (source, id, enabled) => invoke(IPC.SCHEDULES_SET, source, id, enabled),
    run: (source, id) => invoke(IPC.SCHEDULES_RUN, source, id),
    update: (source, id, changes) => invoke(IPC.SCHEDULES_UPDATE, source, id, changes),
    remove: (source, id) => invoke(IPC.SCHEDULES_DELETE, source, id),
  },
  reports: {
    list: () => invoke(IPC.REPORTS_LIST),
    page: (id) => invoke(IPC.REPORTS_PAGE, id),
  },
  search: {
    lookup: (query) => invoke(IPC.SEARCH_LOOKUP, query),
    chats: (query) => invoke(IPC.SEARCH_CHATS, query),
  },
  voice: {
    transcribe: (audio) => invoke(IPC.VOICE_TRANSCRIBE, audio),
  },
  quick: {
    dismiss: (working) => invoke(IPC.QUICK_DISMISS, working),
    continueInMain: (payload) => invoke(IPC.QUICK_CONTINUE, payload),
    setPinned: (pinned) => invoke(IPC.QUICK_SET_PINNED, pinned),
    onDismiss: (callback) => subscribe(IPC_EVENTS.QUICK_DISMISS, callback),
  },
  os: {
    listScreens: () => invoke(IPC.OS_LIST_SCREENS),
    listWindows: () => invoke(IPC.OS_LIST_WINDOWS),
    captureScreen: (displayId) => invoke(IPC.OS_CAPTURE_SCREEN, displayId),
    captureWindow: (sourceId) => invoke(IPC.OS_CAPTURE_WINDOW, sourceId),
    captureRegion: (region) => invoke(IPC.OS_CAPTURE_REGION, region),
    peekClipboard: () => invoke(IPC.OS_CLIPBOARD_PEEK),
    openExternal: (url) => invoke(IPC.OS_OPEN_EXTERNAL, url),
    notify: (payload) => invoke(IPC.OS_NOTIFY, payload),
    savePage: (name, html) => invoke(IPC.OS_SAVE_PAGE, name, html),
    savePdf: (name, html) => invoke(IPC.OS_SAVE_PDF, name, html),
    saveCsv: (name, headers, rows) => invoke(IPC.OS_SAVE_CSV, name, headers, rows),
    saveExport: (name, extension, dataUrl) => invoke(IPC.OS_SAVE_EXPORT, name, extension, dataUrl),
    onNotificationClicked: (callback) => subscribe(IPC_EVENTS.NOTIFICATION_CLICKED, callback),
  },
  localWorkspace: {
    pickFolder: () => invoke(IPC.LOCAL_WORKSPACE_PICK),
    listFiles: () => invoke(IPC.LOCAL_WORKSPACE_LIST),
    readFile: (relativePath) => invoke(IPC.LOCAL_WORKSPACE_READ, relativePath),
    onFileAdded: (callback) => subscribe(IPC_EVENTS.LOCAL_WORKSPACE_FILE_ADDED, callback),
  },
  localMcp: {
    ping: (server) => invoke(IPC.LOCAL_MCP_PING, server),
    listTools: (server) => invoke(IPC.LOCAL_MCP_LIST_TOOLS, server),
    callTool: (server, toolName, args) => invoke(IPC.LOCAL_MCP_CALL_TOOL, server, toolName, args),
  },
  browser: {
    openProfile: (profileId, url) => invoke(IPC.BROWSER_OPEN_PROFILE, profileId, url),
    listProfiles: () => invoke(IPC.BROWSER_LIST_PROFILES),
    closeProfile: (profileId) => invoke(IPC.BROWSER_CLOSE_PROFILE, profileId),
    submitOtp: (requestId, code) => invoke(IPC.BROWSER_SUBMIT_OTP, requestId, code),
    onOtpRequested: (callback) => subscribe(IPC_EVENTS.BROWSER_OTP_REQUESTED, callback),
    getEmbedPartition: (profileId) => invoke(IPC.BROWSER_GET_EMBED_PARTITION, profileId),
    captureGuest: (guestWebContentsId, rect) => invoke(IPC.BROWSER_CAPTURE_GUEST, guestWebContentsId, rect),
    registerEmbedGuest: (profileId, guestWebContentsId) => invoke(IPC.BROWSER_REGISTER_EMBED_GUEST, profileId, guestWebContentsId),
    setTakeover: (profileId, paused) => invoke(IPC.BROWSER_SET_TAKEOVER, profileId, paused),
    onAgentActivity: (callback) => subscribe(IPC_EVENTS.BROWSER_AGENT_ACTIVITY, callback),
    embedAttach: (profileId, initialUrl) => invoke(IPC.BROWSER_EMBED_ATTACH, profileId, initialUrl),
    embedSetBounds: (bounds) => invoke(IPC.BROWSER_EMBED_BOUNDS, bounds),
    embedSetOverlayHidden: (hidden) => invoke(IPC.BROWSER_EMBED_OVERLAY, hidden),
    embedNavigate: (url) => invoke(IPC.BROWSER_EMBED_NAVIGATE, url),
    embedBack: () => invoke(IPC.BROWSER_EMBED_BACK),
    embedForward: () => invoke(IPC.BROWSER_EMBED_FORWARD),
    embedReload: () => invoke(IPC.BROWSER_EMBED_RELOAD),
    embedStop: () => invoke(IPC.BROWSER_EMBED_STOP),
    embedCapture: (rect) => invoke(IPC.BROWSER_EMBED_CAPTURE, rect),
    embedSnapshot: (opts) => invoke(IPC.BROWSER_EMBED_SNAPSHOT, opts),
    embedDetach: () => invoke(IPC.BROWSER_EMBED_DETACH),
    onEmbedState: (callback) => subscribe(IPC_EVENTS.BROWSER_EMBED_STATE, callback),
    setProfileProxy: (profileId, proxyRules) => invoke(IPC.BROWSER_PROFILE_SET_PROXY, profileId, proxyRules),
    clearProfileData: (profileId) => invoke(IPC.BROWSER_PROFILE_CLEAR_DATA, profileId),
    setKillSwitch: (enabled) => invoke(IPC.BROWSER_SET_KILL_SWITCH, enabled),
  },
  activity: {
    list: () => invoke(IPC.ACTIVITY_LIST),
    onChanged: (callback) => subscribe(IPC_EVENTS.ACTIVITY_CHANGED, callback),
  },
  window: {
    minimize: () => invoke(IPC.WINDOW_MINIMIZE),
    toggleMaximize: () => invoke(IPC.WINDOW_TOGGLE_MAXIMIZE),
    close: () => invoke(IPC.WINDOW_CLOSE),
    isMaximized: () => invoke(IPC.WINDOW_IS_MAXIMIZED),
    openNew: (opts) => invoke(IPC.WINDOW_OPEN_NEW, opts),
  },
  updates: {
    check: () => invoke(IPC.UPDATE_CHECK),
    quitAndInstall: () => invoke(IPC.UPDATE_QUIT_AND_INSTALL),
    onStatus: (callback) => subscribe(IPC_EVENTS.UPDATE_STATUS, callback),
  },
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
