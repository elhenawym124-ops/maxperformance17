/**
 * Encrypted read-only offline cache for recent conversations and reports (v3.1.0).
 * Strictly keyed by `userId + companyId` to preserve `startedBy` privacy and tenant isolation.
 */
import { app, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';

function cachePath(): string {
  return path.join(app.getPath('userData'), 'offline-cache.bin');
}

type CacheBag = Record<string, { savedAt: string; payload: unknown }>;

function readBag(): CacheBag {
  try {
    const file = cachePath();
    if (!fs.existsSync(file)) return {};
    const raw = fs.readFileSync(file);
    const json = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8');
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? (parsed as CacheBag) : {};
  } catch {
    return {};
  }
}

function writeBag(bag: CacheBag): void {
  try {
    const text = JSON.stringify(bag);
    const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : Buffer.from(text, 'utf8');
    fs.writeFileSync(cachePath(), data);
  } catch {
    // best-effort offline cache
  }
}

export function saveOfflineSnapshot(userId: string, companyId: string, bucket: 'recent' | 'reports' | 'agents', payload: unknown): void {
  if (!userId || !companyId) return;
  const bag = readBag();
  bag[`${userId}:${companyId}:${bucket}`] = { savedAt: new Date().toISOString(), payload };
  writeBag(bag);
}

export function loadOfflineSnapshot<T>(userId: string, companyId: string, bucket: 'recent' | 'reports' | 'agents'): T | null {
  if (!userId || !companyId) return null;
  const entry = readBag()[`${userId}:${companyId}:${bucket}`];
  return entry ? (entry.payload as T) : null;
}

export function clearOfflineCache(): void {
  try {
    const file = cachePath();
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {
    // ignore
  }
}
