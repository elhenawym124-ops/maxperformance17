import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Toaster } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppState } from '@/hooks/useAppState';
import type { UpdaterState } from '@/hooks/useUpdater';
import { ErrorBoundary } from '@/components/shell/ErrorBoundary';
import { WorkspacePage } from './WorkspacePage';

const listeners: Record<string, Set<(payload: never) => void>> = {};
const on = (name: string) => (callback: (payload: never) => void) => {
  (listeners[name] ??= new Set()).add(callback);
  return () => listeners[name].delete(callback);
};
const openExternal = vi.fn();
const notify = vi.fn(async () => ({ success: true }));
const decide = vi.fn();
let approvals: object[] = [];
let decided: object[] = [];
let missing: string[] = [];
let schedules: object[] = [];
/** Null as on a server that cannot list them. */
let recent: object[] | null = null;

beforeEach(() => {
  localStorage.clear();
  approvals = [];
  decided = [];
  missing = [];
  schedules = [];
  recent = null;
  decide.mockReset().mockResolvedValue({ success: true, note: 'تم' });
  openExternal.mockClear();
  notify.mockClear();
  switchCompany.mockClear();
  companies = [];
  Element.prototype.scrollIntoView = vi.fn();
  Object.assign(window, {
    electronAPI: {
      app: { onServerReachable: on('reachable') },
      approvals: {
        list: async (status: string) => ({ success: true, approvals: status === 'pending' ? approvals : decided }),
        listAll: async (status: string) => ({ success: true, approvals: status === 'pending' ? approvals : decided, missing }),
        decide,
        onChanged: on('approvals'),
      },
      agents: {
        list: async () => ({ success: true, agents: ['كريم', 'ندى', 'مروان'].map((name, i) => ({ id: `a${i}`, name, role: 'SHIPPING' })) }),
        recentChats: async () => (recent ? { success: true, chats: recent } : { success: false, error: 'قديم' }),
        instructions: async () => ({ success: true, files: { SOUL: 'النص القديم', AGENTS: '', TOOLS: '', PERSONA: '' } }),
        sessions: async (id: string) => ({
          success: true,
          sessions: Array.from({ length: id === 'a1' ? 20 : 1 }, (_, i) => ({
            id: `s-${id}${i || ''}`,
            title: `محادثة ${id}`,
            updatedAt: new Date().toISOString(),
            messageCount: 0,
            preview: '',
            messages: [],
          })),
        }),
      },
      schedules: { list: async () => ({ success: true, schedules }) },
      chat: { streamStart: async () => ({ success: true, requestId: 'r1' }), onEvent: on('event'), onEnd: on('end') },
      os: { onNotificationClicked: on('clicked'), openExternal, notify },
      window: { isMaximized: async () => false },
    },
  });
});

const switchCompany = vi.fn();
let companies: AppState['companies'] = [];

const start = async () => {
  const app = {
    user: { id: 'u', name: 'مدير', companyId: 'c1', companyName: 'سوان' },
    serverUrl: 'https://maxp.online',
    branding: null,
    companies,
    switchCompany,
    version: '1',
  } as unknown as AppState;
  const updater = { stage: 'idle', checking: false, check: async () => {}, install: () => {} } as UpdaterState;
  render(
    <>
      <Toaster />
      <WorkspacePage app={app} paletteOpen={false} onPaletteOpenChange={() => {}} updater={updater} onOpenWhatsNew={() => {}} />
    </>,
  );
  await rail().findByText('كريم');
};
/** Opens the first agent's conversation, as most of these tests need. */
const open = async () => {
  await start();
  fireEvent.click(rail().getByText('كريم'));
  await screen.findByLabelText('اكتب رسالة إلى كريم');
};
/** The team list in the sidebar: agents are named on other parts of the screen too. */
const rail = () => within(screen.getByRole('region', { name: 'الوكلاء' }));
const emit = (name: string, payload: object) => act(async () => listeners[name].forEach((listener) => listener(payload as never)));

