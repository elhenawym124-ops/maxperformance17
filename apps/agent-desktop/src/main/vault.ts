/**
 * Local OS-keychain (DPAPI / safeStorage) Encrypted Login Vault for MaxP Agent Studio.
 *
 * Security invariants:
 * 1. Passwords and TOTP secrets NEVER leave the main process (never sent to React UI or LLM).
 * 2. When OS encryption is unavailable, secrets stay in memory for this run only — never written in cleartext.
 * 3. Every item is strictly scoped per user+company (`scopeOf(companyId)`).
 * 4. Autofill verifies that the active browser tab's hostname matches the item's saved origin before injecting.
 */
import { app, safeStorage } from 'electron';
import { createHmac, randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import type { VaultItemInput, VaultItemSummary } from '../shared/contract';

interface StoredVaultEntry {
  id: string;
  scope: string;
  label: string;
  origin: string;
  identifier: string;
  password: string;
  totpSecret: string;
  updatedAt: string;
}

const VAULT_FILE = 'agent-studio-vault.json';
let memoryFallback: StoredVaultEntry[] = [];

function vaultPath(): string {
  return path.join(app.getPath('userData'), VAULT_FILE);
}

function canEncrypt(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

export function normalizeVaultOrigin(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) throw new Error('عنوان الموقع مطلوب');
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('عنوان الموقع غير صالح');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('يُسمح بروابط https أو http فقط');
  }
  if (!parsed.hostname) throw new Error('اسم النطاق غير صالح');
  return parsed.origin.toLowerCase();
}

export function originMatchesUrl(savedOrigin: string, currentUrl: string): boolean {
  try {
    const saved = new URL(savedOrigin);
    const current = new URL(currentUrl);
    if (current.protocol !== 'https:' && current.protocol !== 'http:') return false;
    const savedHost = saved.hostname.toLowerCase().replace(/^www\./, '');
    const curHost = current.hostname.toLowerCase().replace(/^www\./, '');
    return curHost === savedHost || curHost.endsWith(`.${savedHost}`) || savedHost.endsWith(`.${curHost}`);
  } catch {
    return false;
  }
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Pure RFC-6238 6-digit TOTP generator (HMAC-SHA1, 30s period) — zero external dependencies. */
export function generateTotpCode(secretBase32: string, nowMs: number = Date.now()): string {
  const key = decodeBase32(secretBase32);
  if (key.length === 0) throw new Error('مفتاح التحقق الثنائي (TOTP) غير صالح');
  const counter = Math.floor(nowMs / 1000 / 30);
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  msg.writeUInt32BE(counter >>> 0, 4);
  const hmac = createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1_000_000;
  return String(code).padStart(6, '0');
}

function readAllEntries(): StoredVaultEntry[] {
  if (!canEncrypt()) return memoryFallback;
  try {
    const file = vaultPath();
    if (!fs.existsSync(file)) return [];
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { sealed?: string };
    if (!raw?.sealed) return [];
    const decrypted = safeStorage.decryptString(Buffer.from(raw.sealed, 'base64'));
    const parsed = JSON.parse(decrypted);
    return Array.isArray(parsed) ? (parsed as StoredVaultEntry[]) : [];
  } catch {
    return [];
  }
}

function writeAllEntries(entries: StoredVaultEntry[]): void {
  if (!canEncrypt()) {
    memoryFallback = entries;
    return;
  }
  const text = JSON.stringify(entries);
  const sealed = safeStorage.encryptString(text);
  // Verify round-trip before overwriting on disk.
  if (safeStorage.decryptString(sealed) !== text) {
    throw new Error('تعذر التحقق من تشفير الخزنة المحلية');
  }
  fs.writeFileSync(vaultPath(), JSON.stringify({ version: 1, sealed: sealed.toString('base64') }, null, 2), 'utf8');
}

function toSummary(entry: StoredVaultEntry): VaultItemSummary {
  return {
    id: entry.id,
    label: entry.label,
    origin: entry.origin,
    identifier: entry.identifier,
    hasPassword: Boolean(entry.password),
    hasTotp: Boolean(entry.totpSecret),
    updatedAt: entry.updatedAt,
  };
}

export function listVaultItems(scope: string): VaultItemSummary[] {
  if (!scope) return [];
  return readAllEntries()
    .filter((entry) => entry.scope === scope)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map(toSummary);
}

export function saveVaultItem(scope: string, input: VaultItemInput): VaultItemSummary {
  if (!scope) throw new Error('سجّل الدخول أولًا لحفظ بيانات في الخزنة');
  const label = String(input.label || '').trim().slice(0, 80);
  const identifier = String(input.identifier || '').trim().slice(0, 160);
  if (!label) throw new Error('اسم الحساب مطلوب');
  if (!identifier) throw new Error('البريد الإلكتروني أو اسم المستخدم مطلوب');
  const origin = normalizeVaultOrigin(input.origin);

  const all = readAllEntries();
  const existingIdx = input.id ? all.findIndex((e) => e.id === input.id && e.scope === scope) : -1;
  const existing = existingIdx >= 0 ? all[existingIdx] : null;

  const nextPassword =
    typeof input.password === 'string' && input.password.length > 0 ? input.password : (existing?.password ?? '');
  const nextTotp =
    typeof input.totpSecret === 'string'
      ? input.totpSecret.trim().replace(/\s+/g, '')
      : (existing?.totpSecret ?? '');

  if (nextTotp) {
    // Validate base32 TOTP secret early before saving.
    generateTotpCode(nextTotp);
  }

  const entry: StoredVaultEntry = {
    id: existing?.id ?? randomUUID(),
    scope,
    label,
    origin,
    identifier,
    password: nextPassword,
    totpSecret: nextTotp,
    updatedAt: new Date().toISOString(),
  };

  if (existingIdx >= 0) all[existingIdx] = entry;
  else all.push(entry);

  writeAllEntries(all);
  return toSummary(entry);
}

export function deleteVaultItem(scope: string, id: string): boolean {
  if (!scope || !id) return false;
  const all = readAllEntries();
  const next = all.filter((entry) => !(entry.scope === scope && entry.id === id));
  if (next.length === all.length) return false;
  writeAllEntries(next);
  return true;
}

export function resolveVaultSecretForUrl(
  scope: string,
  itemId: string,
  currentUrl: string,
): { label: string; identifier: string; password: string; totpCode: string | null } {
  if (!scope) throw new Error('سجّل الدخول أولًا');
  const entry = readAllEntries().find((e) => e.scope === scope && e.id === itemId);
  if (!entry) throw new Error('هذا الحساب غير موجود في الخزنة');
  if (!originMatchesUrl(entry.origin, currentUrl)) {
    throw new Error(`الموقع المفتوح حاليًا لا يطابق نطاق الحساب المحفوظ (${entry.origin})`);
  }
  const totpCode = entry.totpSecret ? generateTotpCode(entry.totpSecret) : null;
  return {
    label: entry.label,
    identifier: entry.identifier,
    password: entry.password,
    totpCode,
  };
}
