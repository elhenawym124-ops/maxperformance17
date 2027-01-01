/**
 * Native Electron `WebContentsView` manager for the in-app Embedded Browser Pane (v4.4.0).
 *
 * Replaces `<webview>` with Chromium's first-class `WebContentsView` composed by the main process:
 * - Multi-Session Profiles: persistent `persist:maxp-<scope>-<profileId>` per client/workspace.
 * - Multi-Tab per Profile: up to 6 live tabs inside each isolated profile sharing that profile's cookies & proxy.
 * - Zero preload script, strict `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, `webviewTag: false`.
 * - Shared live surface: when an AI agent acts on `(scope, profileId)`, `browserEngine.ts` drives
 *   the active visible `WebContentsView` tab directly via Direct CDP (`webContents.debugger`).
 */
import { session as electronSession, shell, WebContentsView } from 'electron';
import type { WebContents } from 'electron';
import { randomBytes } from 'crypto';
import { existsSync } from 'fs';
import {
  applySessionProxy,
  detectLoginWall,
  getTrackedDownloadPath,
  guardBrowserSession,
  listSessionDownloads,
  trackSessionDownloads,
  validateBrowserUrl,
} from './browserGuard';
import {
  attachPageDiagnostics,
  clearCdpCache,
  detachCdpDebugger,
  isScopeKillSwitchActive,
  snapshotAccessibilityTree,
} from './browserCdp';
import {
  buildRecordedBatchSteps,
  clearBrowserRecording,
  getBrowserRecordingState,
  startBrowserRecording,
  stopBrowserRecording,
} from './browserRecorder';
import { browserProfileBookmarks, browserProfileMacros, browserProfileProxies, settings } from './store';
import { resolveVaultSecretForUrl } from './vault';
import { getMainWindow, sendToRenderer } from './window';
import {
  IPC_EVENTS,
  type BrowserA11ySnapshot,
  type BrowserBatchStep,
  type BrowserBookmark,
  type BrowserRecordingState,
  type DesktopBrowserProfileInfo,
  type EmbeddedBrowserBounds,
  type EmbeddedBrowserState,
  type EmbeddedBrowserTabSummary,
  type SavedBrowserMacro,
} from '../shared/contract';

interface EmbeddedTabEntry {
  id: string;
  view: WebContentsView;
  url: string;
  title: string;
  loading: boolean;
  canBack: boolean;
  canForward: boolean;
}

interface EmbeddedProfileGroup {
  key: string;
  scope: string;
  profileId: string;
  partition: string;
  tabs: EmbeddedTabEntry[];
  activeTabId: string;
  agentBusy: boolean;
  lastUsedAt: number;
}

const MAX_EMBEDDED_PROFILES = 8;
const MAX_TABS_PER_PROFILE = 6;

const OAUTH_POPUP_HOSTS = [
  'accounts.google.com',
  'facebook.com',
  'www.facebook.com',
  'business.facebook.com',
  'login.microsoftonline.com',
  'appleid.apple.com',
];

const profileGroups = new Map<string, EmbeddedProfileGroup>();
let activeProfileKey: string | null = null;
let mountedView: WebContentsView | null = null;
let overlayHidden = false;
let currentBounds: EmbeddedBrowserBounds = { x: 0, y: 0, width: 0, height: 0, visible: false };

function sanitizeId(raw: unknown): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'default';
}

const keyOf = (scope: string, profileId: string) => `${scope}:${sanitizeId(profileId)}`;

function navCanBack(wc: WebContents): boolean {
  const nav = (wc as unknown as { navigationHistory?: { canGoBack?: () => boolean } }).navigationHistory;
  if (nav && typeof nav.canGoBack === 'function') return Boolean(nav.canGoBack());
  return typeof (wc as unknown as { canGoBack?: () => boolean }).canGoBack === 'function'
    ? Boolean((wc as unknown as { canGoBack: () => boolean }).canGoBack())
    : false;
}

function navCanForward(wc: WebContents): boolean {
  const nav = (wc as unknown as { navigationHistory?: { canGoForward?: () => boolean } }).navigationHistory;
  if (nav && typeof nav.canGoForward === 'function') return Boolean(nav.canGoForward());
  return typeof (wc as unknown as { canGoForward?: () => boolean }).canGoForward === 'function'
    ? Boolean((wc as unknown as { canGoForward: () => boolean }).canGoForward())
    : false;
}

