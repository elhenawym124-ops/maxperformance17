/**
 * What this machine did and the server has not confirmed, oldest first. On disk before the
 * customer leaves, and never dropped: something the server refuses is set aside, not lost.
 */
import type { SaleRequest, Tab } from '../shared/contract';
import { readDurable, writeDurable } from './store';

export type Work =
  | { kind: 'openShift'; body: Record<string, unknown> }
  | { kind: 'moveCash'; shiftId: string; body: Record<string, unknown> }
  | { kind: 'closeShift'; shiftId: string; body: Record<string, unknown> }
  | { kind: 'sale'; request: SaleRequest }
  | { kind: 'tab'; tabId: string; base: Tab | null; target: Tab; voids: { lineId: string; reason: string }[]; cashierId: string };

export type Op = Work & {
  id: string;
  companyId: string;
  at: string;
  label: string;
  /** It may have reached the server: from now on it must be sent exactly as it is. */
  attempted: boolean;
  tries: number;
  parked: string | null;
};

const FILE = 'outbox.json';
let ops: Op[] = [];

export const initOutbox = (): void => {
  ops = readDurable<Op[]>(FILE) ?? [];
};
const save = () => writeDurable(FILE, ops);

export const waiting = (companyId: string): Op[] => ops.filter((op) => op.companyId === companyId && !op.parked);
export const parked = (companyId: string): Op[] => ops.filter((op) => op.companyId === companyId && op.parked);

export function push(op: Omit<Op, 'tries' | 'parked'>): void {
  ops.push({ ...op, tries: 0, parked: null } as Op);
  save();
}
export function update(id: string, patch: Partial<Op>): void {
  ops = ops.map((op) => (op.id === id ? ({ ...op, ...patch } as Op) : op));
  save();
}
export function remove(id: string): void {
  ops = ops.filter((op) => op.id !== id);
  save();
}
export function unpark(companyId: string): void {
  ops = ops.map((op) => (op.companyId === companyId ? { ...op, parked: null, tries: 0 } : op));
  save();
}

/** The change to this order that can still be added to, if nothing was sent or paid since. */
export function openChange(companyId: string, tabId: string): (Op & { kind: 'tab' }) | null {
  const last = waiting(companyId).filter((op) => (op.kind === 'tab' ? op.tabId === tabId : op.kind === 'sale' && op.request.tab?.id === tabId)).pop();
  return last?.kind === 'tab' && !last.attempted ? last : null;
}
export const touches = (companyId: string, tabId: string): boolean =>
  waiting(companyId).some((op) => (op.kind === 'tab' ? op.tabId === tabId : op.kind === 'sale' && op.request.tab?.id === tabId));
