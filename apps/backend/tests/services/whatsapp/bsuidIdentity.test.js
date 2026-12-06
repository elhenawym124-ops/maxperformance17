/**
 * 🆕 BSUID (Meta 2026-11-04): المستخدم اللي عنده username ورقمه غير متاح بيوصل
 * في الـ webhook بـ user_id/from_user_id بدون from. الهوية الداخلية "bsuid:<ID>".
 */

jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({})),
}));

const { normalizeWhatsAppContactIdentity } = require('../../../services/whatsapp/contactIdentity');
const { resolveInboundIdentity } = require('../../../controller/whatsappMetaWebhookController');

describe('normalizeWhatsAppContactIdentity — BSUID', () => {
  test('keeps a bsuid jid as bsuid identity (no phone mangling)', () => {
    const result = normalizeWhatsAppContactIdentity('bsuid:US.13491208655302741918@s.whatsapp.net');
    expect(result.phoneNumber).toBe('bsuid:US.13491208655302741918');
    expect(result.normalizedJid).toBe('bsuid:US.13491208655302741918@s.whatsapp.net');
  });

  test('recognises a bare BSUID jid', () => {
    const result = normalizeWhatsAppContactIdentity('US.13491208655302741918@s.whatsapp.net');
    expect(result.phoneNumber).toBe('bsuid:US.13491208655302741918');
  });

  test('normal phone numbers still normalise exactly as before', () => {
    expect(normalizeWhatsAppContactIdentity('201000000000@s.whatsapp.net').phoneNumber).toBe('201000000000');
    expect(normalizeWhatsAppContactIdentity('01000000000@s.whatsapp.net').phoneNumber).toBe('201000000000');
  });
});

describe('resolveInboundIdentity — webhook message identity', () => {
  test('uses phone number when from is present', () => {
    expect(resolveInboundIdentity({ from: '201000000000' })).toEqual({
      remoteJid: '201000000000@s.whatsapp.net',
      phone: '201000000000',
      bsuid: null,
    });
  });

  test('falls back to from_user_id when from is missing', () => {
    expect(resolveInboundIdentity({ from_user_id: 'US.13491208655302741918' })).toEqual({
      remoteJid: 'bsuid:US.13491208655302741918@s.whatsapp.net',
      phone: 'bsuid:US.13491208655302741918',
      bsuid: 'US.13491208655302741918',
    });
  });

  test('falls back to user_id when from_user_id is missing', () => {
    const identity = resolveInboundIdentity({ user_id: 'EG.201000000000123' });
    expect(identity.remoteJid).toBe('bsuid:EG.201000000000123@s.whatsapp.net');
    expect(identity.bsuid).toBe('EG.201000000000123');
  });

  test('returns null identity when neither is present', () => {
    expect(resolveInboundIdentity({ from: null })).toEqual({ remoteJid: null, phone: null, bsuid: null });
  });
});
