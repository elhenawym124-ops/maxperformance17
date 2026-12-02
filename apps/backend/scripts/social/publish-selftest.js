/**
 * Social Publishing — self test without a database or network.
 * Run: node scratch/social-publish-selftest.js
 *
 * It boots the real services (socialPublishService / socialTargetsService / adapters)
 * against a tiny in-memory Prisma double and stubbed platform adapters.
 */

const path = require('path');
const Module = require('module');

const BACKEND = path.join(__dirname, '..', '..');
const SOCIAL = path.join(BACKEND, 'services', 'social');

/* ------------------------------------------------------------------ *
 * 1) In-memory prisma double
 * ------------------------------------------------------------------ */

let seq = 0;
const nextId = (prefix) => `${prefix}_${++seq}`;

const store = {
  socialPost: [],
  socialPostTarget: [],
  facebookPage: [],
  tikTokAccount: [],
  youTubeAccount: [],
  youTubeSettings: [],
  youTubeVideo: [],
  telegramConfig: [],
  telegramGroup: [],
  whatsAppSession: [],
  whatsAppContact: [],
};

function matchValue(value, condition) {
  if (condition && typeof condition === 'object' && !Array.isArray(condition) && !(condition instanceof Date)) {
    if ('in' in condition) return condition.in.includes(value);
    if ('not' in condition) return value !== condition.not;
    if ('lt' in condition) return value < condition.lt;
    if ('lte' in condition) return value <= condition.lte;
    if ('gt' in condition) return value > condition.gt;
    if ('gte' in condition) return value >= condition.gte;
    return false;
  }
  return value === condition;
}

function matches(row, where = {}) {
  return Object.entries(where).every(([key, condition]) => matchValue(row[key], condition));
}

function sortRows(rows, orderBy) {
  if (!orderBy) return rows;
  const [key, direction] = Object.entries(orderBy)[0] || [];
  if (!key) return rows;
  const factor = String(direction).toLowerCase() === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => {
    if (a[key] === b[key]) return 0;
    return a[key] > b[key] ? factor : -factor;
  });
}

function project(row, select) {
  if (!select) return { ...row };
  const out = {};
  for (const key of Object.keys(select)) if (select[key]) out[key] = row[key];
  return out;
}

function withInclude(row, include, model) {
  const copy = { ...row };
  if (include?.targets && model === 'socialPost') {
    copy.targets = sortRows(
      store.socialPostTarget.filter((target) => target.postId === row.id),
      { createdAt: 'asc' }
    );
  }
  return copy;
}

