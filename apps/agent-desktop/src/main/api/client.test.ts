// @vitest-environment node
import { EventEmitter } from 'node:events';
import type { Socket } from 'node:net';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());
const requestMock = vi.hoisted(() => vi.fn());
vi.mock('electron', () => ({ net: { fetch: fetchMock } }));
vi.mock('axios', () => ({ default: { request: requestMock } }));
vi.mock('../store', () => ({ session: { serverUrl: 'https://server.test', token: 't', refreshToken: null } }));
vi.mock('../device', () => ({ getDeviceFingerprint: () => 'device' }));
vi.mock('../version', () => ({ getAppVersion: () => '0.0.0' }));

import { ApiClient, CONNECT_TIMEOUT_MS, limitConnectTime } from './client';

const respond = (body: string, status: number, type = 'application/json') =>
  fetchMock.mockResolvedValue(new Response(body, { status, headers: { 'content-type': type } }));
const run = (onEvent = vi.fn()) => new ApiClient().stream('/chat/stream', {}, onEvent, new AbortController().signal);

/** A message may only be sent again when the agent certainly never got it. */
describe('ApiClient.stream', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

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

/** A dropped line costs seconds, never the whole request timeout, and never repeats a write. */
describe('ApiClient.request on a bad line', () => {
  beforeEach(() => {
    requestMock.mockReset();
  });

  const client = () => new ApiClient([1, 1]);
  const dropConnection = () =>
    requestMock.mockRejectedValue(Object.assign(new Error('connect'), { code: 'ERR_SOCKET_CONNECTION_TIMEOUT' }));

  it('repeats a read until the last attempt, then reports the drop', async () => {
    dropConnection();
    await expect(client().request('GET', '/api/v1/x')).rejects.toMatchObject({ status: 0 });
    expect(requestMock).toHaveBeenCalledTimes(3);
  });

  it('recovers when a later attempt gets through', async () => {
    requestMock.mockRejectedValueOnce(Object.assign(new Error('connect'), { code: 'ERR_SOCKET_CONNECTION_TIMEOUT' }));
    requestMock.mockResolvedValueOnce({ data: { ok: true } });
    await expect(client().request('GET', '/api/v1/x')).resolves.toEqual({ ok: true });
    expect(requestMock).toHaveBeenCalledTimes(2);
  });

  it('never repeats a message or a decision', async () => {
    dropConnection();
    await expect(client().request('POST', '/api/v1/x')).rejects.toMatchObject({ status: 0 });
    expect(requestMock).toHaveBeenCalledTimes(1);
  });

  it('does not repeat a slow answer', async () => {
    requestMock.mockRejectedValue(Object.assign(new Error('timeout of 20000ms exceeded'), { code: 'ECONNABORTED' }));
    await expect(client().request('GET', '/api/v1/x')).rejects.toMatchObject({ status: 0 });
    expect(requestMock).toHaveBeenCalledTimes(1);
  });

  it('repeats a read when an address of the server never connected', async () => {
    requestMock.mockRejectedValue(Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' }));
    await expect(client().request('GET', '/api/v1/x')).rejects.toMatchObject({ status: 0 });
    expect(requestMock).toHaveBeenCalledTimes(3);
  });

  it('shows a readable reason, never a technical one', async () => {
    const answer = (status: number, data: unknown) =>
      requestMock.mockRejectedValueOnce(Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data } }));
    answer(502, { error: 'AI service approval failed' });
    await expect(client().request('POST', '/api/v1/x')).rejects.toThrow('الخادم لا يستجيب الآن');
    answer(403, { message: 'هذا الإجراء للمالك فقط' });
    await expect(client().request('POST', '/api/v1/x')).rejects.toThrow('هذا الإجراء للمالك فقط');
    requestMock.mockRejectedValueOnce(Object.assign(new Error('timeout of 20000ms exceeded'), { code: 'ECONNABORTED' }));
    await expect(client().request('POST', '/api/v1/x')).rejects.toThrow('الخادم تأخر في الرد');
  });

  it('says whether the server is answering', async () => {
    const api = client();
    const seen = vi.fn();
    api.onReachable = seen;
    dropConnection();
    await api.request('POST', '/api/v1/x').catch(() => {});
    requestMock.mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 502, data: '<html>' } }));
    await api.request('POST', '/api/v1/x').catch(() => {});
    requestMock.mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 409, data: { message: 'لا' } } }));
    await api.request('POST', '/api/v1/x').catch(() => {});
    expect(seen.mock.calls.flat()).toEqual([false, false, true]);
  });

  it('does not keep an idle connection that may have died', async () => {
    requestMock.mockResolvedValue({ data: {} });
    await client().request('GET', '/api/v1/x');
    const { httpAgent, httpsAgent } = requestMock.mock.calls[0][0];
    expect([httpAgent.options.timeout, httpsAgent.options.timeout]).toEqual([5_000, 5_000]);
  });

  const pendingSocket = () => Object.assign(new EventEmitter(), { destroy: vi.fn() }) as unknown as Socket;

  it('gives up on a connection that never opens', () => {
    vi.useFakeTimers();
    const socket = pendingSocket();
    limitConnectTime(socket);
    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS);
    expect(socket.destroy).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('lifts the limit once the connection opens', () => {
    vi.useFakeTimers();
    const socket = pendingSocket();
    limitConnectTime(socket);
    socket.emit('connect');
    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS);
    expect(socket.destroy).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

/** The log has to say which request failed, without a line per request while the server cannot be reached at all. */
describe('ApiClient.request in the log', () => {
  const client = () => new ApiClient([]);
  const failWith = (message: string, extra: object) => requestMock.mockRejectedValueOnce(Object.assign(new Error(message), extra));
  const logged = (warn: { mock: { calls: unknown[][] } }) => warn.mock.calls.map((call) => call.join(' '));

  beforeEach(() => {
    requestMock.mockReset();
  });

  it('names the request the server answered badly or too late, never its query', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    failWith('Request failed with status code 502', { response: { status: 502, data: '<html>' } });
    await expect(client().request('POST', '/api/v1/agent/approvals?token=abc#part')).rejects.toThrow();
    failWith('timeout of 20000ms exceeded', { code: 'ECONNABORTED' });
    await expect(client().request('GET', '/api/v1/agent/list')).rejects.toThrow();

    expect(logged(warn)).toEqual([
      '[Api] 502 POST /api/v1/agent/approvals Request failed with status code 502',
      '[Api] 0 GET /api/v1/agent/list timeout of 20000ms exceeded',
    ]);
    warn.mockRestore();
  });

  it('writes the same line for every request while the server cannot be reached', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const path of ['/api/v1/agent/list', '/api/v1/agent/approvals']) {
      failWith('getaddrinfo ENOTFOUND server.test', { code: 'ENOTFOUND' });
      await expect(client().request('GET', path)).rejects.toThrow();
    }

    expect(logged(warn)).toEqual(['[Api] 0 getaddrinfo ENOTFOUND server.test', '[Api] 0 getaddrinfo ENOTFOUND server.test']);
    warn.mockRestore();
  });
});

