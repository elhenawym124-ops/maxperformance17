import { isUrlAllowedForDomains } from './allowlist';

export interface IncomingBrowserCommand {
  commandId: string;
  actionType: string;
  tier: number;
  params?: Record<string, any>;
  allowedDomains?: string[];
  agentSlug?: string | null;
}

export interface BrowserCommandAck {
  ok: boolean;
  targetUrl?: string | null;
  data?: any;
  summary?: Record<string, any>;
  errorCode?: string | null;
  error?: string | null;
}

const DOM_ACTIONS = new Set([
  'read_page',
  'extract_table',
  'scroll_page',
  'wait_for_selector',
  'fill_input',
  'select_option',
  'click_element',
  'fill_and_click',
  'submit_form',
]);

export async function getAllowedTabsSummary(allowedDomains: string[]) {
  const tabs = await chrome.tabs.query({});
  return tabs
    .filter((t) => isUrlAllowedForDomains(t.url, allowedDomains))
    .map((t) => ({
    id: t.id,
    windowId: t.windowId,
    title: t.title || '',
    url: t.url || '',
    active: Boolean(t.active),
    pinned: Boolean(t.pinned),
  }));
}

async function resolveTargetTab(tabId?: number): Promise<chrome.tabs.Tab | null> {
  if (typeof tabId === 'number') {
    try {
      return await chrome.tabs.get(tabId);
    } catch {
      return null;
    }
  }
  const activeTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (activeTabs[0]) return activeTabs[0];
  const anyActive = await chrome.tabs.query({ active: true });
  return anyActive[0] || null;
}

async function ensureContentScriptAndSend(tabId: number, cmd: IncomingBrowserCommand): Promise<BrowserCommandAck> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
  } catch (err: any) {
    return {
      ok: false,
      errorCode: 'SCRIPT_INJECTION_FAILED',
      error: `Cannot inject DOM agent into tab ${tabId}: ${err?.message || err}`,
    };
  }

  return new Promise((resolve) => {
    chrome.tabs.sendMessage(
      tabId,
      {
        type: 'MAXP_DOM_CMD',
        payload: {
          commandId: cmd.commandId,
          actionType: cmd.actionType,
          params: cmd.params || {},
        },
      },
      (response) => {
        if (chrome.runtime.lastError) {
          resolve({
            ok: false,
            errorCode: 'TAB_MESSAGE_FAILED',
            error: chrome.runtime.lastError.message,
          });
          return;
        }
        resolve(response || { ok: false, errorCode: 'EMPTY_DOM_RESPONSE', error: 'No response from DOM agent' });
      }
    );
  });
}

export async function abortAllActiveTabs(commandId?: string) {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, { type: 'MAXP_DOM_ABORT', commandId }, () => {
          void chrome.runtime.lastError;
        });
      }
    }
  } catch {
    // ignore
  }
}

export async function dispatchTabOrDomCommand(
  cmd: IncomingBrowserCommand,
  localAllowedDomains: string[]
): Promise<BrowserCommandAck> {
  const serverAllowlist = Array.isArray(cmd.allowedDomains) ? cmd.allowedDomains : [];
  const isAllowed = (url?: string) =>
    isUrlAllowedForDomains(url, localAllowedDomains) && isUrlAllowedForDomains(url, serverAllowlist);
  const blocked = (action: string, url?: string): BrowserCommandAck => ({
    ok: false,
    targetUrl: url || null,
    errorCode: 'DOMAIN_NOT_ALLOWED',
    error: `Blocked ${action}: "${url || ''}" is not in allowedDomains`,
  });

  const params = cmd.params || {};

  switch (cmd.actionType) {
    case 'ping':
      return {
        ok: true,
        data: { pong: true, timestamp: Date.now() },
        summary: { pong: true },
      };

    case 'list_tabs': {
      const tabs = (await getAllowedTabsSummary(localAllowedDomains)).filter((t) => isAllowed(t.url));
      return {
        ok: true,
        data: { tabs, count: tabs.length },
        summary: { tabCount: tabs.length },
      };
    }

    case 'open_tab': {
      const targetUrl = String(params.url || '').trim();
      if (!isAllowed(targetUrl)) return blocked('open_tab', targetUrl);
      const created = await chrome.tabs.create({
        url: targetUrl,
        active: params.active !== false,
      });
      return {
        ok: true,
        targetUrl,
        data: { id: created.id, url: targetUrl, active: created.active },
        summary: { openedTabId: created.id },
      };
    }

    case 'focus_tab': {
      const tabId = Number(params.tabId);
      if (!Number.isFinite(tabId)) {
        return { ok: false, errorCode: 'INVALID_TAB_ID', error: 'tabId is required' };
      }
      const target = await resolveTargetTab(tabId);
      if (!isAllowed(target?.url)) return blocked('focus_tab', target?.url);
      const updated = await chrome.tabs.update(tabId, { active: true });
      if (updated?.windowId) {
        await chrome.windows.update(updated.windowId, { focused: true }).catch(() => {});
      }
      return {
        ok: true,
        targetUrl: updated?.url || null,
        data: { id: updated?.id, url: updated?.url, title: updated?.title },
      };
    }

    case 'close_tab': {
      const tabId = Number(params.tabId);
      if (!Number.isFinite(tabId)) {
        return { ok: false, errorCode: 'INVALID_TAB_ID', error: 'tabId is required' };
      }
      const target = await resolveTargetTab(tabId);
      if (!isAllowed(target?.url)) return blocked('close_tab', target?.url);
      await chrome.tabs.remove(tabId);
      return { ok: true, data: { closedTabId: tabId } };
    }

    case 'screenshot': {
      const tab = await resolveTargetTab(params.tabId ? Number(params.tabId) : undefined);
      if (!tab || !tab.id) {
        return { ok: false, errorCode: 'NO_ACTIVE_TAB', error: 'No target tab found' };
      }
      if (!isAllowed(tab.url)) return blocked('screenshot', tab.url);
      if (!tab.active) {
        return { ok: false, targetUrl: tab.url || null, errorCode: 'TAB_NOT_VISIBLE', error: 'Focus the tab before a screenshot' };
      }
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
        format: 'jpeg',
        quality: 65,
      });
      return {
        ok: true,
        targetUrl: tab.url || null,
        data: { dataUrl, tabId: tab.id, title: tab.title },
        summary: { bytes: dataUrl.length },
      };
    }

    default: {
      if (!DOM_ACTIONS.has(cmd.actionType)) {
        return {
          ok: false,
          errorCode: 'UNSUPPORTED_ACTION',
          error: `Unsupported command actionType: ${cmd.actionType}`,
        };
      }

      const tab = await resolveTargetTab(params.tabId ? Number(params.tabId) : undefined);
      if (!tab || !tab.id) {
        return { ok: false, errorCode: 'NO_ACTIVE_TAB', error: 'No target tab found' };
      }

      // Defense in depth: verify actual tab URL against allowlist BEFORE script injection
      if (!isAllowed(tab.url)) return blocked(cmd.actionType, tab.url);

      return ensureContentScriptAndSend(tab.id, cmd);
    }
  }
}
