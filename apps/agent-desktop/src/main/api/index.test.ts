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

it('lists repeating broadcasts beside the agents\' schedules, but not a paused one-off', async () => {
  requestMock.mockImplementation(async ({ url, params }: { url: string; params?: { status?: string } }) => {
    if (url.includes('/agent/schedules')) return { data: { schedules: [{ source: 'agent', id: 's1' }] } };
    const rows: Record<string, object[]> = {
      active: [{ id: 'b1', status: 'active', channel: 'facebook', message: 'أهلًا', recurrence: 'daily', recurrenceInterval: 1, sendHour: 8, sendMinute: 5, nextRunAt: 'x', maxRecipientsPerRun: 240 }],
      scheduled: [{ id: 'b2', status: 'scheduled', channel: 'whatsapp', recurrence: 'none', scheduledAt: 'y' }],
      paused: [{ id: 'b3', status: 'paused', recurrence: 'none' }, { id: 'b4', status: 'paused', recurrence: 'weekly', nextRunAt: 'z' }],
    };
    return { data: { campaigns: rows[params?.status ?? ''] } };
  });
  const list = await api.listSchedules();
  expect(list.map(({ id, scheduleType, enabled, nextRunAt }) => [id, scheduleType, enabled, nextRunAt])).toEqual([
    ['s1', undefined, undefined, undefined],
    ['b1', 'DAILY', true, 'x'],
    ['b2', 'ONCE', true, 'y'],
    ['b4', 'WEEKLY', false, null],
  ]);
  expect(list[1]).toMatchObject({ targetTime: '08:05', maxRecipients: 240, taskType: 'BROADCAST_MESSENGER' });
});

it('never sends a broadcast from the list of schedules', async () => {
  await expect(api.runSchedule('broadcast', 'b1')).rejects.toThrow();
  expect(requestMock).not.toHaveBeenCalled();
});

it('shows scheduled results to a company without the reports app, and says when nothing could be read', async () => {
  requestMock.mockImplementation(async ({ url }: { url: string }) => {
    if (url.includes('/agent-reports')) throw Object.assign(new Error('Request failed'), { response: { status: 403, data: {} } });
    return { data: { results: [{ id: 'r1', kind: 'COMPETITOR', text: 'تم', createdAt: '2026-12-24T07:00:00Z' }] } };
  });
  await expect(api.listReports()).resolves.toMatchObject([{ id: 'r1', title: null, text: 'تم' }]);
  reject(500, {});
  await expect(api.listReports()).rejects.toThrow();
});
