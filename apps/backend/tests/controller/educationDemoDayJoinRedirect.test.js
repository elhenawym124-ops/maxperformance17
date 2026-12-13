/**
 * زر «الوصول للورشة» في قوالب واتساب الديمو داي بيفتح
 * GET /api/v1/education/demo-day/public/join/:id — لازم يوصل لخريطة الفرع
 * (أو رابط الاجتماع للأونلاين)، ولو الـ id مش موجود يرجّع 404 واضح.
 */
const test = require('node:test');
const assert = require('node:assert');

const sharedDb = require('../../services/sharedDatabase');
let rows = [];
sharedDb.getSharedPrismaClient = () => ({
  $executeRawUnsafe: async () => 1,
  $queryRawUnsafe: async (sql) => (
    sql.includes('FROM "education_demo_days" d') && sql.includes('LEFT JOIN "branches"')
      ? rows
      : []
  ),
});

const controller = require('../../controller/educationDemoDayController');

const makeRes = () => ({
  statusCode: null,
  body: null,
  location: null,
  headers: {},
  set(key, value) { this.headers[key] = value; return this; },
  status(code) { this.statusCode = code; return this; },
  send(body) { this.body = body; return this; },
  redirect(code, url) { this.statusCode = code; this.location = url; return this; },
});

const makeReq = (id, query = {}) => ({ params: { id }, query, headers: {} });

test('demo day join redirect (map buttons)', async (t) => {
  await t.test('اوفلاين برابط خرائط محفوظ على الفرع → يفتحه زي ما هو', async () => {
    rows = [{
      id: 'demo_1', companyId: 'c1', locationType: 'OFFLINE', meetingLink: null,
      googleMapsUrl: 'https://maps.app.goo.gl/gleem', room: 'قاعة 2',
      branchName: 'فرع جليم', branchAddress: '68 شارع فؤاد', branchCity: 'الإسكندرية',
    }];
    const res = makeRes();
    await controller.redirectDemoDayJoin(makeReq('demo_1'), res);
    assert.strictEqual(res.statusCode, 302);
    assert.strictEqual(res.location, 'https://maps.app.goo.gl/gleem');
  });

  await t.test('اوفلاين بدون رابط محفوظ → بحث خرائط جوجل بعنوان الفرع والقاعة', async () => {
    rows = [{
      id: 'demo_1', companyId: 'c1', locationType: 'OFFLINE', meetingLink: null,
      googleMapsUrl: null, room: 'قاعة 2',
      branchName: 'فرع جليم', branchAddress: '68 شارع فؤاد', branchCity: 'الإسكندرية',
    }];
    const res = makeRes();
    await controller.redirectDemoDayJoin(makeReq('demo_1'), res);
    assert.strictEqual(res.statusCode, 302);
    assert.strictEqual(res.location, `https://maps.google.com/?q=${encodeURIComponent('فرع جليم 68 شارع فؤاد الإسكندرية قاعة 2')}`);
  });

  await t.test('أونلاين → رابط الاجتماع', async () => {
    rows = [{
      id: 'demo_2', companyId: 'c1', locationType: 'ONLINE', meetingLink: 'https://meet.google.com/abc-defg-hij',
      googleMapsUrl: null, room: null, branchName: null, branchAddress: null, branchCity: null,
    }];
    const res = makeRes();
    await controller.redirectDemoDayJoin(makeReq('demo_2'), res);
    assert.strictEqual(res.statusCode, 302);
    assert.strictEqual(res.location, 'https://meet.google.com/abc-defg-hij');
  });

  await t.test('id متغيّر مش متعوّض ({{1}}) → 404 مش خريطة غلط', async () => {
    rows = [];
    const res = makeRes();
    await controller.redirectDemoDayJoin(makeReq('{{1}}'), res);
    assert.strictEqual(res.statusCode, 404);
  });

  await t.test('فعالية شركة تانية مع companyId مختلف → 404 (عزل تينانت)', async () => {
    rows = [{
      id: 'demo_3', companyId: 'c1', locationType: 'OFFLINE', meetingLink: null,
      googleMapsUrl: 'https://maps.app.goo.gl/x', room: null, branchName: 'فرع', branchAddress: null, branchCity: null,
    }];
    const res = makeRes();
    await controller.redirectDemoDayJoin(makeReq('demo_3', { companyId: 'c2' }), res);
    assert.strictEqual(res.statusCode, 404);
  });
});
