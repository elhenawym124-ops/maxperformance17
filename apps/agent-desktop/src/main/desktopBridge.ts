/**
 * Desktop Execution Bridge Runner (Electron main process).
 *
 * 1. Registers this desktop device as an active bridge for every company the user belongs to
 *    (and maintains a 45s heartbeat while SSE is connected).
 * 2. Executes incoming `agent:desktop_command` frames (`browser` or `local_mcp`) locally
 *    and posts the result back to `/api/v1/agent/desktop/commands/:commandId/result`.
 *
 * Each company gets its own browser profiles and local servers (see `scopeOf`): the agents of one
 * company of this user neither see nor reach what belongs to another.
 */
import { client } from './api';
import { describeDevice, getDeviceFingerprint, getPlatform } from './device';
import { getAppVersion } from './version';
import { companiesCache, scopeOf, session, settings } from './store';
import { executeBrowserCommand, listBrowserProfiles } from './browserEngine';
import { callLocalMcpTool, listAllLocalMcpTools, listLocalMcpTools } from './localMcp';
import { listWorkspaceFiles, readWorkspaceFileForAgent, writeWorkspaceFileForAgent } from './localWorkspace';
import { markAgentWrittenFile } from './localWorkspaceWatcher';
import { localServersOf } from './settingsGuard';
import { recordActivity } from './activity';
import type { LocalMcpServerConfig } from '../shared/contract';

const HEARTBEAT_MS = 45_000;
let heartbeatTimer: NodeJS.Timeout | null = null;
let hasRegisteredOnce = false;
const serverPausedCompanies = new Set<string>();

export type BridgeConnectReason = 'startup' | 'heartbeat' | 'explicit_toggle';

export interface DesktopCommandFrame {
  commandId?: string;
  companyId?: string;
  targetDeviceId?: string;
  targetUserId?: string;
  agentName?: string;
  kind?: string;
  action?: string;
  payload?: Record<string, unknown>;
}

function getManagedCompanyIds(): string[] {
  return [...new Set([session.user?.companyId, ...companiesCache.get().map((c) => c.id)].filter(Boolean) as string[])];
}

export async function registerDesktopBridge(reason: BridgeConnectReason = 'heartbeat'): Promise<void> {
  if (!session.isAuthenticated) return;
  const companyIds = getManagedCompanyIds();
  if (!companyIds.length) return;

  const deviceId = getDeviceFingerprint();
  const deviceName = describeDevice().deviceName;
  const localRemoteEnabled = settings?.get?.()?.remoteControlEnabled !== false;
  const includeRemoteFlag =
    reason === 'explicit_toggle' || (reason === 'startup' && !localRemoteEnabled);

  await Promise.allSettled(
    companyIds.map(async (companyId) => {
      const scope = scopeOf(companyId);
      const body: Record<string, unknown> = {
        deviceId,
        deviceName,
        connectReason: reason,
        appVersion: getAppVersion(),
        platform: getPlatform(),
        capabilities: ['browser', 'local_mcp', 'workspace'],
        localMcpServers: localServersOf(scope).map((s) => ({ id: s.id, name: s.name, enabled: s.enabled !== false })),
        browserProfiles: scope ? listBrowserProfiles(scope) : [],
      };
      if (includeRemoteFlag) {
        body.remoteControlEnabled = localRemoteEnabled;
      }

      const res = (await client.request('POST', '/api/v1/agent/desktop/register', {
        companyId,
        timeout: 10_000,
        body,
      })) as { bridge?: { remoteControlEnabled?: boolean } } | null | undefined;

      if (typeof res?.bridge?.remoteControlEnabled === 'boolean') {
        if (res.bridge.remoteControlEnabled) serverPausedCompanies.delete(companyId);
        else serverPausedCompanies.add(companyId);
      }
    }),
  );
}

/** Signing out: the server stops sending commands here at once. Sent with the token as it is now, so nobody waits for it. */
export function unregisterDesktopBridge(): void {
  hasRegisteredOnce = false;
  serverPausedCompanies.clear();
  const token = session.token;
  if (!token) return;
  for (const companyId of getManagedCompanyIds()) {
    client
      .request('POST', '/api/v1/agent/desktop/unregister', { companyId, token, timeout: 10_000, body: { deviceId: getDeviceFingerprint() } })
      .catch(() => {});
  }
}

export function startDesktopBridgeHeartbeat(): void {
  stopDesktopBridgeHeartbeat();
  const initialReason: BridgeConnectReason = hasRegisteredOnce ? 'heartbeat' : 'startup';
  hasRegisteredOnce = true;
  void registerDesktopBridge(initialReason);
  heartbeatTimer = setInterval(() => {
    void registerDesktopBridge('heartbeat');
  }, HEARTBEAT_MS);
  if (typeof heartbeatTimer.unref === 'function') heartbeatTimer.unref();
}

