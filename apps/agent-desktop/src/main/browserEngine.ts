/**
 * Client-Isolated Browser Engine for MaxP Agent Studio (v4.3.0).
 *
 * Uses Electron's native Chromium (`WebContentsView` for in-app embedded sessions +
 * `BrowserWindow` for popped-out/background sessions) with persistent per-client
 * storage partitions (`persist:maxp-<scope>-<safeId>`) so each agency client
 * gets isolated cookies, sessions, localStorage, and optional standard Proxy rules
 * with zero cross-contamination (Meta Ads Manager, TikTok Ads, Google Ads, Amazon Seller Central).
 *
 * Capabilities:
 * - Direct CDP (`webContents.debugger`) Accessibility Tree (`@e1, @e2...`) snapshots (2-5KB)
 *   with hidden-DOM Prompt-Injection stripping and automatic sensitive field redaction.
 * - Real CDP `Input.dispatchMouseEvent` / `Input.insertText` for React/SPA reliability.
 * - Vision coordinate fallback (`act_coords` + `screenshot`) when semantic markup is absent.
 * - Shared Human+Agent surface: drives the live embedded `WebContentsView` with Live Takeover & Handback.
 * - Instant Kill Switch (`setBrowserKillSwitch`) aborts and detaches CDP immediately.
 */
import { app, BrowserWindow, session as electronSession, webContents } from 'electron';
import type { WebContents } from 'electron';
import { randomUUID } from 'crypto';
import { readdir, rm, stat } from 'fs/promises';
import path from 'path';
import { bus } from './bus';
import {
  applySessionProxy,
  detectLoginWall,
  guardBrowserSession,
  listSessionDownloads,
  markPartitionAgentActive,
  trackSessionDownloads,
  validateBrowserUrl,
  validateProxyRules,
} from './browserGuard';
import { ALLOWED_UPLOAD_EXTENSIONS, resolveAuthorizedWorkspaceFile } from './localWorkspace';
import {
  actByCoordinatesCdp,
  assertScopeNotAborted,
  attachPageDiagnostics,
  buildAutoVerify,
  capturePageJpegWithFallback,
  captureScreenshotWithSomCdp,
  clearCdpCache,
  clickCdp,
  detachCdpDebugger,
  hasCdpDebugger,
  hoverCdp,
  isScopeKillSwitchActive,
  pressKeyCdp,
  scrollCdp,
  selectCdp,
  setScopeKillSwitch,
  snapshotAccessibilityTree,
  typeCdp,
  uploadFilesCdp,
  waitForNetworkIdleCdp,
} from './browserCdp';
import {
  closeProfileTab,
  destroyAllEmbeddedViews,
  detachScopeDebuggers,
  getEmbeddedWebContents,
  listEmbeddedProfiles,
  listProfileTabs,
  notifyEmbeddedScopeState,
  openProfileTab,
  reloadEmbeddedProfile,
  setEmbeddedAgentBusy,
  switchProfileTab,
} from './browserEmbed';
import { browserProfileMacros, browserProfileProxies, settings } from './store';
import type {
  BrowserA11yRef,
  BrowserActionVerify,
  BrowserAgentActivityPayload,
  BrowserBatchStep,
  BrowserDownloadRecord,
  BrowserOtpRequest,
  DesktopBrowserProfileInfo,
  EmbeddedBrowserTabSummary,
} from '../shared/contract';

const MAX_PROFILES = 12;
const NAV_TIMEOUT_MS = 25_000;
const MAX_WAIT_MS = 10_000;
const MAX_BATCH_STEPS = 16;
const OTP_TIMEOUT_MS = 180_000;

interface PendingOtp {
  resolve: (code: string | null) => void;
  timer: NodeJS.Timeout;
}
const pendingOtps = new Map<string, PendingOtp>();

/** Delivers the user's private OTP code directly to the waiting browser automation without exposing it to the AI model. */
export function submitBrowserOtp(requestId: string, code: string | null): boolean {
  const entry = pendingOtps.get(requestId);
  if (!entry) return false;
  clearTimeout(entry.timer);
  pendingOtps.delete(requestId);
  entry.resolve(code);
  return true;
}

export function cancelAllPendingOtps(): void {
  for (const [id, entry] of pendingOtps.entries()) {
    clearTimeout(entry.timer);
    entry.resolve(null);
    pendingOtps.delete(id);
  }
}

interface ManagedBrowserProfile {
  scope: string;
  profileId: string;
  tabId?: string;
  partition: string;
  window: BrowserWindow;
  lastUsedAt: number;
}

const profiles = new Map<string, ManagedBrowserProfile>();
const embeddedGuests = new Map<string, number>();
const takeoverMap = new Map<string, { paused: boolean; waiters: Array<() => void> }>();
const keyOf = (scope: string, profileId: string, tabId?: string) =>
  tabId ? `${scope}:${profileId}::${sanitizeProfileId(tabId).slice(0, 24)}` : `${scope}:${profileId}`;

function emitAgentActivity(payload: BrowserAgentActivityPayload): void {
  bus.emit('browser:agent-activity', payload);
}

/** Legacy compatibility hook for registering an external guest id (native WebContentsView is registered automatically via browserEmbed). */
export function registerEmbeddedGuest(scope: string, rawProfileId: string, guestId: number | null): boolean {
  const profileId = sanitizeProfileId(rawProfileId);
  const k = keyOf(scope, profileId);
  if (guestId === null) {
    embeddedGuests.delete(k);
    setBrowserTakeover(scope, profileId, false);
    return false;
  }
  const guest = webContents.fromId(guestId);
  if (!guest || guest.isDestroyed()) return false;
  embeddedGuests.set(k, guestId);
  guest.once('destroyed', () => {
    if (embeddedGuests.get(k) === guestId) embeddedGuests.delete(k);
    setBrowserTakeover(scope, profileId, false);
  });
  return true;
}

/** Pauses or resumes agent automation on a profile so the user can take over live and hand back cleanly. */
export function setBrowserTakeover(scope: string, rawProfileId: string, paused: boolean): boolean {
  const profileId = sanitizeProfileId(rawProfileId);
  const k = keyOf(scope, profileId);
  const existing = takeoverMap.get(k);
  if (paused) {
    takeoverMap.set(k, { paused: true, waiters: existing?.waiters ?? [] });
    emitAgentActivity({ profileId, action: 'takeover', state: 'paused_for_user' });
    return true;
  }
  if (existing) {
    existing.paused = false;
    const list = existing.waiters.splice(0);
    takeoverMap.delete(k);
    for (const resume of list) resume();
  }
  emitAgentActivity({ profileId, action: 'handback', state: 'idle' });
  return false;
}

async function waitIfUserTookOver(scope: string, profileId: string): Promise<void> {
  const k = keyOf(scope, profileId);
  const entry = takeoverMap.get(k);
  if (!entry?.paused) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, OTP_TIMEOUT_MS);
    entry.waiters.push(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/** Sanitizes a client/profile identifier into a safe Electron partition suffix. */
export function sanitizeProfileId(raw: unknown): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'default';
}

/**
 * Returns the guarded persistent Electron partition for a client profile.
 * Applies SSRF/permission lockdown, clean Chrome UA, and saved optional per-profile proxy.
 */
export function getEmbedPartition(scope: string, rawProfileId?: string): { profileId: string; partition: string } {
  const profileId = sanitizeProfileId(rawProfileId);
  const partition = `persist:maxp-${scope}-${profileId}`;
  const ses = electronSession.fromPartition(partition);
  guardBrowserSession(ses);
  const savedProxy = browserProfileProxies.get(scope, profileId);
  void applySessionProxy(ses, savedProxy).catch(() => {});
  return { profileId, partition };
}