function navGoBack(wc: WebContents): void {
  const nav = (wc as unknown as { navigationHistory?: { goBack?: () => void } }).navigationHistory;
  if (nav && typeof nav.goBack === 'function') {
    nav.goBack();
    return;
  }
  (wc as unknown as { goBack?: () => void }).goBack?.();
}

function navGoForward(wc: WebContents): void {
  const nav = (wc as unknown as { navigationHistory?: { goForward?: () => void } }).navigationHistory;
  if (nav && typeof nav.goForward === 'function') {
    nav.goForward();
    return;
  }
  (wc as unknown as { goForward?: () => void }).goForward?.();
}

function getActiveTab(group: EmbeddedProfileGroup): EmbeddedTabEntry | null {
  return group.tabs.find((t) => t.id === group.activeTabId) || group.tabs[0] || null;
}

function toState(group: EmbeddedProfileGroup): EmbeddedBrowserState {
  const active = getActiveTab(group);
  const tabs: EmbeddedBrowserTabSummary[] = group.tabs.map((t) => ({
    id: t.id,
    title: t.title || 'تبويب جديد',
    url: t.url || '',
    loading: t.loading,
    active: t.id === active?.id,
  }));
  const activeUrl = active?.url || 'https://maxp.online/';
  const activeTitle = active?.title || 'المتصفح الحي';
  const wall = detectLoginWall(activeUrl, activeTitle);
  return {
    profileId: group.profileId,
    partition: group.partition,
    url: activeUrl,
    title: activeTitle,
    loading: Boolean(active?.loading),
    canBack: Boolean(active?.canBack),
    canForward: Boolean(active?.canForward),
    proxyRules: browserProfileProxies.get(group.scope, group.profileId),
    killSwitchActive: isScopeKillSwitchActive(group.scope),
    agentBusy: group.agentBusy,
    activeTabId: active?.id,
    tabs,
    bookmarks: browserProfileBookmarks.list(group.scope, group.profileId),
    downloads: listSessionDownloads(group.partition),
    recording: getBrowserRecordingState(group.scope, group.profileId),
    macros: browserProfileMacros.list(group.scope, group.profileId),
    loginRequired: wall.loginRequired,
    loginReason: wall.reason,
  };
}

function emitState(group: EmbeddedProfileGroup | null): void {
  if (!group || activeProfileKey !== group.key) return;
  sendToRenderer(IPC_EVENTS.BROWSER_EMBED_STATE, toState(group));
}

function unmountCurrentView(): void {
  const win = getMainWindow();
  if (mountedView && win && !win.isDestroyed()) {
    try {
      win.contentView.removeChildView(mountedView);
    } catch {
      // already detached
    }
  }
  mountedView = null;
}

function syncMountedView(): void {
  const win = getMainWindow();
  if (!win || win.isDestroyed()) {
    mountedView = null;
    return;
  }

  const group = activeProfileKey ? profileGroups.get(activeProfileKey) || null : null;
  const activeTab = group ? getActiveTab(group) : null;
  const shouldShow =
    Boolean(activeTab) &&
    currentBounds.visible &&
    !overlayHidden &&
    currentBounds.width > 32 &&
    currentBounds.height > 32;

  const targetView = shouldShow && activeTab && !activeTab.view.webContents.isDestroyed() ? activeTab.view : null;

  if (mountedView && mountedView !== targetView) {
    unmountCurrentView();
  }

  if (targetView) {
    if (mountedView !== targetView) {
      win.contentView.addChildView(targetView);
      mountedView = targetView;
    }
    targetView.setBounds({
      x: currentBounds.x,
      y: currentBounds.y,
      width: currentBounds.width,
      height: currentBounds.height,
    });
    if (typeof (targetView as unknown as { setVisible?: (v: boolean) => void }).setVisible === 'function') {
      (targetView as unknown as { setVisible: (v: boolean) => void }).setVisible(true);
    }
  }
}

function destroyTab(group: EmbeddedProfileGroup, tab: EmbeddedTabEntry): void {
  if (mountedView === tab.view) unmountCurrentView();
  clearCdpCache(`${group.key}::${tab.id}`);
  if (!tab.view.webContents.isDestroyed()) {
    detachCdpDebugger(tab.view.webContents);
    try {
      (tab.view.webContents as unknown as { close?: () => void }).close?.();
    } catch {
      // ignore
    }
  }
}

