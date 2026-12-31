/**
 * Client-Isolated Browser Engine for MaxP Agent Studio (v3.5.0).
 *
 * Uses Electron's native Chromium `BrowserWindow` with persistent per-client
 * storage partitions (`persist:maxp-<scope>-<safeId>`) so each agency client
 * gets isolated cookies, sessions, and localStorage with zero cross-contamination
 * (critical for Meta Ads Manager, TikTok Ads, Google Ads, and Amazon Seller Central).
 * The scope is one person in one company: a profile of one is out of reach of the other
 * companies that person works in, and of whoever signs in to the app next.
 *
 * Security invariants:
 * - Every request of a profile passes `browserGuard.ts`: public addresses only, and no device access for sites.
 * - Sandboxed renderer (`sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`).
 * - Bounded text extraction, element list size, and wait timeouts.
 */
import { app, BrowserWindow, session as electronSession, webContents } from 'electron';
import type { WebContents } from 'electron';
import { randomUUID } from 'crypto';
import { readdir, rm } from 'fs/promises';
import path from 'path';
import { bus } from './bus';
import { guardBrowserSession, validateBrowserUrl } from './browserGuard';
import type { BrowserAgentActivityPayload, BrowserBatchStep, BrowserOtpRequest, DesktopBrowserProfileInfo } from '../shared/contract';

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

/** Registers (or unregisters when null) a live embedded `<webview>` guest so agent actions drive it directly beside the chat. */
export function registerEmbeddedGuest(scope: string, rawProfileId: string, guestId: number | null): boolean {
  const profileId = sanitizeProfileId(rawProfileId);
  const k = keyOf(scope, profileId);
  if (guestId === null) {
    embeddedGuests.delete(k);
    setBrowserTakeover(scope, profileId, false);
    return false;
  }
  const guest = webContents.fromId(guestId);
  if (!guest || guest.isDestroyed() || guest.getType() !== 'webview') return false;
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

function getLiveEmbeddedWebContents(scope: string, profileId: string): WebContents | null {
  const k = keyOf(scope, profileId);
  const guestId = embeddedGuests.get(k);
  if (!guestId) return null;
  const guest = webContents.fromId(guestId);
  if (!guest || guest.isDestroyed()) {
    embeddedGuests.delete(k);
    return null;
  }
  return guest;
}

function requireActiveWebContents(scope: string, profileId: string, tabId?: string): WebContents {
  const embedded = getLiveEmbeddedWebContents(scope, profileId);
  if (embedded) return embedded;
  const profile = profiles.get(keyOf(scope, profileId, tabId));
  if (!profile || profile.window.isDestroyed()) {
    throw new Error(`لا توجد نافذة متصفح مفتوحة للبروفايل «${profileId}» — افتح رابطاً أولاً.`);
  }
  profile.lastUsedAt = Date.now();
  return profile.window.webContents;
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
 * Returns the guarded persistent Electron partition for an embedded `<webview>` client profile.
 * Shares exact cookie isolation & SSRF/device lockdown with `openBrowserUrl`.
 */
export function getEmbedPartition(scope: string, rawProfileId?: string): { profileId: string; partition: string } {
  const profileId = sanitizeProfileId(rawProfileId);
  const partition = `persist:maxp-${scope}-${profileId}`;
  guardBrowserSession(electronSession.fromPartition(partition));
  return { profileId, partition };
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
    // Evict least-recently-used profile window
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

  // Same persistent cookies for this client profile, isolated window per open chat tab.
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
      spellcheck: false,
    },
  });

  guardBrowserSession(win.webContents.session);

  // Prevent popups from leaking outside safe HTTP(S) origins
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
    if (profiles.get(key) === entry) profiles.delete(key);
  });

  profiles.set(key, entry);
  return entry;
}

async function loadUrlWithTimeout(contents: WebContents, url: string): Promise<void> {
  await Promise.race([
    contents.loadURL(url).catch((err: { code?: string }) => {
      throw err.code === 'ERR_BLOCKED_BY_CLIENT' ? new Error('الرابط غير موجود أو يؤدي إلى عنوان داخلي، ولا يُفتح في متصفح الوكيل') : err;
    }),
    new Promise<void>((_res, rej) =>
      setTimeout(() => rej(new Error('انتهت مهلة تحميل الصفحة في المتصفح')), NAV_TIMEOUT_MS),
    ),
  ]);
  // Give SPAs (Ads Manager / TikTok / Shopify) a brief settle window
  await new Promise((r) => setTimeout(r, 600));
}