it('keeps an agent working while another one is open, and shows its reply on return', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('اكتب رسالة إلى كريم'), { target: { value: 'راجع الطلبات' } });
  fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));
  await screen.findByRole('button', { name: 'إيقاف' });
  await emit('event', { requestId: 'r1', event: { type: 'run_started', thread_id: 's-a0' } });

  fireEvent.click(rail().getByText('ندى'));
  await screen.findByLabelText('اكتب رسالة إلى ندى');
  expect(rail().getByRole('img', { name: 'يعمل الآن' })).toBeInTheDocument();

  fireEvent.click(rail().getByText('كريم'));
  expect(await screen.findByRole('button', { name: 'إيقاف' })).toBeInTheDocument();
  await emit('event', { requestId: 'r1', event: { type: 'run_finished', reply: 'راجعتها كلها', status: 'ok' } });
  await emit('end', { requestId: 'r1' });
  expect(await screen.findByText('راجعتها كلها')).toBeInTheDocument();
  await waitFor(() => expect(rail().queryByRole('img', { name: 'يعمل الآن' })).toBeNull());
});

describe('a reply that comes while the user is elsewhere', () => {
  afterEach(() => vi.restoreAllMocks());
  const ask = async () => {
    await open();
    fireEvent.change(screen.getByLabelText('اكتب رسالة إلى كريم'), { target: { value: 'راجع الطلبات' } });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));
    await screen.findByRole('button', { name: 'إيقاف' });
    await emit('event', { requestId: 'r1', event: { type: 'run_started', thread_id: 's-a0' } });
  };
  const finish = async (event: object = { type: 'run_finished', reply: 'راجعتها كلها', status: 'ok' }) => {
    await emit('event', { requestId: 'r1', event });
    await emit('end', { requestId: 'r1' });
  };

  it('shows the step it is on, then says it answered where the user is looking', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    await ask();
    fireEvent.click(rail().getByText('ندى'));
    await emit('event', { requestId: 'r1', event: { type: 'tool_call_start', tool: 'product_search', call_id: 'c1' } });
    expect(rail().getByText('بحث المنتجات')).toBeInTheDocument();
    await finish();
    expect(await screen.findByText('كريم رد عليك')).toBeInTheDocument();
    expect(notify).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'فتح' }));
    expect(await screen.findByLabelText('اكتب رسالة إلى كريم')).toBeInTheDocument();
  });

  it('notifies through Windows when the app is not in front, and opens that agent from it', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    await ask();
    await finish();
    expect(notify).toHaveBeenCalledWith({ title: 'كريم رد عليك', body: 'راجع الطلبات', clickPayload: { open: 'chat', agentId: 'a0' } });
    fireEvent.click(rail().getByText('ندى'));
    await emit('clicked', { open: 'chat', agentId: 'a0' });
    expect(await screen.findByLabelText('اكتب رسالة إلى كريم')).toBeInTheDocument();
  });

  it('stays quiet about a turn that asked for a decision: that is announced on its own', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    await ask();
    await emit('event', { requestId: 'r1', event: { type: 'approval_required', draft_id: 'd1', action_type: 'order_cancel', action_args: {} } });
    await finish({ type: 'run_finished', reply: 'مستني موافقتك', status: 'awaiting_approval' });
    await screen.findByText('مستني موافقتك');
    expect(notify).not.toHaveBeenCalled();
  });
});

const cancel = (id: string, order: string, agentId: string | null = null, at = '2026-12-24T08:00:00Z') => ({
  id,
  action_type: 'order_cancel',
  action_args: { order_number: order },
  agentId,
  created_at: at,
});
const row = (order: string) => screen.getByRole('button', { name: new RegExp(`الأوردر ${order}`) });

