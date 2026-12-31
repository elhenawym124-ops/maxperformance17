/**
 * Keeps the agent browser on the public web: no local or internal network address, however a page gets there
 * (typed, redirected, a DNS name pointing inside, a frame, a script), and no device access for the sites it opens.
 * Also applies clean standard Chrome User-Agent strings and optional validated per-profile proxy rules.
 */
import { BlockList, isIP } from 'net';
import type { Session } from 'electron';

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