function destroyProfileGroup(key: string): void {
  const group = profileGroups.get(key);
  if (!group) return;
  for (const tab of group.tabs) destroyTab(group, tab);
  profileGroups.delete(key);
  if (activeProfileKey === key) activeProfileKey = null;
  clearCdpCache(key);
}

function evictProfileIfNeeded(): void {
  if (profileGroups.size < MAX_EMBEDDED_PROFILES) return;
  let oldestKey: string | null = null;
  let oldestTime = Infinity;
  for (const [k, g] of profileGroups.entries()) {
    if (k === activeProfileKey) continue;
    if (g.lastUsedAt < oldestTime) {
      oldestTime = g.lastUsedAt;
      oldestKey = k;
    }
  }
  if (oldestKey) destroyProfileGroup(oldestKey);
}

function createTabInGroup(group: EmbeddedProfileGroup, rawUrl?: string, activate = true): EmbeddedTabEntry {
  const ses = electronSession.fromPartition(group.partition);
  guardBrowserSession(ses);
  trackSessionDownloads(ses, group.partition, () => settings?.get?.()?.localWorkspacePath, () => {
    emitState(group);
  });
  const savedProxy = browserProfileProxies.get(group.scope, group.profileId);
  void applySessionProxy(ses, savedProxy).catch(() => {});

  const safeUrl = (() => {
    try {
      return validateBrowserUrl(rawUrl || 'https://maxp.online');
    } catch {
      return 'https://maxp.online/';
    }
  })();

  const view = new WebContentsView({
    webPreferences: {
      session: ses,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false,
      spellcheck: false,
    },
  });

  const wc = view.webContents;
  attachPageDiagnostics(wc);

  const tab: EmbeddedTabEntry = {
    id: `tab_${randomBytes(4).toString('hex')}`,
    view,
    url: safeUrl,
    title: 'جاري التحميل…',
    loading: true,
    canBack: false,
    canForward: false,
  };

  const syncMeta = () => {
    if (wc.isDestroyed()) return;
    tab.url = wc.getURL() || tab.url;
    tab.title = wc.getTitle() || tab.url || 'تبويب جديد';
    tab.canBack = navCanBack(wc);
    tab.canForward = navCanForward(wc);
    emitState(group);
  };

  wc.on('did-start-loading', () => {
    tab.loading = true;
    emitState(group);
  });
  wc.on('did-stop-loading', () => {
    tab.loading = false;
    syncMeta();
  });
  wc.on('did-navigate', syncMeta);
  wc.on('did-navigate-in-page', syncMeta);
  wc.on('page-title-updated', (_e, title) => {
    tab.title = title;
    emitState(group);
  });

  wc.setWindowOpenHandler(({ url: popupUrl }) => {
    let safePopup: string;
    try {
      safePopup = validateBrowserUrl(popupUrl);
    } catch {
      return { action: 'deny' };
    }
    let host = '';
    try {
      host = new URL(safePopup).hostname.toLowerCase();
    } catch {
      return { action: 'deny' };
    }
    if (OAUTH_POPUP_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 560,
          height: 700,
          autoHideMenuBar: true,
          webPreferences: {
            session: ses,
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: true,
            webviewTag: false,
          },
        },
      };
    }
    // Open external target=_blank links as a new tab inside the SAME isolated profile when room allows
    if (group.tabs.length < MAX_TABS_PER_PROFILE) {
      createTabInGroup(group, safePopup, true);
      syncMountedView();
      emitState(group);
    } else {
      void wc.loadURL(safePopup).catch(() => {});
    }
    return { action: 'deny' };
  });

  group.tabs.push(tab);
  if (activate || !group.activeTabId) {
    group.activeTabId = tab.id;
  }
  void wc.loadURL(safeUrl).catch(() => {});
  return tab;
}

