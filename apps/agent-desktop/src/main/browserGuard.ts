/**
 * Keeps the agent browser on the public web: no local or internal network address, however a page gets there
 * (typed, redirected, a DNS name pointing inside, a frame, a script), and no device access for the sites it opens.
 * Also applies clean standard Chrome User-Agent strings and optional validated per-profile proxy rules.
 */
import { randomBytes } from 'crypto';
import { existsSync } from 'fs';
import { BlockList, isIP } from 'net';
import path from 'path';
import type { Session } from 'electron';
import { ALLOWED_WORKSPACE_EXTENSIONS } from './localWorkspace';
import type { BrowserDownloadRecord } from '../shared/contract';

const INTERNAL = new BlockList();
// IPv4 rules also match IPv4 addresses written as IPv6 (`::ffff:10.0.0.1`).
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['224.0.0.0', 3],
] as const) {
  INTERNAL.addSubnet(net, bits, 'ipv4');
}
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) {
  INTERNAL.addSubnet(net, bits, 'ipv6');
}

const bareHost = (hostname: string) => hostname.toLowerCase().replace(/^\[|\]$|\.+$/g, '');
const isInternalAddress = (ip: string) => INTERNAL.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
const isInternalHost = (host: string) =>
  !host || (isIP(host) ? isInternalAddress(host) : /(^|\.)(localhost|local|internal)$/.test(host));

/** Strips Electron/app tokens so sites (Google, Meta Ads, WhatsApp Web, Amazon) see standard Chromium. */
export function buildCleanChromeUserAgent(rawUa: string): string {
  return String(rawUa || '')
    .replace(/\s*Electron\/[^\s]+/gi, '')
    .replace(/\s*maxp-agent-studio\/[^\s]+/gi, '')
    .replace(/\s*MaxP\s*Agent\s*Studio\/[^\s]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const ALLOWED_PROXY_PROTOCOLS = new Set(['http:', 'https:', 'socks4:', 'socks5:']);

/** Validates an optional standard proxy URL (http/https/socks4/socks5) for a browser profile. */
export function validateProxyRules(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new Error('صيغة الـ Proxy غير صالحة — استخدم http://host:port أو socks5://host:port');
  }
  if (!ALLOWED_PROXY_PROTOCOLS.has(parsed.protocol.toLowerCase()) || !parsed.hostname) {
    throw new Error('يدعم الـ Proxy بروتوكولات http و https و socks4 و socks5 فقط');
  }
  return parsed.toString().replace(/\/+$/, '');
}

/** Applies or clears standard proxy rules on an isolated profile session. */
export async function applySessionProxy(session: Session, proxyRules?: string | null): Promise<void> {
  if (typeof session.setProxy !== 'function') return;
  const valid = validateProxyRules(proxyRules);
  if (valid) {
    await session.setProxy({ proxyRules: valid });
  } else {
    await session.setProxy({ mode: 'system' });
  }
}

/** Validates that a target URL is a public HTTP(S) URL, as far as its text can tell. */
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
  if (isInternalHost(bareHost(parsed.hostname))) {
    throw new Error('لا يُسمح بفتح عناوين الشبكة الداخلية أو المحلية في متصفح الوكيل');
  }
  return parsed.toString();
}

const LOGIN_PATH_PATTERNS: Array<{ hostRe?: RegExp; pathRe: RegExp; reason: string }> = [
  {
    hostRe: /(^|\.)accounts\.google\.com$/i,
    pathRe: /^\/(v\d+\/)?(signin|servicelogin|accountchooser|challenge|interactive|o\/oauth2)/i,
    reason: 'Google Sign-In',
  },
  {
    hostRe: /(^|\.)facebook\.com$/i,
    pathRe: /^\/(checkpoint|two_step_verification|twofactor|auth\/checkpoint)/i,
    reason: 'Meta Security Checkpoint',
  },
  {
    hostRe: /(^|\.)facebook\.com$/i,
    pathRe: /^\/(login(\.php)?|login\/|business\/login)/i,
    reason: 'Meta / Facebook Login',
  },
  {
    hostRe: /(^|\.)(sellercentral[^.]*\.amazon\.|amazon\.)/i,
    pathRe: /^\/ap\/(signin|mfa|cvf|challenge)/i,
    reason: 'Amazon Sign-In',
  },
  {
    hostRe: /(^|\.)(ads|business)\.tiktok\.com$/i,
    pathRe: /^\/(i18n\/)?(login|signup\/login|auth\/login)/i,
    reason: 'TikTok Ads Login',
  },
  {
    hostRe: /(^|\.)accounts\.shopify\.com$/i,
    pathRe: /^\/(lookup|login|signin|select)/i,
    reason: 'Shopify Login',
  },
  {
    hostRe: /(^|\.)login\.(microsoftonline|live)\.com$/i,
    pathRe: /^\//,
    reason: 'Microsoft Sign-In',
  },
  {
    pathRe: /(^|\/)(login|signin|sign-in|log-in|session-expired|reauth|two[-_]?factor|2fa|checkpoint)(\/|$|\.)/i,
    reason: 'Session Login Required',
  },
];

