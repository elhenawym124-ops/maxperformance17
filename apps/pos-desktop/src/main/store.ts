import { app, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import { AuthUser, DEFAULT_DEVICE, DeviceSettings, Receipt, SaleRequest } from '../shared/contract';

/** Written beside and swapped in, so losing power mid-write cannot lose what was there. */
export function writeDurable(name: string, value: unknown): void {
  const target = path.join(app.getPath('userData'), name);
  const handle = fs.openSync(`${target}.tmp`, 'w');
  try {
    fs.writeSync(handle, JSON.stringify(value));
    fs.fsyncSync(handle);
  } finally {
    fs.closeSync(handle);
  }
  fs.renameSync(`${target}.tmp`, target);
}

/** Null when there is no such file. One that cannot be read is set aside, not overwritten. */
export function readDurable<T>(name: string): T | null {
  const target = path.join(app.getPath('userData'), name);
  if (!fs.existsSync(target)) return null;
  try {
    return JSON.parse(fs.readFileSync(target, 'utf8')) as T;
  } catch {
    fs.renameSync(target, `${target}.${Date.now()}.bad`);
    return null;
  }
}

const FILE = 'cashier.json';
let data: Record<string, unknown> = {};

export function initStore(): void {
  data = readDurable(FILE) ?? {};
}

function set(key: string, value: unknown): void {
  if (value == null) delete data[key];
  else data[key] = value;
  writeDurable(FILE, data);
}

/** Tokens are encrypted by Windows; when that is not available they last only until the program closes. */
const memory = new Map<string, string>();
function setSecret(key: string, value: string | null): void {
  memory.delete(key);
  if (value && safeStorage.isEncryptionAvailable()) set(key, safeStorage.encryptString(value).toString('base64'));
  else {
    if (value) memory.set(key, value);
    set(key, null);
  }
}
function getSecret(key: string): string | null {
  const encrypted = data[key];
  if (typeof encrypted !== 'string') return memory.get(key) ?? null;
  try {
    return safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
  } catch {
    return null; // written under another Windows account
  }
}

export const session = {
  get token() {
    return getSecret('token');
  },
  get refreshToken() {
    return getSecret('refreshToken');
  },
  get user() {
    return (data.user as AuthUser | undefined) ?? null;
  },
  get serverUrl() {
    return (data.serverUrl as string | undefined) ?? 'https://maxp.online';
  },
  setTokens(token: string | null, refreshToken: string | null): void {
    setSecret('token', token);
    setSecret('refreshToken', refreshToken);
  },
  start(token: string, refreshToken: string | null, user: AuthUser, serverUrl: string): void {
    this.setTokens(token, refreshToken);
    set('user', user);
    set('serverUrl', serverUrl);
  },
  end(): void {
    this.setTokens(null, null);
    set('user', null);
  },
};

export const device = {
  get: (): DeviceSettings => ({ ...DEFAULT_DEVICE, ...(data.device as Partial<DeviceSettings> | undefined) }),
  set(patch: Partial<DeviceSettings>): DeviceSettings {
    set('device', { ...device.get(), ...patch });
    return device.get();
  },
};

/** The register belongs to one company: signing out keeps it, signing in to another company does not. */
export function useCompany(companyId: string): void {
  if (data.deviceCompany === companyId) return;
  set('deviceCompany', companyId);
  device.set({ registerId: null });
}

export interface PendingSale {
  companyId: string;
  request: SaleRequest;
  receipt: Receipt;
}
export const pendingSale = {
  get: () => (data.pendingSale as PendingSale | undefined) ?? null,
  set: (value: PendingSale | null) => set('pendingSale', value),
};

export function deviceFingerprint(): string {
  if (typeof data.fingerprint !== 'string') set('fingerprint', crypto.randomUUID());
  return data.fingerprint as string;
}
