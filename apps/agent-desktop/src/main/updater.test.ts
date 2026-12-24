// @vitest-environment node
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const HOUR = 60 * 60_000;
const mocks = vi.hoisted(() => ({ notify: vi.fn(), send: vi.fn(), updater: null as never }));
vi.mock('electron', () => ({ app: { isPackaged: true, getVersion: () => '1.0.0' } }));
vi.mock('./notifier', () => ({ notify: mocks.notify }));
vi.mock('./window', () => ({ sendToRenderer: mocks.send }));
vi.mock('electron-updater', () => ({
  get autoUpdater() {
    return mocks.updater;
  },
}));

let checks: ReturnType<typeof vi.fn>;
let updater: EventEmitter;
let bus: EventEmitter;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.clearAllMocks();
  checks = vi.fn().mockResolvedValue(null);
  updater = Object.assign(new EventEmitter(), { checkForUpdates: checks, setFeedURL: vi.fn() });
  mocks.updater = updater as never;
  bus = (await import('./bus')).bus;
  (await import('./updater')).initAutoUpdater();
});
afterEach(() => vi.useRealTimers());

it('keeps checking while the app stays open, also after a failed check', async () => {
  checks.mockRejectedValueOnce(new Error('offline'));
  await vi.advanceTimersByTimeAsync(5_000);
  expect(checks).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(3 * HOUR);
  expect(checks).toHaveBeenCalledTimes(4);
});

const lastStatus = () => mocks.send.mock.calls.at(-1)?.[1];

it('announces a downloaded version once, however often it is found again', async () => {
  await vi.advanceTimersByTimeAsync(5_000);
  updater.emit('update-downloaded', { version: '1.0.1' });
  updater.emit('update-downloaded', { version: '1.0.1' });
  expect(mocks.notify).toHaveBeenCalledTimes(1);
  expect(mocks.notify.mock.calls[0][0]).toMatchObject({ clickPayload: { open: 'updates' } });
  expect(mocks.notify.mock.calls[0][0].title).toContain('1.0.1');
});

it('finds a newer version while an older one waits for a restart', async () => {
  updater.emit('update-downloaded', { version: '1.0.1' });
  await vi.advanceTimersByTimeAsync(HOUR);
  expect(checks).toHaveBeenCalled();
  updater.emit('update-available', { version: '1.0.2' });
  expect(lastStatus()).toEqual({ stage: 'available', version: '1.0.2' });
  updater.emit('update-downloaded', { version: '1.0.2' });
  expect(lastStatus()).toEqual({ stage: 'downloaded', version: '1.0.2' });
  expect(mocks.notify).toHaveBeenCalledTimes(2);
});

it('keeps the waiting version installable when a later check fails or finds nothing newer', () => {
  const ready = { stage: 'downloaded', version: '1.0.1' };
  updater.emit('update-downloaded', { version: '1.0.1' });
  for (const [event, value] of [
    ['checking-for-update', undefined],
    ['error', new Error('offline')],
    ['update-available', { version: '1.0.1' }],
    ['update-not-available', { version: '1.0.0' }],
  ] as const) {
    updater.emit(event, value);
    expect(lastStatus(), event).toEqual(ready);
  }
});

it('stops offering the older version once downloading the newer one has failed', () => {
  updater.emit('update-downloaded', { version: '1.0.1' });
  updater.emit('update-available', { version: '1.0.2' });
  updater.emit('error', new Error('download failed'));
  expect(lastStatus()).toMatchObject({ stage: 'error' });
});

it('answers a tray check again even when the version was already announced', async () => {
  updater.emit('update-downloaded', { version: '1.0.1' });
  bus.emit('check-updates');
  expect(checks).toHaveBeenCalledTimes(1);
  updater.emit('update-downloaded', { version: '1.0.1' });
  expect(mocks.notify).toHaveBeenCalledTimes(2);
});
