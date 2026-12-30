/**
 * Private upload folders open for a signed-in person the file belongs to, and for nobody else.
 * Uses the real /uploads handler, the real image proxy and an in-memory database.
 */
process.env.JWT_SECRET = 'test-jwt-secret-12345678901234567890';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-12345678901234567890';

const fs = require('fs');
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const mockTables = {};
const mockMatches = (row, where) =>
  Object.entries(where).every(([key, want]) => {
    if (want?.in) return want.in.includes(row[key]);
    if (want?.notIn) return !want.notIn.includes(row[key]);
    return want?.lte ? row[key] <= want.lte : row[key] === want;
  });
const mockModel = (name) => {
  const find = ({ where, orderBy = {} }) => {
    const [key] = Object.keys(orderBy);
    return (mockTables[name] || []).filter((row) => mockMatches(row, where)).sort((a, b) => (key ? a[key] - b[key] : 0));
  };
  return {
    findUnique: async (args) => find(args)[0] || null,
    findFirst: async (args) => find(args)[0] || null,
    findMany: async (args) => find(args),
    count: async (args) => find(args).length,
  };
};
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => new Proxy({}, { get: (_, name) => mockModel(name) }),
  initializeSharedDatabase: async () => undefined,
  executeWithRetry: (operation) => operation(),
}));

jest.mock('../../services/devSettingsService', () => ({ getSettings: async () => ({ platformAdminRoles: ['Reviewer'] }) }));

const { mountUploadsHandler } = require('../fixtures/uploadsHandler');
const { startSession } = require('../../utils/sessionCookie');
const { uploadAccess, closeTaskFiles } = require('../../utils/privateUploadAccess');

const backendRoot = path.resolve(__dirname, '../..');
const repoRoot = path.resolve(backendRoot, '../..');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const FOLDERS = [
  'hr', 'payment-receipts', 'affiliate-documents', 'affiliate-payouts', 'courier-documents', 'dental-lab', 'support',
  'shipping-proof', 'tasks', 'dev-tasks',
];
const run = `private-test-${process.pid}`;
const day = (n) => new Date(Date.UTC(2026, 0, n));

// One file of company A in each folder.
const FILES = {
  answer: `hr/applications/${run}-answer.png`,
  resume: `hr/applications/${run}-resume.png`,
  document: `hr/documents/${run}-document.png`,
  receipt: `payment-receipts/${run}-receipt.png`,
  identity: `affiliate-documents/${run}-identity.png`,
  oldIdentity: `affiliate-documents/${run}-old-identity.png`,
  payout: `affiliate-payouts/${run}-payout.png`,
  courier: `courier-documents/${run}-courier.png`,
  ticket: `support/${run}-ticket.png`,
  reply: `support/${run}-reply.png`,
  proof: `shipping-proof/company-a/${run}-proof.png`,
  task: `tasks/${run}-task.png`,
  asset: `tasks/${run}-asset.png`,
};
const EXTRA = {
  internal: `support/${run}-internal.png`,
  dental: `dental-lab/${run}-dental.png`,
  unknown: `payment-receipts/${run}-unknown.png`,
  page: `support/${run}-page.html`,
  devTask: `dev-tasks/${run}-dev.png`,
  resized: `tasks/.variants/${run}-task__src-png_w64_q76.webp`,
};
const STORE = `tasks/${run}-store.png`;

