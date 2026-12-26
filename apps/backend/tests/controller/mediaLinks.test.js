/** Chat media links carry a company token. Links without one still open, and are counted. */
process.env.JWT_SECRET = 'test-jwt-secret-12345678901234567890';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-12345678901234567890';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 25, 10);
const mockPrisma = {
  message: { findUnique: jest.fn(async () => ({ id: 'm1', attachments: null, metadata: null, conversation: { companyId: 'c1', metadata: null } })) },
  customer: { findUnique: jest.fn(async () => ({ id: 'cu1', companyId: 'c1', avatar: null, facebookId: null, metadata: null })) },
  whatsAppMessage: { findUnique: jest.fn(async () => ({ id: 'w1', mediaUrl: null, sessionId: 's1', whatsAppSession: { companyId: 'c1' } })) },
  user: { findUnique: jest.fn() },
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  initializeSharedDatabase: jest.fn(async () => undefined),
  executeWithRetry: jest.fn(async (operation) => operation()),
}));

let clock;
let warn;
beforeEach(() => {
  jest.resetModules();
  clock = jest.spyOn(Date, 'now').mockReturnValue(NOW);
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const response = () => {
  const res = { setHeader: jest.fn(), removeHeader: jest.fn(), send: jest.fn(), json: jest.fn(), end: jest.fn() };
  res.status = jest.fn(() => res);
  return res;
};
const reported = () => warn.mock.calls.filter(([text]) => String(text).startsWith('[MEDIA-LINK]'));

describe('the token', () => {
  const load = () => require('../../utils/mediaLinkToken');

  test('opens the media of its own companies only', () => {
    const { createMediaToken, mediaTokenProblem } = load();
    const token = createMediaToken(['c2', 'c1', 'c1', null]);

    expect(mediaTokenProblem(token, 'c1')).toBeNull();
    expect(mediaTokenProblem(token, 'c2')).toBeNull();
    expect(mediaTokenProblem(token, 'c3')).toBe('other company');
    expect(mediaTokenProblem(token, undefined)).toBe('other company');
  });

  test('cannot be made up or changed', () => {
    const { createMediaToken, mediaTokenProblem } = load();
    const forged = Buffer.from(JSON.stringify({ companies: ['c1'], exp: NOW + DAY_MS })).toString('base64url');

    expect(mediaTokenProblem(undefined, 'c1')).toBe('missing');
    expect(mediaTokenProblem(['a', 'b'], 'c1')).toBe('missing');
    expect(mediaTokenProblem('garbage', 'c1')).toBe('invalid');
    expect(mediaTokenProblem(`${forged}.${createMediaToken(['c9']).split('.')[1]}`, 'c1')).toBe('invalid');
  });

  test('stays the same all day and ends within a week', () => {
    const { createMediaToken, mediaTokenProblem } = load();
    const token = createMediaToken(['c1']);

    clock.mockReturnValue(NOW + 60 * 60 * 1000);
    expect(createMediaToken(['c1'])).toBe(token);
    clock.mockReturnValue(NOW + 6 * DAY_MS);
    expect(mediaTokenProblem(token, 'c1')).toBeNull();
    clock.mockReturnValue(NOW + 7 * DAY_MS);
    expect(mediaTokenProblem(token, 'c1')).toBe('expired');
  });
});

describe.each([['messageId', 'm1'], ['customerId', 'cu1'], ['whatsAppMessageId', 'w1']])('opening media by %s', (param, id) => {
  const open = async (mt) => {
    const { proxyImage } = require('../../controller/proxyImageController');
    clock.mockReturnValue(NOW + 11 * 60 * 1000);
    const res = response();
    await proxyImage({ method: 'GET', query: { [param]: id, ...(mt && { mt }) }, headers: { referer: 'https://app.test/inbox?x=1' } }, res);
    return res.status.mock.calls.flat();
  };

  test('a signed link of the same company is not reported', async () => {
    const { createMediaToken } = require('../../utils/mediaLinkToken');
    await open(createMediaToken(['c1']));
    expect(reported()).toEqual([]);
  });

  test('an old link and another company get the same answer as before, and are reported', async () => {
    const { createMediaToken } = require('../../utils/mediaLinkToken');
    const signed = await open(createMediaToken(['c1']));

    expect(await open()).toEqual(signed);
    expect(reported()[0]).toEqual([expect.any(String), '{"missing":1}', 'last page:', '/inbox']);
    jest.resetModules();
    clock.mockReturnValue(NOW);
    expect(await open(createMediaToken(['c9']))).toEqual(signed);
    expect(reported()[1][1]).toBe('{"other company":1}');
  });
});

test('the signed-in user gets a token for every company they work in', async () => {
  clock.mockRestore();
  const company = (id) => ({ id, name: id, slug: id, isActive: true, installedApps: [], settings: null });
  mockPrisma.user.findUnique.mockResolvedValue({
    id: 'u', email: 'u@example.test', role: 'AGENT', isActive: true, companyId: 'c1', company: company('c1'), dev_team_members: [],
    userCompanies: [{ companyId: 'c2', role: 'AGENT', company: company('c2') }, { companyId: 'c3', role: 'AGENT', company: { ...company('c3'), isActive: false } }],
  });
  const { me } = require('../../controller/authController');
  const { mediaTokenProblem } = require('../../utils/mediaLinkToken');
  const token = require('jsonwebtoken').sign({ userId: 'u', companyId: 'c1' }, process.env.JWT_SECRET);
  const res = response();
  await me({ headers: { authorization: `Bearer ${token}` }, user: { companyId: 'c1' } }, res);

  const { mediaToken } = res.json.mock.calls[0][0].data;
  expect(['c1', 'c2', 'c3', 'c4'].map((id) => mediaTokenProblem(mediaToken, id))).toEqual([null, null, 'other company', 'other company']);
});