/** Updates or clears optional standard proxy rules on a client profile's isolated session. */
export async function setBrowserProfileProxy(
  scope: string,
  rawProfileId: string,
  rawProxyRules: string | null,
): Promise<{ profileId: string; proxyRules: string | null }> {
  const profileId = sanitizeProfileId(rawProfileId);
  const validated = validateProxyRules(rawProxyRules);
  browserProfileProxies.set(scope, profileId, validated);
  const partition = `persist:maxp-${scope}-${profileId}`;
  const ses = electronSession.fromPartition(partition);
  guardBrowserSession(ses);
  await applySessionProxy(ses, validated);
  notifyEmbeddedScopeState(scope);
  return { profileId, proxyRules: validated };
}

/** Wipes cookies, cache, and storage for one isolated profile only. */
export async function clearBrowserProfileData(scope: string, rawProfileId: string): Promise<{ profileId: string; cleared: boolean }> {
  const profileId = sanitizeProfileId(rawProfileId);
  const partition = `persist:maxp-${scope}-${profileId}`;
  const ses = electronSession.fromPartition(partition);
  await ses.clearStorageData();
  await ses.clearCache();
  await ses.clearAuthCache();
  reloadEmbeddedProfile(scope, profileId);
  return { profileId, cleared: true };
}

/** Arms or disarms the instant Kill Switch for all browser automation under a company scope. */
export function setBrowserKillSwitch(scope: string, enabled: boolean): boolean {
  const next = Boolean(enabled);
  setScopeKillSwitch(scope, next);
  if (next) {
    detachScopeDebuggers(scope);
    for (const entry of profiles.values()) {
      if (entry.scope === scope && !entry.window.isDestroyed()) {
        detachCdpDebugger(entry.window.webContents);
      }
    }
  } else {
    notifyEmbeddedScopeState(scope);
  }
  return isScopeKillSwitchActive(scope);
}

function getOrCreateProfile(scope: string, rawProfileId?: string, show = true, rawTabId?: string): ManagedBrowserProfile {
  const profileId = sanitizeProfileId(rawProfileId);
  const tabId = rawTabId ? sanitizeProfileId(rawTabId).slice(0, 24) : undefined;
  const key = keyOf(scope, profileId, tabId);
  const existing = profiles.get(key);
  if (existing && !existing.window.isDestroyed()) {
    existing.lastUsedAt = Date.now();
    if (show && !existing.window.isVisible()) existing.window.show();
    return existing;
  }

  if (profiles.size >= MAX_PROFILES) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [k, p] of profiles.entries()) {
      if (p.lastUsedAt < oldestTime) {
        oldestTime = p.lastUsedAt;
        oldestKey = k;
      }
    }
    if (oldestKey) closeProfileWindow(oldestKey);
  }

  const partition = `persist:maxp-${scope}-${profileId}`;
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    show,
    title: tabId ? `MaxP Browser · ${profileId} (${tabId})` : `MaxP Browser · ${profileId}`,
    autoHideMenuBar: true,
    webPreferences: {
      partition,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      spellcheck: false,
    },
  });

  guardBrowserSession(win.webContents.session);
  trackSessionDownloads(win.webContents.session, partition, () => settings?.get?.()?.localWorkspacePath);
  attachPageDiagnostics(win.webContents);
  const savedProxy = browserProfileProxies.get(scope, profileId);
  void applySessionProxy(win.webContents.session, savedProxy).catch(() => {});

  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const safe = validateBrowserUrl(url);
      void win.loadURL(safe);
    } catch {
      // block disallowed popup scheme/host
    }
    return { action: 'deny' };
  });

  const entry: ManagedBrowserProfile = {
    scope,
    profileId,
    tabId,
    partition,
    window: win,
    lastUsedAt: Date.now(),
  };

  win.on('closed', () => {
    clearCdpCache(key);
    if (profiles.get(key) === entry) profiles.delete(key);
  });

  profiles.set(key, entry);
  return entry;
}

interface ResolvedTarget {
  profileId: string;
  cacheKey: string;
  wc: WebContents;
  embedded: boolean;
}

/** Prefers the live in-app embedded `WebContentsView` for `(scope, profileId, tabId)` when open, else standalone window. */
function resolveTarget(scope: string, rawProfileId?: string, rawTabId?: string): ResolvedTarget {
  const profileId = sanitizeProfileId(rawProfileId);
  const embedded = getEmbeddedWebContents(scope, profileId, rawTabId);
  if (embedded) {
    return { profileId: embedded.profileId, cacheKey: embedded.key, wc: embedded.wc, embedded: true };
  }
  if (!rawTabId) {
    const guestId = embeddedGuests.get(keyOf(scope, profileId));
    if (guestId) {
      const guest = webContents.fromId(guestId);
      if (guest && !guest.isDestroyed()) {
        return { profileId, cacheKey: keyOf(scope, profileId), wc: guest, embedded: true };
      }
      embeddedGuests.delete(keyOf(scope, profileId));
    }
  }
  const key = keyOf(scope, profileId, rawTabId);
  const profile = profiles.get(key);
  if (!profile || profile.window.isDestroyed()) {
    throw new Error(`لا توجد نافذة متصفح مفتوحة للبروفايل «${profileId}» — افتح رابطاً أولاً.`);
  }
  profile.lastUsedAt = Date.now();
  return { profileId: profile.profileId, cacheKey: key, wc: profile.window.webContents, embedded: false };
}

async function withAgentDrive<T>(scope: string, target: ResolvedTarget, actionLabel: string, fn: () => Promise<T>): Promise<T> {
  assertScopeNotAborted(scope);
  await waitIfUserTookOver(scope, target.profileId);
  assertScopeNotAborted(scope);
  markPartitionAgentActive(`persist:maxp-${scope}-${target.profileId}`);
  if (target.embedded) setEmbeddedAgentBusy(scope, target.profileId, true);
  emitAgentActivity({ profileId: target.profileId, action: actionLabel, state: 'driving' });
  try {
    return await fn();
  } finally {
    markPartitionAgentActive(`persist:maxp-${scope}-${target.profileId}`);
    if (target.embedded) setEmbeddedAgentBusy(scope, target.profileId, false);
    const paused = takeoverMap.get(keyOf(scope, target.profileId))?.paused;
    emitAgentActivity({
      profileId: target.profileId,
      action: actionLabel,
      state: paused ? 'paused_for_user' : 'idle',
    });
  }
}

async function loadUrlWithTimeout(wc: WebContents, url: string): Promise<void> {
  await Promise.race([
    wc.loadURL(url).catch((err: { code?: string }) => {
      if (err.code === 'ERR_ABORTED') return;
      throw err.code === 'ERR_BLOCKED_BY_CLIENT'
        ? new Error('الرابط غير موجود أو يؤدي إلى عنوان داخلي، ولا يُفتح في متصفح الوكيل')
        : err;
    }),
    new Promise<void>((_res, rej) =>
      setTimeout(() => rej(new Error('انتهت مهلة تحميل الصفحة في المتصفح')), NAV_TIMEOUT_MS),
    ),
  ]);
  await new Promise((r) => setTimeout(r, 500));
}

export async function openBrowserUrl(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  url: string;
  show?: boolean;
  popout?: boolean;
}): Promise<{ profileId: string; url: string; title: string; embedded?: boolean; loginRequired?: boolean; loginReason?: string | null }> {
  assertScopeNotAborted(opts.scope);
  const safeUrl = validateBrowserUrl(opts.url);
  const profileId = sanitizeProfileId(opts.profileId);
  await waitIfUserTookOver(opts.scope, profileId);

  // Unified Human+Agent surface: if the user already has this isolated profile open inside
  // the in-app embedded WebContentsView (and popout was not explicitly requested), navigate it directly.
  if (!opts.popout) {
    const embedded = getEmbeddedWebContents(opts.scope, profileId, opts.tabId);
    if (embedded) {
      await loadUrlWithTimeout(embedded.wc, safeUrl);
      const url = embedded.wc.getURL();
      const title = embedded.wc.getTitle();
      const wall = detectLoginWall(url, title);
      return {
        profileId: embedded.profileId,
        url,
        title,
        embedded: true,
        ...(wall.loginRequired ? { loginRequired: true, loginReason: wall.reason } : {}),
      };
    }
  }

  const profile = getOrCreateProfile(opts.scope, profileId, opts.show !== false, opts.tabId);
  await loadUrlWithTimeout(profile.window.webContents, safeUrl);
  const url = profile.window.webContents.getURL();
  const title = profile.window.webContents.getTitle();
  const wall = detectLoginWall(url, title);
  return {
    profileId: profile.profileId,
    url,
    title,
    ...(wall.loginRequired ? { loginRequired: true, loginReason: wall.reason } : {}),
  };
}

