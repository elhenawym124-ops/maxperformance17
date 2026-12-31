import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockFiles = new Map<string, string>();

vi.mock('electron', () => ({
  app: { getPath: () => 'C:/mock-user-data' },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plain: string) => Buffer.from(`enc:${plain}`, 'utf8'),
    decryptString: (buf: Buffer) => {
      const text = buf.toString('utf8');
      if (!text.startsWith('enc:')) throw new Error('corrupt');
      return text.slice(4);
    },
  },
}));

vi.mock('fs', () => ({
  default: {
    existsSync: (p: string) => mockFiles.has(p),
    readFileSync: (p: string) => mockFiles.get(p) ?? '',
    writeFileSync: (p: string, data: string) => void mockFiles.set(p, data),
  },
  existsSync: (p: string) => mockFiles.has(p),
  readFileSync: (p: string) => mockFiles.get(p) ?? '',
  writeFileSync: (p: string, data: string) => void mockFiles.set(p, data),
}));

import {
  deleteVaultItem,
  generateTotpCode,
  listVaultItems,
  originMatchesUrl,
  resolveVaultSecretForUrl,
  saveVaultItem,
} from './vault';

describe('Encrypted Local Vault & RFC-6238 TOTP (v4.7.0)', () => {
  beforeEach(() => {
    mockFiles.clear();
  });

  it('generates RFC-6238 standard 6-digit TOTP codes deterministically', () => {
    // RFC 6238 / RFC 4226 test secret "12345678901234567890" -> Base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
    const code = generateTotpCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000);
    expect(code).toBe('287082');
    expect(code).toHaveLength(6);
  });

  it('encrypts secrets on disk, strips passwords from summaries, and rejects cross-origin autofill', () => {
    const saved = saveVaultItem('scope-1', {
      label: 'Meta Ads',
      origin: 'adsmanager.facebook.com',
      identifier: 'owner@swan.eg',
      password: 'TopSecretPassword123!',
      totpSecret: 'JBSWY3DPEHPK3PXP',
    });

    expect(saved.origin).toBe('https://adsmanager.facebook.com');
    expect(saved.hasPassword).toBe(true);
    expect(saved.hasTotp).toBe(true);
    expect((saved as unknown as Record<string, unknown>).password).toBeUndefined();

    // Isolated per scope
    expect(listVaultItems('scope-2')).toHaveLength(0);
    expect(listVaultItems('scope-1')).toHaveLength(1);

    // Matching origin resolves decrypted password + live 6-digit TOTP
    const secret = resolveVaultSecretForUrl('scope-1', saved.id, 'https://adsmanager.facebook.com/adsmanager/manage');
    expect(secret.password).toBe('TopSecretPassword123!');
    expect(secret.totpCode).toMatch(/^\d{6}$/);

    // Phishing / cross-origin URL is refused
    expect(originMatchesUrl('https://adsmanager.facebook.com', 'https://evil-facebook.com/login')).toBe(false);
    expect(() => resolveVaultSecretForUrl('scope-1', saved.id, 'https://evil-facebook.com/login')).toThrow();

    // Delete removes item cleanly
    expect(deleteVaultItem('scope-1', saved.id)).toBe(true);
    expect(listVaultItems('scope-1')).toHaveLength(0);
  });
});
