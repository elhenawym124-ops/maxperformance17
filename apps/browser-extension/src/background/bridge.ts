import { io, Socket } from 'socket.io-client';
import { BridgeRuntimeState, CommandFeedItem, PairedNodeState } from '../types/extension';
import {
  abortAllActiveTabs,
  BrowserCommandAck,
  dispatchTabOrDomCommand,
  getAllTabsSummary,
  IncomingBrowserCommand,
} from './tabController';
import { isUrlAllowedForDomains } from './allowlist';

const STORAGE_KEY_PAIRED = 'maxp_paired_node';
const STORAGE_KEY_KILL = 'maxp_kill_switch';
const STORAGE_KEY_FEED = 'maxp_command_feed';
const WATCHDOG_ALARM_NAME = 'maxp_bridge_watchdog';
const HEARTBEAT_INTERVAL_MS = 20000; // < 30s MV3 SW idle termination window

let socket: Socket | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let pairedNode: PairedNodeState | null = null;
let killSwitchActive = false;
let lastHeartbeatAt: number | null = null;
let lastError: string | null = null;
let commandFeed: CommandFeedItem[] = [];

async function loadStateFromStorage() {
  const data = await chrome.storage.local.get([STORAGE_KEY_PAIRED, STORAGE_KEY_KILL, STORAGE_KEY_FEED]);
  pairedNode = data[STORAGE_KEY_PAIRED] || null;
  killSwitchActive = Boolean(data[STORAGE_KEY_KILL]);
  commandFeed = Array.isArray(data[STORAGE_KEY_FEED]) ? data[STORAGE_KEY_FEED] : [];
}

async function persistFeed() {
  await chrome.storage.local.set({ [STORAGE_KEY_FEED]: commandFeed.slice(0, 30) });
}

function broadcastState() {
  const state = getBridgeState();
  chrome.runtime.sendMessage({ type: 'BRIDGE_STATE_CHANGED', state }, () => {
    void chrome.runtime.lastError;
  });
}

export function getBridgeState(): BridgeRuntimeState {
  return {
    connected: Boolean(socket?.connected),
    killSwitchActive,
    lastHeartbeatAt,
    lastError,
    pairedNode,
    commandFeed: commandFeed.slice(0, 30),
  };
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

async function sendHeartbeat() {
  if (!socket || !socket.connected) return;
  try {
    // Privacy: heartbeat only reports allowlisted tabs (title+URL) — other tabs
    // are reduced to a count so the server never stores unrelated browsing data.
    const allowlist = pairedNode?.allowedDomains || [];
    const allTabs = await getAllTabsSummary();
    const tabs = allTabs.filter((t) => isUrlAllowedForDomains(t.url, allowlist));
    const hiddenTabCount = allTabs.length - tabs.length;
    socket.emit(
      'browser:heartbeat',
      { tabs: tabs.map(({ windowId, pinned, ...rest }) => rest), hiddenTabCount },
      (ack?: { ok?: boolean; errorCode?: string }) => {
        if (ack?.ok) {
          lastHeartbeatAt = Date.now();
          lastError = null;
        } else if (ack?.errorCode === 'NODE_REVOKED' || ack?.errorCode === 'MEMBERSHIP_REVOKED') {
          lastError = ack.errorCode;
          void disconnectBridge(true);
        }
        broadcastState();
      }
    );
  } catch {
    // non-fatal
  }
}

function startHeartbeat() {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    void sendHeartbeat();
  }, HEARTBEAT_INTERVAL_MS);
}

export async function ensureWatchdogAlarm() {
  try {
    await chrome.alarms.create(WATCHDOG_ALARM_NAME, { periodInMinutes: 1 });
  } catch {
    // ignore
  }
}

