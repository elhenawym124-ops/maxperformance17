// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/services/apiClient', () => ({ apiClient: api }));
const auth = vi.hoisted(() => ({ user: { companyId: 'a', companies: [{ id: 'a', name: 'سوان' }] } }));
vi.mock('@/hooks/useAuthSimple', async () => {
  const { createContext, useContext } = await import('react');
  const AuthContext = createContext<any>(undefined);
  return { AuthContext, useOptionalAuth: () => auth, useAuth: () => useContext(AuthContext) ?? auth };
});

import { CatchUpSheet } from '../CatchUpSheet';

const row = { id: 'c1', channel: 'FACEBOOK', name: 'Sara', preview: 'سؤال', lastMessageAt: '', windowOpen: true, remainingSec: 7200 };
const runOf = (over: object) => ({
  data: { data: { id: 'r1', mode: 'send', status: 'running', total: 1, done: 0, sent: 0, previewed: 0, skipped: 0, failed: 0, items: [], ...over } },
});
let polls: Array<() => Promise<unknown>>;

const tick = (ms = 1500) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('CatchUpSheet', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    polls = [];
    api.post.mockReset().mockResolvedValue({ data: { success: true, data: { runId: 'r1' } } });
    api.get.mockReset().mockImplementation((url: string) =>
      url.includes('/candidates')
        ? Promise.resolve({ data: { data: { items: [row] } } })
        : (polls.shift() || (() => Promise.resolve(runOf({}))))());
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const openAndSend = async (onDone?: () => void) => {
    render(<CatchUpSheet open onClose={() => {}} onDone={onDone} />);
    await tick(0);
    fireEvent.click(screen.getByText('إرسال (1)'));
    await tick(0);
  };

  it('survives a lost poll and shows the result with the failure reason', async () => {
    const onDone = vi.fn();
    polls = [
      () => Promise.reject(new Error('404')),
      () => Promise.resolve(runOf({ status: 'done', done: 1, failed: 1, items: [{ id: 'c1', name: 'Sara', channel: 'FACEBOOK', status: 'failed', error: 'الشخص غير متاح' }] })),
    ];
    await openAndSend(onDone);
    await tick();
    await tick();
    expect(screen.getByText('الشخص غير متاح')).toBeTruthy();
    expect(screen.getByText('اتبعت 0 · فشل 1')).toBeTruthy();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('says so and unlocks the buttons when the run cannot be followed', async () => {
    polls = Array.from({ length: 5 }, () => () => Promise.reject(new Error('404')));
    await openAndSend();
    await tick(1500 * 5);
    expect(screen.getByText('تعذّر متابعة الدفعة')).toBeTruthy();
    expect((screen.getByText('إرسال (1)').closest('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('follows the run that is already going', async () => {
    api.post.mockRejectedValue({ response: { data: { code: 'ALREADY_RUNNING', runId: 'r9' } } });
    await openAndSend();
    await tick();
    expect(screen.getByText('فيه دفعة شغالة دلوقتي')).toBeTruthy();
    expect(api.get).toHaveBeenLastCalledWith('/api/v1/unified-inbox/ai-catchup/runs/r9');
  });

  it('answers the missed chats of the company picked, not of the open one', async () => {
    auth.user.companies = [{ id: 'a', name: 'سوان' }, { id: 'b', name: 'فلورا' }];
    render(<CatchUpSheet open onClose={() => {}} />);
    await tick(0);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'b' } });
    await tick(0);
    expect(api.get.mock.calls.at(-1)?.[1]).toMatchObject({ _companyId: 'b' });
    fireEvent.click(screen.getByText('إرسال (1)'));
    await tick(0);
    expect(api.post).toHaveBeenCalledWith('/api/v1/unified-inbox/ai-catchup/run', expect.objectContaining({ mode: 'send', ids: ['c1'] }), { _companyId: 'b' });
    auth.user.companies = [{ id: 'a', name: 'سوان' }];
  });
});