function makeModel(name, prefix) {
  const rows = () => store[name];
  return {
    async create({ data, include }) {
      const now = new Date();
      const record = { id: nextId(prefix), createdAt: now, updatedAt: now, ...data };
      const nested = record.targets;
      delete record.targets;
      rows().push(record);
      if (nested?.create) {
        const children = Array.isArray(nested.create) ? nested.create : [nested.create];
        for (const child of children) {
          store.socialPostTarget.push({
            id: nextId('spt'),
            postId: record.id,
            status: 'PENDING',
            attempts: 0,
            externalId: null,
            permalink: null,
            errorMessage: null,
            publishedAt: null,
            createdAt: now,
            updatedAt: now,
            ...child,
          });
        }
      }
      return withInclude(record, include, name);
    },
    async findUnique({ where, include }) {
      const row = rows().find((item) => matches(item, where));
      return row ? withInclude(row, include, name) : null;
    },
    async findFirst({ where, include, orderBy }) {
      const found = sortRows(rows().filter((item) => matches(item, where)), orderBy);
      return found[0] ? withInclude(found[0], include, name) : null;
    },
    async findMany({ where, include, orderBy, skip = 0, take, select } = {}) {
      let found = sortRows(rows().filter((item) => matches(item, where)), orderBy);
      if (skip) found = found.slice(skip);
      if (take) found = found.slice(0, take);
      return found.map((row) =>
        select ? project(row, select) : withInclude(row, include, name)
      );
    },
    async count({ where } = {}) {
      return rows().filter((item) => matches(item, where)).length;
    },
    async update({ where, data }) {
      const row = rows().find((item) => matches(item, where));
      if (!row) throw new Error(`${name}.update: record not found`);
      for (const [key, value] of Object.entries(data)) {
        row[key] = value && typeof value === 'object' && 'increment' in value
          ? (row[key] || 0) + value.increment
          : value;
      }
      if (!('updatedAt' in data)) row.updatedAt = new Date();
      return { ...row };
    },
    async updateMany({ where, data }) {
      const affected = rows().filter((item) => matches(item, where));
      for (const row of affected) {
        for (const [key, value] of Object.entries(data)) {
          row[key] = value && typeof value === 'object' && 'increment' in value
            ? (row[key] || 0) + value.increment
            : value;
        }
        if (!('updatedAt' in data)) row.updatedAt = new Date();
      }
      return { count: affected.length };
    },
    async delete({ where }) {
      const index = rows().findIndex((item) => matches(item, where));
      if (index === -1) throw new Error(`${name}.delete: record not found`);
      return rows().splice(index, 1)[0];
    },
    async groupBy({ by, where, _count }) {
      const buckets = new Map();
      for (const row of rows().filter((item) => matches(item, where))) {
        const key = by.map((field) => row[field]).join('|');
        if (!buckets.has(key)) {
          const entry = { _count: { _all: 0 } };
          for (const field of by) entry[field] = row[field];
          buckets.set(key, entry);
        }
        buckets.get(key)._count._all += 1;
      }
      return [...buckets.values()];
    },
  };
}

const fakePrisma = {
  socialPost: makeModel('socialPost', 'sp'),
  socialPostTarget: makeModel('socialPostTarget', 'spt'),
  facebookPage: makeModel('facebookPage', 'fbp'),
  tikTokAccount: makeModel('tikTokAccount', 'tta'),
  youTubeAccount: makeModel('youTubeAccount', 'yta'),
  youTubeSettings: makeModel('youTubeSettings', 'yts'),
  youTubeVideo: makeModel('youTubeVideo', 'ytv'),
  telegramConfig: makeModel('telegramConfig', 'tgc'),
  telegramGroup: makeModel('telegramGroup', 'tgg'),
  whatsAppSession: makeModel('whatsAppSession', 'was'),
  whatsAppContact: makeModel('whatsAppContact', 'wac'),
};

/* ------------------------------------------------------------------ *
 * 2) Module stubs: sharedDatabase + the six platform adapters
 * ------------------------------------------------------------------ */

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request.endsWith('sharedDatabase') || request === '../sharedDatabase') {
    return { getSharedPrismaClient: () => fakePrisma };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const publishCalls = [];
const behaviours = {};

function stubAdapter(platform, behaviour) {
  behaviours[platform.toUpperCase()] = behaviour;
  const file = path.join(SOCIAL, 'adapters', `${platform.toLowerCase()}Adapter.js`);
  require.cache[file] = {
    id: file,
    filename: file,
    loaded: true,
    exports: {
      platform: platform.toUpperCase(),
      async publish(args) {
        publishCalls.push({ platform: platform.toUpperCase(), ref: args.target.targetRef });
        return behaviours[platform.toUpperCase()](args);
      },
    },
  };
}

stubAdapter('facebook', () => ({
  externalId: 'fb_123',
  permalink: 'https://www.facebook.com/fb_123',
}));
stubAdapter('instagram', () => ({ externalId: 'ig_456', permalink: null }));
stubAdapter('tiktok', () => {
  throw new Error('تيك توك يحتاج فيديو برابط عام للتحميل');
});
stubAdapter('youtube', () => ({ externalId: 'yt_789', permalink: 'https://youtu.be/yt_789' }));
stubAdapter('telegram', () => ({ externalId: '55', permalink: 'https://t.me/demo' }));
stubAdapter('whatsapp', () => ({ externalId: 'wa_1', permalink: null }));

const socialPublishService = require(path.join(SOCIAL, 'socialPublishService.js'));
const socialTargetsService = require(path.join(SOCIAL, 'socialTargetsService.js'));

/* ------------------------------------------------------------------ *
 * 3) Mini assertion helpers
 * ------------------------------------------------------------------ */

let passed = 0;
const failures = [];

function check(label, condition, extra = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failures.push(label);
    console.log(`  FAIL  ${label}${extra ? ` -> ${extra}` : ''}`);
  }
}