/** Detached server-side runs: a dropped connection resumes where it stopped. */
describe('ApiClient.streamResumable', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  const sse = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });

  it('replays a dropped run with resume_run_id + last_event_id until it finishes', async () => {
    // First stream: the run starts, a frame arrives, then the line dies.
    fetchMock.mockResolvedValueOnce(
      sse('data: {"type":"run_started","thread_id":"s-1","run_id":"r-9"}\n\nid: 7\ndata: {"type":"text_delta","delta":"جزء"}\n\n'),
    );
    // Resume: the server replays the rest and finishes.
    fetchMock.mockResolvedValueOnce(sse('id: 9\ndata: {"type":"run_finished","reply":"تمام"}\n\n'));
    const onEvent = vi.fn();
    const client = new ApiClient();
    await client.streamResumable('/chat/stream', { message: 'مرحبا' }, onEvent, new AbortController().signal);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const resumeBody = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(resumeBody.resume_run_id).toBe('r-9');
    expect(resumeBody.last_event_id).toBe(7);
    expect(resumeBody.message).toBe('مرحبا');
    const types = onEvent.mock.calls.map(([event]) => event.type);
    expect(types).toContain('reconnecting');
    expect(types).toContain('run_finished');
    expect(onEvent).toHaveBeenCalledWith({ type: 'run_finished', reply: 'تمام' });
  });

  it('never resumes a run that never started', async () => {
    fetchMock.mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED'));
    const onEvent = vi.fn();
    await expect(
      new ApiClient().streamResumable('/chat/stream', {}, onEvent, new AbortController().signal),
    ).rejects.toMatchObject({ uncertain: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onEvent).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'reconnecting' }));
  });

  it('passes the SSE sequence id to the frame hook', async () => {
    fetchMock.mockResolvedValueOnce(sse('event: text_delta\nid: 42\ndata: {"type":"text_delta","delta":"x"}\n\n'));
    const frames: Array<{ id: number | null }> = [];
    await new ApiClient().stream('/chat/stream', {}, vi.fn(), new AbortController().signal, (frame) =>
      frames.push({ id: frame.id }),
    );
    expect(frames).toEqual([{ id: 42 }]);
  });

  it('waits while offline and resumes immediately once connectivity returns', async () => {
    fetchMock.mockResolvedValueOnce(
      sse('data: {"type":"run_started","thread_id":"s-2","run_id":"r-offline"}\n\nid: 3\ndata: {"type":"text_delta","delta":"بداية"}\n\n'),
    );
    fetchMock.mockResolvedValueOnce(sse('id: 4\ndata: {"type":"run_finished","reply":"اكتمل بعد عودة النت"}\n\n'));

    let checks = 0;
    const onEvent = vi.fn();
    await new ApiClient().streamResumable('/chat/stream', { message: 'سؤال' }, onEvent, new AbortController().signal, {
      pollOfflineMs: 25,
      maxOfflineWaitMs: 2_000,
      isOnline: () => {
        checks += 1;
        return checks >= 3;
      },
    });

    expect(onEvent).toHaveBeenCalledWith({ type: 'reconnecting', attempt: 1, waitingForNetwork: true });
    expect(onEvent).toHaveBeenCalledWith({ type: 'run_finished', reply: 'اكتمل بعد عودة النت' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
