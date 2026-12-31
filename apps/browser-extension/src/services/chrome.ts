import {
  BridgeRuntimeState,
  ExtensionSettings,
  PairedNodeState,
  TabContext,
  UserSession,
} from '../types/extension';

const DEFAULT_SETTINGS: ExtensionSettings = {
  serverUrl: 'https://maxp.online',
  selectedAgentSlug: 'executive-assistant-agent',
  includeTabContextByDefault: true,
};

const isChromeExtension = typeof chrome !== 'undefined' && !!chrome.storage?.local;

export const chromeStorage = {
  async getSettings(): Promise<ExtensionSettings> {
    if (isChromeExtension) {
      return new Promise((resolve) => {
        chrome.storage.local.get(['maxp_settings'], (result) => {
          resolve(result.maxp_settings || DEFAULT_SETTINGS);
        });
      });
    }
    const stored = localStorage.getItem('maxp_settings');
    return stored ? JSON.parse(stored) : DEFAULT_SETTINGS;
  },

  async saveSettings(settings: Partial<ExtensionSettings>): Promise<void> {
    const current = await this.getSettings();
    const updated = { ...current, ...settings };
    if (isChromeExtension) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ maxp_settings: updated }, () => resolve());
      });
    }
    localStorage.setItem('maxp_settings', JSON.stringify(updated));
  },

  async getSession(): Promise<UserSession | null> {
    if (isChromeExtension) {
      return new Promise((resolve) => {
        chrome.storage.local.get(['maxp_session'], (result) => {
          resolve(result.maxp_session || null);
        });
      });
    }
    const stored = localStorage.getItem('maxp_session');
    return stored ? JSON.parse(stored) : null;
  },

  async saveSession(session: UserSession | null): Promise<void> {
    if (isChromeExtension) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ maxp_session: session }, () => resolve());
      });
    }
    if (session) {
      localStorage.setItem('maxp_session', JSON.stringify(session));
    } else {
      localStorage.removeItem('maxp_session');
    }
  },
};

export const getActiveTabContext = async (): Promise<TabContext | null> => {
  if (typeof chrome !== 'undefined' && chrome.tabs?.query) {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const activeTab = tabs[0];
      if (activeTab && activeTab.url && !activeTab.url.startsWith('chrome://')) {
        return {
          title: activeTab.title || 'صفحة بدون عنوان',
          url: activeTab.url,
          favIconUrl: activeTab.favIconUrl,
        };
      }
    } catch {
      // In case activeTab permission is not granted or restricted URL
    }
  }

  // Fallback for local web development
  if (typeof window !== 'undefined') {
    return {
      title: document.title || 'MaxP Workspace',
      url: window.location.href,
    };
  }

  return null;
};

const EMPTY_BRIDGE_STATE: BridgeRuntimeState = {
  connected: false,
  killSwitchActive: false,
  sessionReplaced: false,
  lastHeartbeatAt: null,
  lastError: null,
  pairedNode: null,
  commandFeed: [],
};

const sendBridgeMessage = <T = BridgeRuntimeState>(message: Record<string, any>): Promise<T> => {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
    return Promise.resolve(EMPTY_BRIDGE_STATE as unknown as T);
  }
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (res) => {
      if (chrome.runtime.lastError || !res?.ok) {
        resolve(EMPTY_BRIDGE_STATE as unknown as T);
        return;
      }
      resolve(res.state as T);
    });
  });
};

export const bridgeRuntime = {
  getState: () => sendBridgeMessage({ type: 'BRIDGE_GET_STATE' }),
  connect: (pairedNode?: PairedNodeState | null, forceReconnect = false) =>
    sendBridgeMessage({ type: 'BRIDGE_CONNECT', pairedNode: pairedNode || null, forceReconnect }),
  disconnect: (clearPairedNode = false) =>
    sendBridgeMessage({ type: 'BRIDGE_DISCONNECT', clearPairedNode }),
  setKillSwitch: (enabled: boolean) =>
    sendBridgeMessage({ type: 'BRIDGE_SET_KILL_SWITCH', enabled }),
  updateAllowlist: (allowedDomains: string[]) =>
    sendBridgeMessage({ type: 'BRIDGE_UPDATE_ALLOWLIST', allowedDomains }),
  requestHostPermission: async (domain: string): Promise<boolean> => {
    if (typeof chrome === 'undefined' || !chrome.permissions?.request) return true;
    const clean = domain.replace(/^\*\./, '');
    const origins = clean.startsWith('localhost') || clean.startsWith('127.0.0.1')
      ? [`http://${clean}/*`]
      : [`https://${clean}/*`, `https://*.${clean}/*`];
    try {
      return await chrome.permissions.request({ origins });
    } catch {
      return false;
    }
  },
  onStateChange: (cb: (state: BridgeRuntimeState) => void) => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return () => {};
    const listener = (msg: any) => {
      if (msg?.type === 'BRIDGE_STATE_CHANGED' && msg.state) {
        cb(msg.state);
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  },
};
