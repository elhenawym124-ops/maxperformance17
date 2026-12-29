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
import { app, BrowserWindow } from 'electron';
import { readdir, rm } from 'fs/promises';
import path from 'path';
import { guardBrowserSession, validateBrowserUrl } from './browserGuard';
import type { DesktopBrowserProfileInfo } from '../shared/contract';

const MAX_PROFILES = 12;
const NAV_TIMEOUT_MS = 25_000;
const MAX_WAIT_MS = 10_000;

interface ManagedBrowserProfile {
  scope: string;
  profileId: string;
  partition: string;
  window: BrowserWindow;
  lastUsedAt: number;
}

const profiles = new Map<string, ManagedBrowserProfile>();
const keyOf = (scope: string, profileId: string) => `${scope}:${profileId}`;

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

function getOrCreateProfile(scope: string, rawProfileId?: string, show = true): ManagedBrowserProfile {
  const profileId = sanitizeProfileId(rawProfileId);
  const key = keyOf(scope, profileId);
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

  const partition = `persist:maxp-${scope}-${profileId}`;
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    show,
    title: `MaxP Browser · ${profileId}`,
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

async function loadUrlWithTimeout(win: BrowserWindow, url: string): Promise<void> {
  await Promise.race([
    win.loadURL(url).catch((err: { code?: string }) => {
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
  url: string;
  show?: boolean;
}): Promise<{ profileId: string; url: string; title: string }> {
  const safeUrl = validateBrowserUrl(opts.url);
  const profile = getOrCreateProfile(opts.scope, opts.profileId, opts.show !== false);
  await loadUrlWithTimeout(profile.window, safeUrl);
  return {
    profileId: profile.profileId,
    url: profile.window.webContents.getURL(),
    title: profile.window.webContents.getTitle(),
  };
}

export async function snapshotBrowserPage(opts: {
  scope: string;
  profileId?: string;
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
  const profile = profiles.get(keyOf(opts.scope, profileId));
  if (!profile || profile.window.isDestroyed()) {
    throw new Error(`لا توجد نافذة متصفح مفتوحة للبروفايل «${profileId}» — افتح رابطاً أولاً.`);
  }
  profile.lastUsedAt = Date.now();
  const maxText = Math.max(500, Math.min(Number(opts.maxTextChars) || 4000, 12_000));
  const maxEls = Math.max(10, Math.min(Number(opts.maxElements) || 60, 120));

  const data = await profile.window.webContents.executeJavaScript(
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

  return { profileId: profile.profileId, ...data };
}

export async function clickBrowserElement(opts: {
  scope: string;
  profileId?: string;
  selector?: string;
  text?: string;
  index?: number;
}): Promise<{ profileId: string; clicked: boolean; target: string; url: string }> {
  const profileId = sanitizeProfileId(opts.profileId);
  const profile = profiles.get(keyOf(opts.scope, profileId));
  if (!profile || profile.window.isDestroyed()) {
    throw new Error(`لا توجد نافذة متصفح مفتوحة للبروفايل «${profileId}»`);
  }
  profile.lastUsedAt = Date.now();
  const selectorJson = JSON.stringify(opts.selector || '');
  const textJson = JSON.stringify(opts.text || '');
  const indexNum = Number.isInteger(opts.index) ? Number(opts.index) : 0;

  const res = await profile.window.webContents.executeJavaScript(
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
    profileId: profile.profileId,
    clicked: Boolean(res?.clicked),
    target: String(res?.target || ''),
    url: profile.window.webContents.getURL(),
  };
}

export async function typeBrowserText(opts: {
  scope: string;
  profileId?: string;
  selector: string;
  text: string;
  clear?: boolean;
  pressEnter?: boolean;
}): Promise<{ profileId: string; typed: boolean; length: number; url: string }> {
  const profileId = sanitizeProfileId(opts.profileId);
  const profile = profiles.get(keyOf(opts.scope, profileId));
  if (!profile || profile.window.isDestroyed()) {
    throw new Error(`لا توجد نافذة متصفح مفتوحة للبروفايل «${profileId}»`);
  }
  if (!String(opts.selector || '').trim()) {
    throw new Error('المحدد (selector) مطلوب للكتابة');
  }
  profile.lastUsedAt = Date.now();

  const selJson = JSON.stringify(opts.selector);
  const valJson = JSON.stringify(String(opts.text ?? ''));
  const shouldClear = opts.clear !== false;
  const pressEnter = Boolean(opts.pressEnter);

  const res = await profile.window.webContents.executeJavaScript(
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
    profileId: profile.profileId,
    typed: Boolean(res?.typed),
    length: Number(res?.length || 0),
    url: profile.window.webContents.getURL(),
  };
}

export async function scrollBrowserPage(opts: {
  scope: string;
  profileId?: string;
  deltaY?: number;
}): Promise<{ profileId: string; scrollY: number; scrollHeight: number }> {
  const profileId = sanitizeProfileId(opts.profileId);
  const profile = profiles.get(keyOf(opts.scope, profileId));
  if (!profile || profile.window.isDestroyed()) {
    throw new Error(`لا توجد نافذة متصفح مفتوحة للبروفايل «${profileId}»`);
  }
  profile.lastUsedAt = Date.now();
  const delta = Math.max(-5000, Math.min(Number(opts.deltaY) || 700, 5000));
  const res = await profile.window.webContents.executeJavaScript(
    `(() => { window.scrollBy(0, ${delta}); return { scrollY: Math.round(window.scrollY), scrollHeight: document.body.scrollHeight }; })()`,
    true,
  );
  return { profileId: profile.profileId, scrollY: Number(res?.scrollY || 0), scrollHeight: Number(res?.scrollHeight || 0) };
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
}): Promise<{ profileId: string; url: string; title: string; dataUrl: string }> {
  const profileId = sanitizeProfileId(opts.profileId);
  const profile = profiles.get(keyOf(opts.scope, profileId));
  if (!profile || profile.window.isDestroyed()) {
    throw new Error(`لا توجد نافذة متصفح مفتوحة للبروفايل «${profileId}»`);
  }
  profile.lastUsedAt = Date.now();
  const image = await profile.window.webContents.capturePage();
  const resized = image.getSize().width > 1280 ? image.resize({ width: 1280 }) : image;
  const dataUrl = `data:image/jpeg;base64,${resized.toJPEG(75).toString('base64')}`;
  return {
    profileId: profile.profileId,
    url: profile.window.webContents.getURL(),
    title: profile.window.webContents.getTitle(),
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
  for (const entry of profiles.values()) {
    if (!entry.window.isDestroyed()) entry.window.destroy();
  }
  profiles.clear();
}

export async function executeBrowserCommand(
  action: string,
  payload: Record<string, unknown> = {},
  scope: string,
): Promise<unknown> {
  switch (String(action || '').trim().toLowerCase()) {
    case 'open':
      return openBrowserUrl({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        url: String(payload.url || ''),
        show: payload.show !== false,
      });
    case 'snapshot':
      return snapshotBrowserPage({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        maxTextChars: payload.maxTextChars ? Number(payload.maxTextChars) : undefined,
        maxElements: payload.maxElements ? Number(payload.maxElements) : undefined,
      });
    case 'click':
      return clickBrowserElement({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        selector: payload.selector ? String(payload.selector) : undefined,
        text: payload.text ? String(payload.text) : undefined,
        index: typeof payload.index === 'number' ? payload.index : undefined,
      });
    case 'type':
      return typeBrowserText({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        selector: String(payload.selector || ''),
        text: String(payload.text ?? ''),
        clear: payload.clear !== false,
        pressEnter: Boolean(payload.pressEnter),
      });
    case 'scroll':
      return scrollBrowserPage({
        scope,
        profileId: payload.profileId ? String(payload.profileId) : undefined,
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
      });
    case 'list_profiles':
      return { profiles: listBrowserProfiles(scope) };
    case 'close_profile':
      return { closed: closeBrowserProfile(scope, String(payload.profileId || 'default')) };
    default:
      throw new Error(`إجراء المتصفح غير مدعوم: ${action}`);
  }
}
