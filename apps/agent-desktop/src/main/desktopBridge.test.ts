// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ token: 'mine' as string | null, user: { id: 'u1', companyId: 'c1' } }));
vi.mock('electron', () => ({}));
vi.mock('./api', () => ({ client: { request } }));
vi.mock('./device', () => ({ getDeviceFingerprint: () => 'this-pc', getPlatform: () => 'test' }));
vi.mock('./version', () => ({ getAppVersion: () => '1' }));
vi.mock('./settingsGuard', () => ({ localServersOf: () => [] }));
vi.mock('./store', () => ({ session, companiesCache: { get: () => [{ id: 'c1' }, { id: 'c2' }] }, scopeOf: () => 's' }));

import { unregisterDesktopBridge } from './desktopBridge';

beforeEach(() => {
  request.mockReset().mockRejectedValue(new Error('offline'));
  session.token = 'mine';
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
