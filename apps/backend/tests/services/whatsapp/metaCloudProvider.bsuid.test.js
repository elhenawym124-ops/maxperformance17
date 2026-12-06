/**
 * 🆕 BSUID send path: Meta بترفض to مع BSUID — لازم recipient.
 */

jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));

jest.mock('../../../utils/fieldEncryption', () => ({
  decryptField: jest.fn((v) => v),
}));

const axios = require('axios');
const { getSharedPrismaClient } = require('../../../services/sharedDatabase');
const MetaCloudProvider = require('../../../services/whatsapp/providers/MetaCloudProvider');

describe('MetaCloudProvider — BSUID recipient', () => {
  let axiosPostSpy;

  beforeEach(() => {
    getSharedPrismaClient.mockReturnValue({
      whatsAppSession: {
        findUnique: jest.fn(async () => ({
          id: 'session-meta-1',
          provider: 'META_CLOUD',
          metaAccessToken: 'token',
          metaPhoneNumberId: 'phone-num-id-99',
          metaApiVersion: 'v27.0',
        })),
      },
    });
    axiosPostSpy = jest.spyOn(axios, 'post').mockResolvedValue({
      data: { messages: [{ id: 'wamid.bsuid' }] },
    });
  });

  afterEach(() => axiosPostSpy.mockRestore());

  test('sends to recipient (not to) when the target is a BSUID', async () => {
    await MetaCloudProvider.sendText('session-meta-1', 'bsuid:US.13491208655302741918', 'مرحبا');

    const payload = axiosPostSpy.mock.calls[0][1];
    expect(payload.recipient).toBe('US.13491208655302741918');
    expect(payload).not.toHaveProperty('to');
    expect(payload.type).toBe('text');
  });

  test('keeps to= for normal phone numbers', async () => {
    await MetaCloudProvider.sendText('session-meta-1', '01000000099', 'مرحبا');

    const payload = axiosPostSpy.mock.calls[0][1];
    expect(payload.to).toBe('201000000099');
    expect(payload).not.toHaveProperty('recipient');
  });

  test('extractBsuid parses both jid and bare identity forms', () => {
    expect(MetaCloudProvider.extractBsuid('bsuid:US.123456789@s.whatsapp.net')).toBe('US.123456789');
    expect(MetaCloudProvider.extractBsuid('bsuid:US.123456789')).toBe('US.123456789');
    expect(MetaCloudProvider.extractBsuid('201000000000')).toBeNull();
  });
});
