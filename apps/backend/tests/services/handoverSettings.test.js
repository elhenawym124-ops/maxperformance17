const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEFAULT_HANDOVER_SETTINGS,
  normalizePhone,
  normalizeRecipients,
  normalizeHandoverSettings,
  validateHandoverSettings,
  buildQuestionCode,
} = require('../../services/handoverSettingsService');

test('defaults keep owner/admin/manager and in-app + whatsapp channels', () => {
  const settings = normalizeHandoverSettings(null);
  assert.deepEqual(settings.knowledge.recipients.roles, ['OWNER', 'COMPANY_ADMIN', 'MANAGER']);
  assert.deepEqual(settings.escalation.recipients, DEFAULT_HANDOVER_SETTINGS.escalation.recipients);
  assert.equal(settings.channels.inApp, true);
  assert.equal(settings.channels.whatsapp, true);
  assert.equal(settings.channels.telegram, false);
  assert.equal(settings.slaMinutes, 30);
});

test('normalizePhone keeps digits only and rejects junk', () => {
  assert.equal(normalizePhone('+20 101 234 5678'), '201012345678');
  assert.equal(normalizePhone('201012345678'), '201012345678');
  assert.equal(normalizePhone('123'), '');
  assert.equal(normalizePhone(''), '');
});

test('normalizeRecipients de-duplicates phones and chat ids', () => {
  const recipients = normalizeRecipients({
    roles: ['owner', 'owner', 'MANAGER', 'GHOST'],
    userIds: ['u1', 'u1', ''],
    phones: ['201012345678', '+201012345678'],
    telegramChatIds: ['123', '123'],
  });
  assert.deepEqual(recipients.roles, ['OWNER', 'MANAGER']);
  assert.deepEqual(recipients.userIds, ['u1']);
  assert.deepEqual(recipients.telegramChatIds, ['123']);
  assert.deepEqual(recipients.phones, ['201012345678']);
});

test('normalizeRecipients keeps an explicitly cleared roles list empty', () => {
  const recipients = normalizeRecipients({ roles: [] });
  assert.deepEqual(recipients.roles, []);
});

test('normalizeRecipients defaults roles only when the key is absent', () => {
  const recipients = normalizeRecipients({ userIds: ['u1'] });
  assert.deepEqual(recipients.roles, ['OWNER', 'COMPANY_ADMIN', 'MANAGER']);
  assert.deepEqual(recipients.userIds, ['u1']);
});

test('saved settings keep a cleared escalation section cleared', () => {
  const settings = normalizeHandoverSettings({ escalation: { recipients: { roles: [] } } });
  assert.deepEqual(settings.escalation.recipients.roles, []);
  // untouched section still gets first-run defaults
  assert.deepEqual(settings.knowledge.recipients.roles, ['OWNER', 'COMPANY_ADMIN', 'MANAGER']);
});

test('normalizeHandoverSettings clamps SLA into range', () => {
  assert.equal(normalizeHandoverSettings({ slaMinutes: 0 }).slaMinutes, 30);
  assert.equal(normalizeHandoverSettings({ slaMinutes: -5 }).slaMinutes, 30);
  assert.equal(normalizeHandoverSettings({ slaMinutes: 99999 }).slaMinutes, 1440);
  assert.equal(normalizeHandoverSettings({ slaMinutes: 45 }).slaMinutes, 45);
});

test('validateHandoverSettings rejects unknown recipient keys', () => {
  const result = validateHandoverSettings({ escalation: { recipients: { emails: ['x@y.com'] } } });
  assert.equal(result.isValid, false);
  assert.match(result.message, /emails/);
});

test('validateHandoverSettings rejects a bad phone number', () => {
  const result = validateHandoverSettings({ knowledge: { recipients: { phones: ['abc'] } } });
  assert.equal(result.isValid, false);
  assert.match(result.message, /رقم واتساب/);
});

test('validateHandoverSettings rejects unsupported roles and SLA bounds', () => {
  assert.equal(
    validateHandoverSettings({ knowledge: { recipients: { roles: ['SUPER_ADMIN'] } } }).isValid,
    false
  );
  assert.equal(validateHandoverSettings({ slaMinutes: 0 }).isValid, false);
  assert.equal(validateHandoverSettings({ slaMinutes: 1441 }).isValid, false);
});

test('validateHandoverSettings accepts a well formed payload', () => {
  const result = validateHandoverSettings({
    slaMinutes: 15,
    channels: { inApp: true, whatsapp: true, telegram: true },
    knowledge: { recipients: { roles: ['OWNER'], phones: ['201012345678'], telegramChatIds: ['555'] } },
    escalation: { recipients: { roles: ['MANAGER'], userIds: ['u1'] } },
  });
  assert.equal(result.isValid, true);
});

test('buildQuestionCode derives a stable KQ code from the question id', () => {
  assert.equal(buildQuestionCode('9f7c2b1e-aaaa-bbbb-cccc-1A2B3C4D'), 'KQ-3C4D');
  assert.equal(buildQuestionCode(''), '');
  assert.match(buildQuestionCode('abc-1234'), /^KQ-[A-Z0-9]{4}$/);
});