export async function snapshotBrowserPage(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  maxTextChars?: number;
  maxElements?: number;
  interactiveOnly?: boolean;
}): Promise<{
  profileId: string;
  url: string;
  title: string;
  text: string;
  treeText?: string;
  snapshotId?: string;
  refs?: BrowserA11yRef[];
  redactedFieldCount?: number;
  strippedHiddenCount?: number;
  engine?: 'cdp-a11y' | 'dom-fallback';
  elements: Array<{
    index: number;
    ref?: string;
    tag: string;
    role: string;
    text: string;
    name: string;
    placeholder: string;
    href: string;
    selector: string;
  }>;
}> {
  const target = resolveTarget(opts.scope, opts.profileId, opts.tabId);
  return withAgentDrive(opts.scope, target, 'snapshot', async () => {
    const maxText = Math.max(500, Math.min(Number(opts.maxTextChars) || 6000, 16_000));
    const maxEls = Math.max(10, Math.min(Number(opts.maxElements) || 80, 160));

    if (hasCdpDebugger(target.wc)) {
      const snap = await snapshotAccessibilityTree(opts.scope, target.profileId, target.cacheKey, target.wc, {
        maxChars: maxText,
        maxRefs: maxEls,
        interactiveOnly: opts.interactiveOnly,
      });
      return {
        profileId: snap.profileId,
        url: snap.url,
        title: snap.title,
        text: snap.treeText,
        treeText: snap.treeText,
        snapshotId: snap.snapshotId,
        refs: snap.refs,
        redactedFieldCount: snap.redactedFieldCount,
        strippedHiddenCount: snap.strippedHiddenCount,
        engine: 'cdp-a11y',
        elements: snap.refs.map((r, i) => ({
          index: i + 1,
          ref: r.ref,
          tag: r.role,
          role: r.role,
          text: r.name,
          name: r.name,
          placeholder: r.description || '',
          href: '',
          selector: r.ref,
        })),
      };
    }

    const data = await target.wc.executeJavaScript(
      `(() => {
        const clean = (s, n) => String(s || '').replace(/\\s+/g, ' ').trim().slice(0, n);
        const isVisible = (el) => {
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return false;
          const st = window.getComputedStyle(el);
          return st.visibility !== 'hidden' && st.display !== 'none';
        };
        const nodes = Array.from(document.querySelectorAll('a,button,input,textarea,select,[role="button"],[role="textbox"],[contenteditable="true"]'));
        const elements = [];
        let idx = 0;
        for (const el of nodes) {
          if (elements.length >= ${maxEls}) break;
          if (!isVisible(el)) continue;
          idx += 1;
          const sensitive = (el.type || '').toLowerCase() === 'password';
          elements.push({
            index: idx,
            ref: '@e' + idx,
            tag: el.tagName.toLowerCase(),
            role: clean(el.getAttribute('role') || '', 30),
            text: sensitive ? '[REDACTED]' : clean(el.innerText || el.value || el.getAttribute('aria-label') || '', 100),
            name: clean(el.getAttribute('name') || '', 50),
            placeholder: clean(el.getAttribute('placeholder') || '', 60),
            href: clean(el.getAttribute('href') || '', 200),
            selector: el.id ? '#' + CSS.escape(el.id) : el.tagName.toLowerCase(),
          });
        }
        return {
          url: window.location.href,
          title: document.title || '',
          text: clean(document.body ? document.body.innerText : '', ${maxText}),
          elements,
        };
      })()`,
      true,
    );
    return { profileId: target.profileId, engine: 'dom-fallback', ...data };
  });
}

