import {
  connectBridge,
  disconnectBridge,
  getBridgeState,
  handleWatchdogAlarm,
  initBridgeOnWake,
  setKillSwitch,
  updateLocalAllowlist,
} from './bridge';
import { setupContextMenu, handleAgentPageCmd, handleAgentAbort } from './agentLocal';

// Configure toolbar icon click to open persistent Side Panel
chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
  setupContextMenu();
  void initBridgeOnWake();
});

chrome.runtime.onStartup.addListener(() => {
  void initBridgeOnWake();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  void handleWatchdogAlarm(alarm.name);
});

// Immediately attempt wake-up reconnect if already paired
void initBridgeOnWake();
setupContextMenu();

// Message channel between Side Panel UI / Content Script and Background Bridge
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message?.type;
  if (!type) return false;

  const isBridge = String(type).startsWith('BRIDGE_');
  const isAgent = String(type).startsWith('AGENT_');
  if (!isBridge && !isAgent) return false;

  // Local agent actions are only accepted from the extension's own pages (side panel /
  // options / popup), never from a content script running inside a web page.
  if (isAgent) {
    const senderUrl = String(sender?.url || '');
    const isExtensionPage = senderUrl === '' || senderUrl.startsWith(chrome.runtime.getURL(''));
    if (!isExtensionPage) {
      sendResponse({ ok: false, error: 'AGENT messages are only accepted from the extension UI' });
      return false;
    }
  }

  (async () => {
    if (isAgent) {
      switch (type) {
        case 'AGENT_PAGE_CMD':
          return handleAgentPageCmd(message.payload || {});
        case 'AGENT_ABORT':
          return handleAgentAbort();
        default:
          return { ok: false, error: `Unknown agent message: ${type}` };
      }
    }

    switch (type) {
      case 'BRIDGE_GET_STATE':
        await initBridgeOnWake();
        return getBridgeState();
      case 'BRIDGE_CONNECT':
        return connectBridge(message.pairedNode || null);
      case 'BRIDGE_DISCONNECT':
        return disconnectBridge(Boolean(message.clearPairedNode));
      case 'BRIDGE_SET_KILL_SWITCH':
        return setKillSwitch(Boolean(message.enabled));
      case 'BRIDGE_UPDATE_ALLOWLIST':
        return updateLocalAllowlist(Array.isArray(message.allowedDomains) ? message.allowedDomains : []);
      default:
        return getBridgeState();
    }
  })()
    .then((res) => sendResponse(isAgent ? { ok: true, ...(res || {}) } : { ok: true, state: res }))
    .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));

  return true;
});
