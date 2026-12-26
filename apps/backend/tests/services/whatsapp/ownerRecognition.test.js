jest.mock('../../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn(), executeWithRetry: (fn) => fn() }));
jest.mock('../../../services/socketService', () => ({ getIO: jest.fn(() => null) }));
jest.mock('../../../services/whatsappRealtimeAudienceService', () => ({ getConversationAudience: jest.fn(), emitToAudience: jest.fn() }));
jest.mock('../../../services/whatsapp/WhatsAppSyncService', () => ({}));
jest.mock('../../../services/whatsapp/WhatsAppMessageHandler', () => ({}));
jest.mock('../../../services/aiSdkClient', () => ({}));
jest.mock('../../../services/aiSettingsResolver', () => ({ getEffectiveAiAutoReplySetting: jest.fn() }));

const { resolveWhatsAppAdminChannel } = require('../../../services/whatsapp/WhatsAppInboundService');

const OWNER_JID = '201000000001@s.whatsapp.net';
const db = ({ users = [], members = [], lid = null } = {}) => ({
  user: { findMany: jest.fn(async () => users.map((phone) => ({ phone }))) },
  userCompany: { findMany: jest.fn(async () => members.map((phone) => ({ user: { phone } }))) },
  whatsAppLidMapping: { findUnique: jest.fn(async () => lid) },
});
const resolve = (prisma, remoteJid) => resolveWhatsAppAdminChannel({ prisma, companyId: 'c1', sessionId: 's1', remoteJid });

describe('recognising the owner on WhatsApp', () => {
  test('an owner by company membership only is the owner', async () => {
    const prisma = db({ members: ['01000000001'] });
    expect(await resolve(prisma, OWNER_JID)).toBe('WHATSAPP_ADMIN');
    expect(prisma.userCompany.findMany.mock.calls[0][0].where).toMatchObject({
      companyId: 'c1', isActive: true, user: { isActive: true },
    });
  });

  test('an owner by account role is still the owner', async () => {
    expect(await resolve(db({ users: ['+201000000001'] }), OWNER_JID)).toBe('WHATSAPP_ADMIN');
  });

  test('a customer stays a customer', async () => {
    expect(await resolve(db({ members: ['01000000001'] }), '201222222222@s.whatsapp.net')).toBe('WHATSAPP');
  });

  test('a hidden number counts only when WhatsApp itself mapped it', async () => {
    const mapped = (source) => db({ members: ['01000000001'], lid: { phoneJid: OWNER_JID, source } });
    expect(await resolve(mapped('HISTORY_SYNC'), '99887766@lid')).toBe('WHATSAPP_ADMIN');
    expect(await resolve(mapped('CRM_CUSTOMER_MATCH'), '99887766@lid')).toBe('WHATSAPP');
    expect(await resolve(mapped('HISTORY_SYNC'), 'bsuid:EG.123456789@s.whatsapp.net')).toBe('WHATSAPP');
  });
});
