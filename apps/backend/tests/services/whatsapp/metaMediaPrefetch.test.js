/**
 * 🆕 تنزيل وسائط ميتا فور الوصول (media id صالح 7 أيام بس).
 */

jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
}));
jest.mock('../../../utils/fieldEncryption', () => ({
  decryptField: jest.fn((v) => v),
}));
jest.mock('fs/promises', () => ({
  mkdir: jest.fn(async () => {}),
  writeFile: jest.fn(async () => {}),
}));

const axios = require('axios');
const fs = require('fs/promises');
const { getSharedPrismaClient } = require('../../../services/sharedDatabase');
const {
  prefetchInboundMedia,
  resolveExtension
} = require('../../../services/whatsapp/metaMediaPrefetch');

describe('metaMediaPrefetch', () => {
  let prisma;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = { whatsAppMessage: { update: jest.fn(async () => ({})) } };
    getSharedPrismaClient.mockReturnValue(prisma);

    axios.get = jest.fn()
      // 1) Graph media info
      .mockResolvedValueOnce({
        data: { url: 'https://lookaside.fbsbx.com/whatsapp/test', mime_type: 'image/jpeg', file_size: 1024 }
      })
      // 2) media bytes
      .mockResolvedValueOnce({ data: Buffer.from('fake-image-bytes') });
  });

  test('downloads the media, stores it locally and swaps mediaUrl', async () => {
    const result = await prefetchInboundMedia({
      session: { id: 'sess-1', metaAccessToken: 'token', metaApiVersion: 'v27.0' },
      messageId: 'wamid.1',
      mediaId: '123456789'
    });

    expect(result.success).toBe(true);
    expect(result.publicPath).toBe('/uploads/whatsapp-media/sess-1/123456789.jpg');
    expect(fs.writeFile).toHaveBeenCalledTimes(1);
    expect(prisma.whatsAppMessage.update).toHaveBeenCalledWith({
      where: { messageId: 'wamid.1' },
      data: { mediaUrl: '/uploads/whatsapp-media/sess-1/123456789.jpg' }
    });
  });

  test('never throws when Meta rejects the download (keeps the lazy reference)', async () => {
    axios.get = jest.fn().mockRejectedValueOnce(new Error('media expired'));

    const result = await prefetchInboundMedia({
      session: { id: 'sess-1', metaAccessToken: 'token' },
      messageId: 'wamid.2',
      mediaId: '987654321'
    });

    expect(result.success).toBe(false);
    expect(prisma.whatsAppMessage.update).not.toHaveBeenCalled();
  });

  test('maps mime types to extensions', () => {
    expect(resolveExtension('image/jpeg')).toBe('.jpg');
    expect(resolveExtension('image/webp; charset=binary')).toBe('.webp');
    expect(resolveExtension('video/mp4')).toBe('.mp4');
    expect(resolveExtension('audio/ogg')).toBe('.ogg');
    expect(resolveExtension('application/pdf')).toBe('.pdf');
    expect(resolveExtension('application/octet-stream', 'file.bin')).toBe('.bin');
  });
});