async function waitFor(fn, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await fn()) return true;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return false;
}

const COMPANY = 'cmp_test';
const seedTargets = [
  { platform: 'FACEBOOK', ref: 'page_1', name: 'صفحة تجريبية' },
  { platform: 'INSTAGRAM', ref: 'ig_1', name: 'حساب تجريبي' },
  { platform: 'TIKTOK', ref: 'tt_1', name: 'تيك توك تجريبي' },
];

/* ------------------------------------------------------------------ *
 * 4) Scenarios
 * ------------------------------------------------------------------ */

async function scenarioImmediatePublish() {
  console.log('\n[1] نشر فوري على 3 وجهات (نجاح + فشل جزئي)');
  publishCalls.length = 0;

  const post = await socialPublishService.createPost({
    companyId: COMPANY,
    userId: 'usr_1',
    body: 'منشور تجريبي',
    linkUrl: 'https://maxp.online/p/1',
    mediaUrls: ['/uploads/media/a.mp4'],
    targets: seedTargets,
  });

  check('المنشور اتعمل بحالة PUBLISHING', post.status === 'PUBLISHING', post.status);
  check('اتعمل 3 أهداف', post.targets.length === 3, String(post.targets.length));

  const settled = await waitFor(async () => {
    const fresh = await socialPublishService.getPost({ companyId: COMPANY, id: post.id });
    return fresh.status !== 'PUBLISHING';
  });
  check('النشر خلص خلال المهلة', settled);

  const finalPost = await socialPublishService.getPost({ companyId: COMPANY, id: post.id });
  check('الحالة النهائية PARTIAL (2 نجحوا و1 فشل)', finalPost.status === 'PARTIAL', finalPost.status);

  const byPlatform = Object.fromEntries(
    finalPost.targets.map((target) => [target.platform, target])
  );
  check('فيسبوك PUBLISHED + externalId', byPlatform.FACEBOOK.status === 'PUBLISHED' && byPlatform.FACEBOOK.externalId === 'fb_123');
  check('انستجرام PUBLISHED', byPlatform.INSTAGRAM.status === 'PUBLISHED');
  check('تيك توك FAILED + رسالة خطأ عربية', byPlatform.TIKTOK.status === 'FAILED' && /فيديو/.test(byPlatform.TIKTOK.errorMessage || ''));
  check('permalink متسجل لفيسبوك', byPlatform.FACEBOOK.permalink === 'https://www.facebook.com/fb_123');
  check('attempts = 1 لكل هدف', finalPost.targets.every((t) => t.attempts === 1));
  check('publishedAt اتسجل', Boolean(finalPost.publishedAt));
  return post.id;
}

async function scenarioRetry(postId) {
  console.log('\n[2] إعادة محاولة الهدف الفاشل');

  stubAdapter('tiktok', () => ({ externalId: 'tt_ok', permalink: null }));
  const updated = await socialPublishService.retry({ companyId: COMPANY, id: postId });
  check('الحالة رجعت PUBLISHING', updated.status === 'PUBLISHING', updated.status);

  const settled = await waitFor(async () => {
    const fresh = await socialPublishService.getPost({ companyId: COMPANY, id: postId });
    return fresh.status !== 'PUBLISHING';
  });
  check('الهدف اتصلح', settled);

  const finalPost = await socialPublishService.getPost({ companyId: COMPANY, id: postId });
  check('الحالة النهائية PUBLISHED', finalPost.status === 'PUBLISHED', finalPost.status);
  // إعادة المحاولة اليدوية بتصفّر عدّاد المحاولات (بداية ميزانية جديدة)، فالهدف بياخد attempts = 1
  check('attempts اتصفّر وبدأ من 1', finalPost.targets.find((t) => t.platform === 'TIKTOK').attempts === 1);
}

