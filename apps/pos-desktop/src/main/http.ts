import axios from 'axios';
import { app } from 'electron';
import type { AppError } from '../shared/contract';
import { deviceFingerprint, session } from './store';

export class ApiError extends Error implements AppError {
  constructor(message: string, readonly status = 0, readonly code?: string, public uncertain = false, readonly details?: AppError['details']) {
    super(message);
  }
}

/** Errors raised before anything left this machine: the server certainly did nothing. */
const NEVER_SENT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'ENETDOWN']);

const readable = (value: unknown): value is string => typeof value === 'string' && /[\u0600-\u06FF]/.test(value);

function defaultMessage(status: number): string {
  if (status === 0) return 'تعذر الاتصال بالسيرفر، راجع الإنترنت';
  if (status === 401) return 'بيانات الدخول غير صحيحة';
  if (status === 403) return 'ليس لديك صلاحية لهذا الإجراء';
  return 'السيرفر لا يستجيب الآن، أعد المحاولة بعد قليل';
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const { response, code } = (err ?? {}) as { response?: { status: number; data?: unknown }; code?: string };
  const status = response?.status ?? 0;
  const body = (typeof response?.data === 'object' && response.data ? response.data : null) as Record<string, unknown> | null;
  // A 5xx without our JSON is a proxy speaking: the request may have reached the server behind it.
  const uncertain = response ? status >= 500 && !body : !NEVER_SENT.has(code ?? '');
  const message = [body?.message, body?.error].find(readable) ?? defaultMessage(status);
  return new ApiError(message, status, typeof body?.code === 'string' ? body.code : undefined, uncertain, body?.details as AppError['details']);
}

export interface RequestOptions {
  body?: unknown;
  query?: Record<string, string | undefined>;
  /** Overrides the session, for signing in. */
  token?: string | null;
  serverUrl?: string;
  timeout?: number;
}

export type Method = 'GET' | 'POST' | 'PUT';

/** Hears after every request whether our server was the one that answered. */
let onReachable: (reachable: boolean) => void = () => {};
export const setReachableHandler = (handler: (reachable: boolean) => void): void => {
  onReachable = handler;
};

let onSignedOut: () => void = () => {};
export const setSignedOutHandler = (handler: () => void): void => {
  onSignedOut = handler;
};

async function send<T>(method: Method, path: string, options: RequestOptions, token: string | null): Promise<T> {
  try {
    const { data } = await axios.request<T>({
      method,
      baseURL: options.serverUrl ?? session.serverUrl,
      url: path,
      params: options.query,
      data: options.body,
      timeout: options.timeout ?? 15_000,
      headers: {
        'x-client': 'maxp-cashier',
        'x-app-version': app.getVersion(),
        'x-device-fingerprint': deviceFingerprint(),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
    });
    // A hotel or café sign-in page answers 200 to everything.
    if (typeof data !== 'object' || data === null) throw new ApiError(defaultMessage(0), 0, undefined, true);
    onReachable(true);
    return data;
  } catch (err) {
    const error = toApiError(err);
    onReachable(error.status > 0 && !error.uncertain);
    throw error;
  }
}

let refreshing: Promise<boolean> | null = null;

/** False when there is no new token. Only a server that says no ends the session; a dropped line does not. */
async function renew(): Promise<boolean> {
  const refreshToken = session.refreshToken;
  try {
    if (!refreshToken) throw new ApiError('انتهت الجلسة', 401);
    const data = await send<{ accessToken?: string; refreshToken?: string }>(
      'POST', '/api/v1/auth/refresh', { body: { refreshToken } }, null,
    );
    if (!data.accessToken) return false;
    session.setTokens(data.accessToken, data.refreshToken ?? refreshToken);
    return true;
  } catch (err) {
    const { status } = toApiError(err);
    if (status >= 400 && status < 500) {
      session.end();
      onSignedOut();
    }
    return false;
  }
}

function refresh(): Promise<boolean> {
  // Cleared outside renew: without a refresh token it ends before this line has even run.
  refreshing ??= renew().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function request<T>(method: Method, path: string, options: RequestOptions = {}): Promise<T> {
  if (options.token !== undefined) return send<T>(method, path, options, options.token);
  try {
    return await send<T>(method, path, options, session.token);
  } catch (err) {
    if (toApiError(err).status !== 401 || !(await refresh())) throw err;
    return send<T>(method, path, options, session.token);
  }
}