export async function connectBridge(explicitPaired?: PairedNodeState | null) {
  await loadStateFromStorage();
  if (explicitPaired) {
    pairedNode = explicitPaired;
    await chrome.storage.local.set({ [STORAGE_KEY_PAIRED]: explicitPaired });
  }
  if (!pairedNode || !pairedNode.nodeToken || !pairedNode.serverUrl) {
    return getBridgeState();
  }

  if (socket && socket.connected) {
    return getBridgeState();
  }

  if (socket) {
    try {
      socket.disconnect();
    } catch {
      // ignore
    }
    socket = null;
  }

  const baseUrl = pairedNode.serverUrl.replace(/\/+$/, '');
  lastError = null;

  // MV3 Service Workers have NO XMLHttpRequest -> force WebSocket transport ONLY
  socket = io(`${baseUrl}/browser-bridge`, {
    transports: ['websocket'],
    upgrade: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 10000,
    timeout: 15000,
    auth: {
      nodeToken: pairedNode.nodeToken,
      extensionVersion: chrome.runtime.getManifest().version,
    },
  });

  socket.on('connect', () => {
    lastError = null;
    lastHeartbeatAt = Date.now();
    startHeartbeat();
    void sendHeartbeat();
    broadcastState();
  });

  socket.on('disconnect', (reason) => {
    stopHeartbeat();
    lastError = reason === 'io client disconnect' ? null : `Disconnected: ${reason}`;
    broadcastState();
  });

  socket.on('connect_error', (err) => {
    lastError = err?.message || 'Connection failed';
    if (
      lastError.includes('BROWSER_NODE_REVOKED') ||
      lastError.includes('BROWSER_NODE_NOT_FOUND') ||
      lastError.includes('MEMBERSHIP_REVOKED')
    ) {
      void disconnectBridge(true);
      return;
    }
    broadcastState();
  });

  socket.on('browser:revoked', () => {
    lastError = 'NODE_REVOKED';
    void disconnectBridge(true);
  });

  socket.on('browser:policy_updated', async (policy: { allowedDomains?: string[]; capabilities?: string[]; label?: string }) => {
    if (!pairedNode) return;
    pairedNode = {
      ...pairedNode,
      ...(Array.isArray(policy.allowedDomains) ? { allowedDomains: policy.allowedDomains } : {}),
      ...(Array.isArray(policy.capabilities) ? { capabilities: policy.capabilities } : {}),
      ...(policy.label ? { label: policy.label } : {}),
    };
    await chrome.storage.local.set({ [STORAGE_KEY_PAIRED]: pairedNode });
    broadcastState();
  });

  socket.on('browser:cmd', async (cmd: IncomingBrowserCommand, ack?: (res: BrowserCommandAck) => void) => {
    const started = Date.now();
    const feedEntry: CommandFeedItem = {
      commandId: cmd.commandId,
      actionType: cmd.actionType,
      tier: cmd.tier ?? 0,
      targetUrl: cmd.params?.url || null,
      status: 'RUNNING',
      timestamp: started,
    };
    commandFeed = [feedEntry, ...commandFeed.slice(0, 29)];
    broadcastState();

    let result: BrowserCommandAck;
    if (killSwitchActive) {
      result = {
        ok: false,
        errorCode: 'ABORTED_BY_USER',
        error: 'Kill Switch is active in MaxP Browser Extension',
      };
    } else {
      try {
        result = await dispatchTabOrDomCommand(cmd, pairedNode?.allowedDomains || []);
      } catch (err: any) {
        result = {
          ok: false,
          errorCode: 'DISPATCH_EXCEPTION',
          error: String(err?.message || err),
        };
      }
    }

    const durationMs = Date.now() - started;
    feedEntry.status = result.ok
      ? 'SUCCESS'
      : result.errorCode === 'DOMAIN_NOT_ALLOWED'
        ? 'BLOCKED'
        : result.errorCode === 'ABORTED_BY_USER'
          ? 'ABORTED'
          : 'FAILED';
    feedEntry.targetUrl = result.targetUrl || feedEntry.targetUrl;
    feedEntry.errorCode = result.errorCode || null;
    feedEntry.durationMs = durationMs;

    await persistFeed();
    broadcastState();

    if (typeof ack === 'function') {
      ack(result);
    }
  });

  await ensureWatchdogAlarm();
  broadcastState();
  return getBridgeState();
}

export async function disconnectBridge(clearPairedNode = false) {
  stopHeartbeat();
  if (socket) {
    try {
      socket.removeAllListeners();
      socket.disconnect();
    } catch {
      // ignore
    }
    socket = null;
  }
  if (clearPairedNode) {
    pairedNode = null;
    await chrome.storage.local.remove([STORAGE_KEY_PAIRED]);
  }
  broadcastState();
  return getBridgeState();
}

export async function setKillSwitch(enabled: boolean) {
  killSwitchActive = Boolean(enabled);
  await chrome.storage.local.set({ [STORAGE_KEY_KILL]: killSwitchActive });
  if (killSwitchActive) {
    await abortAllActiveTabs();
  }
  broadcastState();
  return getBridgeState();
}

export async function updateLocalAllowlist(allowedDomains: string[]) {
  await loadStateFromStorage();
  if (pairedNode) {
    pairedNode = { ...pairedNode, allowedDomains };
    await chrome.storage.local.set({ [STORAGE_KEY_PAIRED]: pairedNode });
    broadcastState();
  }
  return getBridgeState();
}

export async function handleWatchdogAlarm(alarmName: string) {
  if (alarmName !== WATCHDOG_ALARM_NAME) return;
  await loadStateFromStorage();
  if (pairedNode && (!socket || !socket.connected)) {
    await connectBridge();
  } else if (socket?.connected) {
    await sendHeartbeat();
  }
}

export async function initBridgeOnWake() {
  await loadStateFromStorage();
  await ensureWatchdogAlarm();
  if (pairedNode) {
    await connectBridge();
  }
}