describe('decisions', () => {
  /** Real timers until the page is up, then the five seconds are the test's to spend. */
  const openCenter = async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: /موافقات/ }));
    await screen.findByRole('complementary', { name: 'تفاصيل الطلب' });
    vi.useFakeTimers();
  };
  const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  afterEach(() => vi.useRealTimers());

  it('lists every agent\'s requests, also the ones nobody owns', async () => {
    approvals = [cancel('d1', '10', 'a0'), cancel('d2', '20')];
    await openCenter();
    expect(row('10')).toHaveTextContent('كريم');
    expect(row('20')).toBeInTheDocument();
  });

  it('waits five seconds before sending, and sends nothing after an undo', async () => {
    approvals = [cancel('d1', '10')];
    await openCenter();
    fireEvent.click(screen.getByRole('button', { name: 'اعتماد وتنفيذ' }));
    await pass(4_900);
    expect(decide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'تراجع' }));
    await pass(5_000);
    expect(decide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'اعتماد وتنفيذ' }));
    await pass(5_100);
    expect(decide).toHaveBeenCalledWith(expect.objectContaining({ id: 'd1', approved: true }));
  });

  it('runs a repeated request once and closes its copies', async () => {
    approvals = [cancel('old', '10', null, '2026-12-22T08:00:00Z'), cancel('new', '10')];
    await openCenter();
    expect(screen.getByText(/2 طلبات لنفس الشيء/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'اعتماد وتنفيذ' }));
    await pass(5_100);
    expect(decide.mock.calls.map(([request]) => [request.id, request.approved])).toEqual([['new', true], ['old', false]]);
  });

  it('leaves the copies open when the request failed to run', async () => {
    decide.mockResolvedValue({ success: true, failed: true, note: 'التنفيذ فشل' });
    approvals = [cancel('old', '10', null, '2026-12-22T08:00:00Z'), cancel('new', '10')];
    await openCenter();
    fireEvent.click(screen.getByRole('button', { name: 'اعتماد وتنفيذ' }));
    await pass(5_100);
    expect(decide).toHaveBeenCalledOnce();
  });

  it('turns down the marked requests together', async () => {
    approvals = [cancel('d1', '10'), cancel('d2', '20'), cancel('d3', '30')];
    await openCenter();
    fireEvent.click(screen.getByLabelText('تحديد الأوردر 10'));
    fireEvent.click(screen.getByLabelText('تحديد الأوردر 30'));
    fireEvent.click(screen.getByRole('button', { name: 'رفض المحدد' }));
    await pass(5_100);
    expect(decide.mock.calls.map(([request]) => [request.id, request.approved]).sort()).toEqual([['d1', false], ['d3', false]]);
  });
});

it('asks the agent about its request in a new conversation, without sending anything', async () => {
  approvals = [cancel('d1', '10', 'a1')];
  await start();
  fireEvent.click(screen.getByRole('button', { name: /موافقات/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'اسأل ندى قبل القرار' }));
  expect((await screen.findByLabelText('اكتب رسالة إلى ندى')) as HTMLTextAreaElement).toBeInTheDocument();
  await waitFor(() => expect((screen.getByLabelText('اكتب رسالة إلى ندى') as HTMLTextAreaElement).value).toContain('الأوردر 10'));
});

it('says why the pending requests failed to load instead of showing an empty list', async () => {
  const api = (window as unknown as { electronAPI: { approvals: { listAll: (status: string) => Promise<unknown> } } }).electronAPI;
  const listAll = api.approvals.listAll;
  api.approvals.listAll = async () => ({ success: false, error: 'تعذر الوصول للخادم' });
  await start();
  fireEvent.click(screen.getByRole('button', { name: /موافقات/ }));
  expect(await screen.findByText('تعذر الوصول للخادم')).toBeInTheDocument();
  expect(screen.queryByText('لا شيء بانتظار قرارك.')).toBeNull();

  approvals = [cancel('d1', '10')];
  api.approvals.listAll = listAll;
  fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
  expect(await screen.findByRole('button', { name: /الأوردر 10/ })).toBeInTheDocument();
});

it('starts the day with what needs a decision and what was carried out', async () => {
  decided = [{ ...cancel('x', '77'), status: 'failed', decided_at: new Date().toISOString() }, { ...cancel('y', '78'), status: 'completed', decided_at: '2020-01-01T00:00:00Z' }];
  await start();
  approvals = [cancel('d1', '10')];
  await emit('approvals', { count: 1, approvals });
  const needs = within(await screen.findByRole('region', { name: 'تحتاج قرارك' }));
  expect(needs.getByText('الأوردر 10')).toBeInTheDocument();
  const done = within(await screen.findByRole('region', { name: 'اعتُمد اليوم' }));
  expect(done.getByText('فشل التنفيذ')).toBeInTheDocument();
  expect(done.queryByText(/78/)).toBeNull();
  fireEvent.click(needs.getByRole('button', { name: /مراجعة/ }));
  expect(await screen.findByRole('complementary', { name: 'تفاصيل الطلب' })).toBeInTheDocument();
});