async function scenarioScheduling() {
  console.log('\n[3] الجدولة: إنشاء + cron');

  const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const callsBefore = publishCalls.length;
  const scheduled = await socialPublishService.createPost({
    companyId: COMPANY,
    body: 'منشور مجدول',
    mediaUrls: [],
    scheduledAt: future,
    targets: [{ platform: 'FACEBOOK', ref: 'page_1', name: 'صفحة تجريبية' }],
  });
  check('الحالة SCHEDULED', scheduled.status === 'SCHEDULED', scheduled.status);
  check('مفيش نشر فوري', publishCalls.length === callsBefore, String(publishCalls.length - callsBefore));

  const dueNow = await socialPublishService.dispatchDue();
  check('cron مالوش حاجة مستحقة', dueNow === 0, String(dueNow));

  await fakePrisma.socialPost.update({
    where: { id: scheduled.id },
    data: { scheduledAt: new Date(Date.now() - 1000) },
  });
  const dueCount = await socialPublishService.dispatchDue();
  check('cron لقى منشور مستحق', dueCount === 1, String(dueCount));

  const settled = await waitFor(async () => {
    const fresh = await socialPublishService.getPost({ companyId: COMPANY, id: scheduled.id });
    return fresh.status === 'PUBLISHED';
  });
  check('المنشور المجدول اتنشر', settled);
}

async function scenarioCancelAndDelete() {
  console.log('\n[4] الإلغاء والحذف');

  const future = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  const post = await socialPublishService.createPost({
    companyId: COMPANY,
    body: 'منشور للإلغاء',
    mediaUrls: [],
    scheduledAt: future,
    targets: [{ platform: 'WHATSAPP', ref: 'sess_1|201234567890@s.whatsapp.net', name: 'رقم' }],
  });

  const cancelled = await socialPublishService.cancel({ companyId: COMPANY, id: post.id });
  check('المنشور اتلغى', cancelled.status === 'CANCELLED', cancelled.status);
  check('الأهداف اتلغت', cancelled.targets.every((t) => t.status === 'CANCELLED'));

  await socialPublishService.remove({ companyId: COMPANY, id: post.id });
  const gone = await fakePrisma.socialPost.findFirst({ where: { id: post.id } });
  check('المنشور اتحذف', gone === null);
}

async function scenarioValidation() {
  console.log('\n[5] التحقق من المدخلات');

  let code = null;
  try {
    await socialPublishService.createPost({ companyId: COMPANY, body: '  ', mediaUrls: [], targets: seedTargets });
  } catch (error) {
    code = error.code;
  }
  check('منشور فاضي -> VALIDATION', code === 'VALIDATION', String(code));

  code = null;
  try {
    await socialPublishService.createPost({ companyId: COMPANY, body: 'نص', mediaUrls: [], targets: [] });
  } catch (error) {
    code = error.code;
  }
  check('بدون وجهات -> VALIDATION', code === 'VALIDATION', String(code));

  const deduped = await socialPublishService.createPost({
    companyId: COMPANY,
    body: 'نص',
    mediaUrls: [],
    scheduledAt: new Date(Date.now() + 3600 * 1000).toISOString(),
    targets: [
      { platform: 'facebook', ref: 'page_1' },
      { platform: 'FACEBOOK', ref: 'page_1' },
    ],
  });
  check('تكرار الوجهة بيتشال', deduped.targets.length === 1, String(deduped.targets.length));
  await socialPublishService.cancel({ companyId: COMPANY, id: deduped.id });
}

