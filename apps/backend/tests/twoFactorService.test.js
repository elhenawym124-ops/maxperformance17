const crypto = require('crypto');

process.env.JWT_SECRET = 'two-factor-test-jwt-secret-0123456789';

const mockPrisma = {
  userTwoFactor: {
    findUnique: jest.fn(),
    upsert: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(),
  },
};

jest.mock('../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
}));

jest.mock('qrcode', () => ({
  toDataURL: jest.fn(async () => 'data:image/png;base64,QR'),
}));

const qrcode = require('qrcode');
const twoFactorService = require('../services/twoFactorService');

const sha256 = (value) => crypto.createHash('sha256').update(String(value).trim().toLowerCase()).digest('hex');

const enabledRowWithSecret = (secret) => ({
  userId: 'user-1',
  secretEnc: twoFactorService.encryptSecret(secret),
  enabledAt: new Date(),
  lastUsedStep: null,
  failedAttempts: 0,
  lockedUntil: null,
  recoveryHashes: [],
});

describe('twoFactorService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('TOTP RFC 6238 vectors', () => {
    const secretBase32 = twoFactorService.base32Encode(Buffer.from('12345678901234567890', 'ascii'));

    it('encodes and decodes the 20-byte base32 secret', () => {
      expect(secretBase32).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
      expect(twoFactorService.base32Decode(secretBase32).toString('ascii')).toBe('12345678901234567890');
    });

    it.each([
      [59, '287082'],
      [1111111109, '081804'],
      [1111111111, '050471'],
      [1234567890, '005924'],
      [2000000000, '279037'],
      [20000000000, '353130'],
    ])('matches the SHA1 vector at T=%i', (timeSeconds, expectedSixDigits) => {
      expect(twoFactorService.generateTotp(secretBase32, timeSeconds)).toBe(expectedSixDigits);
    });
  });

  it('encrypts secrets with AES-256-GCM and decrypts them back', () => {
    const encrypted = twoFactorService.encryptSecret('JBSWY3DPEHPK3PXP');
    expect(encrypted).not.toContain('JBSWY3DPEHPK3PXP');
    expect(twoFactorService.decryptSecret(encrypted)).toBe('JBSWY3DPEHPK3PXP');
  });

  describe('isEnabled', () => {
    it('returns false when the table does not exist (P2021)', async () => {
      mockPrisma.userTwoFactor.findUnique.mockRejectedValueOnce({ code: 'P2021' });
      await expect(twoFactorService.isEnabled('user-1')).resolves.toBe(false);
    });

    it('throws on any other database error', async () => {
      mockPrisma.userTwoFactor.findUnique.mockRejectedValueOnce(new Error('connection lost'));
      await expect(twoFactorService.isEnabled('user-1')).rejects.toThrow('connection lost');
    });

    it('returns true only when enabledAt is set', async () => {
      mockPrisma.userTwoFactor.findUnique.mockResolvedValueOnce({ userId: 'user-1', enabledAt: new Date() });
      await expect(twoFactorService.isEnabled('user-1')).resolves.toBe(true);
      mockPrisma.userTwoFactor.findUnique.mockResolvedValueOnce({ userId: 'user-1', enabledAt: null });
      await expect(twoFactorService.isEnabled('user-1')).resolves.toBe(false);
    });
  });

  describe('startSetup', () => {
    it('refuses when two-factor is already enabled', async () => {
      mockPrisma.userTwoFactor.findUnique.mockResolvedValueOnce({ userId: 'user-1', enabledAt: new Date() });
      await expect(
        twoFactorService.startSetup({ id: 'user-1', email: 'owner@example.com' }),
      ).rejects.toMatchObject({ code: 'TWO_FACTOR_ALREADY_ENABLED' });
      expect(mockPrisma.userTwoFactor.upsert).not.toHaveBeenCalled();
    });

    it('upserts a pending row and returns the secret plus QR code', async () => {
      mockPrisma.userTwoFactor.findUnique.mockResolvedValueOnce(null);
      mockPrisma.userTwoFactor.upsert.mockResolvedValueOnce({});
      const result = await twoFactorService.startSetup({ id: 'user-1', email: 'owner@example.com' });
      expect(result.secret).toHaveLength(32);
      expect(result.qrDataUrl).toContain('data:image/png');
      expect(qrcode.toDataURL).toHaveBeenCalledWith(
        `otpauth://totp/MaxP:owner@example.com?secret=${result.secret}&issuer=MaxP`,
        expect.any(Object),
      );
      const upsertArgs = mockPrisma.userTwoFactor.upsert.mock.calls[0][0];
      expect(upsertArgs.update.enabledAt).toBeNull();
      expect(upsertArgs.update.secretEnc).not.toContain(result.secret);
    });
  });

  describe('confirmSetup', () => {
    it('enables the row and returns 8 recovery codes stored only as sha256 hashes', async () => {
      const secret = twoFactorService.base32Encode(Buffer.from('12345678901234567890', 'ascii'));
      mockPrisma.userTwoFactor.findUnique.mockResolvedValueOnce({
        userId: 'user-1',
        secretEnc: twoFactorService.encryptSecret(secret),
        enabledAt: null,
      });
      mockPrisma.userTwoFactor.updateMany.mockResolvedValueOnce({ count: 1 });

      const now = Math.floor(Date.now() / 1000);
      const code = twoFactorService.generateTotp(secret, now);
      const codes = await twoFactorService.confirmSetup('user-1', code);

      expect(codes).toHaveLength(8);
      for (const recoveryCode of codes) {
        expect(recoveryCode).toMatch(/^[a-f0-9]{20}$/);
      }
      const updateArgs = mockPrisma.userTwoFactor.updateMany.mock.calls[0][0];
      expect(updateArgs.where).toEqual({ userId: 'user-1', enabledAt: null });
      expect(updateArgs.data.enabledAt).toBeInstanceOf(Date);
      expect(updateArgs.data.recoveryHashes).toHaveLength(8);
      for (const hash of updateArgs.data.recoveryHashes) {
        expect(hash).toMatch(/^[a-f0-9]{64}$/);
      }
      for (const recoveryCode of codes) {
        expect(updateArgs.data.recoveryHashes).not.toContain(recoveryCode);
        expect(updateArgs.data.recoveryHashes).toContain(sha256(recoveryCode));
      }
    });

    it('rejects an invalid confirmation code', async () => {
      const secret = twoFactorService.base32Encode(Buffer.from('12345678901234567890', 'ascii'));
      mockPrisma.userTwoFactor.findUnique.mockResolvedValueOnce({
        userId: 'user-1',
        secretEnc: twoFactorService.encryptSecret(secret),
        enabledAt: null,
      });
      await expect(twoFactorService.confirmSetup('user-1', '000000')).rejects.toMatchObject({
        code: 'TWO_FACTOR_INVALID',
      });
      expect(mockPrisma.userTwoFactor.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('verify', () => {
    it('rejects a replayed TOTP step atomically', async () => {
      const secret = twoFactorService.base32Encode(Buffer.from('12345678901234567890', 'ascii'));
      const nowSeconds = Math.floor(Date.now() / 1000);
      const step = Math.floor(nowSeconds / 30);
      const code = twoFactorService.generateTotp(secret, nowSeconds);
      mockPrisma.userTwoFactor.findUnique.mockResolvedValueOnce({
        ...enabledRowWithSecret(secret),
        lastUsedStep: step,
      });
      // replay conditional update fails, failure increment succeeds, lock check does not lock
      mockPrisma.userTwoFactor.updateMany
        .mockResolvedValueOnce({ count: 0 })
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });

      const result = await twoFactorService.verify('user-1', code);
      expect(result).toEqual({ ok: false, locked: false });
      const replayCall = mockPrisma.userTwoFactor.updateMany.mock.calls[0][0];
      expect(replayCall.where).toEqual(
        expect.objectContaining({
          userId: 'user-1',
          OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }],
        }),
      );
    });

    it('accepts a fresh TOTP step and resets failures', async () => {
      const secret = twoFactorService.base32Encode(Buffer.from('12345678901234567890', 'ascii'));
      const code = twoFactorService.generateTotp(secret, Math.floor(Date.now() / 1000));
      mockPrisma.userTwoFactor.findUnique.mockResolvedValueOnce(enabledRowWithSecret(secret));
      mockPrisma.userTwoFactor.updateMany.mockResolvedValueOnce({ count: 1 });

      await expect(twoFactorService.verify('user-1', code)).resolves.toEqual({ ok: true, locked: false });
      const call = mockPrisma.userTwoFactor.updateMany.mock.calls[0][0];
      expect(call.data).toEqual(
        expect.objectContaining({ failedAttempts: 0, lockedUntil: null }),
      );
    });

    it('accepts a recovery code once and then rejects the same code', async () => {
      const secret = twoFactorService.base32Encode(Buffer.from('12345678901234567890', 'ascii'));
      const recoveryCode = 'a1b2c3d4e5f60718293a';
      const recoveryHash = sha256(recoveryCode);
      const row = {
        ...enabledRowWithSecret(secret),
        recoveryHashes: [recoveryHash, sha256('other-code')],
      };
      mockPrisma.userTwoFactor.findUnique.mockImplementation(async () => ({
        ...row,
        recoveryHashes: [...row.recoveryHashes],
      }));
      mockPrisma.userTwoFactor.updateMany.mockImplementation(async ({ where, data }) => {
        if (where.recoveryHashes && where.recoveryHashes.equals) {
          if (String(row.recoveryHashes) !== String(where.recoveryHashes.equals)) return { count: 0 };
          if (data.recoveryHashes && data.recoveryHashes.set) {
            row.recoveryHashes = data.recoveryHashes.set;
          }
          return { count: 1 };
        }
        return { count: 0 };
      });

      await expect(twoFactorService.verify('user-1', recoveryCode)).resolves.toEqual({ ok: true, locked: false });
      expect(row.recoveryHashes).not.toContain(recoveryHash);

      await expect(twoFactorService.verify('user-1', recoveryCode)).resolves.toEqual({ ok: false, locked: false });
    });

    it('never brings back a recovery code when two are used at the same moment', async () => {
      const secret = twoFactorService.base32Encode(Buffer.from('12345678901234567890', 'ascii'));
      const row = { ...enabledRowWithSecret(secret), recoveryHashes: [sha256('code-a'), sha256('code-b')] };
      mockPrisma.userTwoFactor.findUnique.mockImplementation(async () => ({ ...row }));
      mockPrisma.userTwoFactor.updateMany.mockImplementation(async ({ where, data }) => {
        if (!where.recoveryHashes) return { count: 0 };
        if (String(row.recoveryHashes) !== String(where.recoveryHashes.equals)) return { count: 0 };
        row.recoveryHashes = data.recoveryHashes.set;
        return { count: 1 };
      });
      const results = await Promise.all([
        twoFactorService.verify('user-1', 'code-a'),
        twoFactorService.verify('user-1', 'code-b'),
      ]);
      expect(results.filter((item) => item.ok)).toHaveLength(1);
      expect(row.recoveryHashes).toHaveLength(1);
    });

    it('locks for 15 minutes after the 5th failure', async () => {
      const secret = twoFactorService.base32Encode(Buffer.from('12345678901234567890', 'ascii'));
      const row = {
        ...enabledRowWithSecret(secret),
        failedAttempts: 4,
      };
      let failedAttempts = row.failedAttempts;
      let lockedUntil = null;
      mockPrisma.userTwoFactor.findUnique.mockImplementation(async () => ({
        ...row,
        failedAttempts,
        lockedUntil,
      }));
      mockPrisma.userTwoFactor.updateMany.mockImplementation(async ({ where, data }) => {
        if (where.failedAttempts && where.failedAttempts.gte) {
          if (failedAttempts >= where.failedAttempts.gte) {
            lockedUntil = data.lockedUntil;
            failedAttempts = data.failedAttempts;
            return { count: 1 };
          }
          return { count: 0 };
        }
        if (data.failedAttempts && data.failedAttempts.increment) {
          failedAttempts += data.failedAttempts.increment;
          return { count: 1 };
        }
        return { count: 0 };
      });

      const result = await twoFactorService.verify('user-1', 'not-a-real-code');
      expect(result).toEqual({ ok: false, locked: true });
      expect(failedAttempts).toBe(0);
      expect(lockedUntil).toBeInstanceOf(Date);
      expect(lockedUntil.getTime()).toBeGreaterThan(Date.now() + 14 * 60 * 1000);

      const lockedResult = await twoFactorService.verify('user-1', 'anything');
      expect(lockedResult).toEqual({ ok: false, locked: true });
    });
  });

  describe('disable', () => {
    it('requires a valid code before deleting the row', async () => {
      const secret = twoFactorService.base32Encode(Buffer.from('12345678901234567890', 'ascii'));
      mockPrisma.userTwoFactor.findUnique.mockResolvedValueOnce(enabledRowWithSecret(secret));
      mockPrisma.userTwoFactor.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });

      await expect(twoFactorService.disable('user-1', 'wrong-code')).rejects.toMatchObject({
        code: 'TWO_FACTOR_INVALID',
      });
      expect(mockPrisma.userTwoFactor.delete).not.toHaveBeenCalled();
    });
  });
});
