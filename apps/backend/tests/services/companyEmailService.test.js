const mockVerify = jest.fn();
const mockSendMail = jest.fn();
const mockCreateTransport = jest.fn();
jest.mock('nodemailer', () => {
  const real = jest.requireActual('nodemailer');
  return {
    createTransport: (options) =>
      options.streamTransport ? real.createTransport(options) : mockCreateTransport(options),
  };
});
jest.mock('axios', () => ({ post: jest.fn() }));
jest.mock('../../utils/safeOutboundUrl', () => ({ assertSafeOutboundUrl: jest.fn().mockResolvedValue(true) }));

const axios = require('axios');
const { assertSafeOutboundUrl } = require('../../utils/safeOutboundUrl');
const { gmailConfig, prepareSmtpConfig, sendCompanyEmail } = require('../../services/companyEmailService');

const SMTP = { host: 'mail.example.com', user: 'shop@example.com', pass: 'pw' };
const MESSAGE = { to: 'buyer@example.com', subject: 'أهلاً', body: 'رسالة' };

beforeEach(() => {
  jest.clearAllMocks();
  process.env.DATA_ENCRYPTION_KEY = 'unit-test-key';
  mockCreateTransport.mockReturnValue({ verify: mockVerify, sendMail: mockSendMail });
  mockVerify.mockResolvedValue(true);
  mockSendMail.mockResolvedValue({ messageId: 'm1' });
  assertSafeOutboundUrl.mockResolvedValue(true);
});

describe('Gmail', () => {
  it('sends an Arabic message as the linked account, and stores no readable token', async () => {
    axios.post
      .mockResolvedValueOnce({ data: { access_token: 'at' } })
      .mockResolvedValueOnce({ data: { id: 'g1' } });
    const config = gmailConfig('shop@example.com', 'refresh-1');
    expect(JSON.stringify(config)).not.toContain('refresh-1');

    await expect(sendCompanyEmail(config, MESSAGE)).resolves.toEqual({ messageId: 'g1', from: 'shop@example.com' });
    expect(axios.post.mock.calls[0][1]).toContain('refresh_token=refresh-1');
    const [url, payload, options] = axios.post.mock.calls[1];
    expect(url).toContain('gmail.googleapis.com');
    expect(options.headers.Authorization).toBe('Bearer at');
    const mime = Buffer.from(payload.raw, 'base64url').toString();
    expect(mime).toMatch(/^From: shop@example\.com\r\nTo: buyer@example\.com\r\n/);
    expect(mime).toContain('Subject: =?UTF-8?');
    expect(mockCreateTransport).not.toHaveBeenCalled();
  });

  it('asks to link again when Google no longer accepts the permission', async () => {
    axios.post.mockRejectedValueOnce({ response: { status: 400, data: { error: 'invalid_grant' } } });
    const error = await sendCompanyEmail(gmailConfig('shop@example.com', 'r'), MESSAGE).catch((e) => e);
    expect(error.statusCode).toBe(409);
    expect(error.message).toContain('/connect/gmail');
  });
});

describe('another mail server', () => {
  it('checks the sign-in, stores the password encrypted, then sends', async () => {
    const config = await prepareSmtpConfig(SMTP);
    expect(mockCreateTransport.mock.calls[0][0]).toMatchObject({ port: 587, requireTLS: true, auth: { pass: 'pw' } });
    expect(config).toMatchObject({ host: 'mail.example.com', port: 587, user: 'shop@example.com' });
    expect(config.passEncrypted).toMatch(/^enc:v1:/);
    expect(config).not.toHaveProperty('pass');

    await expect(sendCompanyEmail(config, MESSAGE)).resolves.toEqual({ messageId: 'm1', from: 'shop@example.com' });
    expect(mockCreateTransport.mock.calls[1][0].auth.pass).toBe('pw');
  });

  it('explains a refused sign-in without repeating what the server said', async () => {
    mockVerify.mockRejectedValue(Object.assign(new Error('535 secret'), { code: 'EAUTH' }));
    const error = await prepareSmtpConfig(SMTP).catch((e) => e);
    expect(error.statusCode).toBe(400);
    expect(error.message).not.toContain('535');
  });

  it.each([
    ['a host with a path', { host: 'mail.example.com/x' }],
    ['another port', { port: 25 }],
    ['a missing email', { user: '' }],
    ['a missing password', { pass: ' ' }],
  ])('refuses %s before contacting any server', async (_name, change) => {
    await expect(prepareSmtpConfig({ ...SMTP, ...change })).rejects.toMatchObject({ statusCode: 400 });
    expect(mockCreateTransport).not.toHaveBeenCalled();
  });

  it('never contacts an internal address', async () => {
    assertSafeOutboundUrl.mockRejectedValue(Object.assign(new Error('internal'), { statusCode: 400 }));
    await expect(prepareSmtpConfig(SMTP)).rejects.toThrow('internal');
    expect(mockCreateTransport).not.toHaveBeenCalled();
  });
});

it.each([
  ['no mailbox is linked', undefined],
  ['an old link has no password', { host: 'smtp.gmail.com' }],
  ['the stored secret cannot be read', { user: 'shop@example.com', refreshTokenEncrypted: 'enc:v1:broken' }],
])('refuses when %s, instead of using the platform mailbox', async (_name, config) => {
  await expect(sendCompanyEmail(config, MESSAGE)).rejects.toMatchObject({ statusCode: 409 });
  expect(mockCreateTransport).not.toHaveBeenCalled();
  expect(axios.post).not.toHaveBeenCalled();
});
