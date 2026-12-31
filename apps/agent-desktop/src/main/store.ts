import { app, safeStorage } from 'electron';
import { createHash, randomBytes } from 'crypto';
import fs from 'fs';
import path from 'path';
import { AppSettings, AuthUser, BrowserBookmark, CompanyBranding, CompanyOption, CrashRecoveryInfo, DEFAULT_SETTINGS } from '../shared/contract';

/** Same file name as v1 so existing logins and settings survive the upgrade. */
const FILE_NAME = 'agent-studio-config.json';

class FileStore {
  private file = '';
  private data: Record<string, unknown> = {};

  init(): void {
    try {
      this.file = path.join(app.getPath('userData'), FILE_NAME);
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        if (parsed && typeof parsed === 'object') this.data = parsed;
      }
    } catch {
      this.data = {};
    }
  }

  get<T>(key: string, fallback: T): T {
    const value = this.data[key];
    return value === undefined ? fallback : (value as T);
  }

  set(key: string, value: unknown): void {
    this.data[key] = value;
    this.persist();
  }

  delete(key: string): void {
    delete this.data[key];
    this.persist();
  }

  private persist(): void {
    try {
      if (!this.file) this.file = path.join(app.getPath('userData'), FILE_NAME);
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (err) {
      console.warn('[Store] could not persist config:', (err as Error).message);
    }
  }
}

const store = new FileStore();

function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

/** When DPAPI is unavailable the secret survives only this run — never written in clear text. */
const memorySecrets = new Map<string, string>();

/** Secrets go through the OS keychain (DPAPI on Windows). */
function setSecret(key: string, value: string | null): void {
  if (!value) {
    store.delete(`${key}Enc`);
    store.delete(key);
    memorySecrets.delete(key);
    return;
  }
  try {
    if (encryptionAvailable()) {
      store.set(`${key}Enc`, safeStorage.encryptString(value).toString('base64'));
      store.delete(key);
      memorySecrets.delete(key);
      return;
    }
  } catch {
    // fall through to memory-only storage
  }
  memorySecrets.set(key, value);
  store.delete(`${key}Enc`);
  store.delete(key);
}

function getSecret(key: string): string | null {
  try {
    if (encryptionAvailable()) {
      const encrypted = store.get<string | null>(`${key}Enc`, null);
      if (encrypted) return safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
    }
  } catch {
    // fall through to memory-only storage
  }
  return memorySecrets.get(key) ?? null;
}

export const session = {
  save(input: { token: string; refreshToken: string | null; user: AuthUser; serverUrl: string }): void {
    setSecret('authToken', input.token);
    setSecret('refreshToken', input.refreshToken);
    store.set('currentUser', input.user);
    store.set('serverUrl', input.serverUrl);
  },

  clear(): void {
    for (const key of ['authTokenEnc', 'authToken', 'refreshTokenEnc', 'refreshToken', 'currentUser', 'companies']) {
      store.delete(key);
    }
    memorySecrets.clear();
  },

  get token(): string | null {
    return getSecret('authToken');
  },
  set token(value: string | null) {
    setSecret('authToken', value);
  },

  get refreshToken(): string | null {
    return getSecret('refreshToken');
  },
  set refreshToken(value: string | null) {
    setSecret('refreshToken', value);
  },

  get user(): AuthUser | null {
    return store.get<AuthUser | null>('currentUser', null);
  },

  get serverUrl(): string {
    const url = store.get<string | null>('serverUrl', null);
    return url ? url.replace(/\/+$/, '') : 'https://maxp.online';
  },

  get isAuthenticated(): boolean {
    return Boolean(this.token && this.user);
  },
};

/**
 * One person in one company. What an agent can reach on this computer (sites signed in to in its browser,
 * local servers) is kept per scope, so it is out of reach of that person's other companies and of whoever signs in next.
 */
export function scopeOf(companyId: string | null | undefined): string | null {
  const userId = session.user?.id;
  if (!userId || !companyId) return null;
  return createHash('sha256').update(`${userId}:${companyId}`).digest('hex').slice(0, 16);
}

type SavedSettings = Partial<AppSettings> & { localMcpServersEnc?: string };

/** A sealed list this run could not open. It stays in the file: the keychain may open it on another start. */
let unreadableServers: string | null = null;

/**
 * A local server's command line and environment often carry keys, so on disk the list is kept
 * through the OS keychain, like the sign-in. Where the keychain is missing it stays as it was.
 */
function readSettings(): Partial<AppSettings> {
  const { localMcpServersEnc: sealed, ...rest } = store.get<SavedSettings>('settings', {});
  if (!sealed) return rest;
  try {
    return { ...rest, localMcpServers: JSON.parse(safeStorage.decryptString(Buffer.from(sealed, 'base64'))) };
  } catch {
    unreadableServers = sealed;
    return { ...rest, localMcpServers: [] };
  }
}

