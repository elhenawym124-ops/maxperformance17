/**
 * Outbound HTTPS URL safety guard against Server-Side Request Forgery (SSRF).
 * Blocks non-HTTPS schemes, localhost/internal hostnames, and private/link-local IPv4/IPv6 ranges.
 */
const dns = require('dns').promises;
const net = require('net');

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

function isPrivateIPv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local / Cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isPrivateIPv6(ip) {
  const norm = ip.toLowerCase();
  if (norm === '::' || norm === '::1') return true;
  if (norm.startsWith('fc') || norm.startsWith('fd')) return true; // ULA fc00::/7
  if (norm.startsWith('fe8') || norm.startsWith('fe9') || norm.startsWith('fea') || norm.startsWith('feb')) return true; // Link-local fe80::/10
  if (norm.startsWith('::ffff:')) {
    const v4 = norm.slice(7);
    if (net.isIPv4(v4)) return isPrivateIPv4(v4);
  }
  return false;
}

function isPrivateIp(address) {
  if (net.isIPv4(address)) return isPrivateIPv4(address);
  if (net.isIPv6(address)) return isPrivateIPv6(address);
  return true;
}

/**
 * Validates that `rawUrl` is a public HTTPS URL and (when `checkDns` is true) resolves only to public IPs.
 * Throws an Error with `statusCode = 400` if blocked.
 */
async function assertSafeOutboundUrl(rawUrl, { checkDns = true } = {}) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    const err = new Error('الرابط غير صالح');
    err.statusCode = 400;
    throw err;
  }

  if (parsed.protocol !== 'https:') {
    const err = new Error('يجب أن يبدأ الرابط الخارجي بـ https://');
    err.statusCode = 400;
    throw err;
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    const err = new Error('غير مسموح بالاتصال بعناوين الشبكة الداخلية أو المحلية');
    err.statusCode = 400;
    throw err;
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      const err = new Error('غير مسموح بالاتصال بعناوين IP خاصة أو محلية');
      err.statusCode = 400;
      throw err;
    }
    return parsed;
  }

  if (checkDns) {
    let records;
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      const err = new Error('تعذر التحقق من نطاق الرابط الخارجي (DNS)');
      err.statusCode = 400;
      throw err;
    }
    if (!records || !records.length || records.some((r) => isPrivateIp(r.address))) {
      const err = new Error('النطاق يشير إلى عنوان شبكة داخلية غير مسموح به');
      err.statusCode = 400;
      throw err;
    }
  }

  return parsed;
}

module.exports = {
  assertSafeOutboundUrl,
  isPrivateIp,
};
