// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({
  token: 'mine' as string | null,
  isAuthenticated: true,
  user: { id: 'u1', companyId: 'c1' },
}));
const settingsState = vi.hoisted(() => ({ remoteControlEnabled: true }));
vi.mock('electron', () => ({}));
vi.mock('./api', () => ({ client: { request } }));
vi.mock('./device', () => ({
  getDeviceFingerprint: () => 'this-pc',
  getPlatform: () => 'test',
  describeDevice: () => ({ deviceName: 'Office-PC' }),
}));
vi.mock('./version', () => ({ getAppVersion: () => '4.7.4' }));
vi.mock('./settingsGuard', () => ({ localServersOf: () => [] }));
vi.mock('./browserEngine', () => ({ executeBrowserCommand: vi.fn(), listBrowserProfiles: () => [] }));
vi.mock('./store', () => ({
  session,
  settings: { get: () => settingsState },
  companiesCache: { get: () => [{ id: 'c1' }, { id: 'c2' }] },
  scopeOf: () => 's',
}));

import { handleDesktopCommand, registerDesktopBridge, unregisterDesktopBridge } from './desktopBridge';

beforeEach(() => {
  request.mockReset().mockRejectedValue(new Error('offline'));
  session.token = 'mine';
  session.isAuthenticated = true;
  settingsState.remoteControlEnabled = true;
  unregisterDesktopBridge();
  request.mockReset().mockRejectedValue(new Error('offline'));
});

it('tells every company that this computer signed out, with the token it had', async () => {
  unregisterDesktopBridge();
  session.token = null;
  await Promise.resolve();
  expect(request.mock.calls.map(([method, url, options]) => [method, url, options.companyId, options.token, options.body])).toEqual([
    ['POST', '/api/v1/agent/desktop/unregister', 'c1', 'mine', { deviceId: 'this-pc' }],
    ['POST', '/api/v1/agent/desktop/unregister', 'c2', 'mine', { deviceId: 'this-pc' }],
  ]);
});

it('says nothing when nobody is signed in', () => {
  session.token = null;
  unregisterDesktopBridge();
  expect(request).not.toHaveBeenCalled();
});

it('omits remoteControlEnabled on routine heartbeats and honors server pause per company', async () => {
  request.mockImplementation(async (_m: string, _u: string, opts: { companyId: string }) => ({
    success: true,
    bridge: { deviceId: 'this-pc', remoteControlEnabled: opts.companyId !== 'c1' },
  }));

  await registerDesktopBridge('heartbeat');
  expect(request).toHaveBeenCalledTimes(2);
  for (const [, url, opts] of request.mock.calls) {
    expect(url).toBe('/api/v1/agent/desktop/register');
    expect(opts.body.connectReason).toBe('heartbeat');
    expect('remoteControlEnabled' in opts.body).toBe(false);
  }

  // c1 was synced as paused by the server; c2 remains enabled.
  const execBrowser = vi.fn(async () => ({ ok: true }));
  const postResult = vi.fn(async () => ({}));
  await handleDesktopCommand(
    { commandId: 'cmd_c1', companyId: 'c1', targetDeviceId: 'this-pc', kind: 'browser', action: 'snapshot' },
    { deviceId: 'this-pc', scope: 's', execBrowser, postResult },
  );
  expect(execBrowser).not.toHaveBeenCalled();
  expect(postResult).toHaveBeenCalledWith(
    'c1',
    'cmd_c1',
    expect.objectContaining({ ok: false }),
  );

  await handleDesktopCommand(
    { commandId: 'cmd_c2', companyId: 'c2', targetDeviceId: 'this-pc', kind: 'browser', action: 'snapshot' },
    { deviceId: 'this-pc', scope: 's', execBrowser, postResult },
  );
  expect(execBrowser).toHaveBeenCalledTimes(1);
});

it('sends explicit remoteControlEnabled on explicit_toggle and on startup when locally paused', async () => {
  request.mockResolvedValue({ success: true, bridge: { remoteControlEnabled: false } });

  settingsState.remoteControlEnabled = false;
  await registerDesktopBridge('startup');
  expect(request.mock.calls[0][2].body.connectReason).toBe('startup');
  expect(request.mock.calls[0][2].body.remoteControlEnabled).toBe(false);

  request.mockClear();
  settingsState.remoteControlEnabled = true;
  await registerDesktopBridge('explicit_toggle');
  expect(request.mock.calls[0][2].body.connectReason).toBe('explicit_toggle');
  expect(request.mock.calls[0][2].body.remoteControlEnabled).toBe(true);
});
