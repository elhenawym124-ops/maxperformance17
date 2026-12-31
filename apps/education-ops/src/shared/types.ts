// Shared contracts between Electron main and renderer for MaxP Education Ops.

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface InstalledApp {
  slug: string;
  status?: string | null;
  isExpired?: boolean;
}

export interface SessionCompany {
  id: string;
  name: string;
  slug?: string | null;
  currency?: string | null;
  logo?: string | null;
  activeApps?: string[];
  installedAppSlugs?: string[];
  installedApps?: InstalledApp[];
}

export interface SessionUser {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  role: string;
  companyId: string;
  permissions: string[];
  company: SessionCompany;
}

export interface LoginInput {
  email: string;
  password: string;
  serverUrl?: string;
}

export interface LoginResult {
  success: boolean;
  user?: SessionUser;
  error?: string;
}

export interface AuthState {
  isLoggedIn: boolean;
  user: SessionUser | null;
  serverUrl: string;
}

export type ApiParams = Record<string, string | number | boolean | null | undefined>;

export interface ApiRequest {
  method: HttpMethod;
  path: string;
  params?: ApiParams;
  body?: unknown;
}

export interface ApiResult {
  ok: boolean;
  status: number;
  body?: any;
  error?: string;
}

export type UpdateStage = 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error';

export interface UpdateStatus {
  stage: UpdateStage;
  version?: string;
  percent?: number;
  message?: string;
}

export const IPC_CHANNELS = {
  LOGIN: 'auth:login',
  LOGOUT: 'auth:logout',
  GET_AUTH_STATE: 'auth:get-auth-state',
  API_REQUEST: 'api:request',
  APP_VERSION: 'app:version',
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_TOGGLE_MAXIMIZE: 'window:toggle-maximize',
  WINDOW_CLOSE: 'window:close',
  WINDOW_IS_MAXIMIZED: 'window:is-maximized',
  CHECK_FOR_UPDATES: 'update:check',
  QUIT_AND_INSTALL: 'update:quit-and-install',
  SAVE_CSV: 'file:save-csv',
  SAVE_PDF: 'file:save-pdf',
} as const;