export async function openBrowserUrl(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  url: string;
  show?: boolean;
}): Promise<{ profileId: string; url: string; title: string }> {
  const safeUrl = validateBrowserUrl(opts.url);
  const profileId = sanitizeProfileId(opts.profileId);
  await waitIfUserTookOver(opts.scope, profileId);
  emitAgentActivity({ profileId, action: 'فتح صفحة', url: safeUrl, state: 'driving' });
  const embedded = getLiveEmbeddedWebContents(opts.scope, profileId);
  const contents = embedded ?? getOrCreateProfile(opts.scope, profileId, opts.show !== false, opts.tabId).window.webContents;
  try {
    await loadUrlWithTimeout(contents, safeUrl);
    return {
      profileId,
      url: contents.getURL(),
      title: contents.getTitle(),
    };
  } finally {
    emitAgentActivity({ profileId, action: 'فتح صفحة', url: contents.isDestroyed() ? safeUrl : contents.getURL(), state: 'idle' });
  }
}

export async function snapshotBrowserPage(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  maxTextChars?: number;
  maxElements?: number;
}): Promise<{
  profileId: string;
  url: string;
  title: string;
  text: string;
  elements: Array<{
    index: number;
    tag: string;
    role: string;
    text: string;
    name: string;
    placeholder: string;
    href: string;
    selector: string;
  }>;
}> {
  const profileId = sanitizeProfileId(opts.profileId);
  await waitIfUserTookOver(opts.scope, profileId);
  const contents = requireActiveWebContents(opts.scope, profileId, opts.tabId);
  emitAgentActivity({ profileId, action: 'قراءة الصفحة', url: contents.getURL(), state: 'driving' });
  const maxText = Math.max(500, Math.min(Number(opts.maxTextChars) || 4000, 12_000));
  const maxEls = Math.max(10, Math.min(Number(opts.maxElements) || 60, 120));

  try {
    const data = await contents.executeJavaScript(
    `(() => {
      const clean = (s, n) => String(s || '').replace(/\\s+/g, ' ').trim().slice(0, n);
      const isVisible = (el) => {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        const st = window.getComputedStyle(el);
        return st.visibility !== 'hidden' && st.display !== 'none';
      };
      const makeSelector = (el) => {
        if (el.id) return '#' + CSS.escape(el.id);
        const testId = el.getAttribute('data-testid');
        if (testId) return '[data-testid="' + testId.replace(/"/g, '\\\\"') + '"]';
        const aria = el.getAttribute('aria-label');
        if (aria) return el.tagName.toLowerCase() + '[aria-label="' + aria.slice(0, 60).replace(/"/g, '\\\\"') + '"]';
        const name = el.getAttribute('name');
        if (name) return el.tagName.toLowerCase() + '[name="' + name.replace(/"/g, '\\\\"') + '"]';
        return el.tagName.toLowerCase();
      };
      const nodes = Array.from(document.querySelectorAll('a,button,input,textarea,select,[role="button"],[role="textbox"],[contenteditable="true"]'));
      const elements = [];
      let idx = 0;
      for (const el of nodes) {
        if (elements.length >= ${maxEls}) break;
        if (!isVisible(el)) continue;
        idx += 1;
        elements.push({
          index: idx,
          tag: el.tagName.toLowerCase(),
          role: clean(el.getAttribute('role') || '', 30),
          text: clean(el.innerText || el.value || el.getAttribute('aria-label') || '', 100),
          name: clean(el.getAttribute('name') || '', 50),
          placeholder: clean(el.getAttribute('placeholder') || '', 60),
          href: clean(el.getAttribute('href') || '', 200),
          selector: makeSelector(el),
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

    return { profileId, ...data };
  } finally {
    emitAgentActivity({ profileId, action: 'قراءة الصفحة', state: 'idle' });
  }
}

export async function clickBrowserElement(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  selector?: string;
  text?: string;
  index?: number;
}): Promise<{ profileId: string; clicked: boolean; target: string; url: string }> {
  const profileId = sanitizeProfileId(opts.profileId);
  await waitIfUserTookOver(opts.scope, profileId);
  const contents = requireActiveWebContents(opts.scope, profileId, opts.tabId);
  emitAgentActivity({ profileId, action: 'نقر عنصر', url: contents.getURL(), state: 'driving' });
  const selectorJson = JSON.stringify(opts.selector || '');
  const textJson = JSON.stringify(opts.text || '');
  const indexNum = Number.isInteger(opts.index) ? Number(opts.index) : 0;

  try {
    const res = await contents.executeJavaScript(
    `(() => {
      const sel = ${selectorJson};
      const txt = ${textJson}.trim().toLowerCase();
      const idx = ${indexNum};
      let el = null;
      if (sel) {
        el = document.querySelector(sel);
      }
      if (!el && idx > 0) {
        const nodes = Array.from(document.querySelectorAll('a,button,input,textarea,select,[role="button"],[role="textbox"],[contenteditable="true"]'))
          .filter((n) => {
            const r = n.getBoundingClientRect();
            const s = window.getComputedStyle(n);
            return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
          });
        el = nodes[idx - 1] || null;
      }
      if (!el && txt) {
        const nodes = Array.from(document.querySelectorAll('a,button,[role="button"],label,span,div'));
        el = nodes.find((n) => {
          const r = n.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return false;
          const label = (n.innerText || n.getAttribute('aria-label') || '').trim().toLowerCase();
          return label === txt || label.includes(txt);
        }) || null;
      }
      if (!el) return { clicked: false, target: '' };
      el.scrollIntoView({ behavior: 'instant', block: 'center' });
      el.focus?.();
      el.click();
      return {
        clicked: true,
        target: (el.innerText || el.getAttribute('aria-label') || el.tagName).slice(0, 80),
      };
    })()`,
    true,
  );

    await new Promise((r) => setTimeout(r, 400));
    return {
      profileId,
      clicked: Boolean(res?.clicked),
      target: String(res?.target || ''),
      url: contents.getURL(),
    };
  } finally {
    emitAgentActivity({ profileId, action: 'نقر عنصر', state: 'idle' });
  }
}

export async function typeBrowserText(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  selector: string;
  text: string;
  clear?: boolean;
  pressEnter?: boolean;
}): Promise<{ profileId: string; typed: boolean; length: number; url: string }> {
  const profileId = sanitizeProfileId(opts.profileId);
  await waitIfUserTookOver(opts.scope, profileId);
  const contents = requireActiveWebContents(opts.scope, profileId, opts.tabId);
  if (!String(opts.selector || '').trim()) {
    throw new Error('المحدد (selector) مطلوب للكتابة');
  }
  emitAgentActivity({ profileId, action: 'كتابة نص', url: contents.getURL(), state: 'driving' });

  const selJson = JSON.stringify(opts.selector);
  const valJson = JSON.stringify(String(opts.text ?? ''));
  const shouldClear = opts.clear !== false;
  const pressEnter = Boolean(opts.pressEnter);

  try {
    const res = await contents.executeJavaScript(
    `(() => {
      const el = document.querySelector(${selJson});
      if (!el) return { typed: false, length: 0 };
      const value = ${valJson};
      el.scrollIntoView({ behavior: 'instant', block: 'center' });
      el.focus();
      if (el.isContentEditable) {
        if (${shouldClear}) document.execCommand('selectAll');
        document.execCommand('insertText', false, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        const nextVal = ${shouldClear} ? value : (String(el.value || '') + value);
        if (setter) setter.call(el, nextVal);
        else el.value = nextVal;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (${pressEnter}) {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
        el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
      }
      return { typed: true, length: value.length };
    })()`,
    true,
  );

    return {
      profileId,
      typed: Boolean(res?.typed),
      length: Number(res?.length || 0),
      url: contents.getURL(),
    };
  } finally {
    emitAgentActivity({ profileId, action: 'كتابة نص', state: 'idle' });
  }
}

export async function scrollBrowserPage(opts: {
  scope: string;
  profileId?: string;
  tabId?: string;
  deltaY?: number;
}): Promise<{ profileId: string; scrollY: number; scrollHeight: number }> {
  const profileId = sanitizeProfileId(opts.profileId);
  await waitIfUserTookOver(opts.scope, profileId);
  const contents = requireActiveWebContents(opts.scope, profileId, opts.tabId);
  const delta = Math.max(-5000, Math.min(Number(opts.deltaY) || 700, 5000));
  const res = await contents.executeJavaScript(
    `(() => { window.scrollBy(0, ${delta}); return { scrollY: Math.round(window.scrollY), scrollHeight: document.body.scrollHeight }; })()`,
    true,
  );
  return { profileId, scrollY: Number(res?.scrollY || 0), scrollHeight: Number(res?.scrollHeight || 0) };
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
}): Promise<{ profileId: string; url: string; title: string; dataUrl: string }> {
  const profileId = sanitizeProfileId(opts.profileId);
  await waitIfUserTookOver(opts.scope, profileId);
  const contents = requireActiveWebContents(opts.scope, profileId, opts.tabId);
  const image = await contents.capturePage();
  const resized = image.getSize().width > 1280 ? image.resize({ width: 1280 }) : image;
  const dataUrl = `data:image/jpeg;base64,${resized.toJPEG(75).toString('base64')}`;
  return {
    profileId,
    url: contents.getURL(),
    title: contents.getTitle(),
    dataUrl,
  };
}

export function listBrowserProfiles(scope: string): DesktopBrowserProfileInfo[] {
  const items: DesktopBrowserProfileInfo[] = [];
  for (const [key, entry] of profiles.entries()) {
    if (entry.window.isDestroyed()) {
      profiles.delete(key);
      continue;
    }
    if (entry.scope !== scope) continue;
    items.push({
      profileId: entry.profileId,
      partition: entry.partition,
      url: entry.window.webContents.getURL(),
      title: entry.window.webContents.getTitle(),
    });
  }
  return items;
}

function closeProfileWindow(key: string): boolean {
  const entry = profiles.get(key);
  if (!entry) return false;
  profiles.delete(key);
  if (!entry.window.isDestroyed()) entry.window.destroy();
  return true;
}

export function closeBrowserProfile(scope: string, rawProfileId: string): boolean {
  return closeProfileWindow(keyOf(scope, sanitizeProfileId(rawProfileId)));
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
  for (const entry of profiles.values()) {
    if (!entry.window.isDestroyed()) entry.window.destroy();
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
  const profileId = sanitizeProfileId(opts.profileId);
  const profile = profiles.get(keyOf(opts.scope, profileId, opts.tabId));
  if (!profile || profile.window.isDestroyed()) {
    throw new Error(`لا توجد نافذة متصفح مفتوحة للبروفايل «${profileId}»`);
  }
  const requestId = randomUUID();
  const payload: BrowserOtpRequest = {
    requestId,
    profileId,
    url: profile.window.webContents.getURL(),
    title: profile.window.webContents.getTitle(),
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
    return { profileId, filled: false, masked: true, cancelled: true, url: profile.window.webContents.getURL() };
  }
  const selector = opts.selector?.trim() || 'input:focus, input[autocomplete="one-time-code"], input[type="tel"], input[type="number"], input[type="text"]';
  const typed = await typeBrowserText({
    scope: opts.scope,
    profileId,
    tabId: opts.tabId,
    selector,
    text: code,
    clear: true,
    pressEnter: opts.pressEnter !== false,
  });
  return { profileId, filled: typed.typed, masked: true, url: typed.url };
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

export async function executeBrowserCommand(
  action: string,
  payload: Record<string, unknown> = {},
  scope: string,
): Promise<unknown> {
  const tabId = payload.tabId ? String(payload.tabId) : payload.sessionId ? String(payload.sessionId) : undefined;
  switch (String(action || '').trim().toLowerCase()) {
    case 'open':
      return openBrowserUrl({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        tabId,
        url: String(payload.url || ''),
        show: payload.show !== false,
      });
    case 'snapshot':
      return snapshotBrowserPage({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        tabId,
        maxTextChars: payload.maxTextChars ? Number(payload.maxTextChars) : undefined,
        maxElements: payload.maxElements ? Number(payload.maxElements) : undefined,
      });
    case 'click':
      return clickBrowserElement({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        tabId,
        selector: payload.selector ? String(payload.selector) : undefined,
        text: payload.text ? String(payload.text) : undefined,
        index: typeof payload.index === 'number' ? payload.index : undefined,
      });
    case 'type':
      return typeBrowserText({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        tabId,
        selector: String(payload.selector || ''),
        text: String(payload.text ?? ''),
        clear: payload.clear !== false,
        pressEnter: Boolean(payload.pressEnter),
      });
    case 'scroll':
      return scrollBrowserPage({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        tabId,
        deltaY: payload.deltaY ? Number(payload.deltaY) : undefined,
      });
    case 'wait':
      return waitBrowser({
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        ms: payload.ms ? Number(payload.ms) : undefined,
      });
    case 'screenshot':
      return captureBrowserScreenshot({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        tabId,
      });
    case 'batch':
      return executeBrowserBatch({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        tabId,
        steps: Array.isArray(payload.steps) ? (payload.steps as BrowserBatchStep[]) : [],
        finalSnapshot: Boolean(payload.finalSnapshot),
      });
    case 'otp_prompt':
      return requestBrowserOtp({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        tabId,
        selector: payload.selector ? String(payload.selector) : undefined,
        label: payload.label ? String(payload.label) : undefined,
        pressEnter: payload.pressEnter !== false,
      });
    case 'list_profiles':
      return { profiles: listBrowserProfiles(scope) };
    case 'close_profile':
      return { closed: closeBrowserProfile(scope, String(payload.profileId || 'default')) };
    default:
      throw new Error(`إجراء المتصفح غير مدعوم: ${action}`);
  }
}
