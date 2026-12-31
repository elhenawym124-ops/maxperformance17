import { net } from 'electron';
import axios from 'axios';
import http from 'node:http';
import https from 'node:https';
import type { Socket } from 'node:net';
import { session } from '../store';
import { getDeviceFingerprint } from '../device';
import { getAppVersion } from '../version';
import { SseParser, toChatStreamEvent, SseFrame } from '../../shared/sse';
import type { ChatStreamEvent } from '../../shared/contract';

/** Identifies this client to the backend (auth session config, device registry, logs). */
export const CLIENT_ID = 'maxp-agent-studio';
const DEFAULT_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly code?: string,
    /** See `TurnFailure` in the contract. */
    readonly fallback = false,
    readonly uncertain = false,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Json = Record<string, unknown>;

/** Only a message written for the merchant is shown; technical ones arrive in English. */
const isReadable = (value: unknown): value is string => typeof value === 'string' && /[\u0600-\u06FF]/.test(value);

function pickMessage(data: unknown, fallback: string): string {
  if (!data || typeof data !== 'object') return fallback;
  const { message, error } = data as Json;
  return [message, error].find(isReadable) ?? fallback;
}

function fallbackMessage(status: number, timedOut: boolean): string {
  if (timedOut) return 'الخادم تأخر في الرد — أعد المحاولة';
  if (status === 0) return 'تعذر الاتصال بالخادم';
  if (status === 401) return 'بيانات الدخول غير صحيحة';
  if (status === 403) return 'ليس لديك صلاحية لهذا الإجراء';
  if (status >= 500) return 'الخادم لا يستجيب الآن — أعد المحاولة بعد قليل';
  return 'حدث خطأ غير متوقع';
}

function pickCode(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const { error, code } = data as Json;
  const candidate = typeof error === 'string' ? error : code;
  return typeof candidate === 'string' && /^[A-Z][A-Z0-9_]{3,}$/.test(candidate) ? candidate : undefined;
}

/**
 * `request` names what was asked ("GET /api/v1/x") for the log. It is left out when the server never answered at all:
 * every request fails the same way then, and one repeated line says it better than a line per request.
 */
