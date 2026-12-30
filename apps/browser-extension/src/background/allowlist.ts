const BLOCKED_SCHEMES = new Set([
  'chrome:',
  'chrome-extension:',
  'edge:',
  'moz-extension:',
  'about:',
  'file:',
  'javascript:',
  'data:',
  'view-source:',
]);

export function normalizeDomainPattern(raw: string): string | null {
  let value = String(raw || '').trim().toLowerCase();
  if (!value || value === '*' || value === '<all_urls>') return null;
  if (/^[a-z]+:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      value = parsed.hostname.toLowerCase();
      if (parsed.port && (value === 'localhost' || value === '127.0.0.1')) {
        value = `${value}:${parsed.port}`;
      }
    } catch {
      return null;
    }
  } else {
    value = value.split('/')[0];
  }
  value = value.replace(/^\.+/, '');
  if (!value || value === '*') return null;
  if (!/^(\*\.)?[a-z0-9.-]+(:\d+)?$/.test(value)) return null;
  return value;
}

export function isUrlAllowedForDomains(targetUrl: string | undefined, allowedDomains: string[]): boolean {
  if (!targetUrl || typeof targetUrl !== 'string') return false;
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return false;
  }

  const proto = parsed.protocol.toLowerCase();
  if (BLOCKED_SCHEMES.has(proto) || (proto !== 'http:' && proto !== 'https:')) {
    return false;
  }

  const normalizedList = (allowedDomains || [])
    .map(normalizeDomainPattern)
    .filter((d): d is string => Boolean(d));
  if (normalizedList.length === 0) return false;

  const host = parsed.hostname.toLowerCase();
  const hostWithPort = parsed.port ? `${host}:${parsed.port}` : host;

  return normalizedList.some((pattern) => {
    if (pattern.startsWith('*.')) {
      const base = pattern.slice(2);
      return host === base || host.endsWith(`.${base}`);
    }
    if (pattern.includes(':')) {
      return hostWithPort === pattern;
    }
    return host === pattern || host === `www.${pattern}`;
  });
}

export function extractDomainForAllowlist(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (parsed.port && (host === 'localhost' || host === '127.0.0.1')) {
      return `${host}:${parsed.port}`;
    }
    return host;
  } catch {
    return null;
  }
}
