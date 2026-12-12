const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const LEGACY_DEFAULT_KEY = 'dev-default-key-change-in-production-32';

const deriveKey = (secret) => crypto.scryptSync(String(secret), 'salt', 32);

function getKey() {
  const secret = process.env.COMPETITOR_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret) {
    // الإنتاج: ممنوع fallback معروف (CWE-798). الاختبار/التطوير فقط للتوافق مع بيانات قديمة.
    if (String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production') {
      throw new Error('COMPETITOR_ENCRYPTION_KEY is not configured');
    }
    return getLegacyKey();
  }
  return deriveKey(secret);
}

function getLegacyKey() {
  return deriveKey(LEGACY_DEFAULT_KEY);
}

class CompetitorEncryptionService {
  static encrypt(text) {
    if (!text) return null;
    const key = getKey();
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const tag = cipher.getAuthTag().toString('hex');
    return { encrypted, iv: iv.toString('hex'), tag };
  }

  static decrypt(encrypted, iv, tag) {
    if (!encrypted || !iv || !tag) return null;

    const tryDecrypt = (key) => {
      const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'hex'));
      decipher.setAuthTag(Buffer.from(tag, 'hex'));
      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    };

    try {
      return tryDecrypt(getKey());
    } catch {
      try {
        return tryDecrypt(getLegacyKey());
      } catch {
        return null;
      }
    }
  }

  static encryptField(text) {
    const result = this.encrypt(text);
    if (!result) return null;
    return JSON.stringify(result);
  }

  static decryptField(stored) {
    if (!stored) return null;
    try {
      const { encrypted, iv, tag } = JSON.parse(stored);
      return this.decrypt(encrypted, iv, tag);
    } catch {
      return null;
    }
  }
}

module.exports = CompetitorEncryptionService;