export function toApiError(err: unknown, request = ''): ApiError {
  if (err instanceof ApiError) return err;
  const source = err as { response?: { status?: number; data?: unknown }; message?: string; code?: string } | null;
  const status = source?.response?.status ?? 0;
  const data = source?.response?.data;
  const fallback = isReadable(source?.message) ? source.message : fallbackMessage(status, source?.code === 'ECONNABORTED');
  if (source?.message && !isReadable(source.message)) {
    const answered = status > 0 || source.code === 'ECONNABORTED';
    console.warn('[Api]', status, ...(answered && request ? [request.split(/[?#]/)[0]] : []), source.message);
  }
  return new ApiError(pickMessage(data, fallback), status, pickCode(data));
}

/** No answer at all, or a proxy answering in place of our backend. */
function serverIsDown(err: unknown): boolean {
  const response = (err as { response?: { status: number; data?: unknown } } | null)?.response;
  return !response || (response.status >= 502 && response.status <= 504 && typeof response.data !== 'object');
}

function baseHeaders(token: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'x-client': CLIENT_ID,
    'x-device-fingerprint': getDeviceFingerprint(),
    'x-app-version': getAppVersion(),
    Accept: 'application/json',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export interface RequestOptions {
  baseUrl?: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** Pass `null` for anonymous calls; `undefined` uses the stored session token. */
  token?: string | null;
  timeout?: number;
  /** Another of the user's companies than the open one. The server checks their role there. */
  companyId?: string;
  /** For requests that are safe to repeat (login, refresh): retry when the connection drops. */
  retry?: boolean;
}

const NETWORK_RETRY_DELAYS_MS = [500, 1500];

export const CONNECT_TIMEOUT_MS = 8_000;

/**
 * A connection that never opens fails in seconds instead of at the end of the whole request
 * timeout, so a dropped line costs one short wait per attempt rather than the full timeout.
 */
export function limitConnectTime(socket: Socket): Socket {
  let connected = false;
  // Unref'd: a pending attempt is already holding the loop; the timer must never delay quitting.
  const timer = setTimeout(() => {
    if (connected) return;
    socket.destroy(Object.assign(new Error('تعذر الاتصال بالخادم'), { code: 'ERR_SOCKET_CONNECTION_TIMEOUT' }));
  }, CONNECT_TIMEOUT_MS);
  timer.unref?.();
  socket.once('connect', () => {
    connected = true;
    clearTimeout(timer);
  });
  socket.once('close', () => clearTimeout(timer));
  return socket;
}

/** Keep-alive agents whose sockets give up early on a dead connection. */
function createAgent<T extends http.Agent>(agent: T): T {
  const createConnection = agent.createConnection as (
    this: T,
    options: http.RequestOptions,
    callback?: (err: Error | null, socket: Socket) => void,
  ) => Socket;
  agent.createConnection = function (this: T, options, callback) {
    return limitConnectTime(createConnection.call(this, options, callback));
  } as http.Agent['createConnection'];
  return agent;
}

/** Idle sockets close quickly: one left over from before a sleep or a network change hangs the next request. */
const AGENT_OPTIONS = { keepAlive: true, timeout: 5_000 };

const agents = {
  http: createAgent(new http.Agent(AGENT_OPTIONS)),
  https: createAgent(new https.Agent(AGENT_OPTIONS)),
};

/** Chromium errors raised before a request leaves this machine, so sending it again is safe. */
const NEVER_SENT = /ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|CONNECTION_REFUSED|ADDRESS_UNREACHABLE|PROXY_CONNECTION_FAILED|CERT_)/;

/** Repeats a request that never got an answer; anything the server rejected is returned as is. */
async function withNetworkRetry<T>(run: () => Promise<T>, delays: readonly number[] = NETWORK_RETRY_DELAYS_MS): Promise<T> {
  try {
    return await run();
  } catch (err) {
    // A slow answer is the server's, not the line's: repeating it would only wait again.
    // ETIMEDOUT is not one: it means an address never connected.
    const { response, code } = (err ?? {}) as { response?: unknown; code?: unknown };
    if (response || code === 'ECONNABORTED' || delays.length === 0) throw err;
    await new Promise((resolve) => setTimeout(resolve, delays[0]));
    return withNetworkRetry(run, delays.slice(1));
  }
}

export class ApiClient {
  private refreshing: Promise<boolean> | null = null;
  /** Set by the app shell so a dead session reaches the renderer. */
  onSessionExpired: (() => void) | null = null;
  /** Hears after every request whether the server answered it. */
  onReachable: ((reachable: boolean) => void) | null = null;

  constructor(private readonly retryDelays: readonly number[] = NETWORK_RETRY_DELAYS_MS) {}

  async request<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, options: RequestOptions = {}): Promise<T> {
    const ownsToken = options.token !== undefined;
    const token = ownsToken ? (options.token ?? null) : session.token;
    // Reads survive a dropped connection; a chat message or a decision must never run twice.
    const delays = method === 'GET' || options.retry ? this.retryDelays : [];
    const send = (withToken: string | null) =>
      withNetworkRetry(
        () =>
          axios
            .request<T>({
              baseURL: options.baseUrl || session.serverUrl,
              url: path,
              method,
              params: options.query,
              data: options.body,
              headers: { ...baseHeaders(withToken), ...(options.companyId && { 'X-Company-Id': options.companyId }) },
              timeout: options.timeout ?? DEFAULT_TIMEOUT_MS,
              httpAgent: agents.http,
              httpsAgent: agents.https,
            })
            .then((res) => res.data),
        delays,
      ).then(
        (data) => {
          this.onReachable?.(true);
          return data;
        },
        (err) => {
          this.onReachable?.(!serverIsDown(err));
          throw err;
        },
      );

    try {
      return await send(token);
    } catch (err) {
      const apiError = toApiError(err, `${method} ${path}`);
      // Login and refresh manage their own token: a 401 there is final, never a retry.
      if (apiError.status !== 401 || ownsToken) throw apiError;
      // A rejected token with nothing to refresh with means the session is over.
      if (!session.refreshToken) {
        session.clear();
        this.onSessionExpired?.();
        throw apiError;
      }
      if (!(await this.refreshAccessToken())) throw apiError;
      return send(session.token);
    }
  }

  /** Single-flight refresh. A rejected refresh token ends the session; a network blip keeps it. */
  refreshAccessToken(): Promise<boolean> {
    if (this.refreshing) return this.refreshing;
    this.refreshing = (async () => {
      const refreshToken = session.refreshToken;
      if (!refreshToken) {
        // A stream 401 has no separate pre-check like `request()`: end the dead session here.
        session.clear();
        this.onSessionExpired?.();
        return false;
      }
      try {
        const data = await this.request<{ accessToken?: string; refreshToken?: string }>('POST', '/api/v1/auth/refresh', {
          body: { refreshToken },
          token: null,
          retry: true,
        });
        if (!data?.accessToken) return false;
        // The user moved to another company meanwhile: these tokens are the previous one's.
        if (session.refreshToken !== refreshToken) return true;
        session.token = data.accessToken;
        session.refreshToken = data.refreshToken || refreshToken;
        return true;
      } catch (err) {
        if (toApiError(err).status > 0 && session.refreshToken === refreshToken) {
          session.clear();
          this.onSessionExpired?.();
        }
        return false;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  /** Streams one chat turn as SSE. Its errors say whether the agent may already have the message. */
  async stream(
    path: string,
    body: unknown,
    onEvent: (event: ChatStreamEvent) => void,
    signal: AbortSignal,
    /** Raw-frame hook for resume bookkeeping (SSE sequence ids). */
    onFrame?: (frame: SseFrame) => void,
  ): Promise<void> {
    let response: Response;
    try {
      response = await this.openEventStream(path, body, signal);
    } catch (err) {
      if (signal.aborted) return;
      const neverSent = NEVER_SENT.test(String((err as Error)?.message));
      throw new ApiError('تعذر الاتصال بالخادم', 0, undefined, false, !neverSent);
    }
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !response.body || !contentType.includes('text/event-stream')) {
      const text = await response.text().catch(() => '');
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      const code = pickCode(parsed);
      // Without a code the answer is not from our backend: a missing route never ran the turn, a gateway error might have.
      const routeMissing = !code && (response.status === 404 || response.status === 405);
      const gatewayError = !code && !routeMissing && (response.ok || response.status >= 500);
      throw new ApiError(pickMessage(parsed, 'تعذر فتح البث الحي مع الوكيل'), response.status, code, routeMissing, gatewayError);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    const emit = (frame: SseFrame) => {
      const event = toChatStreamEvent(frame);
      if (event) onEvent(event);
      onFrame?.(frame);
    };

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.push(decoder.decode(value, { stream: true })).forEach(emit);
      }
      const tail = parser.flush();
      if (tail) emit(tail);
    } catch (err) {
      // Signed out or quitting: the aborted request is a normal end, not a failure.
      if (signal.aborted) return;
      throw new ApiError('انقطع الاتصال بالخادم', 0, undefined, false, true);
    } finally {
      reader.releaseLock();
    }
  }

  /**
   * Streams a chat turn that survives a dropped connection: runs execute
   * detached server-side, so a mid-run drop resumes via resume_run_id +
   * last_event_id instead of losing the turn. If the device loses internet,
   * waits up to `maxOfflineWaitMs` (default 15m) until connectivity returns,
   * then resumes immediately.
   */
  async streamResumable(
    path: string,
    body: unknown,
    onEvent: (event: ChatStreamEvent) => void,
    signal: AbortSignal,
    options: {
      maxAttempts?: number;
      maxOfflineWaitMs?: number;
      pollOfflineMs?: number;
      isOnline?: () => boolean;
    } = {},
  ): Promise<void> {
    let runId: string | null = null;
    let lastEventId = 0;
    let gotTerminal = false;
    let firstError: unknown = null;
    const maxAttempts = options.maxAttempts ?? 4;
    const maxOfflineWaitMs = options.maxOfflineWaitMs ?? 15 * 60_000;
    const pollOfflineMs = options.pollOfflineMs ?? 2_000;
    const checkOnline = options.isOnline ?? (() => (typeof net.isOnline === 'function' ? net.isOnline() : true));

    const waitMs = (ms: number) =>
      new Promise<void>((resolve) => {
        if (signal.aborted) return resolve();
        const onAbort = () => {
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        signal.addEventListener('abort', onAbort, { once: true });
      });

    const waitForConnectivity = async (): Promise<boolean> => {
      if (checkOnline()) return true;
      const deadline = Date.now() + maxOfflineWaitMs;
      while (!signal.aborted && Date.now() < deadline) {
        await waitMs(pollOfflineMs);
        if (checkOnline()) return true;
      }
      return checkOnline();
    };

    const track = (event: ChatStreamEvent) => {
      if (event.type === 'run_started' && event.run_id) runId = event.run_id;
      if (event.type === 'run_finished' || event.type === 'run_error') gotTerminal = true;
      onEvent(event);
    };
    const attempt = (extra: Record<string, unknown>) =>
      this.stream(path, { ...(body as Record<string, unknown>), ...extra }, track, signal, (frame) => {
        if (frame.id != null) lastEventId = frame.id;
      });

    try {
      await attempt({});
    } catch (err) {
      // No run id means the turn never started server-side: nothing to resume.
      if (signal.aborted || gotTerminal || !runId) throw err;
      firstError = err;
    }
    for (let attemptNo = 1; attemptNo <= maxAttempts && !gotTerminal && runId && !signal.aborted; attemptNo += 1) {
      const offline = !checkOnline();
      onEvent({ type: 'reconnecting', attempt: attemptNo, ...(offline ? { waitingForNetwork: true } : {}) });
      if (offline) {
        const backOnline = await waitForConnectivity();
        if (signal.aborted) return;
        if (!backOnline) break;
      } else {
        await waitMs(1000 * attemptNo);
        if (signal.aborted) return;
      }
      try {
        await attempt({ resume_run_id: runId, last_event_id: lastEventId });
      } catch (err) {
        if (signal.aborted) throw err;
        firstError = firstError ?? err;
      }
    }
    if (!gotTerminal && firstError) throw firstError;
  }

  /** Streams arbitrary JSON SSE payloads (such as Team Room orchestration) with 401 token refresh. */
  async streamJson<T>(
    path: string,
    body: unknown,
    onEvent: (event: T) => void,
    signal: AbortSignal,
    method: 'POST' | 'GET' = 'POST',
  ): Promise<void> {
    let response: Response;
    try {
      response = await this.openEventStream(path, body, signal, method);
    } catch (err) {
      if (signal.aborted) return;
      const neverSent = NEVER_SENT.test(String((err as Error)?.message));
      throw new ApiError('تعذر الاتصال بالخادم', 0, undefined, false, !neverSent);
    }
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !response.body || !contentType.includes('text/event-stream')) {
      const text = await response.text().catch(() => '');
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      const code = pickCode(parsed);
      const routeMissing = !code && (response.status === 404 || response.status === 405);
      const gatewayError = !code && !routeMissing && (response.ok || response.status >= 500);
      throw new ApiError(pickMessage(parsed, 'تعذر تشغيل البث الحي'), response.status, code, routeMissing, gatewayError);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    const emit = (frame: SseFrame) => {
      try {
        const parsed = JSON.parse(frame.data) as T;
        if (parsed) onEvent(parsed);
      } catch {
        // ignore keepalive comments or malformed JSON
      }
    };

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.push(decoder.decode(value, { stream: true })).forEach(emit);
      }
      const tail = parser.flush();
      if (tail) emit(tail);
    } catch (err) {
      if (signal.aborted) return;
      throw new ApiError('انقطع الاتصال بالخادم', 0, undefined, false, true);
    } finally {
      reader.releaseLock();
    }
  }

  private async openEventStream(
    path: string,
    body: unknown,
    signal: AbortSignal,
    method: 'POST' | 'GET' = 'POST',
  ): Promise<Response> {
    const open = (token: string | null) =>
      net.fetch(`${session.serverUrl}${path}`, {
        method,
        headers:
          method === 'GET'
            ? { ...baseHeaders(token), Accept: 'text/event-stream' }
            : { ...baseHeaders(token), 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
        signal: signal as unknown as AbortSignal,
      });
    const response = await open(session.token);
    if (response.status !== 401) return response;
    return (await this.refreshAccessToken()) ? open(session.token) : response;
  }
}
