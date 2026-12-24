// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const listApprovals = vi.hoisted(() => vi.fn());
const sendToRenderer = vi.hoisted(() => vi.fn());
vi.mock('./api', () => ({ api: { listApprovals } }));
vi.mock('./store', () => ({ session: { isAuthenticated: true } }));
vi.mock('./notifier', () => ({ notify: vi.fn() }));
vi.mock('./tray', () => ({ setWaitingApprovals: vi.fn() }));
vi.mock('./window', () => ({ sendToRenderer }));

import { kickApprovalWatcher, startApprovalWatcher, stopApprovalWatcher } from './watcher';

beforeEach(() => vi.useFakeTimers());

it('never shows one company the requests asked for in another', async () => {
  let answerFirst = (_rows: object[]) => {};
  listApprovals.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve))).mockResolvedValue([{ id: 'second' }]);
  startApprovalWatcher();
  kickApprovalWatcher();

  stopApprovalWatcher();
  startApprovalWatcher();
  kickApprovalWatcher();
  answerFirst([{ id: 'first' }]);
  await vi.advanceTimersByTimeAsync(0);

  expect(sendToRenderer.mock.calls.map(([, payload]) => payload.approvals)).toEqual([[{ id: 'second' }]]);
  stopApprovalWatcher();
});
