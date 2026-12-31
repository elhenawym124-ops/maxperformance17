import {
  BridgeRuntimeState,
  ExtensionSettings,
  PairedNodeState,
  Shortcut,
  TabContext,
  UserSession,
} from '../types/extension';
import { LAST_SESSION_KEY, PENDING_PROMPT_KEY, SHORTCUTS_KEY } from '../shared/constants';

const DEFAULT_SETTINGS: ExtensionSettings = {
  serverUrl: 'https://maxp.online',
  selectedAgentSlug: 'executive-assistant-agent',
  includeTabContextByDefault: true,
  agentSites: ['maxp.online'],
  approvalMode: 'ask',
  agentActionsEnabled: true,
};

const DEFAULT_SHORTCUTS: Shortcut[] = [
  { id: 'sc_summarize', name: 'تلخيص الصفحة', prompt: 'لخّص محتوى الصفحة المفتوحة في 5 نقاط مهمة لمتجري.' },
  { id: 'sc_products', name: 'استخراج المنتجات', prompt: 'استخرج من الصفحة المفتوحة أسماء المنتجات وأسعارها في جدول.' },
  { id: 'sc_reply', name: 'صياغة رد', prompt: 'صِغ رداً مهذباً ومختصراً مناسباً للنص الموجود في الصفحة.' },
];

export interface PendingPrompt {
  prompt: string;
  tabId: number | null;
  tabUrl: string;
  tabTitle: string;
  createdAt: number;
}

const isChromeExtension = typeof chrome !== 'undefined' && !!chrome.storage?.local;

export const chromeStorage = {
  async getSettings(): Promise<ExtensionSettings> {
    if (isChromeExtension) {
      return new Promise((resolve) => {
        chrome.storage.local.get(['maxp_settings'], (result) => {
          resolve({ ...DEFAULT_SETTINGS, ...(result.maxp_settings || {}) });
        });
      });
    }
    const stored = localStorage.getItem('maxp_settings');
    return stored ? { ...DEFAULT_SETTINGS, ...JSON.parse(stored) } : DEFAULT_SETTINGS;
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

  // ---- "/" shortcuts (saved prompts) ----
  async getShortcuts(): Promise<Shortcut[]> {
    if (!isChromeExtension) return DEFAULT_SHORTCUTS;
    return new Promise<Shortcut[]>((resolve) => {
      chrome.storage.local.get([SHORTCUTS_KEY], (result) => {
        const list = result[SHORTCUTS_KEY];
        resolve(Array.isArray(list) && list.length > 0 ? list : DEFAULT_SHORTCUTS);
      });
    });
  },

  async saveShortcuts(list: Shortcut[]): Promise<void> {
    if (!isChromeExtension) return;
    await new Promise<void>((resolve) => {
      chrome.storage.local.set({ [SHORTCUTS_KEY]: list }, () => resolve());
    });
  },

  // ---- last opened chat session (history is stored server-side) ----
  async getLastSession(): Promise<{ id: string; agentSlug?: string } | null> {
    if (!isChromeExtension) return null;
    return new Promise<{ id: string; agentSlug?: string } | null>((resolve) => {
      chrome.storage.local.get([LAST_SESSION_KEY], (result) => resolve(result[LAST_SESSION_KEY] || null));
    });
  },

  async saveLastSession(value: { id: string; agentSlug?: string } | null): Promise<void> {
    if (!isChromeExtension) return;
    await new Promise<void>((resolve) => {
      if (value) {
        chrome.storage.local.set({ [LAST_SESSION_KEY]: value }, () => resolve());
      } else {
        chrome.storage.local.remove(LAST_SESSION_KEY, () => resolve());
      }
    });
  },
};

export const getActiveTabContext = async (): Promise<TabContext | null> => {
  if (typeof chrome !== 'undefined' && chrome.tabs?.query) {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const activeTab = tabs[0];
      if (activeTab && activeTab.url && /^https?:\/\//i.test(activeTab.url)) {
        return {
          title: activeTab.title || 'صفحة بدون عنوان',
          url: activeTab.url,
          favIconUrl: activeTab.favIconUrl,
          tabId: activeTab.id,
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

/** Fires whenever the user switches tabs (or the active tab finishes loading) so the panel context stays fresh. */
export const onActiveTabChanged = (cb: (tab: TabContext | null) => void): (() => void) => {
  if (typeof chrome === 'undefined' || !chrome.tabs?.onActivated) return () => {};
  const push = () => {
    void getActiveTabContext().then(cb);
  };
  const onUpdated = (_id: number, info: chrome.tabs.TabChangeInfo) => {
    if (info.status === 'complete' || info.title !== undefined) push();
  };
  chrome.tabs.onActivated.addListener(push);
  chrome.tabs.onUpdated.addListener(onUpdated);
  return () => {
    chrome.tabs.onActivated.removeListener(push);
    chrome.tabs.onUpdated.removeListener(onUpdated);
  };
};

/** Takes (and clears) the prompt queued by the right-click context menu, if any. */
export const consumePendingPrompt = async (): Promise<PendingPrompt | null> => {
  if (!isChromeExtension || !chrome.storage?.session) return null;
  const got = await chrome.storage.session.get(PENDING_PROMPT_KEY);
  const value = got?.[PENDING_PROMPT_KEY] as PendingPrompt | undefined;
  if (!value?.prompt) return null;
  await chrome.storage.session.remove(PENDING_PROMPT_KEY);
  return value;
};

export const onPendingPrompt = (cb: (p: PendingPrompt) => void): (() => void) => {
  if (typeof chrome === 'undefined' || !chrome.storage?.session?.onChanged) return () => {};
  const listener = (changes: { [key: string]: chrome.storage.StorageChange }) => {
    const change = changes[PENDING_PROMPT_KEY];
    if (change?.newValue?.prompt) {
      void consumePendingPrompt().then((p) => {
        if (p) cb(p);
      });
    }
  };
  chrome.storage.session.onChanged.addListener(listener);
  return () => chrome.storage.session.onChanged.removeListener(listener);
};

/**
 * `tabs.captureVisibleTab` only works with `<all_urls>` or an activeTab grant (the panel is
 * normally opened via the toolbar icon, which grants activeTab). Prefer the silent paths and
 * only prompt for `<all_urls>` as a last resort — must be called from a user gesture.
 */
export const ensureScreenshotPermission = async (): Promise<boolean> => {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) return false;
  const origins = ['<all_urls>'];
  try {
    if (await chrome.permissions.contains({ origins })) return true;
  } catch {
    /* fall through */
  }
  try {
    await chrome.tabs.captureVisibleTab(chrome.windows.WINDOW_ID_CURRENT, { format: 'jpeg', quality: 40 });
    return true;
  } catch {
    /* activeTab not granted for the current tab */
  }
  try {
    return await chrome.permissions.request({ origins });
  } catch {
    return false;
  }
};

const EMPTY_BRIDGE_STATE: BridgeRuntimeState = {
  connected: false,
  killSwitchActive: false,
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
  connect: (pairedNode?: PairedNodeState | null) =>
    sendBridgeMessage({ type: 'BRIDGE_CONNECT', pairedNode: pairedNode || null }),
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
