import { api } from './api';
import { session } from './store';
import { notify } from './notifier';
import { setWaitingApprovals } from './tray';
import { sendToRenderer } from './window';
import { IPC_EVENTS, ApprovalsChangedPayload, ApprovalsOverview } from '../shared/contract';

const POLL_INTERVAL_MS = 60_000;
const HEALTHY_FALLBACK_POLL_MS = 300_000;
const FIRST_POLL_DELAY_MS = 8_000;

let timer: NodeJS.Timeout | null = null;
let realtimeHealthy = false;
let inFlight = false;
let lastCount = 0;
let primed = false;
/** Kept while the watch lasts: a company that misses a round is not news when it answers again. */
const seen = new Set<string>();
/** Goes up when the watch ends, so an answer still on its way is not taken for the next company's. */
let round = 0;

/** Polls pending approvals while the app runs so the tray and toasts reflect them. */
async function poll(): Promise<void> {
  if (inFlight || !session.isAuthenticated) return;
  inFlight = true;
  const asked = round;
  let count = lastCount;
  let answer: ApprovalsOverview | undefined;
  try {
    answer = await api.listAllApprovals('pending');
    count = answer.approvals.length;
  } catch {
    // Keep the last count: the server could not be asked.
  }
  if (asked !== round) return;
  inFlight = false;

  setWaitingApprovals(count);
  const payload: ApprovalsChangedPayload = { count, ...answer };
  sendToRenderer(IPC_EVENTS.APPROVALS_CHANGED, payload);

  if (!answer) return;

  const fresh = answer.approvals.filter((row) => !seen.has(String(row.id)));
  fresh.forEach((row) => seen.add(String(row.id)));
  // The first reading just primes the badge.
  if (primed && fresh.length) {
    const companies = [...new Set(fresh.flatMap((row) => row.companyName ?? []))];
    notify({
      title: companies.length ? `طلب موافقة من ${companies.join('، ')}` : 'الوكيل ينتظر موافقتك',
      body: `${count} إجراء بانتظار قرارك.`,
      clickPayload: { open: 'approvals' },
    });
  }
  lastCount = count;
  primed = true;
}

export function startApprovalWatcher(): void {
  if (timer) return;
  timer = setInterval(() => void poll(), realtimeHealthy ? HEALTHY_FALLBACK_POLL_MS : POLL_INTERVAL_MS);
  setTimeout(() => void poll(), FIRST_POLL_DELAY_MS);
}

/** Switches polling between 5m safety-net (when SSE realtime is live) and 60s fallback. */
export function setRealtimeHealthy(healthy: boolean): void {
  if (realtimeHealthy === healthy) return;
  realtimeHealthy = healthy;
  if (timer) {
    clearInterval(timer);
    timer = setInterval(() => void poll(), realtimeHealthy ? HEALTHY_FALLBACK_POLL_MS : POLL_INTERVAL_MS);
  }
}

export function stopApprovalWatcher(): void {
  if (timer) clearInterval(timer);
  timer = null;
  round += 1;
  inFlight = false;
  lastCount = 0;
  primed = false;
  seen.clear();
  setWaitingApprovals(0);
}

/** Called by the shell whenever an approval was decided, so the badge updates immediately. */
export function kickApprovalWatcher(): void {
  void poll();
}
