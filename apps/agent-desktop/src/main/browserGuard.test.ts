// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Session } from 'electron';
import { guardBrowserSession, isPublicRequest, validateBrowserUrl } from './browserGuard';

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
});
