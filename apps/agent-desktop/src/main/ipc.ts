import { app, BrowserWindow, clipboard, desktopCapturer, dialog, ipcMain, screen, shell, webContents } from 'electron';
import type { WebContents } from 'electron';
import { randomUUID } from 'crypto';
import { existsSync } from 'fs';
import { writeFile } from 'fs/promises';
import { api, ApiError, client, toApiError } from './api';
import { companiesCache, crashState, scopeOf, session, settings } from './store';
import { bus } from './bus';
import { listActivity } from './activity';
import { getAppVersion } from './version';
import { describeDevice, getPlatform } from './device';
import { checkForUpdates, quitAndInstall } from './updater';
import {
  applyWindowMaterialToAll,
  createPeerWindow,
  getMainWindow,
  isAllowedExternalUrl,
  isAppWindowWebContents,
  isQuickShortcutActive,
  registerQuickShortcut,
  sendToRenderer,
} from './window';
import { notify } from './notifier';
import { continueInMainWindow, dismissQuickWindow, setQuickWindowPinned } from './quickWindow';
import { kickApprovalWatcher, startApprovalWatcher, stopApprovalWatcher } from './watcher';
import { followCompanies, restartRealtimeClient, startRealtimeClient, stopRealtimeClient } from './realtime';
import { listWorkspaceFiles, readWorkspaceFileForAgent, resolveAuthorizedWorkspaceFile } from './localWorkspace';
import { stopWorkspaceWatcher, syncWorkspaceWatcher } from './localWorkspaceWatcher';
import { callLocalMcpTool, disposeLocalMcpPool, listLocalMcpTools, pingLocalMcpServer } from './localMcp';
import { approveSettingsPatch, savedLocalMcpServer, shownSettings } from './settingsGuard';
import {
  clearBrowserProfileData,
  closeAllBrowserProfiles,
  closeBrowserProfile,
  getEmbedPartition,
  listBrowserProfiles,
  openBrowserUrl,
  registerEmbeddedGuest,
  runBrowserMacro,
  setBrowserKillSwitch,
  setBrowserProfileProxy,
  setBrowserTakeover,
  submitBrowserOtp,
} from './browserEngine';
import {
  activateEmbeddedTab,
  addEmbeddedBookmark,
  attachEmbeddedBrowser,
  autofillVaultInEmbeddedBrowser,
  captureEmbeddedBrowser,
  clearEmbeddedRecording,
  closeEmbeddedTab,
  controlEmbeddedBrowser,
  deleteEmbeddedMacro,
  detachEmbeddedBrowser,
  navigateEmbeddedBrowser,
  newEmbeddedTab,
  removeEmbeddedBookmark,
  revealEmbeddedDownload,
  saveEmbeddedMacro,
  setEmbeddedBrowserBounds,
  setEmbeddedOverlayHidden,
  snapshotEmbeddedBrowser,
  startEmbeddedRecording,
  stopEmbeddedRecording,
} from './browserEmbed';
import { registerDesktopBridge, unregisterDesktopBridge } from './desktopBridge';
import { clearOfflineCache } from './offlineCache';
import { refreshTrayLabel } from './tray';
import { showLogFile } from './log';
import { deleteVaultItem, listVaultItems, resolveVaultSecretForUrl, saveVaultItem } from './vault';
import type { NotifyPayload } from '../shared/bridge';
import { IPC, IPC_EVENTS } from '../shared/contract';
import type {
  AppSettings,
  ApprovalDecisionRequest,
  BrowserBatchStep,
  ChannelReplyMap,
  ChatFeedback,
  ChatStreamEvent,
  ChatStreamRequest,
  ConnectionProvider,
  CreateAgentInput,
  CreateScheduleInput,
  CreateTrustPolicyInput,
  LoginPayload,
  LocalMcpServerConfig,
  OpenNewWindowOptions,
  ScheduleChanges,
  ScheduleSource,
  ScreenRegion,
  SystemDiagnosticCheck,
  SystemDiagnosticReport,
  TeamScheduleCreateInput,
  TeamStreamEvent,
  TeamStreamRequest,
  VaultItemInput,
} from '../shared/contract';

type Failure = { success: false; error: string; code?: string };

/** Wraps a handler so thrown errors resolve as `{ success: false }` carrying the server's message. */
function handle<A extends unknown[]>(channel: string, fn: (...args: A) => unknown): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<unknown> => {
    try {
      return await fn(...(args as A));
    } catch (err) {
      // A bug of ours is logged whole; a refusal of this app (no folder, a closed browser window) in one line.
      // The server refusing and the network failing are not logged here: they reach the user as a message.
      if (err instanceof TypeError || err instanceof ReferenceError || err instanceof RangeError) console.error('[Ipc]', channel, err);
      else if (err instanceof Error && !(err instanceof ApiError) && !('response' in err) && !('code' in err)) console.warn('[Ipc]', channel, err.message);
      const apiError = toApiError(err);
      return { success: false, error: apiError.message, code: apiError.code } satisfies Failure;
    }
  });
}

/** Signed out: nothing of the session keeps running, and no agent keeps a hand on this computer. */
function endAgentAccess(): void {
  abortAllStreams();
  stopApprovalWatcher();
  stopRealtimeClient();
  closeAllBrowserProfiles();
  disposeLocalMcpPool();
}

// ── Live chat & team streams ─────────────────────────────────────────────────
const activeStreams = new Map<string, AbortController>();
const activeTeamStreams = new Map<string, AbortController>();

export function abortTeamStreams(): void {
  for (const controller of activeTeamStreams.values()) controller.abort();
  activeTeamStreams.clear();
}

export function abortAllStreams(): void {
  for (const controller of activeStreams.values()) controller.abort();
  activeStreams.clear();
  abortTeamStreams();
}

/** Registers the stream and returns at once; frames flow back to the window that asked, over CHAT_STREAM_EVENT. */
function startStream(request: ChatStreamRequest, sender: WebContents): { success: boolean; requestId: string } {
  const send = (channel: string, payload: unknown) => {
    if (!sender.isDestroyed()) sender.send(channel, payload);
  };
  const requestId = randomUUID();
  const controller = new AbortController();
  activeStreams.set(requestId, controller);
  const asker = session.user;
  /** Its page went with its company, so the reply is announced here. */
  const announceIfLeft = (failed: boolean) => {
    if (!asker || !session.user || session.user.companyId === asker.companyId) return;
    const company = asker.companyName || 'شركتك الأخرى';
    notify({
      title: failed ? `لم يكتمل رد وكيل ${company}` : `وصل رد من وكيل ${company}`,
      body: request.message.slice(0, 120),
      clickPayload: { open: 'company', companyId: asker.companyId },
    });
  };

  void (async () => {
    try {
      await api.streamChat(
        request,
        (event: ChatStreamEvent) => {
          send(IPC_EVENTS.CHAT_STREAM_EVENT, { requestId, event });
          // The watcher polls every minute; an approval raised in this open chat should
          // reach the tray/badge/toast now, not at the next tick.
          if (event.type === 'approval_required') {
            kickApprovalWatcher();
            setTimeout(kickApprovalWatcher, 1_500);
          }
        },
        controller.signal,
      );
      send(IPC_EVENTS.CHAT_STREAM_END, { requestId });
      if (!controller.signal.aborted) announceIfLeft(false);
    } catch (err) {
      const apiError = toApiError(err);
      send(IPC_EVENTS.CHAT_STREAM_END, {
        requestId,
        error: apiError.message,
        code: apiError.code,
        fallback: apiError.fallback,
        uncertain: apiError.uncertain,
      });
      announceIfLeft(true);
    } finally {
      activeStreams.delete(requestId);
    }
  })();

  return { success: true, requestId };
}

/** Safe filename stem for user exports. */
const safeStem = (name: string, fallback: string) =>
  String(name).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 100) || fallback;