function getOrCreateProfileGroup(scope: string, rawProfileId?: string, initialUrl?: string): EmbeddedProfileGroup {
  const profileId = sanitizeId(rawProfileId);
  const key = keyOf(scope, profileId);
  const existing = profileGroups.get(key);
  if (existing) {
    existing.tabs = existing.tabs.filter((t) => !t.view.webContents.isDestroyed());
    if (existing.tabs.length === 0) {
      createTabInGroup(existing, initialUrl, true);
    }
    existing.lastUsedAt = Date.now();
    return existing;
  }

  evictProfileIfNeeded();
  const partition = `persist:maxp-${scope}-${profileId}`;
  const group: EmbeddedProfileGroup = {
    key,
    scope,
    profileId,
    partition,
    tabs: [],
    activeTabId: '',
    agentBusy: false,
    lastUsedAt: Date.now(),
  };
  createTabInGroup(group, initialUrl, true);
  profileGroups.set(key, group);
  return group;
}

export function attachEmbeddedBrowser(scope: string, rawProfileId?: string, initialUrl?: string): EmbeddedBrowserState {
  const group = getOrCreateProfileGroup(scope, rawProfileId, initialUrl);
  activeProfileKey = group.key;
  syncMountedView();
  emitState(group);
  return toState(group);
}

export function newEmbeddedTab(scope: string, rawUrl?: string): EmbeddedBrowserState {
  const group = activeProfileKey ? profileGroups.get(activeProfileKey) : null;
  if (!group || group.scope !== scope) {
    throw new Error('لا توجد جلسة متصفح مدمجة نشطة');
  }
  if (group.tabs.length >= MAX_TABS_PER_PROFILE) {
    throw new Error(`الحد الأقصى للتبويبات في الجلسة الواحدة هو ${MAX_TABS_PER_PROFILE} تبويبات`);
  }
  group.lastUsedAt = Date.now();
  createTabInGroup(group, rawUrl || 'https://maxp.online', true);
  syncMountedView();
  emitState(group);
  return toState(group);
}

export function activateEmbeddedTab(scope: string, tabId: string): EmbeddedBrowserState {
  const group = activeProfileKey ? profileGroups.get(activeProfileKey) : null;
  if (!group || group.scope !== scope) {
    throw new Error('لا توجد جلسة متصفح مدمجة نشطة');
  }
  const found = group.tabs.find((t) => t.id === tabId && !t.view.webContents.isDestroyed());
  if (!found) {
    throw new Error('التبويب المطلوب غير موجود');
  }
  group.activeTabId = found.id;
  group.lastUsedAt = Date.now();
  syncMountedView();
  emitState(group);
  return toState(group);
}

export function closeEmbeddedTab(scope: string, tabId: string): EmbeddedBrowserState {
  const group = activeProfileKey ? profileGroups.get(activeProfileKey) : null;
  if (!group || group.scope !== scope) {
    throw new Error('لا توجد جلسة متصفح مدمجة نشطة');
  }
  const idx = group.tabs.findIndex((t) => t.id === tabId);
  if (idx === -1) return toState(group);

  const [removed] = group.tabs.splice(idx, 1);
  destroyTab(group, removed);

  if (group.tabs.length === 0) {
    createTabInGroup(group, 'https://maxp.online', true);
  } else if (group.activeTabId === tabId) {
    const nextIdx = Math.min(idx, group.tabs.length - 1);
    group.activeTabId = group.tabs[nextIdx].id;
  }

  syncMountedView();
  emitState(group);
  return toState(group);
}

export function setEmbeddedBrowserBounds(bounds: EmbeddedBrowserBounds): void {
  currentBounds = {
    x: Math.max(0, Math.round(bounds?.x || 0)),
    y: Math.max(0, Math.round(bounds?.y || 0)),
    width: Math.max(0, Math.round(bounds?.width || 0)),
    height: Math.max(0, Math.round(bounds?.height || 0)),
    visible: Boolean(bounds?.visible),
  };
  syncMountedView();
}

export function setEmbeddedOverlayHidden(hidden: boolean): void {
  overlayHidden = Boolean(hidden);
  syncMountedView();
}

export function detachEmbeddedBrowser(): void {
  currentBounds = { x: 0, y: 0, width: 0, height: 0, visible: false };
  unmountCurrentView();
}

