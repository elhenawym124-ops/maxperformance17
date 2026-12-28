/** Sends what waited, in order, and catches up afterwards. */
import type { SyncStatus } from '../shared/contract';
import * as api from './api';
import { announce, companyId, desk, isCut, keepShift, own, renumbered, serverVersion, status } from './deskState';
import { toApiError } from './http';
import { difference, sameContent } from './local';
import * as outbox from './outbox';
import type { Op } from './outbox';
import { session } from './store';

const MAX_TRIES = 5;
let flushing: Promise<void> | null = null;

async function deliver(op: Op): Promise<void> {
  if (op.kind === 'openShift') await api.sendOpenShift(op.body);
  else if (op.kind === 'moveCash') await api.moveCash(op.shiftId, op.body);
  else if (op.kind === 'closeShift') await api.closeShift(op.shiftId, op.body);
  else if (op.kind === 'sale') await api.sendSale(op.request);
  else {
    const { tab, merged } = await api.syncTab(op.tabId, {
      opId: op.id,
      baseVersion: serverVersion(op.tabId, op.base?.version ?? 0),
      details: op.target,
      orderNo: op.target.orderNo,
      openedAt: op.target.createdAt,
      changes: difference(op.base, op.target),
      voids: op.voids,
      cashierId: op.cashierId,
    });
    if (tab && !merged) renumbered.set(op.tabId, { from: op.target.version, to: tab.version });
  }
}

/** Brings the orders here up to the server's, once nothing of ours is left to send. */
async function catchUp(): Promise<void> {
  const rows = await api.tabs();
  const mine = own();
  for (const row of rows) {
    const held = mine.tabs.find((tab) => tab.id === row.id);
    if (held && held.version !== row.version && sameContent(held, row)) renumbered.set(row.id, { from: held.version, to: row.version });
    else renumbered.delete(row.id);
  }
  mine.tabs = rows;
  keepShift(await api.currentShift());
}

/** In order, one at a time. Stops at the first sign of a bad line; a refusal only sets that one aside. */
async function sendAll(): Promise<void> {
  const company = companyId();
  let sent = 0;
  try {
    for (;;) {
      const [op] = outbox.waiting(company);
      if (!op || company !== companyId()) break;
      if (!op.attempted) outbox.update(op.id, { attempted: true });
      try {
        await deliver(op);
        outbox.remove(op.id);
        desk.blocked = null;
        sent += 1;
        announce();
      } catch (err) {
        const error = toApiError(err);
        if (isCut(error) || error.status === 401) break;
        if (error.status === 403 && error.code !== 'NOT_YOUR_SHIFT') {
          desk.blocked = error.message;
          break;
        }
        const tries = op.tries + 1;
        // Ours to fix, and it may pass: tried again before it is set aside to let the rest through.
        if (error.status >= 500 && tries < MAX_TRIES) {
          outbox.update(op.id, { tries });
          break;
        }
        outbox.update(op.id, { tries, parked: error.message });
      }
    }
    if (sent && !outbox.waiting(company).length && company === companyId()) await catchUp();
  } catch (err) {
    console.warn('[Sync]', (err as Error).message);
  } finally {
    announce();
  }
}

export function flush(): Promise<void> {
  // Cleared outside sendAll: with nothing to send it ends before this line has even run.
  flushing ??= sendAll().finally(() => {
    flushing = null;
  });
  return flushing;
}

export async function syncNow(): Promise<SyncStatus> {
  outbox.unpark(companyId());
  await tick();
  return status();
}

/** Every few seconds: send what waits, or, offline with nothing to send, see whether the line is back. */
export async function tick(): Promise<void> {
  if (!session.token || !session.user) return;
  if (outbox.waiting(companyId()).length) await flush();
  else if (!desk.online) await api.probe().catch(() => {});
}
