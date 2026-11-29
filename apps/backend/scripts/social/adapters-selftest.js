/**
 * Social Publishing — adapter contract test (no network, no DB).
 * Run: node scratch/social-adapters-selftest.js
 *
 * Verifies the exact HTTP requests each adapter builds, and that local upload
 * paths are turned into public URLs (what Meta / TikTok require).
 */

const path = require('path');
const Module = require('module');

const BACKEND = path.join(__dirname, '..', '..');
const SOCIAL = path.join(BACKEND, 'services', 'social');

process.env.PUBLIC_APP_URL = 'https://staging.maxp.online';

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

/* ---------------- stubs ---------------- */

const httpCalls = [];
const fakeAxios = {
  async post(url, data) {
    httpCalls.push({ url, data });
    if (url.includes('graph.facebook.com')) return { data: { id: 'fb_post_1', post_id: 'fb_post_1' } };
    if (url.includes('api.telegram.org')) return { data: { ok: true, result: { message_id: 77 } } };
    return { data: {} };
  },
  async get(url) {
    httpCalls.push({ url });
    return { data: {} };
  },
};

const dbRows = {
  facebookPage: [
    {
      id: 'p1',
      companyId: 'cmp',
      pageId: 'page_9',
      pageName: 'صفحة',
      pageAccessToken: 'page_token',
      instagramAccountId: 'ig_9',
      instagramAccountName: 'maxp.ig',
      status: 'connected',
    },
  ],
  youTubeAccount: [{ id: 'yt1', companyId: 'cmp', channelId: 'UC_1', channelTitle: 'قناة' }],
  youTubeSettings: [{ companyId: 'cmp', defaultPrivacy: 'public', defaultCategoryId: '22' }],
  youTubeVideo: [],
  telegramConfig: [{ id: 'cfg_1', companyId: 'cmp', botToken: 'BOT_TOKEN', isActive: true, type: 'BOT' }],
  tikTokAccount: [{ id: 'tt1', companyId: 'cmp', openId: 'open_1', displayName: 'maxp' }],
};

const fakePrisma = {
  facebookPage: {
    async findFirst({ where }) {
      return dbRows.facebookPage.find((row) => row.companyId === where.companyId && (!where.pageId || row.pageId === where.pageId)) || null;
    },
  },
  youTubeAccount: {
    async findFirst({ where }) {
      return dbRows.youTubeAccount.find((row) => row.channelId === where.channelId) || null;
    },
  },
  youTubeSettings: { async findUnique() { return dbRows.youTubeSettings[0]; } },
  youTubeVideo: {
    async create({ data }) {
      const row = { id: 'ytv_1', ...data };
      dbRows.youTubeVideo.push(row);
      return row;
    },
    async update({ where, data }) {
      const row = dbRows.youTubeVideo.find((item) => item.id === where.id);
      Object.assign(row, data);
      return row;
    },
  },
  telegramConfig: {
    async findFirst({ where }) {
      return dbRows.telegramConfig.find((row) => row.id === where.id) || null;
    },
  },
  tikTokAccount: {
    async findFirst({ where }) {
      return dbRows.tikTokAccount.find((row) => row.openId === where.openId) || null;
    },
  },
};

const stubModules = {
  axios: fakeAxios,
  '../../sharedDatabase': { getSharedPrismaClient: () => fakePrisma },
  '../../../config/metaApi': { getMetaGraphApiVersion: () => 'v21.0' },
};

const instagramCalls = [];
const stubInstagram = {
  InstagramError: class extends Error {},
  async resolveInstagramTarget() {
    return { igId: 'ig_9', igUsername: 'maxp.ig', pageAccessToken: 'page_token' };
  },
  async createPublishContainer(target, options) {
    instagramCalls.push({ step: 'container', options });
    return { containerId: 'container_1' };
  },
  async waitForContainer() {
    instagramCalls.push({ step: 'wait' });
    return { status_code: 'FINISHED' };
  },
  async publishContainer() {
    instagramCalls.push({ step: 'publish' });
    return { mediaId: 'ig_media_1' };
  },
};