export async function navigateEmbeddedBrowser(scope: string, rawUrl: string): Promise<string> {
  const safeUrl = validateBrowserUrl(rawUrl);
  const group = activeProfileKey ? profileGroups.get(activeProfileKey) : null;
  const tab = group && group.scope === scope ? getActiveTab(group) : null;
  if (!group || !tab || tab.view.webContents.isDestroyed()) {
    throw new Error('لا توجد جلسة متصفح مدمجة نشطة');
  }
  group.lastUsedAt = Date.now();
  tab.url = safeUrl;
  emitState(group);
  await tab.view.webContents.loadURL(safeUrl).catch((err: { code?: string }) => {
    if (err?.code === 'ERR_ABORTED') return;
    if (err?.code === 'ERR_BLOCKED_BY_CLIENT') {
      throw new Error('الرابط يؤدي إلى عنوان داخلي ولا يُفتح في متصفح الوكيل');
    }
    throw err;
  });
  return tab.view.webContents.getURL() || safeUrl;
}

export function controlEmbeddedBrowser(scope: string, action: 'back' | 'forward' | 'reload' | 'stop'): void {
  const group = activeProfileKey ? profileGroups.get(activeProfileKey) : null;
  const tab = group && group.scope === scope ? getActiveTab(group) : null;
  if (!tab || tab.view.webContents.isDestroyed()) return;
  const wc = tab.view.webContents;
  if (action === 'back' && navCanBack(wc)) navGoBack(wc);
  else if (action === 'forward' && navCanForward(wc)) navGoForward(wc);
  else if (action === 'reload') wc.reload();
  else if (action === 'stop') wc.stop();
}

export async function captureEmbeddedBrowser(
  scope: string,
  rect?: { x: number; y: number; width: number; height: number },
): Promise<{ dataUrl: string; url: string; title: string }> {
  const group = activeProfileKey ? profileGroups.get(activeProfileKey) : null;
  const tab = group && group.scope === scope ? getActiveTab(group) : null;
  if (!tab || tab.view.webContents.isDestroyed()) {
    throw new Error('لا توجد صفحة مفتوحة في المتصفح المدمج');
  }
  const wc = tab.view.webContents;
  const captureRect =
    rect && rect.width > 8 && rect.height > 8
      ? {
          x: Math.max(0, Math.round(rect.x)),
          y: Math.max(0, Math.round(rect.y)),
          width: Math.max(16, Math.round(rect.width)),
          height: Math.max(16, Math.round(rect.height)),
        }
      : undefined;
  const img = await wc.capturePage(captureRect);
  return {
    dataUrl: `data:image/jpeg;base64,${img.toJPEG(85).toString('base64')}`,
    url: wc.getURL() || tab.url,
    title: wc.getTitle() || tab.title,
  };
}

export async function snapshotEmbeddedBrowser(
  scope: string,
  opts: { maxChars?: number; interactiveOnly?: boolean } = {},
): Promise<BrowserA11ySnapshot> {
  const group = activeProfileKey ? profileGroups.get(activeProfileKey) : null;
  const tab = group && group.scope === scope ? getActiveTab(group) : null;
  if (!group || !tab || tab.view.webContents.isDestroyed()) {
    throw new Error('لا توجد صفحة مفتوحة في المتصفح المدمج');
  }
  return snapshotAccessibilityTree(scope, group.profileId, `${group.key}::${tab.id}`, tab.view.webContents, opts);
}

/**
 * Private main-process credential autofill into the active WebContentsView tab.
 * Passwords and TOTP codes stay inside the main process and are injected directly into DOM inputs
 * only after verifying the active page's hostname matches the saved vault item's origin.
 */