/** RFC-4180 CSV cell escaping with UTF-8 BOM for Arabic Excel compatibility. */
function formatCsv(headers: string[], rows: string[][]): string {
  const esc = (cell: unknown) => {
    const raw = String(cell ?? '').replace(/\r?\n/g, ' ');
    return /[",\n\r]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
  };
  return `\uFEFF${[headers, ...rows].map((row) => row.map(esc).join(',')).join('\r\n')}`;
}

/** Renders sanitized HTML offscreen and prints it to a PDF file chosen by the user. */
async function saveHtmlAsPdf(name: string, html: string): Promise<{ success: true; saved: boolean }> {
  const options = {
    defaultPath: `${safeStem(name, 'report')}.pdf`,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  };
  const windowRef = getMainWindow();
  const { filePath } = await (windowRef ? dialog.showSaveDialog(windowRef, options) : dialog.showSaveDialog(options));
  if (!filePath) return { success: true, saved: false };

  const printer = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false },
  });
  try {
    await printer.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(String(html))}`);
    const pdfBuffer = await printer.webContents.printToPDF({ printBackground: true, pageSize: 'A4' });
    await writeFile(filePath, pdfBuffer).catch(() => Promise.reject(new Error('تعذر حفظ الملف في هذا المكان')));
    return { success: true, saved: true };
  } finally {
    if (!printer.isDestroyed()) printer.destroy();
  }
}
/** Lists available displays so multi-monitor users can choose which screen to capture. */
function listScreens() {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, index) => ({
    id: String(d.id),
    label: d.id === primaryId ? 'الشاشة الأساسية' : `شاشة ${index + 1}`,
    width: d.size.width,
    height: d.size.height,
    primary: d.id === primaryId,
  }));
}

/** Captures the requested display (or the screen the asking window is on), without that window. */
async function captureScreen(
  windowRef: BrowserWindow | null,
  displayId?: string,
): Promise<{ success: true; dataUrl: string; displayId: string } | Failure> {
  const displays = screen.getAllDisplays();
  const display =
    (displayId ? displays.find((d) => String(d.id) === String(displayId)) : undefined) ||
    (windowRef ? screen.getDisplayMatching(windowRef.getBounds()) : screen.getPrimaryDisplay());
  const { width, height } = display.size;
  const scale = Math.min(display.scaleFactor, 2560 / width);
  windowRef?.setOpacity(0);
  try {
    // Lets the desktop redraw what was behind the window.
    await new Promise((resolve) => setTimeout(resolve, 200));
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: Math.round(width * scale), height: Math.round(height * scale) },
    });
    const source = sources.find((item) => item.display_id === String(display.id)) || sources[0];
    if (!source) return { success: false, error: 'تعذر التقاط الشاشة' };
    return {
      success: true,
      displayId: String(display.id),
      dataUrl: `data:image/jpeg;base64,${source.thumbnail.toJPEG(85).toString('base64')}`,
    };
  } finally {
    windowRef?.setOpacity(1);
  }
}

let activityBusRegistered = false;

export function registerIpcHandlers(): void {
  handle(IPC.ACTIVITY_LIST, () => {
    if (!session.isAuthenticated) return { success: true, entries: [] };
    const scopes = new Map<string, string>();
    const ids = [session.user?.companyId, ...companiesCache.get().map((c) => c.id)];
    for (const companyId of ids) {
      if (!companyId) continue;
      const scope = scopeOf(companyId);
      if (scope) scopes.set(scope, companyId);
    }
    return { success: true, entries: listActivity(scopes) };
  });

  if (!activityBusRegistered) {
    activityBusRegistered = true;
    let pending: NodeJS.Timeout | null = null;
    bus.on('activity:changed', () => {
      pending ??= setTimeout(() => {
        pending = null;
        sendToRenderer(IPC_EVENTS.ACTIVITY_CHANGED);
      }, 300);
    });
    bus.on('crash-detected', (info) => {
      sendToRenderer(IPC_EVENTS.CRASH_DETECTED, info);
    });
    bus.on('browser:otp-requested', (payload) => {
      sendToRenderer(IPC_EVENTS.BROWSER_OTP_REQUESTED, payload);
    });
    bus.on('browser:agent-activity', (payload) => {
      sendToRenderer(IPC_EVENTS.BROWSER_AGENT_ACTIVITY, payload);
    });
    bus.on('local-workspace:file-added', (payload) => {
      sendToRenderer(IPC_EVENTS.LOCAL_WORKSPACE_FILE_ADDED, payload);
    });
  }

  ipcMain.handle(IPC.APP_GET_VERSION, () => getAppVersion());
  ipcMain.handle(IPC.APP_GET_PLATFORM, () => getPlatform());
  ipcMain.handle(IPC.APP_SHORTCUT_ACTIVE, () => isQuickShortcutActive());
  handle(IPC.APP_SHOW_LOG, () => (showLogFile() ? { success: true } : { success: false, error: 'لا يوجد سجل على هذا الجهاز' }));
  handle(IPC.APP_CRASH_STATE, () => ({ success: true, crash: crashState.get() }));
  handle(IPC.APP_DISMISS_CRASH, () => {
    crashState.dismiss();
    return { success: true };
  });

  handle(IPC.SETTINGS_GET, () => shownSettings());
  handle(IPC.SETTINGS_SET, async (patch: Partial<AppSettings>) => {
    const approved = await approveSettingsPatch(patch ?? {});
    if (patch?.globalShortcut && !registerQuickShortcut(patch.globalShortcut)) {
      throw new Error('الاختصار غير صالح أو محجوز لبرنامج آخر');
    }
    settings.set(approved);
    if (patch && 'launchAtLogin' in patch) {
      app.setLoginItemSettings({ openAtLogin: Boolean(patch.launchAtLogin) });
    }
    if (patch && 'remoteControlEnabled' in patch) {
      void registerDesktopBridge('explicit_toggle');
    } else if (patch && 'localMcpServers' in patch) {
      void registerDesktopBridge('heartbeat');
    }
    if (patch && 'windowGlass' in patch) {
      applyWindowMaterialToAll(Boolean(patch.windowGlass));
    }
    if (patch && ('localWorkspacePath' in patch || 'folderWatchEnabled' in patch)) {
      const next = settings.get();
      void syncWorkspaceWatcher(next.localWorkspacePath, next.folderWatchEnabled !== false);
    }
    return shownSettings();
  });

  handle(IPC.AUTH_LOGIN, async (payload: LoginPayload) => {
    const result = await api.login(payload);
    if (result.success) {
      startApprovalWatcher();
      startRealtimeClient();
      const s = settings.get();
      void syncWorkspaceWatcher(s.localWorkspacePath, s.folderWatchEnabled !== false);
    }
    return result;
  });
  handle(IPC.AUTH_LOGOUT, () => {
    endAgentAccess();
    stopWorkspaceWatcher();
    unregisterDesktopBridge();
    clearOfflineCache();
    dismissQuickWindow(false);
    session.clear();
  });
  handle(IPC.AUTH_GET_STATE, () => api.getAuthState());

  handle(IPC.COMPANIES_LIST, async () => {
    const companies = await api.listCompanies();
    followCompanies();
    return { success: true, companies };
  });
  handle(IPC.COMPANIES_SWITCH, async (companyId: string) => {
    const user = await api.switchCompany(String(companyId));
    // Abort any active Team Room streams so events from the previous company never leak across tenants.
    abortTeamStreams();
    // Detach any open embedded view from the previous company so its surface never leaks across tenants.
    detachEmbeddedBrowser();
    // Agents at work carry on: their replies are kept in that company's conversations.
    dismissQuickWindow(false);
    stopApprovalWatcher();
    startApprovalWatcher();
    restartRealtimeClient();
    kickApprovalWatcher();
    return { success: true, user };
  });

  handle(IPC.AGENTS_LIST, () => api.listAgents());
  handle(IPC.AGENTS_INSTRUCTIONS, async (agentId: string) => ({
    success: true,
    files: await api.getInstructions(String(agentId)),
  }));
  handle(IPC.AGENTS_PROFILE, async (agentId: string) => ({
    success: true,
    profile: await api.getAgentProfileMeta(String(agentId)),
  }));
  handle(IPC.AGENTS_RUNTIME_CONFIG, async (agentId: string) => ({
    success: true,
    ...(await api.getAgentRuntimeConfig(String(agentId))),
  }));
  handle(IPC.AGENTS_MODELS, async () => ({
    success: true,
    models: await api.listModels(),
  }));
  handle(IPC.AGENTS_TOOLS_CATALOG, async () => ({
    success: true,
    tools: await api.listToolsCatalog(),
  }));
  handle(IPC.AGENTS_SAVE_FILES, async (agentId: string, payload: Record<string, unknown>) => {
    await api.saveAgentFiles(String(agentId), payload as Parameters<typeof api.saveAgentFiles>[1]);
    return { success: true };
  });
  handle(IPC.AGENTS_GUARDRAILS_LIST, async (agentId: string) => ({
    success: true,
    rules: await api.listAgentGuardrails(String(agentId)),
  }));
  handle(IPC.AGENTS_GUARDRAILS_TOGGLE, async (agentId: string, ruleId: string, enabled: boolean) => {
    await api.toggleAgentGuardrail(String(agentId), String(ruleId), Boolean(enabled));
    return { success: true };
  });
  handle(IPC.AGENTS_GUARDRAILS_DELETE, async (agentId: string, ruleId: string) => {
    await api.deleteAgentGuardrail(String(agentId), String(ruleId));
    return { success: true };
  });
  handle(IPC.AGENTS_COPY_PREVIEW, async (agentId: string, targetCompanyId: string) => ({
    success: true,
    preview: await api.previewCopyAgent(String(agentId), String(targetCompanyId)),
  }));
  handle(IPC.AGENTS_COPY, async (agentId: string, targetCompanyId: string, name?: string) => ({
    success: true,
    ...(await api.copyAgentToCompany(String(agentId), String(targetCompanyId), name)),
  }));
  handle(IPC.AGENTS_TEMPLATES, async () => ({ success: true, templates: await api.listAgentTemplates() }));
  handle(IPC.AGENTS_CATALOG, async () => ({ success: true, ...(await api.getAgentCatalog()) }));
  handle(IPC.AGENTS_CREATE, async (input: CreateAgentInput) => {
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 80) return { success: false, error: 'اسم الوكيل مطلوب' };
    return { success: true, agent: await api.createAgent({ ...input, name }) };
  });
  handle(IPC.AGENTS_SESSIONS, async (agentId: string, pinnedSessionId?: string | null) => ({
    success: true,
    sessions: await api.listSessions(String(agentId), pinnedSessionId),
  }));
  handle(IPC.AGENTS_RECENT_CHATS, async () => ({ success: true, chats: await api.listRecentChats() }));
  handle(IPC.AGENTS_SESSION_RENAME, async (agentId: string, sessionId: string, title: string) => {
    await api.renameSession(String(agentId), String(sessionId), String(title ?? ''));
    return { success: true };
  });
  handle(IPC.AGENTS_SESSION_DELETE, async (agentId: string, sessionId: string) => {
    await api.deleteSession(String(agentId), String(sessionId));
    return { success: true };
  });

  handle(IPC.CONTROL_PAUSE_GET, async () => ({ success: true, ...(await api.getPause()) }));
  handle(IPC.CONTROL_PAUSE_SET, async (paused: boolean, reason?: string) => ({
    success: true,
    ...(await api.setPause(Boolean(paused), reason)),
  }));
  handle(IPC.CONTROL_CHANNELS_GET, async () => ({ success: true, channels: await api.getChannels() }));
  handle(IPC.CONTROL_CHANNELS_SET, async (channels: ChannelReplyMap) => ({
    success: true,
    channels: await api.setChannels(channels ?? {}),
  }));
  handle(IPC.CREDITS_SUMMARY, async () => ({ success: true, credits: await api.getCreditsSummary() }));
  handle(IPC.SKILLS_LIST, async () => ({ success: true, skills: await api.listSkills() }));
  handle(IPC.SKILLS_IMPORT_PREVIEW, async (input: { markdown?: string; url?: string }) => ({
    success: true,
    report: await api.previewSkillImport(input ?? {}),
  }));
  handle(IPC.SKILLS_IMPORT_COMMIT, async (input: { markdown?: string; url?: string; name?: string }) => ({
    success: true,
    report: await api.commitSkillImport(input ?? {}),
  }));
  handle(IPC.AUTOMATIC_LIST, async () => ({ success: true, ...(await api.listAutomatic()) }));
  handle(
    IPC.TRUST_POLICIES_CREATE,
    async (input: CreateTrustPolicyInput, companyId?: string) => ({
      success: true,
      policy: await api.createTrustPolicy(input, companyId),
    }),
  );
  handle(IPC.TRUST_POLICIES_TOGGLE, async (id: string, enabled: boolean, companyId?: string) => {
    await api.toggleTrustPolicy(String(id), Boolean(enabled), companyId);
    return { success: true };
  });
  handle(IPC.TRUST_POLICIES_DELETE, async (id: string, companyId?: string) => {
    await api.deleteTrustPolicy(String(id), companyId);
    return { success: true };
  });
  handle(IPC.CONNECTIONS_LIST, async () => ({ success: true, connections: await api.listConnections() }));
  handle(IPC.CONNECTIONS_SAVE, async (input: { id?: string; provider: ConnectionProvider; label: string; config: Record<string, unknown>; enabled?: boolean }) => ({
    success: true,
    connection: await api.saveConnection(input),
  }));
  handle(IPC.CONNECTIONS_DELETE, async (id: string) => {
    await api.deleteConnection(String(id));
    return { success: true };
  });
  handle(IPC.CONNECTIONS_INBOUND_EMAILS, async () => ({ success: true, ...(await api.getInboundEmails()) }));
  handle(IPC.CONNECTIONS_PING_MCP, async (url: string) => ({ success: true, ...(await api.pingRemoteMcp(String(url))) }));

  handle(IPC.KNOWLEDGE_LIST_ALL, async (status?: string) => ({
    success: true,
    ...(await api.listAllKnowledgeQuestions(status || 'pending')),
  }));
  handle(IPC.KNOWLEDGE_ANSWER, async (questionId: string, answer: string, companyId?: string) => {
    await api.answerKnowledgeQuestion(String(questionId), String(answer), companyId);
    return { success: true };
  });
  handle(IPC.KNOWLEDGE_REJECT, async (questionId: string, companyId?: string) => {
    await api.rejectKnowledgeQuestion(String(questionId), companyId);
    return { success: true };
  });
  handle(IPC.LEARNING_LIST, async () => ({ success: true, rules: await api.listLearnedRules() }));
  handle(IPC.LEARNING_DECIDE, async (ruleId: string, approved: boolean) => {
    await api.decideLearnedRule(String(ruleId), Boolean(approved));
    return { success: true };
  });
  handle(IPC.LEARNING_TOGGLE, async (ruleId: string, enabled: boolean, companyId?: string) => {
    await api.toggleLearnedRule(String(ruleId), Boolean(enabled), companyId);
    return { success: true };
  });
  handle(IPC.CONFLICTS_LIST, async () => ({ success: true, conflicts: await api.listConflicts() }));
  handle(IPC.CONFLICTS_RESOLVE, async (conflictId: string, resolution?: string) => {
    await api.resolveConflict(String(conflictId), resolution);
    return { success: true };
  });
  handle(IPC.AUDIT_FINDINGS_LIST, async () => ({ success: true, findings: await api.listAuditFindings() }));

function normalizeTeamEventCursor(lastEventId?: string | number | null): string | number | undefined {
  if (typeof lastEventId === 'string') {
    const trimmed = lastEventId.trim();
    return trimmed && trimmed !== '0' ? trimmed : undefined;
  }
  if (typeof lastEventId === 'number' && Number.isFinite(lastEventId) && lastEventId > 0) {
    return Math.floor(lastEventId);
  }
  return undefined;
}

function startTeamStream(request: TeamStreamRequest, sender: WebContents): { success: boolean; requestId: string } {
  const send = (channel: string, payload: unknown) => {
    if (!sender.isDestroyed()) sender.send(channel, payload);
  };
  const requestId = randomUUID();
  const controller = new AbortController();
  activeTeamStreams.set(requestId, controller);
  void (async () => {
    try {
      await api.streamTeamOrchestrate(
        request,
        (event: TeamStreamEvent) => {
          send(IPC_EVENTS.TEAM_STREAM_EVENT, { requestId, event });
          if (event.type === 'approval_bundle_created') kickApprovalWatcher();
        },
        controller.signal,
      );
      send(IPC_EVENTS.TEAM_STREAM_END, { requestId, aborted: controller.signal.aborted });
    } catch (err) {
      if (controller.signal.aborted) {
        send(IPC_EVENTS.TEAM_STREAM_END, { requestId, aborted: true });
      } else {
        send(IPC_EVENTS.TEAM_STREAM_END, { requestId, error: toApiError(err).message, aborted: false });
      }
    } finally {
      activeTeamStreams.delete(requestId);
    }
  })();
  return { success: true, requestId };
}

  function startTeamReconnectStream(
    runId: string,
    sender: WebContents,
    lastEventId?: string | number,
  ): { success: boolean; requestId: string } {
    const requestId = randomUUID();
    const controller = new AbortController();
    activeTeamStreams.set(requestId, controller);
    const send = (channel: string, payload: unknown) => {
      if (!sender.isDestroyed()) sender.send(channel, payload);
    };
    const normalizedCursor = normalizeTeamEventCursor(lastEventId);
    void (async () => {
      try {
        await api.streamTeamRunReconnect(
          String(runId),
          (event: TeamStreamEvent) => {
            send(IPC_EVENTS.TEAM_STREAM_EVENT, { requestId, event });
            if (event.type === 'approval_bundle_created') kickApprovalWatcher();
          },
          controller.signal,
          normalizedCursor,
        );
        send(IPC_EVENTS.TEAM_STREAM_END, { requestId, aborted: controller.signal.aborted });
      } catch (err) {
        if (controller.signal.aborted) {
          send(IPC_EVENTS.TEAM_STREAM_END, { requestId, aborted: true });
        } else {
          send(IPC_EVENTS.TEAM_STREAM_END, { requestId, error: toApiError(err).message, aborted: false });
        }
      } finally {
        activeTeamStreams.delete(requestId);
      }
    })();
    return { success: true, requestId };
  }

  ipcMain.handle(IPC.CHAT_STREAM_START, (event, request: ChatStreamRequest) => startStream(request, event.sender));
  ipcMain.handle(IPC.TEAM_STREAM_START, (event, request: TeamStreamRequest) => startTeamStream(request, event.sender));
  ipcMain.handle(IPC.TEAM_STREAM_RECONNECT, (event, runId: string, lastEventId?: string | number) =>
    startTeamReconnectStream(runId, event.sender, lastEventId),
  );
  handle(IPC.TEAM_STREAM_STOP, async (requestId: string, runId?: string | null) => {
    const reqKey = String(requestId || '');
    const controller = activeTeamStreams.get(reqKey) || activeStreams.get(reqKey);
    if (controller) {
      controller.abort();
      activeTeamStreams.delete(reqKey);
      activeStreams.delete(reqKey);
    }
    if (runId) {
      const serverStopped = await api.stopTeamRun(String(runId));
      return { success: true, stopped: Boolean(controller || serverStopped) };
    }
    return { success: true, stopped: Boolean(controller) };
  });
  handle(IPC.TEAM_RUN_CANCEL, async (runId: string) => ({
    success: true,
    cancelled: await api.cancelPlannedTeamRun(String(runId)),
  }));
  handle(IPC.TEAM_ROOMS_LIST, async () => ({ success: true, rooms: await api.listTeamRooms() }));
  handle(IPC.TEAM_ROOMS_GET, async (roomId: string) => ({ success: true, room: await api.getTeamRoom(String(roomId)) }));
  handle(IPC.TEAM_ROOMS_RENAME, async (roomId: string, title: string) => ({
    success: true,
    room: await api.renameTeamRoom(String(roomId), String(title)),
  }));
  handle(IPC.TEAM_ROOMS_DELETE, async (roomId: string) => {
    await api.deleteTeamRoom(String(roomId));
    return { success: true };
  });
  handle(IPC.TEAM_DRAFT_SYNC, async (runId: string, draftId: string, status: 'approved' | 'rejected' | 'failed', note?: string) => {
    await api.syncTeamDraftDecision(String(runId), String(draftId), status, note);
    return { success: true };
  });
  handle(IPC.TEAM_SCHEDULES_LIST, async () => ({ success: true, schedules: await api.listTeamSchedules() }));
  handle(IPC.TEAM_SCHEDULES_CREATE, async (input: TeamScheduleCreateInput) => ({
    success: true,
    schedule: await api.createTeamSchedule(input),
  }));
  handle(IPC.TEAM_SCHEDULES_UPDATE, async (scheduleId: string, patch: Partial<TeamScheduleCreateInput>) => ({
    success: true,
    schedule: await api.updateTeamSchedule(String(scheduleId), patch || {}),
  }));
  handle(IPC.TEAM_SCHEDULES_DELETE, async (scheduleId: string) => {
    await api.deleteTeamSchedule(String(scheduleId));
    return { success: true };
  });
  handle(IPC.TEAM_SCHEDULES_RUN_NOW, async (scheduleId: string) => ({
    success: true,
    ...(await api.runTeamScheduleNow(String(scheduleId))),
  }));
  handle(IPC.CHAT_STOP, async (agentId: string, sessionId: string) => ({
    success: true,
    stopped: await api.stopChat(String(agentId), String(sessionId)),
  }));
  handle(IPC.CHAT_SEND, async (request: ChatStreamRequest) => {
    const result = await api.sendChat(request);
    return { ...result, success: result?.success !== false };
  });
  handle(IPC.CHAT_FEEDBACK, async (payload: ChatFeedback) => ({
    success: true,
    guardrailSaved: await api.sendFeedback(payload),
  }));

  handle(IPC.APPROVALS_LIST, async (status?: string) => ({
    success: true,
    approvals: await api.listApprovals(status || 'pending'),
  }));
  handle(IPC.APPROVALS_LIST_ALL, async (status?: string) => ({ success: true, ...(await api.listAllApprovals(status || 'pending')) }));
  handle(IPC.APPROVALS_DECIDE, async (request: ApprovalDecisionRequest) => {
    const decision = await api.decideApproval(request);
    kickApprovalWatcher();
    return decision;
  });

  handle(IPC.BRANDING_GET, async () => {
    const branding = await api.getBranding();
    refreshTrayLabel();
    return { success: true, branding };
  });

  handle(IPC.SCHEDULES_LIST, async () => ({ success: true, schedules: await api.listSchedules() }));
  handle(IPC.SCHEDULES_CREATE, async (input: CreateScheduleInput) => ({
    success: true,
    schedule: await api.createSchedule(input),
  }));
  handle(IPC.SCHEDULES_SET, async (source: ScheduleSource, id: string, enabled: boolean) => {
    await api.setScheduleEnabled(source, String(id), Boolean(enabled));
    return { success: true };
  });
  handle(IPC.SCHEDULES_RUN, async (source: ScheduleSource, id: string) => {
    await api.runSchedule(source, String(id));
    return { success: true };
  });
  handle(IPC.SCHEDULES_UPDATE, async (source: ScheduleSource, id: string, changes: ScheduleChanges) => {
    await api.updateSchedule(source, String(id), changes ?? {});
    return { success: true };
  });
  handle(IPC.SCHEDULES_DELETE, async (source: ScheduleSource, id: string) => {
    await api.deleteSchedule(source, String(id));
    return { success: true };
  });
  handle(IPC.REPORTS_LIST, async () => ({ success: true, reports: await api.listReports() }));
  handle(IPC.REPORTS_PAGE, async (id: string) => ({ success: true, html: await api.getReportPage(String(id)) }));

  handle(IPC.SEARCH_LOOKUP, async (query: string) => ({ success: true, items: await api.lookup(String(query ?? '').trim()) }));
  handle(IPC.SEARCH_CHATS, async (query: string) => ({ success: true, chats: await api.searchChats(String(query ?? '').trim()) }));
  handle(IPC.VOICE_TRANSCRIBE, async (audio: string, vocabularyPrompt?: string) => ({
    success: true,
    text: await api.transcribe(String(audio), typeof vocabularyPrompt === 'string' ? vocabularyPrompt : undefined),
  }));

  handle(IPC.MEMORY_LIST, async (opts?: { q?: string; scope?: string; limit?: number }) => ({
    success: true,
    ...(await api.listMemoryFacts(opts)),
  }));
  handle(
    IPC.MEMORY_CREATE,
    async (input: { content: string; scope?: 'AGENT_NOTE' | 'USER_PROFILE' | 'EPISODIC'; agentId?: string | null; importance?: number }) => ({
      success: true,
      fact: await api.createMemoryFact(input),
    }),
  );
  handle(IPC.MEMORY_UPDATE, async (id: string, input: { content: string; oldText?: string | null }) => ({
    success: true,
    fact: await api.updateMemoryFact(String(id), input),
  }));
  handle(IPC.MEMORY_DELETE, async (id: string) => {
    await api.deleteMemoryFact(String(id));
    return { success: true, id: String(id) };
  });

  handle(IPC.DIAGNOSTICS_RUN, async () => {
    const checks: SystemDiagnosticCheck[] = [];
    const curSettings = shownSettings();

    const health = await api.pingHealth();
    checks.push({
      id: 'server',
      label: 'اتصال الخادم (API)',
      status: health.ok ? (health.latencyMs > 2500 ? 'warn' : 'ok') : 'error',
      detail: health.ok
        ? `متصل${health.gitSha ? ` · build ${health.gitSha}` : ''}`
        : 'تعذر الوصول للخادم — تحقق من الإنترنت أو عنوان الخادم',
      latencyMs: health.latencyMs,
    });

    checks.push({
      id: 'auth',
      label: 'جلسة الدخول والتشفير المحلي',
      status: session.isAuthenticated ? 'ok' : 'warn',
      detail: session.isAuthenticated ? `مسجل الدخول (${session.user?.companyName || 'الشركة النشطة'})` : 'غير مسجل الدخول',
    });

    try {
      const memStart = Date.now();
      const mem = await api.listMemoryFacts({ limit: 5 });
      checks.push({
        id: 'memory',
        label: 'خدمة الذاكرة طويلة المدى',
        status: 'ok',
        detail: `جاهزة · ${mem.capacity?.totalFacts ?? mem.facts.length} سجل محفوظ`,
        latencyMs: Date.now() - memStart,
      });
    } catch {
      checks.push({
        id: 'memory',
        label: 'خدمة الذاكرة طويلة المدى',
        status: 'warn',
        detail: 'تعذر قراءة الذاكرة من الخادم حاليًا',
      });
    }

    try {
      const activeScope = scopeOf(session.user?.companyId);
      const profiles = activeScope ? listBrowserProfiles(activeScope) : [];
      checks.push({
        id: 'browser',
        label: 'محرك المتصفح المدمج (WebContentsView + CDP)',
        status: 'ok',
        detail: profiles.length ? `جاهز · ${profiles.length} بروفايل متصفح` : 'جاهز للفتح عند الحاجة',
      });
    } catch {
      checks.push({
        id: 'browser',
        label: 'محرك المتصفح المدمج (WebContentsView + CDP)',
        status: 'error',
        detail: 'تعذر فحص محرك المتصفح المدمج',
      });
    }

    const folderPath = curSettings.localWorkspacePath;
    if (!folderPath) {
      checks.push({
        id: 'workspace',
        label: 'مجلد العمل المحلي والمراقب',
        status: 'warn',
        detail: 'لم يتم اختيار مجلد عمل محلي بعد (اختياري)',
      });
    } else {
      const exists = existsSync(folderPath);
      checks.push({
        id: 'workspace',
        label: 'مجلد العمل المحلي والمراقب',
        status: exists ? 'ok' : 'error',
        detail: exists
          ? `متاح · المراقب التلقائي ${curSettings.folderWatchEnabled !== false ? 'مفعّل' : 'متوقف'}`
          : 'المجلد المحدد غير موجود على القرص — أعد اختياره من الإعدادات',
      });
    }

    const mcpServers = curSettings.localMcpServers ?? [];
    const enabledMcp = mcpServers.filter((s) => s.enabled);
    checks.push({
      id: 'mcp',
      label: 'خوادم MCP المحلية',
      status: 'ok',
      detail: enabledMcp.length
        ? `${enabledMcp.length} خادم مفعّل من أصل ${mcpServers.length}`
        : 'لا توجد خوادم محلية مفعّلة',
    });

    const report: SystemDiagnosticReport = {
      checkedAt: new Date().toISOString(),
      appVersion: getAppVersion(),
      platform: getPlatform(),
      serverUrl: session.serverUrl,
      checks,
    };
    return { success: true, report };
  });

  handle(IPC.VAULT_LIST, () => {
    const activeScope = scopeOf(session.user?.companyId);
    return { success: true, items: activeScope ? listVaultItems(activeScope) : [] };
  });
  handle(IPC.VAULT_SAVE, (input: VaultItemInput) => {
    const activeScope = scopeOf(session.user?.companyId);
    if (!activeScope) throw new Error('سجّل الدخول أولًا لحفظ بيانات في الخزنة');
    return { success: true, item: saveVaultItem(activeScope, input) };
  });
  handle(IPC.VAULT_DELETE, (id: string) => {
    const activeScope = scopeOf(session.user?.companyId);
    if (!activeScope) throw new Error('سجّل الدخول أولًا');
    deleteVaultItem(activeScope, String(id));
    return { success: true, id: String(id) };
  });
  handle(IPC.VAULT_AUTOFILL, async (itemId: string) => {
    const activeScope = scopeOf(session.user?.companyId);
    if (!activeScope) throw new Error('سجّل الدخول أولًا');
    const filled = await autofillVaultInEmbeddedBrowser(activeScope, String(itemId));
    return { success: true, ...filled };
  });
  handle(IPC.VAULT_COPY_TOTP, (itemId: string) => {
    const activeScope = scopeOf(session.user?.companyId);
    if (!activeScope) throw new Error('سجّل الدخول أولًا');
    const item = listVaultItems(activeScope).find((i) => i.id === String(itemId));
    if (!item || !item.hasTotp) throw new Error('هذا الحساب لا يحتوي على مفتاح تحقق ثنائي (TOTP)');
    const secret = resolveVaultSecretForUrl(activeScope, String(itemId), item.origin);
    if (!secret.totpCode) throw new Error('تعذر توليد رمز التحقق');
    clipboard.writeText(secret.totpCode);
    const expiresInSeconds = 30 - (Math.floor(Date.now() / 1000) % 30);
    return { success: true, copied: true, expiresInSeconds };
  });

  handle(IPC.QUICK_DISMISS, (working: boolean) => dismissQuickWindow(Boolean(working)));
  handle(IPC.QUICK_CONTINUE, (payload: Record<string, unknown>) => continueInMainWindow(payload ?? {}));
  handle(IPC.QUICK_SET_PINNED, (pinned: boolean) => ({ success: true, pinned: setQuickWindowPinned(Boolean(pinned)) }));

  handle(IPC.OS_LIST_SCREENS, () => ({ success: true, displays: listScreens() }));
  handle(IPC.OS_LIST_WINDOWS, async () => {
    const sources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: { width: 320, height: 200 },
      fetchWindowIcons: false,
    });
    const windows = sources
      .filter((s) => s.name && !s.name.includes('MaxP Agent Studio') && !s.thumbnail.isEmpty())
      .slice(0, 20)
      .map((s) => ({
        id: s.id,
        name: s.name.slice(0, 90),
        thumbnail: `data:image/jpeg;base64,${s.thumbnail.toJPEG(70).toString('base64')}`,
      }));
    return { success: true, windows };
  });
  handle(IPC.OS_CAPTURE_WINDOW, async (sourceId: string) => {
    const sources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: { width: 1600, height: 1000 },
    });
    const match = sources.find((s) => s.id === String(sourceId));
    if (!match || match.thumbnail.isEmpty()) throw new Error('تعذر التقاط النافذة المحددة — قد تكون مصغّرة أو مغلقة');
    return {
      success: true,
      name: match.name.slice(0, 90),
      dataUrl: `data:image/jpeg;base64,${match.thumbnail.toJPEG(85).toString('base64')}`,
    };
  });
  ipcMain.handle(IPC.OS_CAPTURE_SCREEN, (event, displayId?: string) =>
    captureScreen(BrowserWindow.fromWebContents(event.sender), displayId).catch(() => ({
      success: false,
      error: 'تعذر التقاط الشاشة',
    })),
  );
  ipcMain.handle(IPC.OS_CAPTURE_REGION, async (event, region: ScreenRegion) => {
    try {
      const windowRef = BrowserWindow.fromWebContents(event.sender);
      const display = windowRef ? screen.getDisplayMatching(windowRef.getBounds()) : screen.getPrimaryDisplay();
      const { width, height } = display.size;
      windowRef?.setOpacity(0);
      try {
        await new Promise((resolve) => setTimeout(resolve, 180));
        const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width, height } });
        const source = sources.find((item) => item.display_id === String(display.id)) || sources[0];
        if (!source) return { success: false, error: 'تعذر التقاط المنطقة' };
        const cropped = source.thumbnail.crop({
          x: Math.max(0, Math.round(region?.x || 0)),
          y: Math.max(0, Math.round(region?.y || 0)),
          width: Math.max(16, Math.round(region?.width || width)),
          height: Math.max(16, Math.round(region?.height || height)),
        });
        return { success: true, dataUrl: `data:image/jpeg;base64,${cropped.toJPEG(85).toString('base64')}` };
      } finally {
        windowRef?.setOpacity(1);
      }
    } catch {
      return { success: false, error: 'تعذر التقاط المنطقة المحددة' };
    }
  });
  handle(IPC.OS_CLIPBOARD_PEEK, async () => {
    const text = (await clipboard.readText()).trim();
    const hasImage = (await clipboard.read()).some(({ types }) => types.some((type) => type.startsWith('image/')));
    return { success: true, text: text ? text.slice(0, 1500) : null, hasImage };
  });
  handle(IPC.LOCAL_WORKSPACE_PICK, async () => {
    const windowRef = BrowserWindow.getFocusedWindow() ?? getMainWindow();
    const opts = { properties: ['openDirectory' as const] };
    const { canceled, filePaths } = await (windowRef ? dialog.showOpenDialog(windowRef, opts) : dialog.showOpenDialog(opts));
    const folderPath = canceled || !filePaths[0] ? null : filePaths[0];
    if (folderPath) {
      settings.set({ localWorkspacePath: folderPath });
      void syncWorkspaceWatcher(folderPath, settings.get().folderWatchEnabled !== false);
    }
    return { success: true, folderPath };
  });
  handle(IPC.LOCAL_WORKSPACE_LIST, async () => {
    const root = settings.get().localWorkspacePath;
    if (!root) return { success: true, files: [] };
    return { success: true, files: await listWorkspaceFiles(root) };
  });
  handle(IPC.LOCAL_WORKSPACE_READ, async (relativePath: string) => {
    const root = settings.get().localWorkspacePath;
    if (!root) throw new Error('لم يتم اختيار مجلد عمل محلي في الإعدادات');
    return { success: true, ...(await readWorkspaceFileForAgent(root, String(relativePath))) };
  });
  handle(IPC.LOCAL_WORKSPACE_OPEN, async (relativePath: string, mode: 'open' | 'folder' = 'open') => {
    const root = settings.get().localWorkspacePath;
    if (!root) throw new Error('لم يتم اختيار مجلد عمل محلي في الإعدادات');
    const full = await resolveAuthorizedWorkspaceFile(root, String(relativePath));
    if (mode === 'folder') {
      shell.showItemInFolder(full);
      return { success: true, opened: true };
    }
    const errMsg = await shell.openPath(full);
    if (errMsg) throw new Error(`تعذر فتح الملف في النظام: ${errMsg}`);
    return { success: true, opened: true };
  });
  handle(IPC.LOCAL_MCP_PING, async (server: LocalMcpServerConfig) => ({
    success: true,
    ...(await pingLocalMcpServer(savedLocalMcpServer(server))),
  }));
  handle(IPC.LOCAL_MCP_LIST_TOOLS, async (server: LocalMcpServerConfig) => ({
    success: true,
    tools: await listLocalMcpTools(savedLocalMcpServer(server)),
  }));
  handle(IPC.LOCAL_MCP_CALL_TOOL, async (server: LocalMcpServerConfig, toolName: string, args?: Record<string, unknown>) => ({
    success: true,
    output: await callLocalMcpTool(savedLocalMcpServer(server), String(toolName), args ?? {}),
  }));
  /** The page reaches the open company's browser profiles only. */
  const ownScope = (): string => {
    const scope = scopeOf(session.user?.companyId);
    if (!scope) throw new Error('سجّل الدخول أولًا');
    return scope;
  };
  handle(IPC.BROWSER_OPEN_PROFILE, async (profileId: string, url: string) => ({
    success: true,
    ...(await openBrowserUrl({ scope: ownScope(), profileId, url, show: true, popout: true })),
  }));
  handle(IPC.BROWSER_LIST_PROFILES, () => ({
    success: true,
    profiles: listBrowserProfiles(ownScope()),
  }));
  handle(IPC.BROWSER_CLOSE_PROFILE, (profileId: string) => ({
    success: true,
    closed: closeBrowserProfile(ownScope(), String(profileId)),
  }));
  handle(IPC.BROWSER_SUBMIT_OTP, (requestId: string, code: string | null) => {
    submitBrowserOtp(String(requestId), code === null ? null : String(code));
    return { success: true };
  });
  handle(IPC.BROWSER_GET_EMBED_PARTITION, (profileId: string) => ({
    success: true,
    ...getEmbedPartition(ownScope(), profileId),
  }));
  handle(IPC.BROWSER_EMBED_ATTACH, (profileId: string, initialUrl?: string) => ({
    success: true,
    state: attachEmbeddedBrowser(ownScope(), profileId, initialUrl),
  }));
  handle(IPC.BROWSER_EMBED_BOUNDS, (bounds: { x: number; y: number; width: number; height: number; visible: boolean }) => {
    setEmbeddedBrowserBounds(bounds);
    return { success: true };
  });
  handle(IPC.BROWSER_EMBED_OVERLAY, (hidden: boolean) => {
    setEmbeddedOverlayHidden(Boolean(hidden));
    return { success: true };
  });
  handle(IPC.BROWSER_EMBED_NAVIGATE, async (url: string) => ({
    success: true,
    url: await navigateEmbeddedBrowser(ownScope(), String(url)),
  }));
  handle(IPC.BROWSER_EMBED_BACK, () => {
    controlEmbeddedBrowser(ownScope(), 'back');
    return { success: true };
  });
  handle(IPC.BROWSER_EMBED_FORWARD, () => {
    controlEmbeddedBrowser(ownScope(), 'forward');
    return { success: true };
  });
  handle(IPC.BROWSER_EMBED_RELOAD, () => {
    controlEmbeddedBrowser(ownScope(), 'reload');
    return { success: true };
  });
  handle(IPC.BROWSER_EMBED_STOP, () => {
    controlEmbeddedBrowser(ownScope(), 'stop');
    return { success: true };
  });
  handle(IPC.BROWSER_EMBED_CAPTURE, async (rect?: { x: number; y: number; width: number; height: number }) => ({
    success: true,
    ...(await captureEmbeddedBrowser(ownScope(), rect)),
  }));
  handle(IPC.BROWSER_EMBED_SNAPSHOT, async (opts?: { maxChars?: number; interactiveOnly?: boolean }) => ({
    success: true,
    snapshot: await snapshotEmbeddedBrowser(ownScope(), opts ?? {}),
  }));
  handle(IPC.BROWSER_EMBED_NEW_TAB, (url?: string) => ({
    success: true,
    state: newEmbeddedTab(ownScope(), url),
  }));
  handle(IPC.BROWSER_EMBED_ACTIVATE_TAB, (tabId: string) => ({
    success: true,
    state: activateEmbeddedTab(ownScope(), String(tabId)),
  }));
  handle(IPC.BROWSER_EMBED_CLOSE_TAB, (tabId: string) => ({
    success: true,
    state: closeEmbeddedTab(ownScope(), String(tabId)),
  }));
  handle(IPC.BROWSER_EMBED_DETACH, () => {
    detachEmbeddedBrowser();
    return { success: true };
  });
  handle(IPC.BROWSER_PROFILE_SET_PROXY, async (profileId: string, proxyRules: string | null) => ({
    success: true,
    ...(await setBrowserProfileProxy(ownScope(), String(profileId), proxyRules === null ? null : String(proxyRules))),
  }));
  handle(IPC.BROWSER_PROFILE_CLEAR_DATA, async (profileId: string) => ({
    success: true,
    ...(await clearBrowserProfileData(ownScope(), String(profileId))),
  }));
  handle(IPC.BROWSER_SET_KILL_SWITCH, (enabled: boolean) => ({
    success: true,
    killSwitchActive: setBrowserKillSwitch(ownScope(), Boolean(enabled)),
  }));
  handle(IPC.BROWSER_BOOKMARKS_ADD, (profileId: string, input: { label: string; url: string }) => ({
    success: true,
    bookmarks: addEmbeddedBookmark(ownScope(), String(profileId), {
      label: String(input?.label || ''),
      url: String(input?.url || ''),
    }),
  }));
  handle(IPC.BROWSER_BOOKMARKS_REMOVE, (profileId: string, bookmarkId: string) => ({
    success: true,
    bookmarks: removeEmbeddedBookmark(ownScope(), String(profileId), String(bookmarkId)),
  }));
  handle(IPC.BROWSER_DOWNLOADS_REVEAL, (profileId: string, downloadId: string) => ({
    success: true,
    revealed: revealEmbeddedDownload(ownScope(), String(profileId), String(downloadId)),
  }));
  handle(IPC.BROWSER_RECORD_START, () => ({
    success: true,
    recording: startEmbeddedRecording(ownScope()),
  }));
  handle(IPC.BROWSER_RECORD_STOP, () => ({
    success: true,
    ...stopEmbeddedRecording(ownScope()),
  }));
  handle(IPC.BROWSER_RECORD_CLEAR, () => ({
    success: true,
    recording: clearEmbeddedRecording(ownScope()),
  }));
  handle(IPC.BROWSER_MACROS_SAVE, (profileId: string, name: string, steps?: BrowserBatchStep[]) => ({
    success: true,
    ...saveEmbeddedMacro(ownScope(), String(profileId), String(name || ''), Array.isArray(steps) ? steps : undefined),
  }));
  handle(IPC.BROWSER_MACROS_DELETE, (profileId: string, macroId: string) => ({
    success: true,
    macros: deleteEmbeddedMacro(ownScope(), String(profileId), String(macroId)),
  }));
  handle(IPC.BROWSER_MACROS_RUN, async (profileId: string, macroId: string) => ({
    success: true,
    ...(await runBrowserMacro({
      scope: ownScope(),
      profileId: String(profileId),
      macroId: String(macroId),
      finalSnapshot: false,
    })),
  }));
  handle(IPC.BROWSER_CAPTURE_GUEST, async (guestWebContentsId: number, rect?: { x: number; y: number; width: number; height: number }) => {
    const scope = ownScope();
    const guest = webContents.fromId(Number(guestWebContentsId));
    if (!guest || guest.isDestroyed() || guest.getType() !== 'webview') {
      return { success: false, error: 'تعذر الوصول لصفحة المتصفح المدمج' };
    }
    const partition = (guest.session as unknown as { storagePath?: string }).storagePath || '';
    if (!guest.hostWebContents || !isAppWindowWebContents(guest.hostWebContents.id)) {
      return { success: false, error: 'غير مصرح بالتقاط هذه الصفحة' };
    }
    // Verify the guest belongs to the current company's isolated partition namespace.
    if (partition && !partition.includes(`maxp-${scope}-`)) {
      return { success: false, error: 'هذا المتصفح يتبع شركة أخرى' };
    }
    const captureRect =
      rect && rect.width > 8 && rect.height > 8
        ? {
            x: Math.max(0, Math.round(rect.x)),
            y: Math.max(0, Math.round(rect.y)),
            width: Math.max(16, Math.round(rect.width)),
            height: Math.max(16, Math.round(rect.height)),
          }
        : undefined;
    const img = await guest.capturePage(captureRect);
    return { success: true, dataUrl: `data:image/jpeg;base64,${img.toJPEG(85).toString('base64')}` };
  });
  handle(IPC.BROWSER_REGISTER_EMBED_GUEST, (profileId: string, guestWebContentsId: number | null) => ({
    success: true,
    registered: registerEmbeddedGuest(ownScope(), String(profileId), guestWebContentsId === null ? null : Number(guestWebContentsId)),
  }));
  handle(IPC.BROWSER_SET_TAKEOVER, (profileId: string, paused: boolean) => ({
    success: true,
    paused: setBrowserTakeover(ownScope(), String(profileId), Boolean(paused)),
  }));

  handle(IPC.DEVICES_STATUS, async () => {
    const dev = describeDevice();
    const res = await client.request<any>('GET', '/api/v1/agent/desktop/status', { timeout: 10_000 });
    return {
      success: true,
      currentDeviceId: dev.fingerprint,
      currentDeviceName: dev.deviceName,
      bridges: Array.isArray(res?.bridges) ? res.bridges : [],
      routing: res?.routing || null,
    };
  });

  handle(
    IPC.DEVICES_UPDATE,
    async (
      deviceId: string,
      patch: { deviceName?: string; isDefault?: boolean; remoteControlEnabled?: boolean; multiDeviceMode?: 'multi' | 'exclusive' },
    ) => {
      const dev = describeDevice();
      const res = await client.request<any>('PATCH', `/api/v1/agent/desktop/devices/${encodeURIComponent(String(deviceId))}`, {
        body: patch || {},
        timeout: 10_000,
      });
      if (String(deviceId) === dev.fingerprint && typeof patch?.remoteControlEnabled === 'boolean') {
        settings.set({ remoteControlEnabled: patch.remoteControlEnabled });
      }
      return {
        success: true,
        device: res?.device || null,
        bridges: Array.isArray(res?.bridges) ? res.bridges : [],
        routing: res?.routing || null,
      };
    },
  );

  handle(IPC.DEVICES_SET_POLICY, async (multiDeviceMode: 'multi' | 'exclusive', activeDeviceId?: string | null) => {
    const dev = describeDevice();
    const res = await client.request<any>('PATCH', '/api/v1/agent/desktop/policy', {
      body: { multiDeviceMode, ...(activeDeviceId ? { activeDeviceId } : {}) },
      timeout: 10_000,
    });
    const bridges = Array.isArray(res?.bridges) ? res.bridges : [];
    const mine = bridges.find((b: any) => b?.deviceId === dev.fingerprint);
    if (mine && typeof mine.remoteControlEnabled === 'boolean') {
      settings.set({ remoteControlEnabled: mine.remoteControlEnabled });
    }
    return {
      success: true,
      multiDeviceMode: res?.multiDeviceMode || multiDeviceMode,
      activeDeviceId: res?.activeDeviceId || null,
      bridges,
      routing: res?.routing || null,
    };
  });

  handle(IPC.BROWSER_NODES_LIST, async () => {
    const dev = describeDevice();
    const res = await client.request<any>(
      'GET',
      `/api/v1/browser-nodes?scope=mine&deviceName=${encodeURIComponent(dev.deviceName)}`,
      { timeout: 10_000 },
    );
    return {
      success: true,
      nodes: Array.isArray(res?.nodes) ? res.nodes : [],
      routing: res?.routing || null,
    };
  });

  handle(
    IPC.BROWSER_NODES_UPDATE,
    async (
      nodeId: string,
      patch: { label?: string; deviceName?: string | null; isDefault?: boolean; remoteControlEnabled?: boolean; multiDeviceMode?: 'multi' | 'exclusive' },
    ) => {
      const res = await client.request<any>('PATCH', `/api/v1/browser-nodes/${encodeURIComponent(String(nodeId))}`, {
        body: patch || {},
        timeout: 10_000,
      });
      return { success: true, node: res?.node };
    },
  );

  handle(IPC.BROWSER_NODES_SET_POLICY, async (multiDeviceMode: 'multi' | 'exclusive', activeNodeId?: string | null) => {
    const res = await client.request<any>('PATCH', '/api/v1/browser-nodes/policy', {
      body: { multiDeviceMode, ...(activeNodeId ? { activeNodeId } : {}) },
      timeout: 10_000,
    });
    return {
      success: true,
      multiDeviceMode: res?.multiDeviceMode || multiDeviceMode,
      activeNodeId: res?.activeNodeId || null,
      nodes: Array.isArray(res?.nodes) ? res.nodes : [],
    };
  });
  handle(IPC.OS_OPEN_EXTERNAL, (url: string) => {
    if (!isAllowedExternalUrl(String(url))) return { success: false, error: 'الرابط غير مسموح به' };
    void shell.openExternal(String(url));
    return { success: true };
  });
  handle(IPC.OS_NOTIFY, (payload: NotifyPayload) => ({ success: notify(payload) }));
  handle(IPC.OS_SAVE_PAGE, async (name: string, html: string) => {
    const options = {
      defaultPath: `${safeStem(name, 'report')}.html`,
      filters: [{ name: 'HTML', extensions: ['html'] }],
    };
    const windowRef = getMainWindow();
    const { filePath } = await (windowRef ? dialog.showSaveDialog(windowRef, options) : dialog.showSaveDialog(options));
    if (filePath) await writeFile(filePath, String(html), 'utf8').catch(() => Promise.reject(new Error('تعذر حفظ الملف في هذا المكان')));
    return { success: true, saved: Boolean(filePath) };
  });
  handle(IPC.OS_SAVE_PDF, (name: string, html: string) => saveHtmlAsPdf(name, html));
  handle(IPC.OS_SAVE_CSV, async (name: string, headers: string[], rows: string[][]) => {
    const options = {
      defaultPath: `${safeStem(name, 'table')}.csv`,
      filters: [{ name: 'Excel CSV', extensions: ['csv'] }],
    };
    const windowRef = getMainWindow();
    const { filePath } = await (windowRef ? dialog.showSaveDialog(windowRef, options) : dialog.showSaveDialog(options));
    if (filePath) {
      const csv = formatCsv(Array.isArray(headers) ? headers : [], Array.isArray(rows) ? rows : []);
      await writeFile(filePath, csv, 'utf8').catch(() => Promise.reject(new Error('تعذر حفظ الملف في هذا المكان')));
    }
    return { success: true, saved: Boolean(filePath) };
  });
  handle(IPC.OS_SAVE_EXPORT, async (name: string, extension: 'png' | 'pdf', dataUrl: string) => {
    const formats = {
      png: { mime: 'image/png', label: 'PNG', maxBytes: 60 * 1024 * 1024 },
      pdf: { mime: 'application/pdf', label: 'PDF', maxBytes: 100 * 1024 * 1024 },
    } as const;
    const format = formats[extension];
    const prefix = format ? `data:${format.mime};base64,` : '';
    if (!format || typeof dataUrl !== 'string' || !dataUrl.startsWith(prefix)) {
      return { success: false, error: 'ملف التصدير غير صالح' };
    }
    const buffer = Buffer.from(dataUrl.slice(prefix.length), 'base64');
    if (!buffer.length || buffer.length > format.maxBytes) {
      return { success: false, error: 'حجم ملف التصدير غير مدعوم' };
    }
    const options = {
      defaultPath: `${safeStem(name, 'agent-reply')}.${extension}`,
      filters: [{ name: format.label, extensions: [extension] }],
    };
    const windowRef = getMainWindow();
    const { filePath } = await (windowRef ? dialog.showSaveDialog(windowRef, options) : dialog.showSaveDialog(options));
    if (!filePath) return { success: true, saved: false };
    await writeFile(filePath, buffer).catch(() => Promise.reject(new Error('تعذر حفظ الملف في هذا المكان')));
    return { success: true, saved: true };
  });

  ipcMain.handle(IPC.WINDOW_MINIMIZE, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? getMainWindow();
    win?.minimize();
    return true;
  });
  ipcMain.handle(IPC.WINDOW_TOGGLE_MAXIMIZE, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? getMainWindow();
    if (!win) return false;
    if (win.isMaximized()) {
      win.unmaximize();
      return false;
    }
    win.maximize();
    return true;
  });
  // Hides to the tray or quits for main window; peer windows close directly.
  ipcMain.handle(IPC.WINDOW_CLOSE, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? getMainWindow();
    win?.close();
    return true;
  });
  ipcMain.handle(IPC.WINDOW_IS_MAXIMIZED, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? getMainWindow();
    return win?.isMaximized() || false;
  });
  handle(IPC.WINDOW_OPEN_NEW, (opts?: OpenNewWindowOptions) => {
    createPeerWindow(opts);
    return { success: true, opened: true };
  });

  handle(IPC.UPDATE_CHECK, async () => ({ success: true, ...(await checkForUpdates()) }));
  handle(IPC.UPDATE_QUIT_AND_INSTALL, () => quitAndInstall());

  client.onReachable = (reachable) => sendToRenderer(IPC_EVENTS.SERVER_REACHABLE, reachable);

  // A rejected refresh token ends the session everywhere at once.
  client.onSessionExpired = () => {
    endAgentAccess();
    dismissQuickWindow(false);
    sendToRenderer(IPC_EVENTS.AUTH_EXPIRED, {});
  };
}
