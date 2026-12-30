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
let request: EventEmitter & { abort: ReturnType<typeof vi.fn> };
let failed: ReturnType<typeof vi.fn>;
let send: () => void;
let updater: EventEmitter;
let bus: EventEmitter;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.clearAllMocks();
  checks = vi.fn().mockResolvedValue(null);
  failed = vi.fn();
  const httpExecutor = {
    createRequest: () => {
      request = Object.assign(new EventEmitter(), { abort: vi.fn() });
      return request.on('error', failed);
    },
  };
  updater = Object.assign(new EventEmitter(), { checkForUpdates: checks, setFeedURL: vi.fn(), httpExecutor });
  mocks.updater = updater as never;
  bus = (await import('./bus')).bus;
  (await import('./updater')).initAutoUpdater();
  send = () => httpExecutor.createRequest();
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

it('drops a check or a download that has gone silent, and only then', async () => {
  updater.emit('checking-for-update');
  send();
  await vi.advanceTimersByTimeAsync(59_000);
  expect(failed).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(failed).toHaveBeenCalledTimes(1);
  expect(request.abort).toHaveBeenCalledTimes(1);

  updater.emit('update-available', { version: '1.0.1' });
  send();
  for (let minute = 0; minute < 10; minute += 1) {
    await vi.advanceTimersByTimeAsync(50_000);
    updater.emit('download-progress', { percent: minute * 10 });
  }
  expect(failed).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(failed).toHaveBeenCalledTimes(2);
});

it('leaves requests that have finished alone', async () => {
  updater.emit('checking-for-update');
  send();
  const response = new EventEmitter();
  request.emit('close');
  request.emit('response', response);
  response.emit('end');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(failed).not.toHaveBeenCalled();
});

it('survives a connection that drops in the middle of a download', () => {
  send();
  const response = new EventEmitter();
  request.emit('response', response);
  expect(() => response.emit('error', new Error('net::ERR_CONNECTION_RESET'))).not.toThrow();
});

it('stops the wait once a check or a download has ended', async () => {
  for (const [event, value] of [
    ['update-not-available', { version: '1.0.0' }],
    ['update-downloaded', { version: '1.0.1' }],
    ['error', new Error('offline')],
  ] as const) {
    updater.emit('checking-for-update');
    send();
    updater.emit(event, value);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(failed, event).not.toHaveBeenCalled();
  }
});

it('answers a tray check again even when the version was already announced', async () => {
  updater.emit('update-downloaded', { version: '1.0.1' });
  bus.emit('check-updates');
  expect(checks).toHaveBeenCalledTimes(1);
  updater.emit('update-downloaded', { version: '1.0.1' });
  expect(mocks.notify).toHaveBeenCalledTimes(2);
});

it('keeps a check made while offline out of the errors, and every other failure in', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  const logger = (updater as unknown as { logger: Record<'info' | 'warn' | 'error', (message: string) => void> }).logger;

  for (const offline of [
    'Error: Error: net::ERR_NAME_NOT_RESOLVED\n    at SimpleURLLoaderWrapper.<anonymous>',
    'Error: getaddrinfo ENOTFOUND maxp.online',
    'Error: net::ERR_INTERNET_DISCONNECTED',
    'Error: connect ETIMEDOUT',
  ])
    logger.error(offline);
  expect(error).not.toHaveBeenCalled();

  logger.error('Error: sha512 checksum mismatch, expected abc, got def');
  logger.error('Error: Cannot find latest.yml in the latest release artifacts');
  expect(error).toHaveBeenCalledTimes(2);

  logger.info('Checking for update');
  expect(info).toHaveBeenCalledWith('Checking for update');
  error.mockRestore();
  info.mockRestore();
});
