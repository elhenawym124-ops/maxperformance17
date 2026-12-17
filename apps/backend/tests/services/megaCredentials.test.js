process.env.DATA_ENCRYPTION_KEY = process.env.DATA_ENCRYPTION_KEY || 'mega-test-encryption-key';

const {
  encryptMegaSettings,
  decryptMegaSettings,
  redactMegaCompany,
  hasStoredCredentials,
  ENCRYPTED_PREFIX,
} = require('../../services/mega/megaCredentials');

describe('megaCredentials', () => {
  test('encrypts secrets at rest and decrypts them in memory', () => {
    const stored = encryptMegaSettings(
      {
        apiName: '145011480',
        apiPassword: 'HEIC@0818',
        webhookApiKeyName: 'X-Mega-Key',
        webhookApiKeyValue: 'webhook-secret',
        senderName: 'متجر سوان',
      },
      null,
    );
    const raw = JSON.parse(stored);

    expect(raw.apiName.startsWith(ENCRYPTED_PREFIX)).toBe(true);
    expect(raw.apiPassword.startsWith(ENCRYPTED_PREFIX)).toBe(true);
    expect(raw.webhookApiKeyValue.startsWith(ENCRYPTED_PREFIX)).toBe(true);
    expect(raw.senderName).toBe('متجر سوان');
    expect(stored).not.toContain('HEIC@0818');
    expect(stored).not.toContain('webhook-secret');

    const decrypted = decryptMegaSettings(stored);
    expect(decrypted.apiName).toBe('145011480');
    expect(decrypted.apiPassword).toBe('HEIC@0818');
    expect(decrypted.webhookApiKeyValue).toBe('webhook-secret');
    expect(decrypted.senderName).toBe('متجر سوان');
  });

  test('preserves previously stored secrets when incoming values are empty', () => {
    const existing = encryptMegaSettings(
      { apiName: 'old-user', apiPassword: 'old-pass', webhookApiKeyValue: 'old-hook' },
      null,
    );
    const updated = encryptMegaSettings(
      { apiName: '', apiPassword: '', webhookApiKeyValue: '', senderName: 'New Sender' },
      existing,
    );
    const decrypted = decryptMegaSettings(updated);

    expect(decrypted.apiName).toBe('old-user');
    expect(decrypted.apiPassword).toBe('old-pass');
    expect(decrypted.webhookApiKeyValue).toBe('old-hook');
    expect(decrypted.senderName).toBe('New Sender');
  });

  test('redacts secrets and reports credential/webhook flags for MEGA only', () => {
    const stored = encryptMegaSettings(
      {
        apiName: '145011480',
        apiPassword: 'HEIC@0818',
        webhookApiKeyName: 'X-Mega-Key',
        webhookApiKeyValue: 'webhook-secret',
        senderName: 'متجر سوان',
      },
      null,
    );
    const company = { providerKey: 'MEGA', apiKey: 'should-not-leak', settings: stored };
    expect(hasStoredCredentials(stored)).toBe(true);

    const redacted = redactMegaCompany(company);
    expect(redacted.apiKey).toBeNull();
    expect(redacted.hasApiCredentials).toBe(true);
    expect(redacted.hasWebhookKey).toBe(true);
    const settings = JSON.parse(redacted.settings);
    expect(settings.apiName).toBeUndefined();
    expect(settings.apiPassword).toBeUndefined();
    expect(settings.webhookApiKeyValue).toBeUndefined();
    expect(settings.webhookApiKeyName).toBe('X-Mega-Key');
    expect(settings.senderName).toBe('متجر سوان');
    expect(redacted.settings).not.toContain('HEIC@0818');

    const other = { providerKey: 'HASHTAG', apiKey: 'k', settings: '{}' };
    expect(redactMegaCompany(other)).toBe(other);
  });
});