const LOGIN_TITLE_RE =
  /^(sign\s*in|log\s*in|log\s*into\s+facebook|sign\s*in\s+to\s+your\s+account|session\s*expired|تسجيل\s*الدخول|انتهت\s*(?:جلسة\s*الدخول|الجلسة))(\s*[-–|:—]|$)/i;

const WORKSPACE_PATH_EXCLUSION_RE =
  /(^|\/)(dashboard|adsmanager|campaigns|orders|products|inventory|inbox|messages|reports|analytics|settings|home|overview)(\/|$)/i;

/**
 * Pure heuristic detector for expired-session / login-wall redirects across merchant portals
 * (Meta Ads, Amazon Seller Central, Google Ads, TikTok Ads, Shopify, and standard web apps).
 */
export function detectLoginWall(rawUrl: string, rawTitle?: string): { loginRequired: boolean; reason: string | null } {
  const text = String(rawUrl || '').trim();
  if (!text) return { loginRequired: false, reason: null };
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return { loginRequired: false, reason: null };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { loginRequired: false, reason: null };
  }

  const host = bareHost(parsed.hostname);
  const pathname = parsed.pathname || '/';

  for (const rule of LOGIN_PATH_PATTERNS) {
    if (rule.hostRe && !rule.hostRe.test(host)) continue;
    if (rule.pathRe.test(pathname)) {
      return { loginRequired: true, reason: rule.reason };
    }
  }

  const title = String(rawTitle || '').trim();
  if (title && LOGIN_TITLE_RE.test(title) && !WORKSPACE_PATH_EXCLUSION_RE.test(pathname)) {
    return { loginRequired: true, reason: 'Session Login Required' };
  }

  return { loginRequired: false, reason: null };
}

/** Whether the browser may send this request. Names are resolved by the session itself, so it connects to what was checked. */
export async function isPublicRequest(url: string, resolveHost: Session['resolveHost']): Promise<boolean> {
  const { protocol, hostname } = new URL(url);
  if (protocol === 'data:' || protocol === 'blob:') return true;
  if (!/^(https?|wss?):$/.test(protocol)) return false;
  const host = bareHost(hostname);
  if (isInternalHost(host)) return false;
  if (isIP(host)) return true;
  const { endpoints } = await resolveHost(host);
  return endpoints.length > 0 && !endpoints.some(({ address }) => isInternalAddress(address));
}

/** What ordinary sites need to sign in and work. Camera, location, opening other programs and the rest are refused. */
const SITE_PERMISSIONS = new Set(['clipboard-sanitized-write', 'fullscreen', 'storage-access', 'top-level-storage-access']);

const guardedSessions = new WeakSet<Session>();

/** Applies SSRF/permission lockdown and clean Chrome User-Agent once per isolated session. */
export function guardBrowserSession(session: Session): void {
  if (guardedSessions.has(session)) return;
  guardedSessions.add(session);

  if (typeof session.getUserAgent === 'function' && typeof session.setUserAgent === 'function') {
    const cleanUa = buildCleanChromeUserAgent(session.getUserAgent());
    if (cleanUa) session.setUserAgent(cleanUa);
  }

  session.webRequest.onBeforeRequest(({ url }, callback) => {
    isPublicRequest(url, (host) => session.resolveHost(host)).then(
      (allowed) => callback({ cancel: !allowed }),
      () => callback({ cancel: true }),
    );
  });
  session.setPermissionRequestHandler((_contents, permission, callback) => callback(SITE_PERMISSIONS.has(permission)));
  session.setPermissionCheckHandler((_contents, permission) => SITE_PERMISSIONS.has(permission));
}

const MAX_DOWNLOAD_RECORDS = 20;
const AGENT_DOWNLOAD_WINDOW_MS = 25_000;
const downloadTrackedSessions = new WeakSet<Session>();
const downloadsByPartition = new Map<string, BrowserDownloadRecord[]>();
const downloadPathsByKey = new Map<string, string>();
const partitionAgentActivity = new Map<string, number>();

/** Stamps the partition so downloads triggered right after an agent action auto-save into localWorkspace without OS dialogs. */
export function markPartitionAgentActive(partitionKey: string, atMs = Date.now()): void {
  partitionAgentActivity.set(partitionKey, atMs);
}

export function listSessionDownloads(partitionKey: string): BrowserDownloadRecord[] {
  return [...(downloadsByPartition.get(partitionKey) || [])];
}

/** Resolves the verified on-disk save path for a tracked download inside the given isolated partition only. */
export function getTrackedDownloadPath(partitionKey: string, downloadId: string): string | null {
  return downloadPathsByKey.get(`${partitionKey}:${downloadId}`) ?? null;
}

export function clearSessionDownloads(partitionKey: string): void {
  const existing = downloadsByPartition.get(partitionKey) || [];
  for (const r of existing) downloadPathsByKey.delete(`${partitionKey}:${r.id}`);
  downloadsByPartition.delete(partitionKey);
  partitionAgentActivity.delete(partitionKey);
}

