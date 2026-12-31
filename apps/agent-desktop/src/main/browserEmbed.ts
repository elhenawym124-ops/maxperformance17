/**
 * Native Electron `WebContentsView` manager for the in-app Embedded Browser Pane (v4.1.0).
 *
 * Replaces `<webview>` (deprecated/high-risk surface such as CVE-2026-102676) with Chromium's
 * first-class `WebContentsView` composed by the main process:
 * - One persistent `WebContentsView` per `(scope, profileId)` using `persist:maxp-<scope>-<profileId>`.
 * - Zero preload script, strict `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, `webviewTag: false`.
 * - Shared live surface: when an AI agent acts on `(scope, profileId)`, `browserEngine.ts` drives
 *   this exact visible `WebContentsView` via Direct CDP (`webContents.debugger`).
 */
import { session as electronSession, WebContentsView } from 'electron';
import type { WebContents } from 'electron';
import { applySessionProxy, guardBrowserSession, validateBrowserUrl } from './browserGuard';
import { clearCdpCache, detachCdpDebugger, isScopeKillSwitchActive, snapshotAccessibilityTree } from './browserCdp';
import { browserProfileProxies } from './store';
import { getMainWindow, sendToRenderer } from './window';
import {
  IPC_EVENTS,
  type BrowserA11ySnapshot,
  type DesktopBrowserProfileInfo,
  type EmbeddedBrowserBounds,
  type EmbeddedBrowserState,
} from '../shared/contract';

interface EmbeddedViewEntry {
  key: string;
  scope: string;
  profileId: string;
  partition: string;
  view: WebContentsView;
  url: string;
  title: string;
  loading: boolean;
  canBack: boolean;
  canForward: boolean;
  agentBusy: boolean;
  lastUsedAt: number;
}

const MAX_EMBEDDED_VIEWS = 8;

const OAUTH_POPUP_HOSTS = [
  'accounts.google.com',
  'facebook.com',
  'www.facebook.com',
  'business.facebook.com',
  'login.microsoftonline.com',
  'appleid.apple.com',
];

const views = new Map<string, EmbeddedViewEntry>();
let activeKey: string | null = null;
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

function toState(entry: EmbeddedViewEntry): EmbeddedBrowserState {
  return {
    profileId: entry.profileId,
    partition: entry.partition,
    url: entry.url,
    title: entry.title,
    loading: entry.loading,
    canBack: entry.canBack,
    canForward: entry.canForward,
    proxyRules: browserProfileProxies.get(entry.scope, entry.profileId),
    killSwitchActive: isScopeKillSwitchActive(entry.scope),
    agentBusy: entry.agentBusy,
  };
}

