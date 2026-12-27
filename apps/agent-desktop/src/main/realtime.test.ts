// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ isAuthenticated: true, token: 't', serverUrl: 'https://server.test', user: { companyId: 'c1' } }));
const handleDesktopCommand = vi.hoisted(() => vi.fn());
const companies = vi.hoisted(() => ({ known: [] as Array<{ id: string }> }));
vi.mock('./store', () => ({ session, companiesCache: { get: () => companies.known } }));
vi.mock('./notifier', () => ({ notify: vi.fn() }));
vi.mock('./window', () => ({ sendToRenderer: vi.fn() }));
vi.mock('./watcher', () => ({ kickApprovalWatcher: vi.fn(), setRealtimeHealthy: vi.fn() }));
vi.mock('./desktopBridge', () => ({ handleDesktopCommand, startDesktopBridgeHeartbeat: vi.fn(), stopDesktopBridgeHeartbeat: vi.fn() }));

import { followCompanies, restartRealtimeClient, startRealtimeClient, stopRealtimeClient } from './realtime';

/** Streams the server still holds open. */
const open = new Set<ReadableStreamDefaultController<Uint8Array>>();
const asked: string[] = [];
const send = async (event: string, data: object = {}) => {
  for (const stream of open) stream.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  await vi.advanceTimersByTimeAsync(0);
};
const settle = () => vi.advanceTimersByTimeAsync(60_000);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal('fetch', async (url: string, { signal }: { signal: AbortSignal }) => {
    asked.push(decodeURIComponent(url.split('companyIds=')[1] ?? ''));
    const body = new ReadableStream<Uint8Array>({
      start(stream) {
        open.add(stream);
        signal.addEventListener('abort', () => {
          open.delete(stream);
          stream.error(new DOMException('aborted', 'AbortError'));
        });
      },
    });
    return new Response(body);
  });
});
afterEach(() => {
  stopRealtimeClient();
  open.clear();
  asked.length = 0;
  companies.known = [];
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('keeps one connection however often the company changes, so a command runs once', async () => {
  startRealtimeClient();
  await settle();
  for (let i = 0; i < 3; i += 1) {
    restartRealtimeClient();
    await settle();
  }
  expect(open.size).toBe(1);

  await send('agent:desktop_command', { type: 'agent:desktop_command', commandId: 'x' });
  expect(handleDesktopCommand).toHaveBeenCalledTimes(1);
});

it('leaves nothing open after signing out', async () => {
  startRealtimeClient();
  await settle();
  restartRealtimeClient();
  await settle();
  stopRealtimeClient();
  await settle();
  expect(open.size).toBe(0);
});

it('still reconnects when the server drops the line', async () => {
  startRealtimeClient();
  await settle();
  for (const stream of open) stream.close();
  open.clear();
  await settle();
  expect(open.size).toBe(1);
});

it('listens to the other companies as soon as they are known, and only then connects again', async () => {
  startRealtimeClient();
  await settle();
  followCompanies();
  await settle();
  expect(asked).toEqual(['c1']);

  companies.known = [{ id: 'c2' }, { id: 'c1' }];
  followCompanies();
  followCompanies();
  await settle();
  expect(asked).toEqual(['c1', 'c1,c2']);
  expect(open.size).toBe(1);
});

it('does not connect for someone who signed out', async () => {
  companies.known = [{ id: 'c2' }];
  followCompanies();
  await settle();
  expect(asked).toEqual([]);
});
