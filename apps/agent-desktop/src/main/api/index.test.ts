// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const requestMock = vi.hoisted(() => vi.fn());
vi.mock('electron', () => ({ net: {} }));
vi.mock('axios', () => ({ default: { request: requestMock } }));
const store = vi.hoisted(() => ({
  session: {
    serverUrl: 'https://server.test',
    token: 't',
    refreshToken: null,
    save: vi.fn(),
    isAuthenticated: false,
    user: { id: 'u', name: 'سارة', email: '', role: 'OWNER', companyId: 'c1', companyName: 'سوان' },
  },
  brandingCache: { set: vi.fn() },
  companiesCache: { get: () => [{ id: 'c1', name: 'سوان', logo: null }], set: vi.fn() },
}));
vi.mock('../store', () => store);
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

describe('moving to another company', () => {
  const answer = (checkStatus = 200) =>
    requestMock.mockImplementation(async ({ url }: { url: string }) => {
      if (url.includes('/switch-company/')) return { data: { data: { token: 't2', refreshToken: 'r2', role: 'AGENT', company: { name: 'فلورا' } } } };
      if (checkStatus === 200) return { data: { data: { companies: [] } } };
      throw Object.assign(new Error('Request failed'), { response: { status: checkStatus, data: { code: 'DEVICE_BLOCKED', message: 'تم حظر هذا الجهاز' } } });
    });
  beforeEach(() => store.session.save.mockClear());

  it('keeps the session of the company it moved to, with the role held there', async () => {
    answer();
    await api.switchCompany('c2');
    expect(store.session.save).toHaveBeenCalledWith(
      expect.objectContaining({ token: 't2', refreshToken: 'r2', user: expect.objectContaining({ companyId: 'c2', companyName: 'فلورا', role: 'AGENT' }) }),
    );
    expect(requestMock.mock.calls[1][0].headers.Authorization).toBe('Bearer t2');
  });

  it('stays where it was when the other company blocked this device', async () => {
    answer(403);
    await expect(api.switchCompany('c2')).rejects.toMatchObject({ message: 'تم حظر هذا الجهاز' });
    expect(store.session.save).not.toHaveBeenCalled();
  });

  it('offers the companies last seen when the server cannot be asked', async () => {
    reject(503, null);
    expect(await api.listCompanies()).toEqual([{ id: 'c1', name: 'سوان', logo: null }]);
  });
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

it('updates and deletes a schedule by its source and id', async () => {
  requestMock.mockResolvedValue({ data: { success: true } });
  await api.updateSchedule('agent', 's1', { targetTime: '10:30' });
  await api.deleteSchedule('event', 'evt 2');
  expect(requestMock.mock.calls.map(([call]) => [call.method, call.url])).toEqual([
    ['PATCH', '/api/v1/agent/schedules/agent/s1'],
    ['DELETE', '/api/v1/agent/schedules/event/evt%202'],
  ]);
  expect(requestMock.mock.calls[0][0].data).toEqual({ targetTime: '10:30' });
  expect(requestMock.mock.calls[1][0].data).toBeUndefined();
});

it('never edits or deletes a broadcast from the list of schedules', async () => {
  await expect(api.updateSchedule('broadcast', 'b1', { instruction: 'نص' })).rejects.toThrow('الرسائل الجماعية تُدار من صفحتها');
  await expect(api.deleteSchedule('broadcast', 'b1')).rejects.toThrow('الرسائل الجماعية تُدار من صفحتها');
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

describe('creating an agent from a template', () => {
  it('lists templates, dropping rows without a slug or name', async () => {
    requestMock.mockResolvedValue({
      data: {
        success: true,
        profiles: [
          { slug: 'sales', name: 'وكيل المبيعات', role: 'SALES', description: 'يرد على العملاء' },
          { slug: 'support', name: 'الدعم', role: 'SUPPORT' },
          { name: 'بلا معرف', role: 'CUSTOM' },
          { slug: 'no-name', role: 'CUSTOM' },
        ],
      },
    });
    const templates = await api.listAgentTemplates();
    expect(requestMock.mock.calls[0][0]).toMatchObject({ method: 'GET', url: '/api/v1/agent-manager/profiles' });
    expect(templates).toEqual([
      { slug: 'sales', name: 'وكيل المبيعات', role: 'SALES', description: 'يرد على العملاء' },
      { slug: 'support', name: 'الدعم', role: 'SUPPORT', description: null },
    ]);
  });

  it('sends the website body and waits longer for a hire', async () => {
    requestMock.mockResolvedValue({ data: { success: true, data: { id: 'a1', name: 'وكيل المبيعات', role: 'SALES', templateSlug: 'sales' } } });
    const agent = await api.createAgent({ name: '  وكيل المبيعات  ', templateSlug: 'sales', role: 'SALES', description: '  يرد على العملاء ' });
    const call = requestMock.mock.calls[0][0];
    expect(call).toMatchObject({ method: 'POST', url: '/api/v1/agent/agents', timeout: 45_000 });
    expect(call.data).toEqual({
      name: 'وكيل المبيعات',
      role: 'SALES',
      templateSlug: 'sales',
      icon: 'agent',
      description: 'يرد على العملاء',
    });
    expect(agent).toMatchObject({ id: 'a1', name: 'وكيل المبيعات', role: 'SALES' });
  });

  it('unwraps an agent response and fills defaults', async () => {
    requestMock.mockResolvedValue({ data: { success: true, agent: { id: 'a2', name: 'وكيل جديد' } } });
    const agent = await api.createAgent({ name: 'وكيل جديد', templateSlug: null, description: '' });
    expect(requestMock.mock.calls[0][0].data).toEqual({
      name: 'وكيل جديد',
      role: 'CUSTOM',
      templateSlug: null,
      icon: 'agent',
      description: null,
    });
    expect(agent).toMatchObject({ id: 'a2', name: 'وكيل جديد', role: 'CUSTOM' });
  });
});

describe('requests of every company', () => {
  const headers = () => requestMock.mock.calls.map(([call]) => call.headers['X-Company-Id']);
  const everyone = [
    { id: 'c1', name: 'سوان', logo: null },
    { id: 'c2', name: 'فلورا', logo: null },
    { id: 'c3', name: 'تالا', logo: null },
  ];
  const answer = (statusOf: Record<string, number>) =>
    requestMock.mockImplementation(async ({ headers: sent }: { headers: Record<string, string> }) => {
      const company = sent['X-Company-Id'] ?? 'c1';
      if (!statusOf[company]) return { data: { approvals: [{ id: `d-${company}` }] } };
      throw Object.assign(new Error('Request failed'), { response: { status: statusOf[company], data: {} } });
    });
  const known = store.companiesCache.get;
  afterEach(() => void (store.companiesCache.get = known));

  it('asks each company on its own and names them', async () => {
    store.companiesCache.get = () => everyone;
    answer({});
    const { approvals, missing } = await api.listAllApprovals();
    expect(headers()).toEqual([undefined, 'c2', 'c3']);
    expect(approvals).toEqual([
      { id: 'd-c1', company_id: 'c1', companyName: 'سوان' },
      { id: 'd-c2', company_id: 'c2', companyName: 'فلورا', elsewhere: true },
      { id: 'd-c3', company_id: 'c3', companyName: 'تالا', elsewhere: true },
    ]);
    expect(missing).toEqual([]);
  });

  it('says who did not answer, and leaves out who refused', async () => {
    store.companiesCache.get = () => everyone;
    answer({ c2: 500, c3: 403 });
    const { approvals, missing } = await api.listAllApprovals();
    expect(approvals.map((row) => row.id)).toEqual(['d-c1']);
    expect(missing).toEqual(['فلورا']);
  });

  it('adds no request and no name for someone with one company', async () => {
    answer({});
    expect((await api.listAllApprovals()).approvals[0].companyName).toBeUndefined();
    expect(requestMock).toHaveBeenCalledOnce();
  });

  it('sends a decision to the company of the request', async () => {
    requestMock.mockResolvedValue({ data: { success: true } });
    await api.decideApproval({ id: 'd-1', approved: false, companyId: 'c2' });
    expect(headers()).toEqual(['c2']);
  });
});

it("refuses the template's texts when the agent's own could not be read", async () => {
  const profile = { success: true, files: { 'SOUL.md': 'نص' } };
  requestMock.mockResolvedValue({ data: { ...profile, filesLive: false } });
  await expect(api.getInstructions('a1')).rejects.toThrow('تعذر تحميل تعليمات الوكيل الحالية');
  requestMock.mockResolvedValue({ data: { success: true } });
  await expect(api.getInstructions('a1')).rejects.toThrow();
  requestMock.mockResolvedValue({ data: { ...profile, filesLive: true } });
  await expect(api.getInstructions('a1')).resolves.toMatchObject({ SOUL: 'نص' });
  // A server from before the flag.
  requestMock.mockResolvedValue({ data: profile });
  await expect(api.getInstructions('a1')).resolves.toMatchObject({ SOUL: 'نص' });
});

describe('what runs without asking', () => {
  const known = store.companiesCache.get;
  afterEach(() => void (store.companiesCache.get = known));

  it('lists every company, and names the one that could not be read in full', async () => {
    store.companiesCache.get = () => [{ id: 'c1', name: 'سوان', logo: null }, { id: 'c2', name: 'فلورا', logo: null }];
    requestMock.mockImplementation(async ({ url, headers }: { url: string; headers: Record<string, string> }) => {
      const company = headers['X-Company-Id'] ?? 'c1';
      if (url.endsWith('/trust-policies')) return { data: { policies: [{ id: `p-${company}` }] } };
      if (company === 'c1') return { data: { rules: [{ id: 'r-c1' }] } };
      throw Object.assign(new Error('Request failed'), { response: { status: 500, data: {} } });
    });
    const { policies, rules, missing } = await api.listAutomatic();
    expect(policies).toEqual([
      { id: 'p-c1', companyId: 'c1', companyName: 'سوان', elsewhere: false },
      { id: 'p-c2', companyId: 'c2', companyName: 'فلورا', elsewhere: true },
    ]);
    expect(rules.map((row) => row.id)).toEqual(['r-c1']);
    expect(missing).toEqual(['فلورا']);
  });

  it('saves and stops in the company of the item', async () => {
    requestMock.mockResolvedValue({ data: { success: true } });
    await api.createTrustPolicy({ tool: 'order_cancel' }, 'c2');
    await api.toggleTrustPolicy('p1', false, 'c2');
    await api.toggleLearnedRule('r1', false, 'c2');
    expect(requestMock.mock.calls.map(([call]) => call.headers['X-Company-Id'])).toEqual(['c2', 'c2', 'c2']);
    expect(requestMock.mock.calls[2][0]).toMatchObject({ method: 'PATCH', url: '/api/v1/agent/learned-rules/r1', data: { enabled: false } });
  });
});
