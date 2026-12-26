/**
 * Client-Isolated Browser Engine for MaxP Agent Studio (v3.5.0).
 *
 * Uses Electron's native Chromium `BrowserWindow` with persistent per-client
 * storage partitions (`persist:maxp-client-<safeId>`) so each agency client
 * gets isolated cookies, sessions, and localStorage with zero cross-contamination
 * (critical for Meta Ads Manager, TikTok Ads, Google Ads, and Amazon Seller Central).
 *
 * Security invariants:
 * - Only `https:` and `http:` public URLs are allowed (blocks `file:`, `javascript:`,
 *   `chrome:`, `data:`, localhost, and private RFC1918 / link-local ranges).
 * - Sandboxed renderer (`sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`).
 * - Bounded text extraction, element list size, and wait timeouts.
 */
import { BrowserWindow } from 'electron';
import type { DesktopBrowserProfileInfo } from '../shared/contract';

const MAX_PROFILES = 12;
const NAV_TIMEOUT_MS = 25_000;
const MAX_WAIT_MS = 10_000;

interface ManagedBrowserProfile {
  profileId: string;
  partition: string;
  window: BrowserWindow;
  lastUsedAt: number;
}

const profiles = new Map<string, ManagedBrowserProfile>();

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

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::'
  ) {
    return true;
  }
  // IPv4 private / loopback / link-local / CGNAT
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  // IPv6 link-local / ULA
  if (/^(fe80|fc|fd)/i.test(host)) return true;
  return false;
}

/** Validates that a target URL is a safe public HTTP(S) URL. */
export function validateBrowserUrl(rawUrl: unknown): string {
  const text = String(rawUrl || '').trim();
  if (!text) throw new Error('الرابط مطلوب');
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new Error('صيغة الرابط غير صالحة');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('يُسمح فقط بروابط http و https');
  }
  if (isPrivateOrLocalHostname(parsed.hostname)) {
    throw new Error('لا يُسمح بفتح عناوين الشبكة الداخلية أو المحلية في متصفح الوكيل');
  }
  return parsed.toString();
}

function getOrCreateProfile(rawProfileId?: string, show = true): ManagedBrowserProfile {
  const profileId = sanitizeProfileId(rawProfileId);
  const existing = profiles.get(profileId);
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
    if (oldestKey) closeBrowserProfile(oldestKey);
  }

  const partition = `persist:maxp-client-${profileId}`;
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
    profileId,
    partition,
    window: win,
    lastUsedAt: Date.now(),
  };

  win.on('closed', () => {
    profiles.delete(profileId);
  });

  profiles.set(profileId, entry);
  return entry;
}

async function loadUrlWithTimeout(win: BrowserWindow, url: string): Promise<void> {
  await Promise.race([
    win.loadURL(url),
    new Promise<void>((_res, rej) =>
      setTimeout(() => rej(new Error('انتهت مهلة تحميل الصفحة في المتصفح')), NAV_TIMEOUT_MS),
    ),
  ]);
  // Give SPAs (Ads Manager / TikTok / Shopify) a brief settle window
  await new Promise((r) => setTimeout(r, 600));
}

export async function openBrowserUrl(opts: {
  profileId?: string;
  url: string;
  show?: boolean;
}): Promise<{ profileId: string; url: string; title: string }> {
  const safeUrl = validateBrowserUrl(opts.url);
  const profile = getOrCreateProfile(opts.profileId, opts.show !== false);
  await loadUrlWithTimeout(profile.window, safeUrl);
  return {
    profileId: profile.profileId,
    url: profile.window.webContents.getURL(),
    title: profile.window.webContents.getTitle(),
  };
}

export async function snapshotBrowserPage(opts: {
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
  const profile = profiles.get(profileId);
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
  profileId?: string;
  selector?: string;
  text?: string;
  index?: number;
}): Promise<{ profileId: string; clicked: boolean; target: string; url: string }> {
  const profileId = sanitizeProfileId(opts.profileId);
  const profile = profiles.get(profileId);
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
  profileId?: string;
  selector: string;
  text: string;
  clear?: boolean;
  pressEnter?: boolean;
}): Promise<{ profileId: string; typed: boolean; length: number }> {
  const profileId = sanitizeProfileId(opts.profileId);
  const profile = profiles.get(profileId);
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
  };
}

export async function scrollBrowserPage(opts: {
  profileId?: string;
  deltaY?: number;
}): Promise<{ profileId: string; scrollY: number; scrollHeight: number }> {
  const profileId = sanitizeProfileId(opts.profileId);
  const profile = profiles.get(profileId);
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
  profileId?: string;
}): Promise<{ profileId: string; url: string; title: string; dataUrl: string }> {
  const profileId = sanitizeProfileId(opts.profileId);
  const profile = profiles.get(profileId);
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

export function listBrowserProfiles(): DesktopBrowserProfileInfo[] {
  const items: DesktopBrowserProfileInfo[] = [];
  for (const [profileId, entry] of profiles.entries()) {
    if (entry.window.isDestroyed()) {
      profiles.delete(profileId);
      continue;
    }
    items.push({
      profileId,
      partition: entry.partition,
      url: entry.window.webContents.getURL(),
      title: entry.window.webContents.getTitle(),
    });
  }
  return items;
}

export function closeBrowserProfile(rawProfileId: string): boolean {
  const profileId = sanitizeProfileId(rawProfileId);
  const entry = profiles.get(profileId);
  if (!entry) return false;
  profiles.delete(profileId);
  if (!entry.window.isDestroyed()) entry.window.destroy();
  return true;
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
): Promise<unknown> {
  switch (String(action || '').trim().toLowerCase()) {
    case 'open':
      return openBrowserUrl({
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        url: String(payload.url || ''),
        show: payload.show !== false,
      });
    case 'snapshot':
      return snapshotBrowserPage({
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        maxTextChars: payload.maxTextChars ? Number(payload.maxTextChars) : undefined,
        maxElements: payload.maxElements ? Number(payload.maxElements) : undefined,
      });
    case 'click':
      return clickBrowserElement({
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        selector: payload.selector ? String(payload.selector) : undefined,
        text: payload.text ? String(payload.text) : undefined,
        index: typeof payload.index === 'number' ? payload.index : undefined,
      });
    case 'type':
      return typeBrowserText({
        profileId: payload.profileId ? String(payload.profileId) : undefined,
        selector: String(payload.selector || ''),
        text: String(payload.text ?? ''),
        clear: payload.clear !== false,
        pressEnter: Boolean(payload.pressEnter),
      });
    case 'scroll':
      return scrollBrowserPage({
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
        profileId: payload.profileId ? String(payload.profileId) : undefined,
      });
    case 'list_profiles':
      return { profiles: listBrowserProfiles() };
    case 'close_profile':
      return { closed: closeBrowserProfile(String(payload.profileId || 'default')) };
    default:
      throw new Error(`إجراء المتصفح غير مدعوم: ${action}`);
  }
}