const seed = () => {
  Object.keys(mockTables).forEach((name) => delete mockTables[name]);
  const user = (id, companyId, role = 'AGENT', more = {}) => ({ id, companyId, role, isActive: true, sessionsValidAfter: null, ...more });
  const member = (userId, companyId, role = 'AGENT', isActive = true) => ({ userId, companyId, role, isActive });
  const affiliate = { companyId: 'company-a', userId: 'affiliate-1', user: { companyId: 'company-c' } };
  const ticket = { companyId: 'company-a', userId: 'staff-a', assignedUserId: 'agent-x' };
  Object.assign(mockTables, {
    user: [
      user('staff-a', 'company-a'), user('staff-b', 'company-b'), user('staff-c', 'company-c'), user('old-a', 'company-a'),
      user('both', 'company-b'), user('left-a', 'company-b'), user('off', 'company-a', 'AGENT', { isActive: false }),
      user('signed-out', 'company-a', 'AGENT', { sessionsValidAfter: new Date(Date.now() + 60_000) }),
      user('admin', null, 'SUPER_ADMIN'), user('reviewer', null, 'Reviewer'), user('agent-x', 'company-x'),
      user('affiliate-1', 'company-a', 'AFFILIATE'), user('affiliate-2', 'company-a', 'AFFILIATE'),
      user('merchant', 'company-a', 'MERCHANT'), user('shipper', 'company-a', 'SHIPPING_CLIENT'),
    ],
    userCompany: [
      member('staff-a', 'company-a'), member('staff-b', 'company-b'), member('staff-c', 'company-c'),
      member('both', 'company-b'), member('both', 'company-a'), member('left-a', 'company-b'), member('left-a', 'company-a', 'AGENT', false),
      member('off', 'company-a'), member('signed-out', 'company-a'), member('agent-x', 'company-x'),
      member('affiliate-1', 'company-a', 'AFFILIATE'), member('merchant', 'company-a'), member('shipper', 'company-a'),
    ],
    recruitmentFormAnswer: [
      { answerFile: `/uploads/${FILES.answer}`, createdAt: day(1), response: { form: { companyId: 'company-a' } } },
      // Another company writes the same addresses into its own form later.
      { answerFile: `/uploads/${FILES.answer}`, createdAt: day(2), response: { form: { companyId: 'company-b' } } },
      { answerFile: `/uploads/${FILES.resume}`, createdAt: day(2), response: { form: { companyId: 'company-b' } } },
    ],
    applicant: [{ resumeUrl: `/uploads/${FILES.resume}`, createdAt: day(1), companyId: 'company-a' }],
    employeeDocument: [
      { fileUrl: `https://maxp.online/uploads/${FILES.document}`, createdAt: day(1), companyId: 'company-a' },
      { fileUrl: `/uploads/${FILES.asset}`, createdAt: day(1), companyId: 'company-a' },
    ],
    paymentReceipt: [{ receiptImage: `uploads/${FILES.receipt}`, createdAt: day(1), invoice: { companyId: 'company-a' } }],
    affiliateIdentityDocumentVersion: [{ fileUrl: `/uploads/${FILES.identity}`, uploadedAt: day(1), affiliate }],
    affiliate: [{ identityDocumentUrl: `/uploads/${FILES.oldIdentity}`, createdAt: day(1), ...affiliate }],
    affiliatePayout: [{ proofFileUrl: `/uploads/${FILES.payout}`, createdAt: day(1), affiliate }],
    taskAttachment: [
      { id: 'att-1', filePath: `/uploads/${FILES.task}`, createdAt: day(1), companyId: 'company-a' },
      // Another company points at the store picture and at the task file, long after the upload.
      { id: 'late-1', filePath: `/uploads/${STORE}`, createdAt: new Date(Date.now() + 2 * 86_400_000), companyId: 'company-b' },
      { id: 'late-2', filePath: `/uploads/${FILES.task}`, createdAt: new Date(Date.now() + 2 * 86_400_000), companyId: 'company-b' },
    ],
    courierDocument: [{ fileUrl: `/uploads/${FILES.courier}`, createdAt: day(1), companyId: 'company-a' }],
    supportAttachment: [
      { url: `/uploads/${FILES.ticket}`, createdAt: day(1), SupportTicket: ticket, SupportMessage: null },
      { url: `/uploads/${FILES.reply}`, createdAt: day(1), SupportTicket: null, SupportMessage: { isInternal: false, SupportTicket: ticket } },
      { url: `/uploads/${EXTRA.internal}`, createdAt: day(1), SupportTicket: null, SupportMessage: { isInternal: true, SupportTicket: ticket } },
      { url: `/uploads/${EXTRA.page}`, createdAt: day(1), SupportTicket: ticket, SupportMessage: null },
    ],
  });
};

const cookieOf = (userId, secret = process.env.JWT_REFRESH_SECRET) => `refreshToken=${jwt.sign({ userId, companyId: 'company-a' }, secret)}`;