export async function clickBrowserElement(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  ref?: string;
  selector?: string;
  text?: string;
  index?: number;
}): Promise<{ profileId: string; clicked: boolean; target: string; url: string; verify?: BrowserActionVerify }> {
  const target = resolveTarget(opts.scope, opts.profileId, opts.tabId);
  return withAgentDrive(opts.scope, target, 'click', async () => {
    const startedAt = Date.now();
    const urlBefore = target.wc.getURL();
    const refCandidate =
      opts.ref || (typeof opts.selector === 'string' && /^@e\d+$/i.test(opts.selector.trim()) ? opts.selector.trim() : undefined);

    if (hasCdpDebugger(target.wc)) {
      const cdpRes = await clickCdp(opts.scope, target.cacheKey, target.wc, {
        ref: refCandidate,
        selector: refCandidate ? undefined : opts.selector,
        text: opts.text,
        index: opts.index,
      });
      if (cdpRes.clicked) {
        await new Promise((r) => setTimeout(r, 350));
        return {
          profileId: target.profileId,
          clicked: true,
          target: cdpRes.target,
          url: target.wc.getURL(),
          verify: buildAutoVerify(target.wc, urlBefore, startedAt),
        };
      }
      if (refCandidate) {
        return {
          profileId: target.profileId,
          clicked: false,
          target: '',
          url: target.wc.getURL(),
          verify: buildAutoVerify(target.wc, urlBefore, startedAt),
        };
      }
    }

    const selectorJson = JSON.stringify(opts.selector || '');
    const textJson = JSON.stringify(opts.text || '');
    const indexNum = Number.isInteger(opts.index) ? Number(opts.index) : 0;
    const res = await target.wc.executeJavaScript(
      `(() => {
        const sel = ${selectorJson};
        const txt = ${textJson}.trim().toLowerCase();
        const idx = ${indexNum};
        let el = sel ? document.querySelector(sel) : null;
        if (!el && idx > 0) {
          const nodes = Array.from(document.querySelectorAll('a,button,input,textarea,select,[role="button"],[role="textbox"],[contenteditable="true"]'))
            .filter((n) => { const r = n.getBoundingClientRect(); const s = getComputedStyle(n); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; });
          el = nodes[idx - 1] || null;
        }
        if (!el && txt) {
          const nodes = Array.from(document.querySelectorAll('a,button,[role="button"],label,span,div'));
          el = nodes.find((n) => { const r = n.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; const l = (n.innerText || n.getAttribute('aria-label') || '').trim().toLowerCase(); return l === txt || l.includes(txt); }) || null;
        }
        if (!el) return { clicked: false, target: '' };
        el.scrollIntoView({ behavior: 'instant', block: 'center' });
        el.focus?.();
        el.click();
        return { clicked: true, target: (el.innerText || el.getAttribute('aria-label') || el.tagName).slice(0, 80) };
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 350));
    return {
      profileId: target.profileId,
      clicked: Boolean(res?.clicked),
      target: String(res?.target || ''),
      url: target.wc.getURL(),
      verify: buildAutoVerify(target.wc, urlBefore, startedAt),
    };
  });
}

export async function typeBrowserText(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  ref?: string;
  selector?: string;
  text: string;
  clear?: boolean;
  pressEnter?: boolean;
  allowSensitiveOtp?: boolean;
}): Promise<{ profileId: string; typed: boolean; length: number; url: string; verify?: BrowserActionVerify }> {
  const target = resolveTarget(opts.scope, opts.profileId, opts.tabId);
  const refCandidate =
    opts.ref || (typeof opts.selector === 'string' && /^@e\d+$/i.test(opts.selector.trim()) ? opts.selector.trim() : undefined);
  if (!refCandidate && !String(opts.selector || '').trim()) {
    throw new Error('المحدد (ref أو selector) مطلوب للكتابة');
  }

  return withAgentDrive(opts.scope, target, 'type', async () => {
    const startedAt = Date.now();
    const urlBefore = target.wc.getURL();
    if (hasCdpDebugger(target.wc)) {
      const cdpRes = await typeCdp(opts.scope, target.cacheKey, target.wc, {
        ref: refCandidate,
        selector: refCandidate ? undefined : opts.selector,
        text: String(opts.text ?? ''),
        clear: opts.clear !== false,
        pressEnter: Boolean(opts.pressEnter),
        allowSensitiveOtp: Boolean(opts.allowSensitiveOtp),
      });
      return {
        profileId: target.profileId,
        typed: cdpRes.typed,
        length: cdpRes.length,
        url: target.wc.getURL(),
        verify: buildAutoVerify(target.wc, urlBefore, startedAt),
      };
    }

    const selJson = JSON.stringify(opts.selector || '');
    const valJson = JSON.stringify(String(opts.text ?? ''));
    const shouldClear = opts.clear !== false;
    const pressEnter = Boolean(opts.pressEnter);
    const res = await target.wc.executeJavaScript(
      `(() => {
        const el = document.querySelector(${selJson});
        if (!el) return { typed: false, length: 0 };
        const value = ${valJson};
        el.scrollIntoView({ behavior: 'instant', block: 'center' });
        el.focus();
        const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        const nextVal = ${shouldClear} ? value : (String(el.value || '') + value);
        if (setter) setter.call(el, nextVal); else el.value = nextVal;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        if (${pressEnter}) {
          el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
          el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
        }
        return { typed: true, length: value.length };
      })()`,
      true,
    );
    return {
      profileId: target.profileId,
      typed: Boolean(res?.typed),
      length: Number(res?.length || 0),
      url: target.wc.getURL(),
      verify: buildAutoVerify(target.wc, urlBefore, startedAt),
    };
  });
}

export async function scrollBrowserPage(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  deltaY?: number;
  deltaX?: number;
}): Promise<{ profileId: string; scrollY: number; scrollHeight: number }> {
  const target = resolveTarget(opts.scope, opts.profileId, opts.tabId);
  return withAgentDrive(opts.scope, target, 'scroll', async () => {
    const delta = Math.max(-5000, Math.min(Number(opts.deltaY) || 700, 5000));
    const deltaX = Math.max(-5000, Math.min(Number(opts.deltaX) || 0, 5000));
    if (hasCdpDebugger(target.wc)) {
      await scrollCdp(opts.scope, target.wc, delta, deltaX);
      return { profileId: target.profileId, scrollY: delta, scrollHeight: 0 };
    }
    const res = await target.wc.executeJavaScript(
      `(() => { window.scrollBy(${deltaX}, ${delta}); return { scrollY: Math.round(window.scrollY), scrollHeight: document.body.scrollHeight }; })()`,
      true,
    );
    return { profileId: target.profileId, scrollY: Number(res?.scrollY || 0), scrollHeight: Number(res?.scrollHeight || 0) };
  });
}

export async function waitBrowser(opts: { profileId?: string; ms?: number }): Promise<{ profileId: string; waitedMs: number }> {
  const profileId = sanitizeProfileId(opts.profileId);
  const bounded = Math.max(100, Math.min(Number(opts.ms) || 1500, MAX_WAIT_MS));
  await new Promise((r) => setTimeout(r, bounded));
  return { profileId, waitedMs: bounded };
}

export async function captureBrowserScreenshot(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  somOverlay?: boolean;
}): Promise<{ profileId: string; url: string; title: string; dataUrl: string; markedCount?: number }> {
  const target = resolveTarget(opts.scope, opts.profileId, opts.tabId);
  return withAgentDrive(opts.scope, target, 'screenshot', async () => {
    if (opts.somOverlay && hasCdpDebugger(target.wc)) {
      const som = await captureScreenshotWithSomCdp(opts.scope, target.profileId, target.cacheKey, target.wc);
      return {
        profileId: target.profileId,
        url: target.wc.getURL(),
        title: target.wc.getTitle(),
        dataUrl: som.dataUrl,
        markedCount: som.markedCount,
      };
    }
    const dataUrl = await capturePageJpegWithFallback(opts.scope, target.wc, 75);
    return {
      profileId: target.profileId,
      url: target.wc.getURL(),
      title: target.wc.getTitle(),
      dataUrl,
    };
  });
}

export function listBrowserProfiles(scope: string): DesktopBrowserProfileInfo[] {
  const byId = new Map<string, DesktopBrowserProfileInfo>();
  for (const emb of listEmbeddedProfiles(scope)) {
    byId.set(emb.profileId, { ...emb, open: true });
  }
  for (const [key, entry] of profiles.entries()) {
    if (entry.window.isDestroyed()) {
      profiles.delete(key);
      continue;
    }
    if (entry.scope !== scope) continue;
    byId.set(entry.profileId, {
      profileId: entry.profileId,
      partition: entry.partition,
      url: entry.window.webContents.getURL(),
      title: entry.window.webContents.getTitle(),
      proxyRules: browserProfileProxies.get(scope, entry.profileId),
      embedded: false,
      open: true,
    });
  }
  try {
    const folder = path.join(app.getPath('userData'), 'Partitions');
    const prefix = `maxp-${scope}-`;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fsSync = require('fs') as typeof import('fs');
    if (fsSync.existsSync(folder)) {
      for (const name of fsSync.readdirSync(folder)) {
        if (!name.startsWith(prefix)) continue;
        const pid = name.slice(prefix.length);
        if (!pid || byId.has(pid)) continue;
        byId.set(pid, {
          profileId: pid,
          partition: `persist:${name}`,
          url: '',
          title: '',
          proxyRules: browserProfileProxies.get(scope, pid),
          embedded: false,
          open: false,
        });
      }
    }
  } catch {
    // app.getPath may be unavailable in unit test mocks
  }
  return Array.from(byId.values());
}

function closeProfileWindow(key: string): boolean {
  const entry = profiles.get(key);
  if (!entry) return false;
  profiles.delete(key);
  clearCdpCache(key);
  if (!entry.window.isDestroyed()) {
    detachCdpDebugger(entry.window.webContents);
    entry.window.destroy();
  }
  return true;
}

export function closeBrowserProfile(scope: string, rawProfileId: string): boolean {
  const profileId = sanitizeProfileId(rawProfileId);
  let closed = false;
  for (const [key, entry] of [...profiles.entries()]) {
    if (entry.scope === scope && entry.profileId === profileId) {
      if (closeProfileWindow(key)) closed = true;
    }
  }
  return closed;
}

export async function navigateBrowserHistory(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  direction: 'back' | 'forward' | 'reload';
}): Promise<{ profileId: string; navigated: string; ok: boolean; url: string; title: string; reason?: string }> {
  const target = resolveTarget(opts.scope, opts.profileId, opts.tabId);
  return withAgentDrive(opts.scope, target, opts.direction, async () => {
    const wc = target.wc;
    const nav = (wc as unknown as {
      navigationHistory?: {
        canGoBack?: () => boolean;
        canGoForward?: () => boolean;
        goBack?: () => void;
        goForward?: () => void;
      };
    }).navigationHistory;

    if (opts.direction === 'back') {
      const can = nav?.canGoBack ? nav.canGoBack() : Boolean((wc as unknown as { canGoBack?: () => boolean }).canGoBack?.());
      if (!can) {
        return { profileId: target.profileId, navigated: 'back', ok: false, reason: 'لا توجد صفحة سابقة في السجل', url: wc.getURL(), title: wc.getTitle() };
      }
      if (nav?.goBack) nav.goBack();
      else (wc as unknown as { goBack?: () => void }).goBack?.();
    } else if (opts.direction === 'forward') {
      const can = nav?.canGoForward ? nav.canGoForward() : Boolean((wc as unknown as { canGoForward?: () => boolean }).canGoForward?.());
      if (!can) {
        return { profileId: target.profileId, navigated: 'forward', ok: false, reason: 'لا توجد صفحة تالية في السجل', url: wc.getURL(), title: wc.getTitle() };
      }
      if (nav?.goForward) nav.goForward();
      else (wc as unknown as { goForward?: () => void }).goForward?.();
    } else {
      wc.reload();
    }
    await new Promise((r) => setTimeout(r, 600));
    return { profileId: target.profileId, navigated: opts.direction, ok: true, url: wc.getURL(), title: wc.getTitle() };
  });
}

export async function hoverBrowserElement(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  ref?: string;
  selector?: string;
  text?: string;
  index?: number;
}): Promise<{ profileId: string; hovered: boolean; target: string; url: string }> {
  const target = resolveTarget(opts.scope, opts.profileId, opts.tabId);
  return withAgentDrive(opts.scope, target, 'hover', async () => {
    const refCandidate =
      opts.ref || (typeof opts.selector === 'string' && /^@e\d+$/i.test(opts.selector.trim()) ? opts.selector.trim() : undefined);
    if (hasCdpDebugger(target.wc)) {
      const cdpRes = await hoverCdp(opts.scope, target.cacheKey, target.wc, {
        ref: refCandidate,
        selector: refCandidate ? undefined : opts.selector,
        text: opts.text,
        index: opts.index,
      });
      if (cdpRes.hovered || refCandidate) {
        await new Promise((r) => setTimeout(r, 250));
        return { profileId: target.profileId, hovered: cdpRes.hovered, target: cdpRes.target, url: target.wc.getURL() };
      }
    }
    const selJson = JSON.stringify(opts.selector || '');
    const txtJson = JSON.stringify(opts.text || '');
    const idxNum = Number.isInteger(opts.index) ? Number(opts.index) : 0;
    const res = await target.wc.executeJavaScript(
      `(() => {
        const sel = ${selJson};
        const txt = ${txtJson}.trim().toLowerCase();
        const idx = ${idxNum};
        let el = sel ? document.querySelector(sel) : null;
        if (!el && idx > 0) {
          const nodes = Array.from(document.querySelectorAll('a,button,input,textarea,select,[role="button"],[role="menuitem"]'))
            .filter((n) => { const r = n.getBoundingClientRect(); const s = getComputedStyle(n); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; });
          el = nodes[idx - 1] || null;
        }
        if (!el && txt) {
          const nodes = Array.from(document.querySelectorAll('a,button,[role="button"],[role="menuitem"],label,span,div'));
          el = nodes.find((n) => { const r = n.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; const l = (n.innerText || n.getAttribute('aria-label') || '').trim().toLowerCase(); return l === txt || l.includes(txt); }) || null;
        }
        if (!el) return { hovered: false, target: '' };
        el.scrollIntoView({ behavior: 'instant', block: 'center' });
        for (const ev of ['mouseover', 'mouseenter', 'mousemove']) {
          el.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true }));
        }
        return { hovered: true, target: (el.innerText || el.getAttribute('aria-label') || el.tagName).slice(0, 80) };
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 250));
    return {
      profileId: target.profileId,
      hovered: Boolean(res?.hovered),
      target: String(res?.target || ''),
      url: target.wc.getURL(),
    };
  });
}