function sanitizeDownloadFilename(rawName: string): string {
  const base = path.basename(String(rawName || 'download')).replace(/[^a-zA-Z0-9._\u0600-\u06FF-]+/g, '_');
  const trimmed = base.replace(/^_+|_+$/g, '');
  return trimmed || 'download.dat';
}

function pickUniqueWorkspaceTarget(workspaceDir: string, filename: string): { safeName: string; fullPath: string } {
  const safe = sanitizeDownloadFilename(filename);
  const ext = path.extname(safe);
  const stem = safe.slice(0, safe.length - ext.length) || 'download';
  let candidate = safe;
  let fullPath = path.join(workspaceDir, candidate);
  if (existsSync(fullPath)) {
    candidate = `${stem}-${Date.now().toString(36)}${ext}`;
    fullPath = path.join(workspaceDir, candidate);
  }
  return { safeName: candidate, fullPath };
}

/**
 * Tracks browser downloads per isolated partition. When a download starts during/right after
 * an agent action and an authorized `localWorkspacePath` is configured, safe merchant files
 * (`.csv`, `.xlsx`, `.pdf`, `.docx`, images, `.txt`) are saved directly into the workspace.
 */
export function trackSessionDownloads(
  session: Session,
  partitionKey: string,
  getWorkspaceDir: () => string | null | undefined,
  onChange?: (partitionKey: string, records: BrowserDownloadRecord[]) => void,
): void {
  if (!session || downloadTrackedSessions.has(session) || typeof session.on !== 'function') return;
  downloadTrackedSessions.add(session);

  session.on('will-download', (_event, item) => {
    const rawName = typeof item.getFilename === 'function' ? item.getFilename() : 'download';
    const ext = path.extname(rawName).toLowerCase();
    const workspaceDir = getWorkspaceDir?.();
    const lastAgentAt = partitionAgentActivity.get(partitionKey) || 0;
    const isAgentTriggered = Date.now() - lastAgentAt <= AGENT_DOWNLOAD_WINDOW_MS;

    let savedToWorkspace = false;
    let relativePath: string | null = null;
    let finalFilename = sanitizeDownloadFilename(rawName);
    let knownSavePath: string | null = null;

    if (workspaceDir && isAgentTriggered && ALLOWED_WORKSPACE_EXTENSIONS.has(ext) && typeof item.setSavePath === 'function') {
      try {
        const root = path.resolve(workspaceDir);
        const picked = pickUniqueWorkspaceTarget(root, rawName);
        item.setSavePath(picked.fullPath);
        knownSavePath = picked.fullPath;
        savedToWorkspace = true;
        relativePath = picked.safeName;
        finalFilename = picked.safeName;
      } catch {
        // fall back to default browser download behavior
      }
    }

    const record: BrowserDownloadRecord = {
      id: `dl_${randomBytes(4).toString('hex')}`,
      filename: finalFilename,
      relativePath,
      url: typeof item.getURL === 'function' ? String(item.getURL() || '').slice(0, 400) : '',
      totalBytes: typeof item.getTotalBytes === 'function' ? Number(item.getTotalBytes() || 0) : 0,
      receivedBytes: typeof item.getReceivedBytes === 'function' ? Number(item.getReceivedBytes() || 0) : 0,
      state: 'progressing',
      savedToWorkspace,
      updatedAt: new Date().toISOString(),
    };
    if (knownSavePath) downloadPathsByKey.set(`${partitionKey}:${record.id}`, knownSavePath);

    const list = downloadsByPartition.get(partitionKey) || [];
    list.unshift(record);
    if (list.length > MAX_DOWNLOAD_RECORDS) {
      const evicted = list.splice(MAX_DOWNLOAD_RECORDS);
      for (const old of evicted) downloadPathsByKey.delete(`${partitionKey}:${old.id}`);
    }
    downloadsByPartition.set(partitionKey, list);
    onChange?.(partitionKey, [...list]);

    if (typeof item.on === 'function') {
      item.on('updated', (_ev, state) => {
        record.receivedBytes = typeof item.getReceivedBytes === 'function' ? Number(item.getReceivedBytes() || 0) : record.receivedBytes;
        record.totalBytes = typeof item.getTotalBytes === 'function' ? Number(item.getTotalBytes() || 0) : record.totalBytes;
        if (state === 'interrupted') record.state = 'interrupted';
        const p = typeof item.getSavePath === 'function' ? item.getSavePath() : '';
        if (p) downloadPathsByKey.set(`${partitionKey}:${record.id}`, p);
        record.updatedAt = new Date().toISOString();
        onChange?.(partitionKey, [...list]);
      });
      item.once('done', (_ev, state) => {
        record.receivedBytes = typeof item.getReceivedBytes === 'function' ? Number(item.getReceivedBytes() || 0) : record.receivedBytes;
        record.totalBytes = typeof item.getTotalBytes === 'function' ? Number(item.getTotalBytes() || 0) : record.totalBytes;
        record.state = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'interrupted';
        const p = typeof item.getSavePath === 'function' ? item.getSavePath() : '';
        if (p) downloadPathsByKey.set(`${partitionKey}:${record.id}`, p);
        record.updatedAt = new Date().toISOString();
        onChange?.(partitionKey, [...list]);
      });
    }
  });
}
