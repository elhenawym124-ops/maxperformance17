// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const requestMock = vi.hoisted(() => vi.fn());
vi.mock('electron', () => ({ net: {} }));
vi.mock('axios', () => ({ default: { request: requestMock } }));
vi.mock('../store', () => ({
  session: { serverUrl: 'https://server.test', token: 't', refreshToken: null, save: vi.fn() },
  brandingCache: {},
}));
vi.mock('../device', () => ({ getDeviceFingerprint: () => 'device', describeDevice: () => ({}) }));
vi.mock('../version', () => ({ getAppVersion: () => '0.0.0' }));

import { api } from './index';

const reject = (status: number, data: unknown) =>
  requestMock.mockRejectedValue(Object.assign(new Error('Request failed'), { response: { status, data } }));
const approve = () => api.decideApproval({ id: 'd-1', approved: true });

beforeEach(() => {
  requestMock.mockReset();
});

it('waits for a slow approval longer than the server does', async () => {
  requestMock.mockResolvedValue({ data: { success: true, approvalStatus: 'ok' } });
  await expect(approve()).resolves.toMatchObject({ success: true, failed: false });
  expect(requestMock.mock.calls[0][0].timeout).toBeGreaterThan(60_000);
});

it('tells an approved action that failed to run from one that ran', async () => {
  requestMock.mockResolvedValue({ data: { success: true, note: 'لكن التنفيذ فشل', approvalStatus: 'error' } });
  await expect(approve()).resolves.toMatchObject({ success: true, failed: true });
});

it('marks a decision that got no clear answer', async () => {
  reject(502, { error: 'AI service approval failed' });
  await expect(approve()).resolves.toMatchObject({ success: false, uncertain: true });
  reject(403, { message: 'للمالك فقط' });
  await expect(approve()).resolves.toMatchObject({ success: false, uncertain: false, error: 'للمالك فقط' });
});

it('blames the device only when the server does', async () => {
  const login = () => api.login({ email: 'a@example.test', password: 'x', serverUrl: '' });
  reject(403, { message: 'حساب الشركة غير مفعل' });
  await expect(login()).resolves.toMatchObject({ reason: 'UNKNOWN', error: 'حساب الشركة غير مفعل' });
  reject(403, { code: 'DEVICE_BLOCKED', message: 'محظور' });
  await expect(login()).resolves.toMatchObject({ reason: 'DEVICE_BLOCKED' });
});

it('offers what this user may see when one of the searches is refused', async () => {
  requestMock.mockImplementation(async ({ url }: { url: string }) => {
    if (url.includes('/customers')) throw Object.assign(new Error('Request failed'), { response: { status: 403, data: {} } });
    return { data: { data: url.includes('/orders') ? [{ orderNumber: 'ORD-7', customerName: 'سارة' }] : [{ id: 'p', name: 'حذاء', sku: 'SK1' }] } };
  });
  expect((await api.lookup('سا')).map(({ kind, text }) => [kind, text])).toEqual([
    ['order', 'الأوردر ORD-7'],
    ['product', 'المنتج «حذاء» (SK1)'],
  ]);
  requestMock.mockClear();
  expect(await api.lookup('س')).toEqual([]);
  expect(requestMock).not.toHaveBeenCalled();
});