export async function extractBrowserTables(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  maxRows?: number;
}): Promise<{
  profileId: string;
  url: string;
  title: string;
  tables: Array<{ index: number; headers: string[]; rows: string[][] }>;
  tableCount: number;
  untrustedEnvelope: true;
}> {
  const target = resolveTarget(opts.scope, opts.profileId, opts.tabId);
  return withAgentDrive(opts.scope, target, 'extract_table', async () => {
    const maxRows = Math.max(1, Math.min(Number(opts.maxRows) || 100, 200));
    const data = await target.wc.executeJavaScript(
      `(() => {
        const clean = (s) => String(s || '').replace(/\\s+/g, ' ').trim().slice(0, 300);
        const isVisible = (el) => {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return false;
          const st = getComputedStyle(el);
          return st.visibility !== 'hidden' && st.display !== 'none';
        };
        const safeCellText = (cell) => {
          const pwd = cell.querySelector('input[type="password"]');
          if (pwd) return '[REDACTED]';
          return clean(cell.innerText || cell.textContent || '');
        };
        const tables = [];
        const candidates = Array.from(document.querySelectorAll('table, [role="table"], [role="grid"]'));
        for (const el of candidates) {
          if (tables.length >= 10) break;
          if (!isVisible(el)) continue;
          const isHtmlTable = el.tagName === 'TABLE';
          const headers = [];
          const rows = [];
          if (isHtmlTable) {
            el.querySelectorAll('thead th, thead td').forEach((c) => {
              if (isVisible(c)) headers.push(safeCellText(c));
            });
            const bodyRows = el.querySelectorAll('tbody tr');
            const rowNodes = bodyRows.length > 0 ? bodyRows : el.querySelectorAll('tr');
            for (const tr of Array.from(rowNodes)) {
              if (rows.length >= ${maxRows}) break;
              if (!isVisible(tr)) continue;
              const cells = Array.from(tr.querySelectorAll('td, th')).filter(isVisible).map(safeCellText);
              if (!cells.length) continue;
              if (headers.length === 0 && tr.querySelector('th')) headers.push(...cells);
              else rows.push(cells);
            }
          } else {
            const rowNodes = Array.from(el.querySelectorAll('[role="row"]'));
            for (const row of rowNodes) {
              if (rows.length >= ${maxRows}) break;
              if (!isVisible(row)) continue;
              const headerCells = Array.from(row.querySelectorAll('[role="columnheader"]')).filter(isVisible).map(safeCellText);
              if (headerCells.length && headers.length === 0) {
                headers.push(...headerCells);
                continue;
              }
              const cells = Array.from(row.querySelectorAll('[role="cell"], [role="gridcell"], [role="rowheader"]')).filter(isVisible).map(safeCellText);
              if (cells.length) rows.push(cells);
            }
          }
          if (headers.length || rows.length) {
            tables.push({ index: tables.length, headers, rows });
          }
        }
        return {
          url: window.location.href,
          title: document.title || '',
          tables,
          tableCount: tables.length,
        };
      })()`,
      true,
    );
    return {
      profileId: target.profileId,
      url: String(data?.url || target.wc.getURL()),
      title: String(data?.title || target.wc.getTitle()),
      tables: Array.isArray(data?.tables) ? data.tables : [],
      tableCount: Number(data?.tableCount || 0),
      untrustedEnvelope: true,
    };
  });
}

/** Sites signed in to before profiles were kept per person and company: nothing opens them any more. */
export async function deleteOldProfiles(): Promise<void> {
  const folder = path.join(app.getPath('userData'), 'Partitions');
  const names = await readdir(folder).catch(() => []);
  const old = names.filter((name) => name.startsWith('maxp-client-'));
  await Promise.allSettled(old.map((name) => rm(path.join(folder, name), { recursive: true, force: true })));
}

export function closeAllBrowserProfiles(): void {
  cancelAllPendingOtps();
  destroyAllEmbeddedViews();
  for (const entry of takeoverMap.values()) {
    for (const resume of entry.waiters) resume();
  }
  takeoverMap.clear();
  embeddedGuests.clear();
  for (const entry of profiles.values()) {
    if (!entry.window.isDestroyed()) {
      detachCdpDebugger(entry.window.webContents);
      entry.window.destroy();
    }
  }
  profiles.clear();
}

/**
 * Prompts the user locally for a one-time 2FA/OTP code and types it directly
 * into the active browser input so the AI model never sees the secret digits.
 */