it('keeps a reply that came while another screen was open until it is read', async () => {
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  await open();
  fireEvent.change(screen.getByLabelText('اكتب رسالة إلى كريم'), { target: { value: 'راجع الطلبات' } });
  fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));
  await screen.findByRole('button', { name: 'إيقاف' });
  fireEvent.click(screen.getByRole('button', { name: 'اليوم' }));
  expect(within(await screen.findByRole('region', { name: 'يعمل الآن' })).getByText('راجع الطلبات')).toBeInTheDocument();
  await emit('event', { requestId: 'r1', event: { type: 'run_finished', reply: 'تم', status: 'ok' } });
  await emit('end', { requestId: 'r1' });
  const unread = within(await screen.findByRole('region', { name: 'ردود لم تفتحها' }));
  fireEvent.click(unread.getByRole('button', { name: 'فتح' }));
  await screen.findByLabelText('اكتب رسالة إلى كريم');
  expect(rail().queryByRole('img', { name: 'رد جديد' })).toBeNull();
});

it('shows what an instruction edit would replace', async () => {
  approvals = [{ id: 'd', action_type: 'update_agent_instructions', action_args: { target: 'SOUL', mode: 'replace', content: 'ردودك قصيرة' }, agentId: 'a0' }];
  await open();
  fireEvent.click(await screen.findByRole('button', { name: 'مراجعة' }));
  expect(await screen.findByText('النص القديم')).toBeInTheDocument();
  expect(screen.getByText('ردودك قصيرة')).toBeInTheDocument();
});

it('says that only the latest conversations are listed', async () => {
  await open();
  fireEvent.click(rail().getByText('ندى'));
  expect(await screen.findByText('عرض آخر 20')).toBeInTheDocument();
});

it('marks the agents that wait for a decision', async () => {
  await open();
  await emit('approvals', { count: 1, approvals: [{ id: 'd', action_type: 'order_cancel', agentId: 'a2' }] });
  expect(rail().getAllByRole('img', { name: 'بانتظار قرارك' })).toHaveLength(1);
  expect(screen.getByLabelText('موافقات بانتظارك: 1')).toBeInTheDocument();
});