async function scenarioStuckTargets() {
  console.log('\n[6] تنظيف الأهداف المعلّقة + إعادة المحاولة التلقائية');

  const post = await socialPublishService.createPost({
    companyId: COMPANY,
    body: 'منشور معلّق',
    mediaUrls: [],
    targets: [{ platform: 'TELEGRAM', ref: 'cfg_1|-100123', name: 'قناة' }],
  });
  await waitFor(async () => {
    const fresh = await socialPublishService.getPost({ companyId: COMPANY, id: post.id });
    return fresh.status === 'PUBLISHED';
  });

  const target = post.targets[0];
  await fakePrisma.socialPostTarget.update({
    where: { id: target.id },
    data: { status: 'PUBLISHING', updatedAt: new Date(Date.now() - 20 * 60 * 1000) },
  });

  const reconciled = await socialPublishService.reconcile();
  if (process.env.SOCIAL_TEST_DEBUG) {
    const rows = await fakePrisma.socialPostTarget.findMany({ where: { postId: post.id } });
    console.log('    [debug] targets =', JSON.stringify(rows.map((row) => ({
      id: row.id,
      status: row.status,
      attempts: row.attempts,
      updatedAt: row.updatedAt,
      createdAt: row.createdAt,
    }))));
  }
  check('الأهداف المعلّقة اتعالجت', reconciled >= 1, String(reconciled));

  const settled = await waitFor(async () => {
    const fresh = await socialPublishService.getPost({ companyId: COMPANY, id: post.id });
    return fresh.status === 'PUBLISHED';
  });
  check('الهدف اتنشر بعد إعادة المحاولة', settled);
}

async function scenarioPermissionError() {
  console.log('\n[9] خطأ صلاحيات دائم (283) — من غير إعادة محاولة تلقائية');

  behaviours.WHATSAPP = () => {
    throw new Error('(#283) Requires pages_read_engagement permission to manage the object');
  };

  const post = await socialPublishService.createPost({
    companyId: COMPANY,
    body: 'منشور بخطأ صلاحيات',
    mediaUrls: [],
    targets: [{ platform: 'WHATSAPP', ref: 'sess_1|2010@s.whatsapp.net', name: 'رقم' }],
  });

  await waitFor(async () => {
    const fresh = await socialPublishService.getPost({ companyId: COMPANY, id: post.id });
    return fresh.status !== 'PUBLISHING';
  });

  const fresh = await socialPublishService.getPost({ companyId: COMPANY, id: post.id });
  const target = fresh.targets[0];
  check('الهدف FAILED', target.status === 'FAILED', target.status);
  check('المنشور FAILED', fresh.status === 'FAILED', fresh.status);
  check('attempts اتقفلت عند 3 (مفيش retry تلقائي)', target.attempts === 3, String(target.attempts));
  check(
    'الرسالة فيها إرشاد pages_read_engagement',
    /pages_read_engagement/.test(target.errorMessage || ''),
    String(target.errorMessage).slice(0, 80)
  );

  const before = publishCalls.length;
  await socialPublishService.reconcile();
  await new Promise((resolve) => setTimeout(resolve, 400));
  check('reconcile مشبيعيد المحاولة على خطأ دائم', publishCalls.length === before, String(publishCalls.length - before));

  behaviours.WHATSAPP = () => ({ externalId: 'wa_ok', permalink: null });
  await socialPublishService.retry({ companyId: COMPANY, id: post.id });
  const healed = await waitFor(async () => {
    const again = await socialPublishService.getPost({ companyId: COMPANY, id: post.id });
    return again.status === 'PUBLISHED';
  });
  check('إعادة المحاولة اليدوية نجحت بعد الإصلاح', healed);
}

