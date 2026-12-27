/** A recording from a phone is webm: it has to reach Messenger as m4a, and a failed conversion must not lose it. */
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn(), executeWithRetry: jest.fn((operation) => operation()) }));
jest.mock('../../services/socketService', () => ({ getIO: jest.fn(() => null) }));
jest.mock('../../utils/production-facebook-fix', () => ({ sendProductionFacebookMessage: jest.fn().mockResolvedValue({ success: true, messageId: 'mid.1' }) }));
jest.mock('../../utils/deliveryFailureMonitor', () => ({ deliveryFailureMonitor: { recordDeliveryAttempt: jest.fn() } }));
jest.mock('../../controller/conversation/conversationShared', () => ({
  getPageToken: jest.fn().mockResolvedValue({ pageAccessToken: 'token', pageName: 'Page', companyId: 'c1' }),
  getLastWebhookPageId: jest.fn(),
  isValidMessageContent: jest.fn(() => true),
  processedMessages: new Set(),
}));
const mockRun = jest.fn();
jest.mock('child_process', () => ({ ...jest.requireActual('child_process'), execFile: (...args) => mockRun(...args) }));

const fs = require('fs');
const os = require('os');
const path = require('path');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { sendProductionFacebookMessage } = require('../../utils/production-facebook-fix');
const { uploadFile } = require('../../controller/conversation/messagingController');

const send = async (name, mimetype) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-'));
  const file = { path: path.join(folder, name), filename: name, originalname: name, size: 4, mimetype };
  fs.writeFileSync(file.path, 'data');
  const prisma = {
    conversation: {
      findUnique: jest.fn().mockResolvedValue({ id: 'v1', companyId: 'c1', channel: 'FACEBOOK', customerId: 'u1', customer: { facebookId: 'fb1' }, metadata: '{"pageId":"p1"}', createdAt: new Date() }),
      update: jest.fn().mockResolvedValue({}),
    },
    message: {
      findFirst: jest.fn().mockResolvedValue({ createdAt: new Date() }),
      create: jest.fn(({ data }) => Promise.resolve(data)),
      update: jest.fn().mockResolvedValue({}),
    },
    user: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  getSharedPrismaClient.mockReturnValue(prisma);
  const res = { status: jest.fn(() => res), json: jest.fn(() => res) };
  await uploadFile({ params: { id: 'v1' }, files: [file], user: { id: 'e1' } }, res);
  const [, url, type] = sendProductionFacebookMessage.mock.calls.at(-1);
  return { url, type, prisma };
};

beforeEach(() => jest.clearAllMocks());

test('a webm recording goes to Facebook as m4a audio', async () => {
  mockRun.mockImplementation((_program, args, _options, done) => {
    fs.writeFileSync(args.at(-1), 'converted');
    done(null, '', '');
  });
  const { url, type, prisma } = await send('voice-1.webm', 'audio/webm');
  expect(type).toBe('AUDIO');
  expect(url).toMatch(/\/uploads\/conversations\/voice-1\.m4a$/);
  expect(prisma.conversation.update.mock.calls[0][0].data.lastMessagePreview).toBe('🎤 رسالة صوتية');
});

test('a recording that cannot be converted is still sent', async () => {
  mockRun.mockImplementation((_program, _args, _options, done) => done(new Error('no ffmpeg')));
  const { url } = await send('voice-2.webm', 'audio/webm');
  expect(url).toMatch(/voice-2\.webm$/);
});

test('files Messenger already plays, and documents, are left alone', async () => {
  expect((await send('song.mp3', 'audio/mpeg')).url).toMatch(/song\.mp3$/);
  expect((await send('offer.pdf', 'application/pdf')).type).toBe('FILE');
  expect(mockRun).not.toHaveBeenCalled();
});
