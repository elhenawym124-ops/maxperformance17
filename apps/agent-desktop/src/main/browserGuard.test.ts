// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Session } from 'electron';
import {
  applySessionProxy,
  buildCleanChromeUserAgent,
  guardBrowserSession,
  isPublicRequest,
  validateBrowserUrl,
  validateProxyRules,
} from './browserGuard';

const resolvesTo = (...ips: string[]) =>
  vi.fn(async () => ({ endpoints: ips.map((address) => ({ address, family: address.includes(':') ? 'ipv6' : 'ipv4' })) })) as unknown as Session['resolveHost'];

describe('validateBrowserUrl', () => {
  it.each([
    'http://localhost./',
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:192.168.1.1]/',
    'http://[fd00::1]/',
    'http://2130706433/',
    'http://100.64.0.1/',
    'http://printer.local/',
  ])('refuses the internal address %s', (url) => expect(() => validateBrowserUrl(url)).toThrow());

  it.each(['https://fcbarcelona.com/', 'https://fdj.fr/', 'https://fe80.example/', 'http://8.8.8.8/', 'https://mylocal.com/'])(
    'opens the public site %s',
    (url) => expect(validateBrowserUrl(url)).toBe(url),
  );
});

describe('isPublicRequest', () => {
  it.each([['127.0.0.1'], ['192.168.1.1'], ['::1'], ['fd00::1'], ['93.184.216.34', '10.0.0.5'], []])(
    'refuses a name that resolves to %j',
    async (...ips) => expect(await isPublicRequest('https://innocent.example/', resolvesTo(...ips))).toBe(false),
  );

  it('allows a public name, its sockets, and what a page holds in memory', async () => {
    const publicSite = resolvesTo('93.184.216.34', '2606:2800:220:1::1');
    for (const url of ['https://example.com/', 'wss://example.com/live', 'blob:https://example.com/1', 'data:image/png;base64,AA']) {
      expect(await isPublicRequest(url, publicSite)).toBe(true);
    }
  });

  it('refuses other schemes', async () => {
    expect(await isPublicRequest('file:///C:/Windows/win.ini', resolvesTo('93.184.216.34'))).toBe(false);
  });
});

describe('guardBrowserSession', () => {
  const guard = (resolveHost: Session['resolveHost']) => {
    const session = { resolveHost, webRequest: { onBeforeRequest: vi.fn() }, setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() };
    guardBrowserSession(session as unknown as Session);
    return session;
  };

  it('cancels a request whose name cannot be resolved', async () => {
    const session = guard(vi.fn().mockRejectedValue(new Error('ERR_NAME_NOT_RESOLVED')));
    const answer = await new Promise((resolve) => session.webRequest.onBeforeRequest.mock.calls[0][0]({ url: 'https://nowhere.example/' }, resolve));
    expect(answer).toEqual({ cancel: true });
  });

  it('gives sites no camera, location or other programs', () => {
    const session = guard(resolvesTo('93.184.216.34'));
    const asked = (permission: string) => {
      const callback = vi.fn();
      session.setPermissionRequestHandler.mock.calls[0][0](null, permission, callback);
      return [callback.mock.calls[0][0], session.setPermissionCheckHandler.mock.calls[0][0](null, permission)];
    };
    for (const permission of ['media', 'geolocation', 'openExternal', 'clipboard-read']) expect(asked(permission)).toEqual([false, false]);
    expect(asked('fullscreen')).toEqual([true, true]);
  });

  it('strips Electron and app tokens from the session User-Agent while keeping real Chrome version', () => {
    let ua =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) maxp-agent-studio/4.1.0 Chrome/156.0.8078.159 Electron/45.8.2 Safari/537.36';
    const ses = {
      resolveHost: resolvesTo('93.184.216.34'),
      webRequest: { onBeforeRequest: vi.fn() },
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
      getUserAgent: () => ua,
      setUserAgent: (next: string) => {
        ua = next;
      },
    };
    guardBrowserSession(ses as unknown as Session);
    // Calling twice must be idempotent (WeakSet guard)
    guardBrowserSession(ses as unknown as Session);
    expect(ses.webRequest.onBeforeRequest).toHaveBeenCalledTimes(1);
    expect(ua).not.toContain('Electron/');
    expect(ua).not.toContain('maxp-agent-studio/');
    expect(ua).toContain('Chrome/156.0.8078.159');
  });
});

describe('buildCleanChromeUserAgent & validateProxyRules', () => {
  it('normalizes Chrome User-Agent cleanly', () => {
    const clean = buildCleanChromeUserAgent(
      'Mozilla/5.0 MaxP Agent Studio/4.1.0 Chrome/156.0.0.0 Electron/45.8.2 Safari/537.36',
    );
    expect(clean).toBe('Mozilla/5.0 Chrome/156.0.0.0 Safari/537.36');
  });

  it('validates standard proxy protocols and applies proxy rules to isolated sessions', async () => {
    expect(validateProxyRules('')).toBeNull();
    expect(validateProxyRules(null)).toBeNull();
    expect(validateProxyRules('http://127.0.0.1:8080/')).toBe('http://127.0.0.1:8080');
    expect(validateProxyRules('socks5://proxy.company.com:1080')).toBe('socks5://proxy.company.com:1080');
    expect(() => validateProxyRules('ftp://proxy.company.com:21')).toThrow();
    expect(() => validateProxyRules('not-a-proxy')).toThrow();

    const setProxy = vi.fn().mockResolvedValue(undefined);
    await applySessionProxy({ setProxy } as unknown as Session, 'socks5://proxy.company.com:1080');
    expect(setProxy).toHaveBeenCalledWith({ proxyRules: 'socks5://proxy.company.com:1080' });
    await applySessionProxy({ setProxy } as unknown as Session, null);
    expect(setProxy).toHaveBeenLastCalledWith({ mode: 'system' });
  });
});
