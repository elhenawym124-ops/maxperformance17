// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock('electron', () => ({ net: { fetch: fetchMock } }));
vi.mock('../store', () => ({ session: { serverUrl: 'https://server.test', token: 't', refreshToken: null } }));
vi.mock('../device', () => ({ getDeviceFingerprint: () => 'device' }));
vi.mock('../version', () => ({ getAppVersion: () => '0.0.0' }));

import { ApiClient } from './client';

const respond = (body: string, status: number, type = 'application/json') =>
  fetchMock.mockResolvedValue(new Response(body, { status, headers: { 'content-type': type } }));
const run = (onEvent = vi.fn()) => new ApiClient().stream('/chat/stream', {}, onEvent, new AbortController().signal);

/** A message may only be sent again when the agent certainly never got it. */
describe('ApiClient.stream', () => {
  beforeEach(() => fetchMock.mockReset());

  it('delivers the frames of an event stream', async () => {
    respond('data: {"type":"run_started","thread_id":"s-1"}\n\n', 200, 'text/event-stream');
    const onEvent = vi.fn();
    await run(onEvent);
    expect(onEvent).toHaveBeenCalledWith({ type: 'run_started', thread_id: 's-1' });
  });

  it('falls back only when the stream route is missing', async () => {
    respond('<html>الصفحة غير موجودة</html>', 404, 'text/html');
    await expect(run()).rejects.toMatchObject({ fallback: true, uncertain: false });
  });

  it('never resends what our backend answered', async () => {
    respond('{"success":false,"error":"AGENT_CHAT_STREAM_FAILED","message":"تعذر"}', 502);
    await expect(run()).rejects.toMatchObject({ fallback: false, uncertain: false, message: 'تعذر' });
  });

  it('treats a gateway error as a message that may have arrived', async () => {
    respond('<html>504</html>', 504, 'text/html');
    await expect(run()).rejects.toMatchObject({ fallback: false, uncertain: true });
  });

  it('tells a request that never left from one that was cut', async () => {
    fetchMock.mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED'));
    await expect(run()).rejects.toMatchObject({ uncertain: false });
    fetchMock.mockRejectedValueOnce(new Error('net::ERR_CONNECTION_RESET'));
    await expect(run()).rejects.toMatchObject({ uncertain: true });
  });
});