export async function autofillVaultInEmbeddedBrowser(
  scope: string,
  itemId: string,
): Promise<{ label: string; filledIdentifier: boolean; filledPassword: boolean; filledTotp: boolean }> {
  const group = activeProfileKey ? profileGroups.get(activeProfileKey) : null;
  const tab = group && group.scope === scope ? getActiveTab(group) : null;
  if (!group || !tab || tab.view.webContents.isDestroyed()) {
    throw new Error('افتح صفحة تسجيل الدخول في المتصفح المدمج أولًا');
  }
  const wc = tab.view.webContents;
  const currentUrl = wc.getURL() || tab.url;
  const secret = resolveVaultSecretForUrl(scope, itemId, currentUrl);

  const script = `(() => {
    const idVal = ${JSON.stringify(secret.identifier)};
    const pwVal = ${JSON.stringify(secret.password)};
    const otpVal = ${JSON.stringify(secret.totpCode ?? '')};
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    const fill = (el, val) => {
      if (!el || !val) return false;
      el.focus();
      if (setter) setter.call(el, val);
      else el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    };
    const visible = (el) => {
      if (!el || el.disabled || el.readOnly) return false;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden';
    };
    const inputs = Array.from(document.querySelectorAll('input')).filter(visible);
    const pwEl = inputs.find((i) => i.type === 'password');
    const idEl = inputs.find((i) => {
      if (i === pwEl) return false;
      const t = (i.type || 'text').toLowerCase();
      if (!['email', 'text', 'tel', 'username'].includes(t)) return false;
      const hint = ((i.name || '') + ' ' + (i.id || '') + ' ' + (i.autocomplete || '') + ' ' + (i.placeholder || '')).toLowerCase();
      return t === 'email' || /email|user|login|phone|mobile|account|id/.test(hint);
    }) || inputs.find((i) => i !== pwEl && ['text', 'email', 'tel'].includes((i.type || 'text').toLowerCase()));
    const otpEl = otpVal ? inputs.find((i) => {
      if (i === pwEl || i === idEl) return false;
      const hint = ((i.name || '') + ' ' + (i.id || '') + ' ' + (i.autocomplete || '') + ' ' + (i.placeholder || '')).toLowerCase();
      return i.autocomplete === 'one-time-code' || /otp|totp|2fa|mfa|code|verify|token/.test(hint);
    }) : null;
    return {
      filledIdentifier: fill(idEl, idVal),
      filledPassword: fill(pwEl, pwVal),
      filledTotp: fill(otpEl, otpVal),
    };
  })()`;

  const res = (await wc.executeJavaScript(script, true)) as {
    filledIdentifier: boolean;
    filledPassword: boolean;
    filledTotp: boolean;
  };
  return { label: secret.label, ...res };
}

/** Shared Human+Agent surface: lets `browserEngine.ts` drive the active visible `WebContentsView` tab directly. */
export function getEmbeddedWebContents(
  scope: string,
  rawProfileId?: string,
  rawTabId?: string,
): { wc: WebContents; profileId: string; key: string } | null {
  const group = profileGroups.get(keyOf(scope, sanitizeId(rawProfileId)));
  if (!group) return null;
  const tab = rawTabId ? group.tabs.find((t) => t.id === rawTabId) || getActiveTab(group) : getActiveTab(group);
  if (!tab || tab.view.webContents.isDestroyed()) return null;
  group.lastUsedAt = Date.now();
  return { wc: tab.view.webContents, profileId: group.profileId, key: `${group.key}::${tab.id}` };
}

export function setEmbeddedAgentBusy(scope: string, rawProfileId: string | undefined, busy: boolean): void {
  const group = profileGroups.get(keyOf(scope, sanitizeId(rawProfileId)));
  if (!group) return;
  group.agentBusy = busy;
  emitState(group);
}

export function notifyEmbeddedScopeState(scope: string): void {
  if (!activeProfileKey) return;
  const group = profileGroups.get(activeProfileKey);
  if (group && group.scope === scope) emitState(group);
}

export function reloadEmbeddedProfile(scope: string, rawProfileId: string): void {
  const group = profileGroups.get(keyOf(scope, sanitizeId(rawProfileId)));
  if (!group) return;
  for (const tab of group.tabs) {
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.reload();
  }
}

export function listEmbeddedProfiles(scope: string): DesktopBrowserProfileInfo[] {
  const items: DesktopBrowserProfileInfo[] = [];
  for (const [key, group] of profileGroups.entries()) {
    group.tabs = group.tabs.filter((t) => !t.view.webContents.isDestroyed());
    if (group.tabs.length === 0) {
      profileGroups.delete(key);
      continue;
    }
    if (group.scope !== scope) continue;
    const active = getActiveTab(group);
    items.push({
      profileId: group.profileId,
      partition: group.partition,
      url: active?.view.webContents.getURL() || active?.url || '',
      title: active?.view.webContents.getTitle() || active?.title || '',
      proxyRules: browserProfileProxies.get(scope, group.profileId),
      embedded: true,
    });
  }
  return items;
}