export function stopDesktopBridgeHeartbeat(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

async function runLocalMcpCommand(action: string, payload: Record<string, unknown>, scope: string): Promise<unknown> {
  const servers: LocalMcpServerConfig[] = localServersOf(scope).filter((s) => s.enabled !== false);
  const normalized = String(action || '').trim().toLowerCase();

  if (normalized === 'list_servers') {
    return {
      servers: servers.map((s) => ({ id: s.id, name: s.name, command: s.command, enabled: s.enabled })),
    };
  }
  if (normalized === 'list_all_tools') {
    return { servers: await listAllLocalMcpTools(servers) };
  }

  const targetRef = String(payload.serverId || payload.serverName || '').trim().toLowerCase();
  const server = targetRef
    ? servers.find((s) => s.id.toLowerCase() === targetRef || s.name.toLowerCase() === targetRef)
    : servers[0];
  if (!server) {
    throw new Error('لم يتم العثور على خادم MCP محلي مفعّل بهذا الاسم في إعدادات MaxP Agent Studio');
  }

  if (normalized === 'list_tools') {
    return { serverId: server.id, serverName: server.name, tools: await listLocalMcpTools(server) };
  }
  if (normalized === 'call_tool') {
    const toolName = String(payload.toolName || payload.tool || '').trim();
    const args = payload.arguments && typeof payload.arguments === 'object' ? (payload.arguments as Record<string, unknown>) : {};
    const output = await callLocalMcpTool(server, toolName, args);
    return { serverId: server.id, serverName: server.name, toolName, output };
  }
  throw new Error(`إجراء Local MCP غير مدعوم: ${action}`);
}

async function runWorkspaceCommand(action: string, payload: Record<string, unknown>): Promise<unknown> {
  const root = settings?.get?.()?.localWorkspacePath;
  if (!root) {
    throw new Error('لم يتم اختيار مجلد عمل محلي في إعدادات MaxP Agent Studio');
  }
  const normalized = String(action || '').trim().toLowerCase();
  if (normalized === 'list_files') {
    const files = await listWorkspaceFiles(root);
    return { folderConfigured: true, count: files.length, files };
  }
  if (normalized === 'read_file') {
    const relativePath = String(payload.relativePath || payload.path || '').trim();
    if (!relativePath) throw new Error('اسم الملف المطلوب قراءته غير محدد');
    return readWorkspaceFileForAgent(root, relativePath);
  }
  if (normalized === 'write_file') {
    const relativePath = String(payload.relativePath || payload.path || '').trim();
    if (!relativePath) throw new Error('اسم الملف المطلوب حفظه غير محدد');
    const content = typeof payload.content === 'string' ? payload.content : String(payload.content ?? '');
    const overwrite = Boolean(payload.overwrite);
    markAgentWrittenFile(relativePath);
    return writeWorkspaceFileForAgent(root, relativePath, content, { overwrite });
  }
  throw new Error(`إجراء مجلد العمل غير مدعوم: ${action}`);
}

export async function handleDesktopCommand(
  frame: DesktopCommandFrame,
  deps: {
    execBrowser?: typeof executeBrowserCommand;
    execLocalMcp?: typeof runLocalMcpCommand;
    execWorkspace?: typeof runWorkspaceCommand;
    postResult?: (companyId: string, commandId: string, body: Record<string, unknown>) => Promise<unknown>;
    record?: typeof recordActivity;
    deviceId?: string;
    scope?: string | null;
  } = {},
): Promise<void> {
  const commandId = String(frame.commandId || '').trim();
  const companyId = String(frame.companyId || session.user?.companyId || '').trim();
  if (!commandId || !companyId) return;

  // Every company member's app hears the frame on older servers: it is for one computer and one person.
  const myDeviceId = deps.deviceId || getDeviceFingerprint();
  if (String(frame.targetDeviceId || '') !== myDeviceId) return;
  if (frame.targetUserId && String(frame.targetUserId) !== session.user?.id) return;
  const scope = deps.scope === undefined ? scopeOf(companyId) : deps.scope;
  if (!scope) return;

  const execBrowser = deps.execBrowser ?? executeBrowserCommand;
  const execLocalMcp = deps.execLocalMcp ?? runLocalMcpCommand;
  const execWorkspace = deps.execWorkspace ?? runWorkspaceCommand;
  const postResult =
    deps.postResult ??
    ((cid: string, cidCmd: string, body: Record<string, unknown>) =>
      client.request('POST', `/api/v1/agent/desktop/commands/${encodeURIComponent(cidCmd)}/result`, {
        companyId: cid,
        body,
        timeout: 15_000,
      }));

  const kind = String(frame.kind || '').trim().toLowerCase();
  const action = String(frame.action || '').trim();
  const payload = frame.payload && typeof frame.payload === 'object' ? frame.payload : {};
  const record = deps.record ?? recordActivity;
  /** The record never changes what the server is told about the command. */
  const note = (result: { data?: unknown; error?: string }) => {
    try {
      record({ scope, companyId, kind, action, payload, agentName: frame.agentName, ...result });
    } catch {
      /* not recorded */
    }
  };

  // Defense in depth: honor local Remote Control pause toggle or server-synced company pause immediately.
  if (settings?.get?.()?.remoteControlEnabled === false || serverPausedCompanies.has(companyId)) {
    await postResult(companyId, commandId, {
      deviceId: myDeviceId,
      ok: false,
      error: 'التحكم عن بُعد متوقف محلياً على هذا الجهاز من إعدادات الأجهزة والمتصفح.',
    }).catch(() => {});
    return;
  }

  let recorded = false;
  try {
    let data: unknown;
    if (kind === 'browser') {
      data = await execBrowser(action, payload, scope);
    } else if (kind === 'local_mcp') {
      data = await execLocalMcp(action, payload, scope);
    } else if (kind === 'workspace') {
      data = await execWorkspace(action, payload);
    } else {
      throw new Error(`نوع أمر الديسكتوب غير مدعوم: ${kind}`);
    }
    recorded = true;
    note({ data });
    await postResult(companyId, commandId, { deviceId: myDeviceId, ok: true, data });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!recorded) {
      recorded = true;
      note({ error: message });
    }
    await postResult(companyId, commandId, { deviceId: myDeviceId, ok: false, error: message }).catch(() => {});
  }
}
