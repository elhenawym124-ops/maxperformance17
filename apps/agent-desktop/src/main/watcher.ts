import { api } from './api';
import { session } from './store';
import { notify } from './notifier';
import { setWaitingApprovals } from './tray';
import { sendToRenderer } from './window';
import { IPC_EVENTS, ApprovalsChangedPayload } from '../shared/contract';

const POLL_INTERVAL_MS = 60_000;
const FIRST_POLL_DELAY_MS = 8_000;

let timer: NodeJS.Timeout | null = null;
let inFlight = false;
let lastCount = 0;
let primed = false;

/** Polls pending approvals while the app runs so the tray and toasts reflect them. */
async function poll(): Promise<void> {
  if (inFlight || !session.isAuthenticated) return;
  inFlight = true;
  let count = 0;
  try {
    count = (await api.listApprovals('pending')).length;
  } catch {
    count = lastCount;
  } finally {
    inFlight = false;
  }

  setWaitingApprovals(count);
  const payload: ApprovalsChangedPayload = { count };
  sendToRenderer(IPC_EVENTS.APPROVALS_CHANGED, payload);

  // Only a rise after the first reading is news; the first reading just primes the badge.
  if (primed && count > lastCount) {
    notify({ title: 'الوكيل ينتظر موافقتك', body: `${count} إجراء بانتظار قرارك.`, clickPayload: { open: 'approvals' } });
  }
  lastCount = count;
  primed = true;
}

export function startApprovalWatcher(): void {
  if (timer) return;
  timer = setInterval(() => void poll(), POLL_INTERVAL_MS);
  setTimeout(() => void poll(), FIRST_POLL_DELAY_MS);
}

export function stopApprovalWatcher(): void {
  if (timer) clearInterval(timer);
  timer = null;
  lastCount = 0;
  primed = false;
  setWaitingApprovals(0);
}

/** Called by the shell whenever an approval was decided, so the badge updates immediately. */
export function kickApprovalWatcher(): void {
  void poll();
}