function emitState(entry: EmbeddedViewEntry | null): void {
  if (!entry || activeKey !== entry.key) return;
  sendToRenderer(IPC_EVENTS.BROWSER_EMBED_STATE, toState(entry));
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

  const entry = activeKey ? views.get(activeKey) || null : null;
  const shouldShow =
    Boolean(entry) &&
    currentBounds.visible &&
    !overlayHidden &&
    currentBounds.width > 32 &&
    currentBounds.height > 32;

  const targetView = shouldShow && entry && !entry.view.webContents.isDestroyed() ? entry.view : null;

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

function destroyViewEntry(key: string): void {
  const entry = views.get(key);
  if (!entry) return;
  if (mountedView === entry.view) unmountCurrentView();
  views.delete(key);
  if (activeKey === key) activeKey = null;
  clearCdpCache(key);
  if (!entry.view.webContents.isDestroyed()) {
    detachCdpDebugger(entry.view.webContents);
    try {
      (entry.view.webContents as unknown as { close?: () => void }).close?.();
    } catch {
      // ignore
    }
  }
}

function evictIfNeeded(): void {
  if (views.size < MAX_EMBEDDED_VIEWS) return;
  let oldestKey: string | null = null;
  let oldestTime = Infinity;
  for (const [k, v] of views.entries()) {
    if (k === activeKey) continue;
    if (v.lastUsedAt < oldestTime) {
      oldestTime = v.lastUsedAt;
      oldestKey = k;
    }
  }
  if (oldestKey) destroyViewEntry(oldestKey);
}

function getOrCreateEmbeddedEntry(scope: string, rawProfileId?: string, initialUrl?: string): EmbeddedViewEntry {
  const profileId = sanitizeId(rawProfileId);
  const key = keyOf(scope, profileId);
  const existing = views.get(key);
  if (existing && !existing.view.webContents.isDestroyed()) {
    existing.lastUsedAt = Date.now();
    return existing;
  }

  evictIfNeeded();

  const partition = `persist:maxp-${scope}-${profileId}`;
  const ses = electronSession.fromPartition(partition);
  guardBrowserSession(ses);
  const savedProxy = browserProfileProxies.get(scope, profileId);
  void applySessionProxy(ses, savedProxy).catch(() => {});

  const safeStartUrl = (() => {
    try {
      return validateBrowserUrl(initialUrl || 'https://maxp.online');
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
  const entry: EmbeddedViewEntry = {
    key,
    scope,
    profileId,
    partition,
    view,
    url: safeStartUrl,
    title: 'المتصفح الحي',
    loading: true,
    canBack: false,
    canForward: false,
    agentBusy: false,
    lastUsedAt: Date.now(),
  };

  const syncMeta = () => {
    if (wc.isDestroyed()) return;
    entry.url = wc.getURL() || entry.url;
    entry.title = wc.getTitle() || entry.url || 'المتصفح الحي';
    entry.canBack = navCanBack(wc);
    entry.canForward = navCanForward(wc);
    emitState(entry);
  };

  wc.on('did-start-loading', () => {
    entry.loading = true;
    emitState(entry);
  });
  wc.on('did-stop-loading', () => {
    entry.loading = false;
    syncMeta();
  });
  wc.on('did-navigate', syncMeta);
  wc.on('did-navigate-in-page', syncMeta);
  wc.on('page-title-updated', (_e, title) => {
    entry.title = title;
    emitState(entry);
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
    // Allow OAuth popups in a guarded child window sharing the EXACT SAME isolated profile session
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
    void wc.loadURL(safePopup).catch(() => {});
    return { action: 'deny' };
  });

  views.set(key, entry);
  void wc.loadURL(safeStartUrl).catch(() => {});
  return entry;
}

export function attachEmbeddedBrowser(scope: string, rawProfileId?: string, initialUrl?: string): EmbeddedBrowserState {
  const entry = getOrCreateEmbeddedEntry(scope, rawProfileId, initialUrl);
  activeKey = entry.key;
  syncMountedView();
  emitState(entry);
  return toState(entry);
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
  const entry = activeKey ? views.get(activeKey) : null;
  if (!entry || entry.scope !== scope || entry.view.webContents.isDestroyed()) {
    throw new Error('لا توجد جلسة متصفح مدمجة نشطة');
  }
  entry.lastUsedAt = Date.now();
  entry.url = safeUrl;
  emitState(entry);
  await entry.view.webContents.loadURL(safeUrl).catch((err: { code?: string }) => {
    if (err?.code === 'ERR_ABORTED') return;
    if (err?.code === 'ERR_BLOCKED_BY_CLIENT') {
      throw new Error('الرابط يؤدي إلى عنوان داخلي ولا يُفتح في متصفح الوكيل');
    }
    throw err;
  });
  return entry.view.webContents.getURL() || safeUrl;
}

export function controlEmbeddedBrowser(scope: string, action: 'back' | 'forward' | 'reload' | 'stop'): void {
  const entry = activeKey ? views.get(activeKey) : null;
  if (!entry || entry.scope !== scope || entry.view.webContents.isDestroyed()) return;
  const wc = entry.view.webContents;
  if (action === 'back' && navCanBack(wc)) navGoBack(wc);
  else if (action === 'forward' && navCanForward(wc)) navGoForward(wc);
  else if (action === 'reload') wc.reload();
  else if (action === 'stop') wc.stop();
}

export async function captureEmbeddedBrowser(
  scope: string,
  rect?: { x: number; y: number; width: number; height: number },
): Promise<{ dataUrl: string; url: string; title: string }> {
  const entry = activeKey ? views.get(activeKey) : null;
  if (!entry || entry.scope !== scope || entry.view.webContents.isDestroyed()) {
    throw new Error('لا توجد صفحة مفتوحة في المتصفح المدمج');
  }
  const wc = entry.view.webContents;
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
    url: wc.getURL() || entry.url,
    title: wc.getTitle() || entry.title,
  };
}

export async function snapshotEmbeddedBrowser(
  scope: string,
  opts: { maxChars?: number; interactiveOnly?: boolean } = {},
): Promise<BrowserA11ySnapshot> {
  const entry = activeKey ? views.get(activeKey) : null;
  if (!entry || entry.scope !== scope || entry.view.webContents.isDestroyed()) {
    throw new Error('لا توجد صفحة مفتوحة في المتصفح المدمج');
  }
  return snapshotAccessibilityTree(scope, entry.profileId, entry.key, entry.view.webContents, opts);
}

/** Shared Human+Agent surface: lets `browserEngine.ts` drive the active visible `WebContentsView` directly! */
export function getEmbeddedWebContents(scope: string, rawProfileId?: string): { wc: WebContents; profileId: string; key: string } | null {
  const key = keyOf(scope, sanitizeId(rawProfileId));
  const entry = views.get(key);
  if (!entry || entry.view.webContents.isDestroyed()) return null;
  entry.lastUsedAt = Date.now();
  return { wc: entry.view.webContents, profileId: entry.profileId, key: entry.key };
}

export function setEmbeddedAgentBusy(scope: string, rawProfileId: string | undefined, busy: boolean): void {
  const entry = views.get(keyOf(scope, sanitizeId(rawProfileId)));
  if (!entry) return;
  entry.agentBusy = busy;
  emitState(entry);
}

export function notifyEmbeddedScopeState(scope: string): void {
  if (!activeKey) return;
  const entry = views.get(activeKey);
  if (entry && entry.scope === scope) emitState(entry);
}

export function reloadEmbeddedProfile(scope: string, rawProfileId: string): void {
  const entry = views.get(keyOf(scope, sanitizeId(rawProfileId)));
  if (entry && !entry.view.webContents.isDestroyed()) {
    entry.view.webContents.reload();
  }
}

export function listEmbeddedProfiles(scope: string): DesktopBrowserProfileInfo[] {
  const items: DesktopBrowserProfileInfo[] = [];
  for (const [key, entry] of views.entries()) {
    if (entry.view.webContents.isDestroyed()) {
      views.delete(key);
      continue;
    }
    if (entry.scope !== scope) continue;
    items.push({
      profileId: entry.profileId,
      partition: entry.partition,
      url: entry.view.webContents.getURL() || entry.url,
      title: entry.view.webContents.getTitle() || entry.title,
      proxyRules: browserProfileProxies.get(scope, entry.profileId),
      embedded: true,
    });
  }
  return items;
}

export function detachScopeDebuggers(scope: string): void {
  for (const entry of views.values()) {
    if (entry.scope === scope && !entry.view.webContents.isDestroyed()) {
      entry.agentBusy = false;
      detachCdpDebugger(entry.view.webContents);
    }
  }
  notifyEmbeddedScopeState(scope);
}

export function destroyEmbeddedViewsForScope(scope: string): void {
  for (const [key, entry] of [...views.entries()]) {
    if (entry.scope === scope) destroyViewEntry(key);
  }
}

export function destroyAllEmbeddedViews(): void {
  for (const key of [...views.keys()]) {
    destroyViewEntry(key);
  }
  activeKey = null;
  unmountCurrentView();
}