export async function requestBrowserOtp(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  selector?: string;
  label?: string;
  pressEnter?: boolean;
}): Promise<{ profileId: string; filled: boolean; masked: true; cancelled?: boolean; url: string }> {
  const target = resolveTarget(opts.scope, opts.profileId, opts.tabId);
  const requestId = randomUUID();
  const payload: BrowserOtpRequest = {
    requestId,
    profileId: target.profileId,
    url: target.wc.getURL(),
    title: target.wc.getTitle(),
    label: opts.label,
  };
  const code = await new Promise<string | null>((resolve) => {
    const timer = setTimeout(() => {
      pendingOtps.delete(requestId);
      resolve(null);
    }, OTP_TIMEOUT_MS);
    pendingOtps.set(requestId, { resolve, timer });
    bus.emit('browser:otp-requested', payload);
  });
  if (!code) {
    return { profileId: target.profileId, filled: false, masked: true, cancelled: true, url: target.wc.getURL() };
  }
  const selector =
    opts.selector?.trim() ||
    'input:focus, input[autocomplete="one-time-code"], input[type="tel"], input[type="number"], input[type="text"]';
  const typed = await typeBrowserText({
    scope: opts.scope,
    profileId: target.profileId,
    tabId: opts.tabId,
    selector,
    text: code,
    clear: true,
    pressEnter: opts.pressEnter !== false,
    allowSensitiveOtp: true,
  });
  return { profileId: target.profileId, filled: typed.typed, masked: true, url: typed.url };
}

/**
 * Executes a planned sequence of up to 16 browser steps in a single round-trip,
 * stopping immediately if any step fails and returning every step's outcome.
 */
export async function executeBrowserBatch(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  steps: BrowserBatchStep[];
  finalSnapshot?: boolean;
}): Promise<{
  profileId: string;
  completedSteps: number;
  totalSteps: number;
  failedAtStep?: number;
  error?: string;
  results: Array<{ step: number; action: string; ok: boolean; data?: unknown; error?: string }>;
  snapshot?: unknown;
}> {
  assertScopeNotAborted(opts.scope);
  const steps = Array.isArray(opts.steps) ? opts.steps.slice(0, MAX_BATCH_STEPS) : [];
  if (!steps.length) throw new Error('قائمة خطوات المتصفح فارغة');
  const profileId = sanitizeProfileId(opts.profileId);
  const results: Array<{ step: number; action: string; ok: boolean; data?: unknown; error?: string }> = [];

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    try {
      const data = await executeBrowserCommand(
        step.action,
        { ...step, profileId, tabId: opts.tabId },
        opts.scope,
      );
      results.push({ step: i + 1, action: step.action, ok: true, data });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push({ step: i + 1, action: step.action, ok: false, error: message });
      return {
        profileId,
        completedSteps: i,
        totalSteps: steps.length,
        failedAtStep: i + 1,
        error: message,
        results,
      };
    }
  }

  let snapshot: unknown;
  if (opts.finalSnapshot) {
    snapshot = await snapshotBrowserPage({ scope: opts.scope, profileId, tabId: opts.tabId }).catch(() => undefined);
  }
  return {
    profileId,
    completedSteps: steps.length,
    totalSteps: steps.length,
    results,
    ...(snapshot ? { snapshot } : {}),
  };
}

export function listBrowserTabs(
  scope: string,
  rawProfileId?: string,
): { profileId: string; activeTabId: string | null; tabs: EmbeddedBrowserTabSummary[]; count: number; embedded: boolean } {
  const profileId = sanitizeProfileId(rawProfileId);
  const emb = listProfileTabs(scope, profileId);
  if (emb) return { ...emb, count: emb.tabs.length };
  const standaloneTabs: EmbeddedBrowserTabSummary[] = [];
  for (const [k, entry] of profiles.entries()) {
    if (entry.window.isDestroyed()) {
      profiles.delete(k);
      continue;
    }
    if (entry.scope !== scope || entry.profileId !== profileId) continue;
    standaloneTabs.push({
      id: entry.tabId || 'main',
      title: entry.window.webContents.getTitle() || 'تبويب',
      url: entry.window.webContents.getURL() || '',
      loading: entry.window.webContents.isLoading(),
      active: entry.window.isFocused(),
    });
  }
  return {
    profileId,
    activeTabId: standaloneTabs.find((t) => t.active)?.id || standaloneTabs[0]?.id || null,
    tabs: standaloneTabs,
    count: standaloneTabs.length,
    embedded: false,
  };
}

export async function openBrowserTab(opts: {
  scope: string;
  profileId?: string;
  url?: string;
}): Promise<{ profileId: string; tabId: string; activeTabId: string; tabs: EmbeddedBrowserTabSummary[]; url: string; title: string; embedded: boolean }> {
  assertScopeNotAborted(opts.scope);
  const profileId = sanitizeProfileId(opts.profileId);
  const safeUrl = opts.url ? validateBrowserUrl(opts.url) : 'https://maxp.online/';
  await waitIfUserTookOver(opts.scope, profileId);

  const emb = openProfileTab(opts.scope, profileId, safeUrl);
  if (emb) {
    await new Promise((r) => setTimeout(r, 600));
    return {
      profileId: emb.profileId,
      tabId: emb.tabId,
      activeTabId: emb.activeTabId,
      tabs: emb.tabs,
      url: emb.wc.isDestroyed() ? emb.url : emb.wc.getURL() || emb.url,
      title: emb.wc.isDestroyed() ? emb.title : emb.wc.getTitle() || emb.title,
      embedded: true,
    };
  }

  const newTabId = `tab_${randomUUID().slice(0, 8)}`;
  const profile = getOrCreateProfile(opts.scope, profileId, true, newTabId);
  await loadUrlWithTimeout(profile.window.webContents, safeUrl);
  const listed = listBrowserTabs(opts.scope, profileId);
  return {
    profileId: profile.profileId,
    tabId: newTabId,
    activeTabId: newTabId,
    tabs: listed.tabs,
    url: profile.window.webContents.getURL(),
    title: profile.window.webContents.getTitle(),
    embedded: false,
  };
}

export function switchBrowserTab(
  scope: string,
  rawProfileId: string | undefined,
  tabId: string,
): { profileId: string; activeTabId: string; tabs: EmbeddedBrowserTabSummary[]; url: string; title: string; embedded: boolean } {
  const cleanTab = String(tabId || '').trim();
  if (!cleanTab) throw new Error('معرّف التبويب (tabId) مطلوب للتبديل');
  const profileId = sanitizeProfileId(rawProfileId);
  if (cleanTab === 'embedded') {
    const embTabs = listProfileTabs(scope, profileId);
    const embedded = getEmbeddedWebContents(scope, profileId);
    if (!embedded) throw new Error(`التاب المدمج غير مفتوح للبروفايل «${profileId}»`);
    embedded.wc.focus();
    return {
      profileId,
      activeTabId: embTabs?.activeTabId || 'embedded',
      tabs: embTabs?.tabs || [],
      url: embedded.wc.getURL(),
      title: embedded.wc.getTitle(),
      embedded: true,
    };
  }
  const emb = switchProfileTab(scope, profileId, cleanTab);
  if (emb) return emb;
  const key = cleanTab === 'main' || cleanTab === 'default' ? keyOf(scope, profileId) : keyOf(scope, profileId, cleanTab);
  const entry = profiles.get(key);
  if (!entry || entry.window.isDestroyed()) {
    throw new Error(`التبويب «${cleanTab}» غير موجود في البروفايل «${profileId}»`);
  }
  entry.lastUsedAt = Date.now();
  if (entry.window.isMinimized()) entry.window.restore();
  entry.window.show();
  entry.window.focus();
  const listed = listBrowserTabs(scope, profileId);
  return {
    profileId,
    activeTabId: cleanTab,
    tabs: listed.tabs,
    url: entry.window.webContents.getURL(),
    title: entry.window.webContents.getTitle(),
    embedded: false,
  };
}

