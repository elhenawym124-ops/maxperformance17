const test = require('node:test');
const assert = require('node:assert');
const sharedDb = require('../../services/sharedDatabase');

let prisma;
sharedDb.getSharedPrismaClient = () => prisma;
const { getPublicAcademy } = require('../../controller/educationPublicController');

const call = async (query) => {
  const state = { status: 200, headers: {} };
  const res = {
    status(code) { state.status = code; return this; },
    set(key, value) { state.headers[key] = value; return this; },
    json(body) { state.body = body; return this; },
  };
  await getPublicAcademy({ query }, res);
  return state;
};
const pkg = (levelNumber, price, extra = {}) => ({
  levelNumber, price, ageFrom: 6, ageTo: 9, hoursCount: 8, durationMonths: 3, subject: { name: `Level ${levelNumber}` }, ...extra,
});

test('public academy: levels once each, in order, and nothing private', async () => {
  const seen = {};
  prisma = {
    companyApp: { findFirst: async ({ where }) => (where.companyId === 'cmp_1' ? { status: 'ACTIVE' } : null) },
    educationPackage: { findMany: async (query) => { seen.packages = query; return [pkg(1, 1200), pkg(1, 3000), pkg(2, 1400)]; } },
    branche: { findMany: async (query) => { seen.branches = query; return [{ name: 'فؤاد', city: 'الإسكندرية', address: 'شارع', phone: '03', workingHours: null, googleMapsUrl: 'https://maps' }]; } },
  };
  const { status, body, headers } = await call({ companyId: 'cmp_1' });
  assert.strictEqual(status, 200);
  assert.deepStrictEqual(body.data.levels.map((l) => [l.level, l.price]), [[1, 1200], [2, 1400]]);
  assert.deepStrictEqual(Object.keys(body.data.branches[0]).sort(), ['address', 'city', 'hours', 'mapUrl', 'name', 'phone']);
  assert.ok(headers['Cache-Control'].includes('max-age'));
  assert.strictEqual(seen.packages.where.companyId, 'cmp_1');
  assert.strictEqual(seen.packages.where.isActive, true);
  assert.ok(!('managerPhone' in seen.branches.select) && !('email' in seen.branches.select));
});

test('public academy: an unknown company, or one without the education app, gets nothing', async () => {
  assert.strictEqual((await call({ companyId: 'cmp_2' })).status, 404);
  assert.strictEqual((await call({})).status, 404);
});