/** Lists tabs inside an embedded profile group (used by AI agents for multi-tab inspection). */
export function listProfileTabs(
  scope: string,
  rawProfileId?: string,
): { profileId: string; activeTabId: string; tabs: EmbeddedBrowserTabSummary[]; embedded: true } | null {
  const group = profileGroups.get(keyOf(scope, sanitizeId(rawProfileId)));
  if (!group) return null;
  group.tabs = group.tabs.filter((t) => !t.view.webContents.isDestroyed());
  if (!group.tabs.length) return null;
  const st = toState(group);
  return {
    profileId: group.profileId,
    activeTabId: st.activeTabId || group.tabs[0].id,
    tabs: st.tabs || [],
    embedded: true,
  };
}

/** Opens and activates a new tab inside an already-open embedded profile group (up to 6 tabs). */
export function openProfileTab(
  scope: string,
  rawProfileId?: string,
  rawUrl?: string,
): { profileId: string; tabId: string; activeTabId: string; tabs: EmbeddedBrowserTabSummary[]; url: string; title: string; wc: WebContents; embedded: true } | null {
  const group = profileGroups.get(keyOf(scope, sanitizeId(rawProfileId)));
  if (!group) return null;
  group.tabs = group.tabs.filter((t) => !t.view.webContents.isDestroyed());
  if (group.tabs.length >= MAX_TABS_PER_PROFILE) {
    throw new Error(`الحد الأقصى للتبويبات في الجلسة الواحدة هو ${MAX_TABS_PER_PROFILE} تبويبات`);
  }
  group.lastUsedAt = Date.now();
  const tab = createTabInGroup(group, rawUrl || 'https://maxp.online', true);
  syncMountedView();
  emitState(group);
  const st = toState(group);
  return {
    profileId: group.profileId,
    tabId: tab.id,
    activeTabId: tab.id,
    tabs: st.tabs || [],
    url: tab.url,
    title: tab.title,
    wc: tab.view.webContents,
    embedded: true,
  };
}

/** Switches the active tab inside an embedded profile group and updates the live UI strip. */
export function switchProfileTab(
  scope: string,
  rawProfileId: string | undefined,
  tabId: string,
): { profileId: string; activeTabId: string; tabs: EmbeddedBrowserTabSummary[]; url: string; title: string; embedded: true } | null {
  const group = profileGroups.get(keyOf(scope, sanitizeId(rawProfileId)));
  if (!group) return null;
  const found = group.tabs.find((t) => t.id === tabId && !t.view.webContents.isDestroyed());
  if (!found) {
    throw new Error(`التبويب «${tabId}» غير موجود في الجلسة «${group.profileId}»`);
  }
  group.activeTabId = found.id;
  group.lastUsedAt = Date.now();
  syncMountedView();
  emitState(group);
  const st = toState(group);
  return {
    profileId: group.profileId,
    activeTabId: found.id,
    tabs: st.tabs || [],
    url: found.view.webContents.getURL() || found.url,
    title: found.view.webContents.getTitle() || found.title,
    embedded: true,
  };
}

/** Closes a tab inside an embedded profile group and updates the live UI strip. */
export function closeProfileTab(
  scope: string,
  rawProfileId: string | undefined,
  tabId: string,
): { profileId: string; closed: boolean; activeTabId: string; tabs: EmbeddedBrowserTabSummary[]; embedded: true } | null {
  const group = profileGroups.get(keyOf(scope, sanitizeId(rawProfileId)));
  if (!group) return null;
  const idx = group.tabs.findIndex((t) => t.id === tabId);
  if (idx === -1) {
    const st = toState(group);
    return { profileId: group.profileId, closed: false, activeTabId: st.activeTabId || '', tabs: st.tabs || [], embedded: true };
  }
  const [removed] = group.tabs.splice(idx, 1);
  destroyTab(group, removed);
  if (group.tabs.length === 0) {
    createTabInGroup(group, 'https://maxp.online', true);
  } else if (group.activeTabId === tabId) {
    const nextIdx = Math.min(idx, group.tabs.length - 1);
    group.activeTabId = group.tabs[nextIdx].id;
  }
  syncMountedView();
  emitState(group);
  const st = toState(group);
  return {
    profileId: group.profileId,
    closed: true,
    activeTabId: st.activeTabId || '',
    tabs: st.tabs || [],
    embedded: true,
  };
}

