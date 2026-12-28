/** What this machine remembers, and whether the server can be reached. */
import type { Bootstrap, Product, Shift, SyncStatus, Tab } from '../shared/contract';
import { ApiError, toApiError } from './http';
import type { LocalContext } from './local';
import * as outbox from './outbox';
import type { Work } from './outbox';
import { device, readDurable, session, writeDurable } from './store';

interface Snapshot {
  companyId: string;
  boot: Bootstrap | null;
  shift: Shift | null;
  shiftRegister: string | null;
  tabs: Tab[];
  orderDay: string;
  orderCount: number;
}
interface CatalogFile {
  companyId: string;
  time: string;
  products: Product[];
}

const SNAPSHOT = 'desk.json';
const CATALOG = 'catalog.json';
const blank = (companyId: string): Snapshot =>
  ({ companyId, boot: null, shift: null, shiftRegister: null, tabs: [], orderDay: '', orderCount: 0 });

export const desk = {
  snapshot: blank(''),
  products: new Map<string, Product>(),
  catalogTime: null as string | null,
  /** A full load still coming in, page by page. */
  loading: null as Map<string, Product> | null,
  online: true,
  blocked: null as string | null,
};
/** Orders the server renumbered only because our own changes reached it. */
export const renumbered = new Map<string, { from: number; to: number }>();
let onStatus: (status: SyncStatus) => void = () => {};
let wake: () => void = () => {};

/** After signing out, still the company whose work is on this machine. */
export const companyId = (): string => session.user?.companyId ?? desk.snapshot.companyId;
export const now = (): string => new Date().toISOString();
export const saveSnapshot = () => writeDurable(SNAPSHOT, desk.snapshot);

/** `onWake` is called when the line comes back with work waiting. */
export function initState(listener: (status: SyncStatus) => void, onWake: () => void): void {
  outbox.initOutbox();
  const snapshot = readDurable<Snapshot>(SNAPSHOT) ?? blank('');
  const file = readDurable<CatalogFile>(CATALOG);
  const mine = file && file.companyId === snapshot.companyId ? file : null;
  Object.assign(desk, {
    snapshot,
    products: new Map(mine?.products.map((product) => [product.id, product])),
    catalogTime: mine?.time ?? null,
    loading: null,
    online: true,
    blocked: null,
  });
  renumbered.clear();
  onStatus = listener;
  wake = onWake;
}

export const saveCatalog = () =>
  writeDurable(CATALOG, { companyId: companyId(), time: desk.catalogTime, products: [...desk.products.values()] });

/** Another company's prices, tables and shift must never show under this one. */
export function own(): Snapshot {
  if (desk.snapshot.companyId !== companyId()) {
    Object.assign(desk, { snapshot: blank(companyId()), products: new Map(), catalogTime: null, loading: null });
    renumbered.clear();
  }
  return desk.snapshot;
}

export const status = (): SyncStatus => ({
  online: desk.online,
  queued: outbox.waiting(companyId()).length,
  parked: outbox.parked(companyId()).map(({ id, label, parked, at }) => ({ id, label, message: parked ?? '', at })),
  blocked: desk.blocked,
});
export const announce = () => onStatus(status());

export function setReachable(reachable: boolean): void {
  if (reachable === desk.online) return;
  desk.online = reachable;
  announce();
  if (reachable && outbox.waiting(companyId()).length) wake();
}

export const allowed = (): boolean => Boolean(own().boot?.settings.allowOfflineSales);
/** No answer from our server. A session that could not be renewed for lack of a line counts too. */
export const isCut = (error: ApiError): boolean =>
  error.status === 0 || error.uncertain || (error.status === 401 && session.token !== null && !desk.online);

/** Things happen in order: while something waits, what comes after it waits behind it. */
function mustWait(): boolean {
  if (!allowed()) return false;
  const behind = outbox.waiting(companyId()).length > 0;
  if (behind && desk.online) wake();
  return behind || !desk.online;
}

/** `doubtful` = the server may have done it although no answer came. */
export async function either<T>(remote: () => Promise<T>, local: (doubtful: boolean) => T): Promise<T> {
  if (mustWait()) return local(false);
  try {
    return await remote();
  } catch (err) {
    const error = toApiError(err);
    if (!isCut(error) || !allowed()) throw error;
    return local(error.uncertain);
  }
}

export function enqueue(work: Work, label: string, options: { id?: string; attempted?: boolean } = {}): void {
  outbox.push({ ...work, id: options.id ?? crypto.randomUUID(), companyId: companyId(), at: now(), label, attempted: options.attempted ?? false });
  announce();
}

export const me = () => ({ cashierId: session.user?.id ?? '' });

export function context(): LocalContext {
  const { boot } = own();
  if (!boot) throw new ApiError('تعذر الاتصال بالسيرفر، راجع الإنترنت', 0);
  return { settings: boot.settings, groups: boot.modifierGroups, products: desk.products, orderNo: nextOrderNo, by: session.user?.name ?? '', now: now() };
}

/** A series of its own (B1-X1, B1-X2…), so it never meets a number the server gave out. */
export function nextOrderNo(): string {
  const day = new Date().toLocaleDateString('en-CA');
  const mine = own();
  mine.orderCount = mine.orderDay === day ? mine.orderCount + 1 : 1;
  mine.orderDay = day;
  const code = mine.boot?.registers.find((register) => register.id === device.get().registerId)?.code ?? '';
  return `${code}-X${mine.orderCount}`;
}

export function keepShift(shift: Shift | null): void {
  const mine = own();
  mine.shift = shift;
  mine.shiftRegister = shift ? device.get().registerId : null;
  saveSnapshot();
}
export const heldShift = (): Shift | null => (own().shiftRegister === device.get().registerId ? own().shift : null);

export function keepTab(tab: Tab): void {
  const mine = own();
  mine.tabs = [...mine.tabs.filter((row) => row.id !== tab.id), ...(tab.lines.length ? [tab] : [])]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  saveSnapshot();
}
export const heldTab = (id: string): Tab | null => own().tabs.find((tab) => tab.id === id) ?? null;
/** The version the server knows this order by, when ours is behind only because of our own sending. */
export const serverVersion = (id: string, version: number): number => {
  const moved = renumbered.get(id);
  return moved?.from === version ? moved.to : version;
};