describe('several companies', () => {
  const menu = () => screen.queryByRole('button', { name: 'تبديل الشركة، الحالية: سوان' });
  const pick = async (name: string) => {
    fireEvent.keyDown(menu()!, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemradio', { name }));
  };
  beforeEach(() => {
    companies = [
      { id: 'c1', name: 'سوان', logo: null },
      { id: 'c2', name: 'فلورا', logo: null },
    ];
  });

  it('offers no menu to someone with one company', async () => {
    companies = companies.slice(0, 1);
    await start();
    expect(screen.getByText('سوان')).toBeInTheDocument();
    expect(menu()).toBeNull();
  });

  it('marks the open company and moves to the one picked', async () => {
    await start();
    fireEvent.keyDown(menu()!, { key: 'Enter' });
    expect(await screen.findByRole('menuitemradio', { name: 'سوان' })).toBeChecked();
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'فلورا' }));
    expect(switchCompany).toHaveBeenCalledWith('c2');
  });

  it('waits for a decision that is still counting down', async () => {
    approvals = [{ id: 'd1', action_type: 'order_cancel', agentId: 'a0', action_args: {} }];
    await start();
    fireEvent.click(screen.getByText('الموافقات'));
    fireEvent.click(await screen.findByRole('button', { name: /^اعتماد|^موافقة/ }));
    await pick('فلورا');
    expect(switchCompany).not.toHaveBeenCalled();
    expect(await screen.findByText(/انتظر لحظات/)).toBeInTheDocument();
  });

  it('opens the company of a reply that came after leaving it', async () => {
    await start();
    await emit('clicked', { open: 'company', companyId: 'c2' });
    expect(switchCompany).toHaveBeenCalledWith('c2');
  });

  describe('requests', () => {
    const here = (id: string, order: string) => ({ ...cancel(id, order, 'a0'), company_id: 'c1', companyName: 'سوان' });
    const there = (id: string, order: string) => ({ ...cancel(id, order, 'a0'), company_id: 'c2', companyName: 'فلورا', elsewhere: true });
    const openRequests = async () => {
      await start();
      fireEvent.click(screen.getByRole('button', { name: /موافقات/ }));
      await screen.findByRole('complementary', { name: 'تفاصيل الطلب' });
    };
    const details = () => screen.getByRole('complementary', { name: 'تفاصيل الطلب' });
    const filter = async (name: RegExp) => {
      fireEvent.keyDown(screen.getByRole('button', { name: /^الشركة: / }), { key: 'Enter' });
      fireEvent.click(await screen.findByRole('menuitemradio', { name }));
    };
    afterEach(() => vi.useRealTimers());

    it('names the company of each, and decides in the one it belongs to', async () => {
      approvals = [here('d1', '10'), there('d2', '20')];
      await openRequests();
      expect(row('10')).toHaveTextContent('سوانكريم');
      // The same agent id in another company is not this company's agent.
      expect(row('20')).toHaveTextContent('فلورا');
      expect(row('20')).not.toHaveTextContent('كريم');

      fireEvent.click(row('20'));
      expect(details()).toHaveTextContent('فلورا');
      vi.useFakeTimers();
      fireEvent.click(screen.getByRole('button', { name: 'اعتماد وتنفيذ' }));
      await act(async () => void (await vi.advanceTimersByTimeAsync(5_100)));
      expect(decide).toHaveBeenCalledWith(expect.objectContaining({ id: 'd2', companyId: 'c2', approved: true }));
    });

    it('shows one company alone when asked, and turns down only what is shown', async () => {
      approvals = [here('d1', '10'), there('d2', '20')];
      await openRequests();
      fireEvent.click(screen.getByLabelText('تحديد الأوردر 10'));
      fireEvent.click(screen.getByLabelText('تحديد الأوردر 20'));
      await filter(/فلورا/);
      expect(screen.queryByRole('button', { name: /الأوردر 10/ })).toBeNull();
      vi.useFakeTimers();
      fireEvent.click(screen.getByRole('button', { name: 'رفض المحدد' }));
      await act(async () => void (await vi.advanceTimersByTimeAsync(5_100)));
      expect(decide.mock.calls.map(([request]) => request.id)).toEqual(['d2']);
    });

    it('says which company did not answer', async () => {
      approvals = [here('d1', '10')];
      missing = ['فلورا'];
      await openRequests();
      expect(await screen.findByRole('alert')).toHaveTextContent('تعذر تحميل طلبات فلورا');
      expect(screen.queryByRole('button', { name: /^الشركة: / })).toBeNull();
    });

    it('keeps another company\'s request out of a conversation here', async () => {
      await open();
      await emit('approvals', { count: 1, approvals: [there('d2', '20')], missing: [] });
      expect(screen.getByLabelText('موافقات بانتظارك: 1')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'مراجعة' })).toBeNull();
      expect(rail().queryByRole('img', { name: 'بانتظار قرارك' })).toBeNull();

      await emit('approvals', { count: 2, approvals: [there('d2', '20'), here('d1', '10')], missing: [] });
      expect(await screen.findByRole('button', { name: 'مراجعة' })).toBeInTheDocument();
      expect(rail().getByRole('img', { name: 'بانتظار قرارك' })).toBeInTheDocument();
    });
  });

  it('leaves out conversations pinned in another company', async () => {
    localStorage.setItem('agent-studio:pins:u', JSON.stringify([{ agentId: 'elsewhere', id: 's', title: 'محادثة شركة تانية' }]));
    await start();
    expect(screen.queryByText('محادثة شركة تانية')).toBeNull();
    expect(localStorage.getItem('agent-studio:pins:u')).toContain('elsewhere');
  });
});

it('opens a pinned conversation of another agent', async () => {
  localStorage.setItem('agent-studio:pins:u', JSON.stringify([{ agentId: 'a1', id: 's-a17', title: 'عروض الشتا' }]));
  await open();
  const pin = () => within(screen.getByRole('region', { name: 'المثبتة' })).getByText('عروض الشتا');
  fireEvent.click(pin());
  await screen.findByLabelText('اكتب رسالة إلى ندى');
  await waitFor(() => expect(pin().closest('button')).toHaveAttribute('aria-current', 'true'));
});