export const focusBrowserTab = switchBrowserTab;

export function closeBrowserTab(
  scope: string,
  rawProfileId: string | undefined,
  tabId: string,
): { profileId: string; closed: boolean; activeTabId: string | null; tabs: EmbeddedBrowserTabSummary[]; embedded: boolean } {
  const cleanTab = String(tabId || '').trim();
  if (!cleanTab) throw new Error('معرّف التبويب (tabId) مطلوب للإغلاق');
  const profileId = sanitizeProfileId(rawProfileId);
  const emb = closeProfileTab(scope, profileId, cleanTab);
  if (emb) return emb;
  const key = cleanTab === 'main' || cleanTab === 'default' ? keyOf(scope, profileId) : keyOf(scope, profileId, cleanTab);
  const closed = closeProfileWindow(key);
  const listed = listBrowserTabs(scope, profileId);
  return { profileId, closed, activeTabId: listed.activeTabId, tabs: listed.tabs, embedded: false };
}

export async function uploadBrowserFile(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  ref?: string;
  selector?: string;
  filePath?: string;
  relativePaths?: string[];
}): Promise<{ profileId: string; uploaded: boolean; count: number; files: string[]; fileName: string; url: string; verify?: BrowserActionVerify }> {
  const root = settings?.get?.()?.localWorkspacePath;
  if (!root) {
    throw new Error('لم يتم اختيار مجلد عمل محلي في إعدادات MaxP Agent Studio لرفع الملفات منه');
  }
  const rels = [
    ...(opts.filePath ? [opts.filePath] : []),
    ...(opts.relativePaths || []),
  ]
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .slice(0, 10);
  if (!rels.length) throw new Error('اسم الملف النسبي (file_path / relativePath) داخل مجلد العمل مطلوب للرفع');

  // Strict sandbox check BEFORE touching the browser page (supports merchant docs, images, and ad creatives)
  const resolvedFiles: string[] = [];
  for (const rel of rels) {
    const full = await resolveAuthorizedWorkspaceFile(root, rel, ALLOWED_UPLOAD_EXTENSIONS);
    const info = await stat(full);
    if (info.size > 100 * 1024 * 1024) {
      throw new Error('حجم الملف يتجاوز الحد الأقصى المسموح به (100 ميجابايت)');
    }
    resolvedFiles.push(full);
  }

  const target = resolveTarget(opts.scope, opts.profileId, opts.tabId);
  return withAgentDrive(opts.scope, target, 'upload_file', async () => {
    const startedAt = Date.now();
    const urlBefore = target.wc.getURL();
    const refCandidate =
      opts.ref || (typeof opts.selector === 'string' && /^@e\d+$/i.test(opts.selector.trim()) ? opts.selector.trim() : undefined);
    const res = await uploadFilesCdp(opts.scope, target.cacheKey, target.wc, {
      ref: refCandidate,
      selector: refCandidate ? undefined : opts.selector,
      files: resolvedFiles,
    });
    await new Promise((r) => setTimeout(r, 300));
    return {
      profileId: target.profileId,
      uploaded: res.uploaded,
      count: res.count,
      files: res.files,
      fileName: res.files[0] || '',
      url: target.wc.getURL(),
      verify: buildAutoVerify(target.wc, urlBefore, startedAt),
    };
  });
}

export function listBrowserDownloads(
  scope: string,
  rawProfileId?: string,
): { profileId: string; partition: string; downloads: BrowserDownloadRecord[] } {
  const profileId = sanitizeProfileId(rawProfileId);
  const partition = `persist:maxp-${scope}-${profileId}`;
  return {
    profileId,
    partition,
    downloads: listSessionDownloads(partition),
  };
}

export function listBrowserMacros(
  scope: string,
  rawProfileId?: string,
): {
  profileId: string;
  count: number;
  macros: Array<{ id: string; name: string; stepCount: number; createdAt: string; lastRunAt?: string | null }>;
} {
  const profileId = sanitizeProfileId(rawProfileId);
  const list = browserProfileMacros.list(scope, profileId);
  return {
    profileId,
    count: list.length,
    macros: list.map((m) => ({
      id: m.id,
      name: m.name,
      stepCount: m.stepCount,
      createdAt: m.createdAt,
      lastRunAt: m.lastRunAt ?? null,
    })),
  };
}

/**
 * Replays a saved per-profile macro directly via local CDP batch execution (0 LLM round-trips).
 * Callable both from the in-app UI (1-click 0-token replay) and from cloud AI agents (`run_macro`).
 */
export async function runBrowserMacro(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  macroId?: string;
  macroName?: string;
  finalSnapshot?: boolean;
}): Promise<{
  macroId: string;
  macroName: string;
  profileId: string;
  completedSteps: number;
  totalSteps: number;
  failedAtStep?: number;
  error?: string;
  results: Array<{ step: number; action: string; ok: boolean; data?: unknown; error?: string }>;
  snapshot?: unknown;
  loginRequired?: boolean;
  loginReason?: string | null;
}> {
  assertScopeNotAborted(opts.scope);
  const profileId = sanitizeProfileId(opts.profileId);
  const macro = browserProfileMacros.find(opts.scope, profileId, {
    macroId: opts.macroId,
    macroName: opts.macroName,
  });
  if (!macro) {
    const label = opts.macroName || opts.macroId || '';
    throw new Error(`الروتين «${label}» غير موجود في الجلسة «${profileId}»`);
  }
  const batch = await executeBrowserBatch({
    scope: opts.scope,
    profileId,
    tabId: opts.tabId,
    steps: macro.steps,
    finalSnapshot: opts.finalSnapshot,
  });
  browserProfileMacros.markRan(opts.scope, profileId, macro.id);
  notifyEmbeddedScopeState(opts.scope);

  const embedded = getEmbeddedWebContents(opts.scope, profileId, opts.tabId);
  const finalUrl = embedded && !embedded.wc.isDestroyed() ? embedded.wc.getURL() : '';
  const finalTitle = embedded && !embedded.wc.isDestroyed() ? embedded.wc.getTitle() : '';
  const wall = detectLoginWall(finalUrl, finalTitle);

  return {
    macroId: macro.id,
    macroName: macro.name,
    ...batch,
    ...(wall.loginRequired ? { loginRequired: true, loginReason: wall.reason } : {}),
  };
}

export async function waitBrowserNetworkIdle(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  idleMs?: number;
  timeoutMs?: number;
}): Promise<{ profileId: string; idle: boolean; waitedMs: number; inflightRemaining: number; url: string }> {
  const target = resolveTarget(opts.scope, opts.profileId, opts.tabId);
  return withAgentDrive(opts.scope, target, 'wait_network_idle', async () => {
    const res = await waitForNetworkIdleCdp(opts.scope, target.wc, {
      idleMs: opts.idleMs,
      timeoutMs: opts.timeoutMs,
    });
    return { profileId: target.profileId, ...res };
  });
}