describe('private upload folders', () => {
  let app;
  const files = Object.values({ ...FILES, ...EXTRA, STORE }).map((file) => path.join(backendRoot, 'uploads', file));

  beforeAll(() => {
    files.forEach((file) => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, PNG);
    });
    app = express();
    app.use(cookieParser());
    app.get('/sign-up/:id', (req, res) => {
      startSession(res, { id: req.params.id, role: 'AGENT' }, 'company-a');
      res.end();
    });
    mountUploadsHandler(app);
    app.get('/api/v1/proxy-image', require('../../controller/proxyImageController').proxyImage);
  });
  beforeEach(seed);
  afterAll(() => files.forEach((file) => fs.existsSync(file) && fs.unlinkSync(file)));

  const open = (file, cookie = '') => request(app).get(`/uploads/${file}`).set('Cookie', cookie);
  const statuses = async (cookie, list = FILES) => {
    const seen = {};
    for (const [name, file] of Object.entries(list)) seen[name] = (await open(file, cookie)).status;
    return seen;
  };
  const all = (status, list = FILES) => Object.fromEntries(Object.keys(list).map((name) => [name, status]));

  test('nobody opens them without a session', async () => {
    expect(await statuses('')).toEqual(all(404));
  });

  test('a made-up session is refused, wherever it is sent', async () => {
    expect(await statuses(cookieOf('staff-a', 'another-secret'))).toEqual(all(404));
    expect(await statuses('refreshToken=anything')).toEqual(all(404));
    expect((await request(app).get(`/uploads/${FILES.receipt}?token=anything`)).status).toBe(404);
    expect((await request(app).get(`/uploads/${FILES.receipt}`).set('Authorization', 'Bearer anything')).status).toBe(404);
  });

  test('staff of the company open them, and no cache keeps a copy', async () => {
    expect(await statuses(cookieOf('staff-a'))).toEqual(all(200));
    const res = await open(FILES.receipt, cookieOf('staff-a'));
    expect(res.body.equals(PNG)).toBe(true);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  test('another company is refused, with the same answer as a missing file and no cached copy', async () => {
    expect(await statuses(cookieOf('staff-b'))).toEqual(all(404));
    const answer = ({ status, headers, body }) => [status, headers['cache-control'], headers['content-type'], { ...body, path: undefined }, Object.keys(body)];
    const none = 'payment-receipts/none.png';
    const refused = await open(FILES.receipt, cookieOf('staff-b'));
    expect(answer(refused)).toEqual(answer(await open(none, cookieOf('staff-b'))));
    expect(refused.headers['cache-control']).toBe('private, no-store');

    const proxy = (file) => request(app).get('/api/v1/proxy-image').query({ url: `/uploads/${file}` }).set('Cookie', cookieOf('staff-b'));
    expect(answer(await proxy(FILES.receipt))).toEqual(answer(await proxy(none)));
  });

  test('someone who works in both companies opens them; one who left does not', async () => {
    expect(await statuses(cookieOf('both'))).toEqual(all(200));
    expect(await statuses(cookieOf('left-a'))).toEqual(all(404));
  });

  test('an old account without memberships works in its own company', async () => {
    expect(await statuses(cookieOf('old-a'))).toEqual(all(200));
  });

  test('a disabled account and a signed-out session are refused', async () => {
    expect(await statuses(cookieOf('off'))).toEqual(all(404));
    expect(await statuses(cookieOf('signed-out'))).toEqual(all(404));
  });

  test('a super admin and the platform admins named in the settings open them all', async () => {
    expect(await statuses(cookieOf('admin'), { ...FILES, ...EXTRA })).toEqual(all(200, { ...FILES, ...EXTRA }));
    expect(await statuses(cookieOf('reviewer'), { ...FILES, ...EXTRA })).toEqual(all(200, { ...FILES, ...EXTRA }));
  });

  test('an affiliate opens only their own papers and payouts', async () => {
    expect(await statuses(cookieOf('affiliate-1'))).toEqual({ ...all(404), identity: 200, oldIdentity: 200, payout: 200 });
    expect(await statuses(cookieOf('affiliate-2'))).toEqual(all(404));
  });

  test('a merchant and a shipping client do not open the files of the company', async () => {
    expect(await statuses(cookieOf('merchant'))).toEqual(all(404));
    expect(await statuses(cookieOf('shipper'))).toEqual(all(404));
  });

  test('the company of a marketing user sees the proof of its own payout only', async () => {
    expect(await statuses(cookieOf('staff-c'))).toEqual({ ...all(404), payout: 200 });
  });

  test('an internal support note stays with the support team', async () => {
    expect((await open(EXTRA.internal, cookieOf('staff-a'))).status).toBe(404);
    expect((await open(EXTRA.internal, cookieOf('agent-x'))).status).toBe(200);
  });

  test('a file without a record and direct dental lab addresses stay closed', async () => {
    expect((await open(EXTRA.unknown, cookieOf('staff-a'))).status).toBe(404);
    expect((await open(EXTRA.dental, cookieOf('staff-a'))).status).toBe(404);
  });

  test('a page or script among them is downloaded, not opened', async () => {
    const res = await open(EXTRA.page, cookieOf('staff-a'));
    expect([res.status, res.headers['content-disposition']]).toEqual([200, 'attachment']);
  });

  test('a token in the header works like the cookie, except a theme developer token', async () => {
    const bearer = (claims) => `Bearer ${jwt.sign({ userId: 'staff-a', ...claims }, process.env.JWT_SECRET)}`;
    const get = (claims) => request(app).get(`/uploads/${FILES.receipt}`).set('Authorization', bearer(claims));
    expect((await get({})).status).toBe(200);
    expect((await get({ userId: 'staff-b' })).status).toBe(404);
    expect((await get({ tokenType: 'THEME_DEVELOPER_CLI' })).status).toBe(404);
  });

  test('the check follows the file, however its address is written', async () => {
    const name = path.basename(FILES.receipt);
    for (const url of [`/uploads/%70ayment-receipts/${name}`, `/uploads//payment-receipts/${name}`, `/uploads/tasks/%2e%2e/payment-receipts/${name}`]) {
      const signedIn = await request(app).get(url).set('Cookie', cookieOf('staff-a'));
      expect([url, (await request(app).get(url)).status, signedIn.status]).toEqual([url, 404, 200]);
    }
  });

  test('the image proxy asks the same question', async () => {
    const proxy = (query, cookie = '') => request(app).get('/api/v1/proxy-image').query(query).set('Cookie', cookie);
    for (const url of [`/uploads/${FILES.receipt}`, `https://maxp.online/uploads/${FILES.receipt}`, `https://maxp.online/webhooks/uploads/${FILES.receipt}`]) {
      for (const query of [{ url }, { url, w: 100 }]) {
        expect((await proxy(query)).status).toBe(404);
        expect((await proxy(query, cookieOf('staff-b'))).status).toBe(404);
        const res = await proxy(query, cookieOf('staff-a'));
        expect([res.status, res.headers['cache-control']]).toEqual([200, 'private, no-store']);
      }
    }
  });

  test('store pictures among the task files stay open and cached, whoever points at them later', async () => {
    const res = await open(STORE);
    expect([res.status, res.headers['cache-control']]).toEqual([200, 'public, max-age=2592000']);
    expect(res.body.equals(PNG)).toBe(true);
    const resized = await request(app).get(`/uploads/${STORE}?w=64&format=webp`);
    expect([resized.status, resized.headers['content-type']]).toEqual([200, 'image/webp']);
    expect(resized.headers['cache-control']).toMatch(/^public/);
    expect((await request(app).get('/api/v1/proxy-image').query({ url: `/uploads/${STORE}`, w: 64 })).status).toBe(200);
  });

  test('resized copies of task files and files of development tasks are for platform admins', async () => {
    for (const file of [EXTRA.resized, EXTRA.devTask]) {
      expect([(await open(file)).status, (await open(file, cookieOf('staff-a'))).status]).toEqual([404, 404]);
    }
  });

  describe('when an attachment is deleted', () => {
    const at = (file) => path.join(backendRoot, 'uploads', file);
    const hidden = `tasks/.deleted/${path.basename(FILES.task)}`;
    const forget = (ids) => { mockTables.taskAttachment = mockTables.taskAttachment.filter(({ id }) => !ids.includes(id)); };
    afterEach(() => { if (fs.existsSync(at(hidden))) fs.renameSync(at(hidden), at(FILES.task)); });

    test('its file does not become open', async () => {
      forget(['late-2']);
      const twice = { ...mockTables.taskAttachment[0], id: 'att-2' };
      mockTables.taskAttachment.push(twice);
      const close = await closeTaskFiles([mockTables.taskAttachment[0], twice]);
      expect(fs.existsSync(at(FILES.task))).toBe(true); // nothing moves before the record is gone
      forget(['att-1', 'att-2']);
      close();
      for (const file of [FILES.task, hidden]) {
        expect([(await open(file)).status, (await open(file, cookieOf('staff-a'))).status]).toEqual([404, 404]);
      }
      expect(fs.readFileSync(at(hidden)).equals(PNG)).toBe(true); // kept, not erased
    });

    test('a file somebody else still uses stays where it is', async () => {
      (await closeTaskFiles([mockTables.taskAttachment[0]]))();
      (await closeTaskFiles([mockTables.taskAttachment[1]]))(); // late-1 only points at the store picture
      (await closeTaskFiles([{ id: 'x', filePath: '/uploads/tasks/../support/x.png' }, { id: 'y', filePath: 'https://example.com/a.png' }]))();
      expect([fs.existsSync(at(FILES.task)), fs.existsSync(at(STORE))]).toEqual([true, true]);
    });
  });

  test('someone who has just signed up can open them', async () => {
    const signUp = await request(app).get('/sign-up/staff-a');
    const [cookie] = signUp.headers['set-cookie'];
    expect(cookie).toMatch(/HttpOnly; SameSite=Strict/);
    expect((await open(FILES.receipt, cookie.split(';')[0])).status).toBe(200);
  });

  test('the folders are the ones checked here', async () => {
    for (const folder of FOLDERS) expect([folder, await uploadAccess({}, `/srv/uploads/${folder}/x/a.png`)]).toEqual([folder, 'refused']);
    for (const folder of ['products', 'conversations', 'whatsapp', 'hr-public']) {
      expect(await uploadAccess({}, `/srv/uploads/${folder}/hr/a.png`)).toBe('public');
    }
  });

  test.each([
    ['nginx_configs/maxp.online.conf', 2, 'maxp_backend'],
    ['nginx_configs/dev/dev.maxp.online.conf', 1, '127.0.0.1:3107'],
    ['apps/backend/config/customDomain.nginx.conf', 1, 'maxp_backend'],
  ])('%s sends them to the backend instead of serving them', (file, blocks, backend) => {
    const conf = fs.readFileSync(path.join(repoRoot, file), 'utf8').replace(/\r\n/g, '\n');
    const served = conf.split('location ^~ /uploads/ {').slice(1);
    expect(served).toHaveLength(blocks);
    for (const block of served) {
      const [, pattern, body] = block.match(/^(?:\s*#.*\n|\s*\n)*\s*location ~ (\S+) \{([^}]*)\}/);
      expect(body).toContain(`proxy_pass http://${backend};`);
      FOLDERS.forEach((folder) => expect(new RegExp(pattern).test(`/uploads/${folder}/a.png`)).toBe(true));
      expect(new RegExp(pattern).test('/uploads/products/hr/a.png')).toBe(false);
    }
    for (const block of conf.split('location ^~ /webhooks/uploads/ {').slice(1)) {
      const [, closed, passedOn] = block.match(
        /^(?:\s*#.*\n|\s*\n)*\s*location ~ (\S+) \{\s*return 404;\s*\}\s*location ~ (\S+) \{\s*rewrite \^\/webhooks\(\/\.\*\)\$ \$1 last;/,
      );
      FOLDERS.forEach((folder) => {
        const address = `/webhooks/uploads/${folder}/a.png`;
        expect([folder, new RegExp(closed).test(address), new RegExp(passedOn).test(address)])
          .toEqual([folder, !folder.endsWith('tasks'), folder.endsWith('tasks')]);
      });
    }
  });
});