const tiktokCalls = [];
const youtubeCalls = [];
const whatsappCalls = [];

const originalLoad = Module._load;
Module._load = function patched(request, parent, isMain) {
  if (request === 'axios') return fakeAxios;
  if (request.endsWith('sharedDatabase')) return { getSharedPrismaClient: () => fakePrisma };
  if (request.endsWith('config/metaApi')) return { getMetaGraphApiVersion: () => 'v21.0' };
  if (request.endsWith('facebookSystemUserTokenService')) {
    return { resolveSystemUserPageToken: async () => 'system_user_token' };
  }
  if (request.endsWith('instagramGraphService')) return stubInstagram;
  if (request.endsWith('tiktok/tiktokOAuthService')) {
    return { async getAccount() { return dbRows.tikTokAccount[0]; } };
  }
  if (request.endsWith('tiktok/tiktokPublishService')) {
    return {
      async initPublish(args) {
        tiktokCalls.push(args);
        return { id: 'ttpost_1', publishId: 'publish_1' };
      },
    };
  }
  if (request.endsWith('youtube/youtubePublishService')) {
    return {
      async assertUploadAllowed() {},
      async initUpload(args) {
        youtubeCalls.push(args);
        return { youtubeVideoId: 'yt_video_1', status: 'PROCESSING' };
      },
    };
  }
  if (request.endsWith('whatsapp/WhatsAppMessageHandler')) {
    return {
      async sendText(sessionId, jid, text) {
        whatsappCalls.push({ kind: 'text', sessionId, jid, text });
        return { key: { id: 'wa_text_1' } };
      },
      async sendImage(sessionId, jid, url, caption) {
        whatsappCalls.push({ kind: 'image', sessionId, jid, url, caption });
        return { key: { id: 'wa_img_1' } };
      },
      async sendVideo(sessionId, jid, url, caption) {
        whatsappCalls.push({ kind: 'video', sessionId, jid, url, caption });
        return { key: { id: 'wa_vid_1' } };
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const facebook = require(path.join(SOCIAL, 'adapters', 'facebookAdapter.js'));
const instagram = require(path.join(SOCIAL, 'adapters', 'instagramAdapter.js'));
const tiktok = require(path.join(SOCIAL, 'adapters', 'tiktokAdapter.js'));
const youtube = require(path.join(SOCIAL, 'adapters', 'youtubeAdapter.js'));
const telegram = require(path.join(SOCIAL, 'adapters', 'telegramAdapter.js'));
const whatsapp = require(path.join(SOCIAL, 'adapters', 'whatsappAdapter.js'));

const basePost = { body: 'سعر خاص', linkUrl: null, mediaUrls: [] };

/* ---------------- scenarios ---------------- */

async function run() {
  console.log('=== Adapter contract self-test ===');

  console.log('\n[1] فيسبوك');
  httpCalls.length = 0;
  await facebook.publish({
    companyId: 'cmp',
    target: { targetRef: 'page_9', targetName: 'صفحة' },
    post: { ...basePost },
  });
  check('نص فقط -> POST /feed', httpCalls[0].url.endsWith('/page_9/feed'), httpCalls[0].url);
  check('message موجود', httpCalls[0].data.message === 'سعر خاص');
  check('بيستخدم system user token', httpCalls[0].data.access_token === 'system_user_token');

  httpCalls.length = 0;
  await facebook.publish({
    companyId: 'cmp',
    target: { targetRef: 'page_9' },
    post: { ...basePost, mediaUrls: ['/uploads/media/a.jpg'] },
  });
  check('صورة واحدة -> POST /photos', httpCalls[0].url.endsWith('/page_9/photos'));
  check('الصورة بقت رابط عام', httpCalls[0].data.url === 'https://staging.maxp.online/uploads/media/a.jpg', httpCalls[0].data.url);
  check('caption = نص المنشور', httpCalls[0].data.caption === 'سعر خاص');

  httpCalls.length = 0;
  await facebook.publish({
    companyId: 'cmp',
    target: { targetRef: 'page_9' },
    post: { ...basePost, mediaUrls: ['/uploads/media/a.mp4'] },
  });
  check('فيديو -> POST /videos', httpCalls[0].url.endsWith('/page_9/videos'));
  check('file_url رابط عام', String(httpCalls[0].data.file_url).startsWith('https://staging.maxp.online/'));

  httpCalls.length = 0;
  await facebook.publish({
    companyId: 'cmp',
    target: { targetRef: 'page_9' },
    post: { ...basePost, mediaUrls: ['/uploads/media/1.jpg', '/uploads/media/2.jpg'] },
  });
  const photoUploads = httpCalls.filter((call) => call.url.endsWith('/photos'));
  const feedPost = httpCalls.find((call) => call.url.endsWith('/feed'));
  check('ألبوم: رفع صورتين unpublished', photoUploads.length === 2 && photoUploads.every((call) => call.data.published === false));
  check('ألبوم: feed مع attached_media', Boolean(feedPost) && feedPost.data.attached_media.length === 2);

  console.log('\n[2] انستجرام');
  instagramCalls.length = 0;
  const igVideo = await instagram.publish({
    companyId: 'cmp',
    target: { targetRef: 'ig_9' },
    post: { ...basePost, mediaUrls: ['/uploads/media/reel.mp4'] },
  });
  check('فيديو -> REELS', instagramCalls[0].options.mediaType === 'REELS', JSON.stringify(instagramCalls[0].options));
  check('الفيديو رابط عام', instagramCalls[0].options.videoUrl.startsWith('https://staging.maxp.online/'));
  check('ترتيب container -> wait -> publish', instagramCalls.map((c) => c.step).join(',') === 'container,wait,publish');
  check('externalId من mediaId', igVideo.externalId === 'ig_media_1', String(igVideo.externalId));

  instagramCalls.length = 0;
  await instagram.publish({
    companyId: 'cmp',
    target: { targetRef: 'ig_9' },
    post: { ...basePost, mediaUrls: ['/uploads/media/1.jpg', '/uploads/media/2.jpg'] },
  });
  check('صورتين -> CAROUSEL', instagramCalls[0].options.mediaType === 'CAROUSEL');

  let igNoMedia = null;
  try {
    await instagram.publish({ companyId: 'cmp', target: { targetRef: 'ig_9' }, post: { ...basePost } });
  } catch (error) {
    igNoMedia = error.message;
  }
  check('بدون ميديا -> خطأ واضح', /صورة أو فيديو/.test(igNoMedia || ''), String(igNoMedia));

  console.log('\n[3] تيك توك');
  tiktokCalls.length = 0;
  await tiktok.publish({
    companyId: 'cmp',
    target: { targetRef: 'open_1' },
    post: { ...basePost, mediaUrls: ['/uploads/media/a.mp4'] },
  });
  check('بيستخدم inPublish مع رابط عام', tiktokCalls[0].videoUrl === 'https://staging.maxp.online/uploads/media/a.mp4', tiktokCalls[0].videoUrl);
  check('privacy = PUBLIC_TO_EVERYONE', tiktokCalls[0].privacyLevel === 'PUBLIC_TO_EVERYONE');
  let ttError = null;
  try {
    await tiktok.publish({
      companyId: 'cmp',
      target: { targetRef: 'open_1' },
      post: { ...basePost, mediaUrls: ['/uploads/media/a.jpg'] },
    });
  } catch (error) {
    ttError = error.message;
  }
  check('بدون فيديو -> خطأ واضح', /فيديو/.test(ttError || ''), String(ttError));

  console.log('\n[4] يوتيوب');
  youtubeCalls.length = 0;
  dbRows.youTubeVideo.length = 0;
  const ytResult = await youtube.publish({
    companyId: 'cmp',
    target: { targetRef: 'UC_1' },
    post: { body: 'عنوان الفيديو\nسطر تاني', linkUrl: null, mediaUrls: ['/uploads/media/a.mp4'] },
  });
  check('اتعمل صف youTubeVideo', dbRows.youTubeVideo.length === 1);
  check('mediaUrl محلي (مش رابط)', dbRows.youTubeVideo[0].mediaUrl === '/uploads/media/a.mp4', String(dbRows.youTubeVideo[0].mediaUrl));
  check('العنوان = أول سطر', dbRows.youTubeVideo[0].title === 'عنوان الفيديو', String(dbRows.youTubeVideo[0].title));
  check('privacy من إعدادات الشركة', dbRows.youTubeVideo[0].privacyStatus === 'public');
  check('بيرفع فورًا عبر initUpload', youtubeCalls.length === 1);
  check('externalId = youtubeVideoId', ytResult.externalId === 'yt_video_1');

  console.log('\n[5] تلجرام');
  httpCalls.length = 0;
  await telegram.publish({
    companyId: 'cmp',
    target: { targetRef: 'cfg_1|-100123' },
    post: { ...basePost, mediaUrls: [] },
  });
  check('نص -> sendMessage', httpCalls[0].url.endsWith('/sendMessage'), httpCalls[0].url);
  check('chat_id صحيح', httpCalls[0].data.chat_id === '-100123');
  check('permalink للقناة', Boolean(httpCalls[0].url));

  httpCalls.length = 0;
  const tgMedia = await telegram.publish({
    companyId: 'cmp',
    target: { targetRef: 'cfg_1|-100123' },
    post: { ...basePost, mediaUrls: ['/uploads/media/a.mp4'] },
  });
  check('فيديو -> sendVideo', httpCalls[0].url.endsWith('/sendVideo'));
  check('video رابط عام', httpCalls[0].data.video.startsWith('https://staging.maxp.online/'));
  check('externalId = message_id', tgMedia.externalId === '77');

  httpCalls.length = 0;
  await telegram.publish({
    companyId: 'cmp',
    target: { targetRef: 'cfg_1|-100123' },
    post: { ...basePost, mediaUrls: ['/uploads/media/a.jpg'] },
  });
  check('صورة -> sendPhoto', httpCalls[0].url.endsWith('/sendPhoto'));

  console.log('\n[6] واتساب');
  whatsappCalls.length = 0;
  await whatsapp.publish({
    target: { targetRef: 'sess_1|1203630@g.us' },
    post: { ...basePost, mediaUrls: [] },
  });
  check('نص -> sendText على الجروب', whatsappCalls[0].kind === 'text' && whatsappCalls[0].jid === '1203630@g.us');

  whatsappCalls.length = 0;
  await whatsapp.publish({
    target: { targetRef: 'sess_1|1203630@g.us' },
    post: { ...basePost, mediaUrls: ['/uploads/media/a.jpg'] },
  });
  check('صورة -> sendImage برابط عام', whatsappCalls[0].kind === 'image' && whatsappCalls[0].url.startsWith('https://staging.maxp.online/'));

  whatsappCalls.length = 0;
  await whatsapp.publish({
    target: { targetRef: 'sess_1|1203630@g.us' },
    post: { ...basePost, mediaUrls: ['/uploads/media/a.mp4'] },
  });
  check('فيديو -> sendVideo', whatsappCalls[0].kind === 'video');

  let waError = null;
  try {
    await whatsapp.publish({ target: { targetRef: 'broken' }, post: { ...basePost } });
  } catch (error) {
    waError = error.message;
  }
  check('هدف غير صالح -> خطأ واضح', /غير صالح/.test(waError || ''), String(waError));

  console.log(`\n=== ${passed} passed, ${failures.length} failed ===`);
  if (failures.length) {
    console.log(failures.map((item) => ` - ${item}`).join('\n'));
    process.exit(1);
  }
  process.exit(0);
}

run().catch((error) => {
  console.error('UNCAUGHT', error);
  process.exit(1);
});
