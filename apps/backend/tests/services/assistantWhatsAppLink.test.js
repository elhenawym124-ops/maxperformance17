/** A phone may ask about all of a person's companies only after both sides are proven. */
const rows = [];
let mockSession;
let mockOwner;
const matches = (row, where) => Object.entries(where).every(([key, want]) => {
  if (want && typeof want === 'object' && 'gt' in want) return row[key] > want.gt;
  if (want && typeof want === 'object' && 'not' in want) return row[key] !== want.not;
  return row[key] === want;
});
const mockPrisma = {
  whatsAppSession: { findFirst: jest.fn(async () => mockSession) },
  userCompany: { findFirst: jest.fn(async ({ where }) => (mockOwner(where) ? { userId: where.userId } : null)) },
  assistantWhatsAppLink: {
    findUnique: async ({ where }) => rows.find((r) => matches(r, where)) || null,
    findFirst: async ({ where }) => rows.find((r) => matches(r, where)) || null,
    upsert: async ({ where, update, create }) => { const r = rows.find((x) => matches(x, where)); if (r) Object.assign(r, update); else rows.push({ ...create }); },
    updateMany: async ({ where, data }) => { const hit = rows.filter((r) => matches(r, where)); hit.forEach((r) => Object.assign(r, data)); return { count: hit.length }; },
    deleteMany: async ({ where }) => { const hit = rows.filter((r) => matches(r, where)); hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return { count: hit.length }; },
  },
  $transaction: (work) => Promise.all(work),
};
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock('../../services/aiSettingsResolver', () => ({ getEffectiveAiAutoReplySetting: jest.fn(async () => ({ autoReplyEnabled: true })) }));

const { getEffectiveAiAutoReplySetting } = require('../../services/aiSettingsResolver');
const link = require('../../services/assistantWhatsAppLinkService');

const boss = { userId: 'boss', companyId: 'agency' };
const PHONE = '201000000001';
const at = { companyId: 'agency', sessionId: 's1', phone: PHONE };
const messageOf = ({ url }) => new URL(url).searchParams.get('text');

beforeEach(() => {
  rows.length = 0;
  mockSession = { id: 's1', phoneNumber: '+20 155 000 0000' };
  mockOwner = ({ userId, companyId, role }) => userId === 'boss' && companyId === 'agency' && role === 'OWNER';
});

test('the code sent from the phone links it, once', async () => {
  const started = await link.start(boss);
  expect(started.url).toMatch(/^https:\/\/wa\.me\/201550000000\?text=/);
  const text = messageOf(started);
  expect(link.isLinkMessage(text)).toBe(true);
  expect(JSON.stringify(rows)).not.toContain(text.split(' ').pop());
  expect(await link.linkedOwner(at)).toBeNull();

  expect(await link.confirm({ ...at, text })).toBe(true);
  expect(await link.linkedOwner(at)).toBe('boss');
  expect(await link.status(boss)).toEqual({ linked: true, phone: PHONE });
  expect(await link.confirm({ ...at, phone: '201999999999', text })).toBe(false);
  expect(await link.linkedOwner({ ...at, phone: '201999999999' })).toBeNull();
});

test.each([
  ['another company', { companyId: 'other' }],
  ['another number', { sessionId: 's2' }],
  ['a phone WhatsApp did not verify', { phone: '' }],
  ['a wrong code', { text: 'ربط المساعد ABCDEFGHJK' }],
])('refuses %s', async (_what, change) => {
  const text = messageOf(await link.start(boss));
  expect(await link.confirm({ ...at, text, ...change })).toBe(false);
  expect(await link.linkedOwner(at)).toBeNull();
});

test('refuses a code after its time', async () => {
  const text = messageOf(await link.start(boss));
  rows[0].codeExpiresAt = new Date(Date.now() - 1);
  expect(await link.confirm({ ...at, text })).toBe(false);
});

test('a linked phone stops counting when its person no longer owns the company, or unlinks', async () => {
  await link.confirm({ ...at, text: messageOf(await link.start(boss)) });
  mockOwner = () => false;
  expect(await link.linkedOwner(at)).toBeNull();
  mockOwner = () => true;
  expect(await link.linkedOwner(at)).toBe('boss');
  await link.unlink(boss);
  expect(await link.linkedOwner(at)).toBeNull();
});

test('one phone belongs to the person who proved it last', async () => {
  mockOwner = () => true;
  await link.confirm({ ...at, text: messageOf(await link.start(boss)) });
  await link.confirm({ ...at, text: messageOf(await link.start({ userId: 'partner', companyId: 'agency' })) });
  expect(await link.linkedOwner(at)).toBe('partner');
  expect(rows).toHaveLength(1);
});

test('needs an official number and the automatic replies on', async () => {
  mockSession = null;
  await expect(link.start(boss)).rejects.toMatchObject({ statusCode: 409 });
  expect(mockPrisma.whatsAppSession.findFirst.mock.calls.at(-1)[0].where).toMatchObject({ provider: 'META_CLOUD', companyId: 'agency' });
  mockSession = { id: 's1', phoneNumber: '1' };
  getEffectiveAiAutoReplySetting.mockResolvedValueOnce({ autoReplyEnabled: false });
  await expect(link.start(boss)).rejects.toMatchObject({ statusCode: 409 });
  expect(rows).toHaveLength(0);
});

test.each(['ربط المساعد', 'ربط المساعد 123', 'عايز ربط المساعد ABCDEFGHJK', ''])('an ordinary message is not a code: %s', (text) => {
  expect(link.isLinkMessage(text)).toBe(false);
});