function writeSettings(next: AppSettings): void {
  const { localMcpServers, ...rest } = next;
  let saved: SavedSettings = next;
  if (!localMcpServers?.length) {
    // Saving another setting must not throw away a list that could not be opened this time.
    if (unreadableServers) saved = { ...next, localMcpServersEnc: unreadableServers };
  } else {
    unreadableServers = null;
    try {
      const text = JSON.stringify(localMcpServers);
      const sealed = encryptionAvailable() ? safeStorage.encryptString(text) : null;
      // Only a seal that opens again replaces the readable copy.
      if (sealed && safeStorage.decryptString(sealed) === text) {
        saved = { ...rest, localMcpServersEnc: sealed.toString('base64') };
      }
    } catch {
      // saved as it was
    }
  }
  store.set('settings', saved);
}

export const settings = {
  get(): AppSettings {
    return { ...DEFAULT_SETTINGS, ...readSettings() };
  },
  set(patch: Partial<AppSettings>): AppSettings {
    const next = { ...settings.get(), ...patch };
    writeSettings(next);
    return next;
  },
};

export interface WindowPlace {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}

export const windowPlace = {
  get(): WindowPlace | null {
    return store.get<WindowPlace | null>('windowPlace', null);
  },
  set(value: WindowPlace): void {
    store.set('windowPlace', value);
  },
};

/** Last known company branding, so the tray and offline screens keep the company's identity. */
export const brandingCache = {
  get(): CompanyBranding | null {
    return store.get<CompanyBranding | null>('companyBranding', null);
  },
  set(value: CompanyBranding | null): void {
    store.set('companyBranding', value);
  },
};

/** Last known list, so the switcher is there when the app starts before the network does. */
export const companiesCache = {
  get(): CompanyOption[] {
    return store.get<CompanyOption[]>('companies', []);
  },
  set(value: CompanyOption[]): void {
    store.set('companies', value);
  },
};

/** Tracks clean exit vs crash so the next launch can surface a calm recovery notice. */
export const crashState = {
  get(): CrashRecoveryInfo | null {
    const info = store.get<CrashRecoveryInfo | null>('lastCrash', null);
    return info?.hadCrash ? info : null;
  },
  record(reason: string): CrashRecoveryInfo {
    const info: CrashRecoveryInfo = { hadCrash: true, reason, at: new Date().toISOString() };
    store.set('lastCrash', info);
    return info;
  },
  dismiss(): void {
    store.delete('lastCrash');
  },
  markRunning(): void {
    if (store.get<boolean>('sessionRunning', false) && !this.get()) {
      this.record('انغلق التطبيق بشكل غير متوقع في الجلسة السابقة وتمت استعادة حالته.');
    }
    store.set('sessionRunning', true);
  },
  markCleanExit(): void {
    store.set('sessionRunning', false);
  },
};

/** Per-profile optional standard proxy rules, scoped by `<scope>:<profileId>`. */
export const browserProfileProxies = {
  get(scope: string, profileId: string): string | null {
    const map = store.get<Record<string, string>>('browserProfileProxies', {});
    const val = map[`${scope}:${profileId}`];
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  },
  set(scope: string, profileId: string, proxyRules: string | null): void {
    const map = { ...store.get<Record<string, string>>('browserProfileProxies', {}) };
    const key = `${scope}:${profileId}`;
    if (proxyRules && proxyRules.trim()) map[key] = proxyRules.trim();
    else delete map[key];
    store.set('browserProfileProxies', map);
  },
};

const MAX_BOOKMARKS_PER_PROFILE = 12;

/** Per-profile saved merchant bookmarks, scoped by `<scope>:<profileId>`. */
export const browserProfileBookmarks = {
  list(scope: string, profileId: string): BrowserBookmark[] {
    const map = store.get<Record<string, BrowserBookmark[]>>('browserProfileBookmarks', {});
    const items = map[`${scope}:${profileId}`];
    return Array.isArray(items) ? items : [];
  },
  add(scope: string, profileId: string, input: { label: string; url: string }): BrowserBookmark[] {
    const map = { ...store.get<Record<string, BrowserBookmark[]>>('browserProfileBookmarks', {}) };
    const key = `${scope}:${profileId}`;
    const existing = Array.isArray(map[key]) ? [...map[key]] : [];
    const normalizedUrl = input.url.trim();
    const cleanLabel = (input.label || '').trim().slice(0, 48) || normalizedUrl.replace(/^https?:\/\//i, '').slice(0, 32);
    const filtered = existing.filter((b) => b.url !== normalizedUrl);
    const next: BrowserBookmark[] = [
      { id: `bm_${randomBytes(3).toString('hex')}`, label: cleanLabel, url: normalizedUrl },
      ...filtered,
    ].slice(0, MAX_BOOKMARKS_PER_PROFILE);
    map[key] = next;
    store.set('browserProfileBookmarks', map);
    return next;
  },
  remove(scope: string, profileId: string, bookmarkId: string): BrowserBookmark[] {
    const map = { ...store.get<Record<string, BrowserBookmark[]>>('browserProfileBookmarks', {}) };
    const key = `${scope}:${profileId}`;
    const existing = Array.isArray(map[key]) ? map[key] : [];
    const next = existing.filter((b) => b.id !== bookmarkId);
    map[key] = next;
    store.set('browserProfileBookmarks', map);
    return next;
  },
};

export function initStore(): void {
  store.init();
  crashState.markRunning();
  // Servers saved before the list was sealed are sealed on the first start.
  if (store.get<SavedSettings>('settings', {}).localMcpServers?.length) writeSettings(settings.get());
}