export function detachScopeDebuggers(scope: string): void {
  for (const group of profileGroups.values()) {
    if (group.scope !== scope) continue;
    group.agentBusy = false;
    for (const tab of group.tabs) {
      if (!tab.view.webContents.isDestroyed()) detachCdpDebugger(tab.view.webContents);
    }
  }
  notifyEmbeddedScopeState(scope);
}

export function addEmbeddedBookmark(
  scope: string,
  rawProfileId: string,
  input: { label: string; url: string },
): BrowserBookmark[] {
  const profileId = sanitizeId(rawProfileId);
  const safeUrl = validateBrowserUrl(input.url);
  const bookmarks = browserProfileBookmarks.add(scope, profileId, { label: input.label, url: safeUrl });
  notifyEmbeddedScopeState(scope);
  return bookmarks;
}

export function removeEmbeddedBookmark(scope: string, rawProfileId: string, bookmarkId: string): BrowserBookmark[] {
  const profileId = sanitizeId(rawProfileId);
  const bookmarks = browserProfileBookmarks.remove(scope, profileId, String(bookmarkId || ''));
  notifyEmbeddedScopeState(scope);
  return bookmarks;
}

export function revealEmbeddedDownload(scope: string, rawProfileId: string, downloadId: string): boolean {
  const profileId = sanitizeId(rawProfileId);
  const partition = `persist:maxp-${scope}-${profileId}`;
  const fullPath = getTrackedDownloadPath(partition, String(downloadId || ''));
  if (!fullPath || !existsSync(fullPath)) return false;
  shell.showItemInFolder(fullPath);
  return true;
}

export function startEmbeddedRecording(scope: string): BrowserRecordingState {
  const group = activeProfileKey ? profileGroups.get(activeProfileKey) : null;
  const tab = group && group.scope === scope ? getActiveTab(group) : null;
  if (!group || !tab || tab.view.webContents.isDestroyed()) {
    throw new Error('لا توجد صفحة مفتوحة في المتصفح المدمج للتسجيل');
  }
  return startBrowserRecording(scope, group.profileId, tab.view.webContents, () => emitState(group));
}

export function stopEmbeddedRecording(scope: string): {
  recording: BrowserRecordingState;
  batchSteps: Array<Record<string, unknown>>;
} {
  const group = activeProfileKey ? profileGroups.get(activeProfileKey) : null;
  const profileId = group && group.scope === scope ? group.profileId : 'default';
  const recording = stopBrowserRecording(scope, profileId);
  if (group && group.scope === scope) emitState(group);
  return { recording, batchSteps: buildRecordedBatchSteps(recording.steps) };
}

export function clearEmbeddedRecording(scope: string): BrowserRecordingState {
  const group = activeProfileKey ? profileGroups.get(activeProfileKey) : null;
  const profileId = group && group.scope === scope ? group.profileId : 'default';
  const recording = clearBrowserRecording(scope, profileId);
  if (group && group.scope === scope) emitState(group);
  return recording;
}

export function saveEmbeddedMacro(
  scope: string,
  rawProfileId: string,
  name: string,
  explicitSteps?: BrowserBatchStep[],
): { macro: SavedBrowserMacro; macros: SavedBrowserMacro[] } {
  const profileId = sanitizeId(rawProfileId);
  const steps =
    Array.isArray(explicitSteps) && explicitSteps.length > 0
      ? explicitSteps
      : (buildRecordedBatchSteps(getBrowserRecordingState(scope, profileId).steps) as unknown as BrowserBatchStep[]);
  const macros = browserProfileMacros.save(scope, profileId, { name, steps });
  notifyEmbeddedScopeState(scope);
  return { macro: macros[0], macros };
}

export function deleteEmbeddedMacro(scope: string, rawProfileId: string, macroId: string): SavedBrowserMacro[] {
  const profileId = sanitizeId(rawProfileId);
  const macros = browserProfileMacros.remove(scope, profileId, String(macroId || ''));
  notifyEmbeddedScopeState(scope);
  return macros;
}

export function destroyEmbeddedViewsForScope(scope: string): void {
  for (const [key, group] of [...profileGroups.entries()]) {
    if (group.scope === scope) destroyProfileGroup(key);
  }
}

export function destroyAllEmbeddedViews(): void {
  for (const key of [...profileGroups.keys()]) {
    destroyProfileGroup(key);
  }
  activeProfileKey = null;
  unmountCurrentView();
}