async function scenarioStats() {
  console.log('\n[7] الإحصاءات');

  const stats = await socialPublishService.stats({ companyId: COMPANY });
  check('total > 0', stats.total > 0, String(stats.total));
  check('published > 0', stats.published > 0, String(stats.published));
  check('byPlatform فيها بيانات', stats.byPlatform.length > 0, String(stats.byPlatform.length));
  const fb = stats.byPlatform.find((row) => row.platform === 'FACEBOOK');
  check('فيسبوك: عدد + منشور', fb && fb.count >= 1 && fb.published >= 1, JSON.stringify(fb));
}

async function scenarioTargetsList() {
  console.log('\n[8] قائمة الوجهات من التكاملات الموجودة');

  store.facebookPage.push({
    id: 'fbp_1',
    companyId: COMPANY,
    pageId: 'page_1',
    pageName: 'صفحة ماكس',
    instagramAccountId: 'ig_1',
    instagramAccountName: 'maxp.ig',
    status: 'connected',
    connectedAt: new Date(),
  });
  store.tikTokAccount.push({
    id: 'tta_1',
    companyId: COMPANY,
    openId: 'tt_1',
    displayName: 'maxp',
    status: 'connected',
  });
  store.telegramConfig.push({
    id: 'cfg_1',
    companyId: COMPANY,
    botToken: 'token',
    isActive: true,
    type: 'BOT',
  });
  store.telegramGroup.push({
    id: 'tgg_1',
    companyId: COMPANY,
    telegramId: '-100123',
    title: 'قناة ماكس',
    type: 'CHANNEL',
  });
  store.whatsAppSession.push({
    id: 'sess_1',
    companyId: COMPANY,
    name: 'رقم المبيعات',
    phoneNumber: '201234567890',
    status: 'CONNECTED',
  });
  store.whatsAppContact.push({
    id: 'wac_1',
    companyId: COMPANY,
    sessionId: 'sess_1',
    jid: '1203630@g.us',
    name: 'جروب العملاء',
    isGroup: true,
  });

  const blocks = await socialTargetsService.listTargets(COMPANY);
  const byPlatform = Object.fromEntries(blocks.map((block) => [block.platform, block]));

  check('6 منصات', blocks.length === 6, String(blocks.length));
  check('فيسبوك متاح', byPlatform.FACEBOOK.available && byPlatform.FACEBOOK.targets[0].ref === 'page_1');
  check('انستجرام متاح', byPlatform.INSTAGRAM.available && byPlatform.INSTAGRAM.targets[0].ref === 'ig_1');
  check('تيك توك متاح', byPlatform.TIKTOK.available);
  check('يوتيوب غير متاح + سبب', !byPlatform.YOUTUBE.available && Boolean(byPlatform.YOUTUBE.reason));
  check('تلجرام قناة متاحة بصيغة cfg|chat', byPlatform.TELEGRAM.available && byPlatform.TELEGRAM.targets[0].ref === 'cfg_1|-100123');
  check('واتساب: رقم + جروب', byPlatform.WHATSAPP.targets.length === 2);
  check(
    'واتساب الجروب بصيغة session|jid',
    byPlatform.WHATSAPP.targets.some((target) => target.ref === 'sess_1|1203630@g.us')
  );
}

/* ------------------------------------------------------------------ *
 * 5) Run
 * ------------------------------------------------------------------ */

(async () => {
  console.log('=== Social Publishing self-test ===');
  try {
    const postId = await scenarioImmediatePublish();
    await scenarioRetry(postId);
    await scenarioScheduling();
    await scenarioCancelAndDelete();
    await scenarioValidation();
    await scenarioStuckTargets();
    await scenarioPermissionError();
    await scenarioStats();
    await scenarioTargetsList();
  } catch (error) {
    failures.push(`uncaught: ${error.message}`);
    console.error('\nUNCAUGHT', error);
  }

  console.log(`\n=== ${passed} passed, ${failures.length} failed ===`);
  if (failures.length) {
    console.log(failures.map((item) => ` - ${item}`).join('\n'));
    process.exit(1);
  }
  process.exit(0);
})();
