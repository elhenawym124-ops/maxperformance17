import {
  connectBridge,
  disconnectBridge,
  getBridgeState,
  handleWatchdogAlarm,
  initBridgeOnWake,
  setKillSwitch,
  updateLocalAllowlist,
} from './bridge';

// Configure toolbar icon click to open persistent Side Panel
chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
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

// Message channel between Side Panel UI / Content Script and Background Bridge
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message?.type;
  if (!type || !String(type).startsWith('BRIDGE_')) return false;

  (async () => {
    switch (type) {
      case 'BRIDGE_GET_STATE':
        await initBridgeOnWake();
        return getBridgeState();
      case 'BRIDGE_CONNECT':
        return connectBridge(message.pairedNode || null, { forceReconnect: Boolean(message.forceReconnect) });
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
    .then((state) => sendResponse({ ok: true, state }))
    .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));

  return true;
});
