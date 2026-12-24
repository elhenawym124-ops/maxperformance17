// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const listAllApprovals = vi.hoisted(() => vi.fn());
const sendToRenderer = vi.hoisted(() => vi.fn());
const notify = vi.hoisted(() => vi.fn());
vi.mock('./api', () => ({ api: { listAllApprovals } }));
vi.mock('./store', () => ({ session: { isAuthenticated: true } }));
vi.mock('./notifier', () => ({ notify }));
vi.mock('./tray', () => ({ setWaitingApprovals: vi.fn() }));
vi.mock('./window', () => ({ sendToRenderer }));

import { kickApprovalWatcher, startApprovalWatcher, stopApprovalWatcher } from './watcher';

const answer = (...ids: string[]) => ({ approvals: ids.map((id) => ({ id, companyName: id.startsWith('f') ? 'فلورا' : 'سوان' })), missing: [] });
const ask = async () => {
  kickApprovalWatcher();
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  startApprovalWatcher();
});
afterEach(() => {
  stopApprovalWatcher();
  vi.useRealTimers();
});

it('drops an answer that comes after the user moved to another company', async () => {
  let answerFirst = (_overview: object) => {};
  listAllApprovals.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve))).mockResolvedValue(answer('second'));
  kickApprovalWatcher();

  stopApprovalWatcher();
  startApprovalWatcher();
  kickApprovalWatcher();
  answerFirst(answer('first'));
  await vi.advanceTimersByTimeAsync(0);

  expect(sendToRenderer.mock.calls.map(([, payload]) => payload.approvals.map((row: { id: string }) => row.id))).toEqual([['second']]);
});

it('announces a new request once, by its company', async () => {
  listAllApprovals.mockResolvedValue(answer('s1'));
  await ask();
  expect(notify).not.toHaveBeenCalled();

  listAllApprovals.mockResolvedValue(answer('s1', 'f1'));
  await ask();
  expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'طلب موافقة من فلورا', body: '2 إجراء بانتظار قرارك.' }));

  // فلورا misses a round, then answers again with the same request.
  listAllApprovals.mockResolvedValue({ ...answer('s1'), missing: ['فلورا'] });
  await ask();
  listAllApprovals.mockResolvedValue(answer('s1', 'f1'));
  await ask();
  expect(notify).toHaveBeenCalledOnce();
});