export async function executeBrowserCommand(
  action: string,
  payload: Record<string, unknown> = {},
  scope: string,
): Promise<unknown> {
  assertScopeNotAborted(scope);
  const tabId = payload.tabId ? String(payload.tabId) : payload.sessionId ? String(payload.sessionId) : undefined;
  const profileId = payload.profileId ? String(payload.profileId) : undefined;

  switch (String(action || '').trim().toLowerCase()) {
    case 'open':
      return openBrowserUrl({
        scope,
        profileId,
        tabId,
        url: String(payload.url || ''),
        show: payload.show !== false,
        popout: Boolean(payload.popout),
      });
    case 'goto':
    case 'navigate': {
      const safeUrl = validateBrowserUrl(payload.url);
      const target = resolveTarget(scope, profileId, tabId);
      return withAgentDrive(scope, target, 'goto', async () => {
        await loadUrlWithTimeout(target.wc, safeUrl);
        const url = target.wc.getURL();
        const title = target.wc.getTitle();
        const wall = detectLoginWall(url, title);
        return {
          profileId: target.profileId,
          navigated: 'goto',
          url,
          title,
          ...(wall.loginRequired ? { loginRequired: true, loginReason: wall.reason } : {}),
        };
      });
    }
    case 'back':
    case 'forward':
    case 'reload':
      return navigateBrowserHistory({
        scope,
        profileId,
        tabId,
        direction: String(action).trim().toLowerCase() as 'back' | 'forward' | 'reload',
      });
    case 'snapshot':
    case 'a11y_snapshot':
      return snapshotBrowserPage({
        scope,
        profileId,
        tabId,
        maxTextChars: payload.maxTextChars ? Number(payload.maxTextChars) : undefined,
        maxElements: payload.maxElements ? Number(payload.maxElements) : undefined,
        interactiveOnly: Boolean(payload.interactiveOnly),
      });
    case 'extract_table':
      return extractBrowserTables({
        scope,
        profileId,
        tabId,
        maxRows: payload.maxRows ? Number(payload.maxRows) : undefined,
      });
    case 'click':
      return clickBrowserElement({
        scope,
        profileId,
        tabId,
        ref: payload.ref ? String(payload.ref) : undefined,
        selector: payload.selector ? String(payload.selector) : undefined,
        text: payload.text ? String(payload.text) : undefined,
        index: typeof payload.index === 'number' ? payload.index : undefined,
      });
    case 'hover':
      return hoverBrowserElement({
        scope,
        profileId,
        tabId,
        ref: payload.ref ? String(payload.ref) : undefined,
        selector: payload.selector ? String(payload.selector) : undefined,
        text: payload.text ? String(payload.text) : undefined,
        index: typeof payload.index === 'number' ? payload.index : undefined,
      });
    case 'type':
      return typeBrowserText({
        scope,
        profileId,
        tabId,
        ref: payload.ref ? String(payload.ref) : undefined,
        selector: payload.selector ? String(payload.selector) : undefined,
        text: String(payload.text ?? ''),
        clear: payload.clear !== false,
        pressEnter: Boolean(payload.pressEnter),
      });
    case 'select': {
      const target = resolveTarget(scope, profileId, tabId);
      return withAgentDrive(scope, target, 'select', async () => {
        const startedAt = Date.now();
        const urlBefore = target.wc.getURL();
        const res = await selectCdp(scope, target.cacheKey, target.wc, {
          ref: payload.ref ? String(payload.ref) : undefined,
          selector: payload.selector ? String(payload.selector) : undefined,
          value: String(payload.value ?? ''),
        });
        return { ...res, verify: buildAutoVerify(target.wc, urlBefore, startedAt) };
      });
    }
    case 'press': {
      const target = resolveTarget(scope, profileId, tabId);
      const modifiers = Array.isArray(payload.modifiers) ? payload.modifiers.map(String) : undefined;
      return withAgentDrive(scope, target, 'press', async () => {
        const startedAt = Date.now();
        const urlBefore = target.wc.getURL();
        const res = await pressKeyCdp(scope, target.wc, String(payload.key || 'Enter'), modifiers);
        await new Promise((r) => setTimeout(r, 250));
        return { ...res, verify: buildAutoVerify(target.wc, urlBefore, startedAt) };
      });
    }
    case 'act_coords': {
      const target = resolveTarget(scope, profileId, tabId);
      return withAgentDrive(scope, target, 'act_coords', async () => {
        const startedAt = Date.now();
        const urlBefore = target.wc.getURL();
        const res = await actByCoordinatesCdp(scope, target.wc, {
          action: (payload.coordAction || payload.mode || 'click') as 'click' | 'double_click' | 'type' | 'scroll',
          x: Number(payload.x),
          y: Number(payload.y),
          text: payload.text ? String(payload.text) : undefined,
          deltaY: payload.deltaY ? Number(payload.deltaY) : undefined,
        });
        return { ...res, verify: buildAutoVerify(target.wc, urlBefore, startedAt) };
      });
    }
    case 'scroll':
      return scrollBrowserPage({
        scope,
        profileId,
        tabId,
        deltaY: payload.deltaY ? Number(payload.deltaY) : undefined,
        deltaX: payload.deltaX ? Number(payload.deltaX) : undefined,
      });
    case 'wait':
      return waitBrowser({
        profileId,
        ms: payload.ms ? Number(payload.ms) : undefined,
      });
    case 'wait_network_idle': {
      const rawIdle = payload.idleMs ?? payload.idle_ms;
      const rawTimeout = payload.timeoutMs ?? payload.timeout_ms;
      return waitBrowserNetworkIdle({
        scope,
        profileId,
        tabId,
        idleMs: rawIdle !== undefined ? Number(rawIdle) : undefined,
        timeoutMs: rawTimeout !== undefined ? Number(rawTimeout) : undefined,
      });
    }
    case 'list_macros':
      return listBrowserMacros(scope, profileId);
    case 'run_macro':
      return runBrowserMacro({
        scope,
        profileId,
        tabId,
        macroId: payload.macroId ? String(payload.macroId) : payload.macro_id ? String(payload.macro_id) : undefined,
        macroName: payload.macroName ? String(payload.macroName) : payload.macro_name ? String(payload.macro_name) : undefined,
        finalSnapshot: Boolean(payload.finalSnapshot ?? payload.final_snapshot),
      });
    case 'upload_file': {
      const list = Array.isArray(payload.relativePaths)
        ? payload.relativePaths.map(String)
        : payload.relativePath
          ? [String(payload.relativePath)]
          : payload.filePath
            ? [String(payload.filePath)]
            : payload.path
              ? [String(payload.path)]
              : [];
      return uploadBrowserFile({
        scope,
        profileId,
        tabId,
        ref: payload.ref ? String(payload.ref) : undefined,
        selector: payload.selector ? String(payload.selector) : undefined,
        relativePaths: list,
      });
    }
    case 'list_downloads':
      return listBrowserDownloads(scope, profileId);
    case 'list_tabs':
      return listBrowserTabs(scope, profileId);
    case 'new_tab':
      return openBrowserTab({
        scope,
        profileId,
        url: payload.url ? String(payload.url) : undefined,
      });
    case 'switch_tab':
    case 'focus_tab':
      return switchBrowserTab(scope, profileId, String(tabId || payload.targetTabId || ''));
    case 'close_tab':
      return closeBrowserTab(scope, profileId, String(tabId || payload.targetTabId || ''));
    case 'screenshot':
      return captureBrowserScreenshot({ scope, profileId, tabId, somOverlay: Boolean(payload.somOverlay) });
    case 'batch':
      return executeBrowserBatch({
        scope,
        profileId,
        tabId,
        steps: Array.isArray(payload.steps) ? (payload.steps as BrowserBatchStep[]) : [],
        finalSnapshot: Boolean(payload.finalSnapshot),
      });
    case 'otp_prompt':
      return requestBrowserOtp({
        scope,
        profileId,
        tabId,
        selector: payload.selector ? String(payload.selector) : undefined,
        label: payload.label ? String(payload.label) : undefined,
        pressEnter: payload.pressEnter !== false,
      });
    case 'set_proxy':
      return setBrowserProfileProxy(
        scope,
        profileId || 'default',
        payload.proxyRules === null || payload.proxyRules === undefined ? null : String(payload.proxyRules),
      );
    case 'clear_profile_data':
      return clearBrowserProfileData(scope, profileId || 'default');
    case 'list_profiles':
      return { profiles: listBrowserProfiles(scope) };
    case 'close_profile':
      return { closed: closeBrowserProfile(scope, profileId || 'default') };
    default:
      throw new Error(`إجراء المتصفح غير مدعوم: ${action}`);
  }
}