describe('open conversations', () => {
  const strip = () => screen.getByRole('tablist', { name: 'المحادثات المفتوحة' });
  const titles = () => within(strip()).getAllByRole('tab').map((tab) => tab.textContent);
  const go = (name: string) => fireEvent.click(rail().getByText(name));

  it('stay across the top, and closing the one on screen moves to its neighbour', async () => {
    await open();
    await waitFor(() => expect(titles()).toEqual(['محادثة a0']));
    go('ندى');
    await waitFor(() => expect(titles()).toEqual(['محادثة a0', 'محادثة a1']));
    fireEvent.click(within(strip()).getByRole('button', { name: 'إغلاق «محادثة a1»' }));
    await screen.findByLabelText('اكتب رسالة إلى كريم');
    await waitFor(() => expect(titles()).toEqual(['محادثة a0']));
    await waitFor(() => expect(within(strip()).getByRole('tab')).toHaveAttribute('aria-selected', 'true'));
    fireEvent.keyDown(document, { key: 'w', code: 'KeyW', ctrlKey: true });
    expect(await screen.findByLabelText('اسأل كريم')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('tablist', { name: 'المحادثات المفتوحة' })).toBeNull());
  });

  it('are there again the next time the app opens', async () => {
    localStorage.setItem('agent-studio:tabs:u:c1', JSON.stringify([{ agentId: 'a1', id: 's-a13', title: 'قديمة' }, { agentId: 'gone', id: 'x', title: 'وكيل محذوف' }]));
    await start();
    expect(titles()).toEqual(['قديمة']);
    fireEvent.click(within(strip()).getByRole('tab'));
    await screen.findByLabelText('اكتب رسالة إلى ندى');
  });
});

it('starts a conversation from the first screen by sending the question', async () => {
  const streamStart = vi.fn(async () => ({ success: true, requestId: 'r1' }));
  (window as unknown as { electronAPI: { chat: object } }).electronAPI.chat = { streamStart, onEvent: on('event'), onEnd: on('end') };
  await start();
  fireEvent.change(screen.getByLabelText('اسأل كريم'), { target: { value: 'كام طلب النهارده؟' } });
  fireEvent.keyDown(screen.getByLabelText('اسأل كريم'), { key: 'Enter' });
  await waitFor(() => expect(streamStart).toHaveBeenCalledTimes(1));
  // Not into the agent's latest conversation, which opens first.
  expect(streamStart).toHaveBeenCalledWith(expect.objectContaining({ agentId: 'a0', message: 'كام طلب النهارده؟', sessionId: undefined }));
});

it('lists every agent\'s conversations together, and names whoever else started one', async () => {
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  recent = [
    { id: 's-a1', agentId: 'a1', title: 'الشحن', updatedAt: ago(0), preview: '**تم** الشحن', startedBy: 'منى' },
    { id: 's-a0', agentId: 'a0', title: 'الأسعار', updatedAt: ago(3), preview: '' },
    { id: 'z', agentId: 'gone', title: 'وكيل محذوف', updatedAt: ago(0), preview: '' },
  ];
  await start();
  expect(await rail().findByText('تم الشحن')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'المحادثات' }));
  const list = within(screen.getByRole('region', { name: 'آخر 7 أيام' }));
  expect(list.getByText('الأسعار')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'اليوم' })).getByRole('button')).toHaveTextContent('الشحن · منى');
  fireEvent.click(list.getByText('الأسعار'));
  await screen.findByLabelText('اكتب رسالة إلى كريم');
});

it('shortcuts follow the key, not the letter the Arabic layout puts on it', async () => {
  await open();
  expect(rail().getByText('كريم')).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'لا', code: 'KeyB', ctrlKey: true });
  expect(rail().queryByText('كريم')).toBeNull();
});

it('says when the server stopped answering', async () => {
  await open();
  await emit('reachable', false as never);
  expect(screen.getByText('الخادم لا يستجيب')).toBeInTheDocument();
});

it('a broken screen offers a reload instead of a blank window', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Broken = () => {
    throw new Error('boom');
  };
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole('button', { name: 'إعادة التحميل' })).toBeInTheDocument();
});
