/**
 * Platform readiness for real publishing.
 * Reports which credentials/connections exist per company and what is missing.
 * Never returns secret values: only booleans and configuration keys.
 */

const fs = require('fs');
const path = require('path');
const { getSharedPrismaClient } = require('../sharedDatabase');
const { getFacebookOAuthConfig } = require('../../config/facebookAppConfig');
const { PUBLIC_BASE } = require('./utils');
const tiktokOAuthService = require('../tiktok/tiktokOAuthService');
const youtubeOAuthService = require('../youtube/youtubeOAuthService');

const SETTINGS = {
  FACEBOOK: '/settings/facebook-oauth',
  INSTAGRAM: '/settings/instagram',
  TIKTOK: '/publishing/channels',
  YOUTUBE: '/youtube/publish',
  TELEGRAM: '/settings/telegram',
  WHATSAPP: '/whatsapp/settings',
};

function requirement(key, label, met, { critical = true, hint = null } = {}) {
  return { key, label, met: Boolean(met), critical, hint };
}

/** Pure helper (tested): readiness is the AND of every critical requirement. */
function summarize(requirements) {
  const critical = requirements.filter((item) => item.critical);
  const missing = critical.filter((item) => !item.met).map((item) => item.label);
  const warnings = requirements
    .filter((item) => !item.critical && !item.met)
    .map((item) => item.label);
  return {
    ready: missing.length === 0,
    missing,
    warnings,
    met: critical.filter((item) => item.met).length,
    total: critical.length,
  };
}

function platformPayload(platform, label, requirements, extra = {}) {
  return {
    platform,
    label,
    settingsPath: SETTINGS[platform],
    requirements,
    ...summarize(requirements),
    ...extra,
  };
}

async function safe(promise, fallback) {
  try {
    return await promise;
  } catch (error) {
    console.warn('[SOCIAL-READINESS]', error?.message || error);
    return fallback;
  }
}

function publicUrlIsHttps() {
  return /^https:\/\//i.test(String(PUBLIC_BASE || ''));
}

function publicUrlConfigured() {
  return Boolean(
    String(process.env.PUBLIC_APP_URL || process.env.BASE_URL || '').trim()
  );
}

function publicUrlOk() {
  return publicUrlIsHttps() && publicUrlConfigured();
}

function uploadsWritable() {
  const directory =
    process.env.UPLOAD_DIRECTORY ||
    process.env.UPLOAD_PATH ||
    path.resolve(__dirname, '../../uploads');
  try {
    fs.accessSync(directory, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

async function getReadiness(companyId) {
  const db = getSharedPrismaClient();
  const fbConfig = (() => {
    try {
      return getFacebookOAuthConfig();
    } catch {
      return { appId: '', appSecret: '' };
    }
  })();

  const [
    facebookPages,
    instagramPages,
    tiktokSettings,
    tiktokAccounts,
    youtubeSettings,
    youtubeAccounts,
    telegramBots,
    telegramGroups,
    whatsappSessions,
  ] = await Promise.all([
    safe(
      db.facebookPage.findMany({
        where: { companyId },
        select: { pageId: true, pageName: true, pageAccessToken: true, status: true },
      }),
      []
    ),
    safe(
      db.facebookPage.findMany({
        where: { companyId, instagramAccountId: { not: null } },
        select: { instagramAccountId: true, instagramAccountName: true, status: true },
      }),
      []
    ),
    safe(db.tikTokSettings.findUnique({ where: { companyId } }), null),
    safe(
      db.tikTokAccount.findMany({
        where: { companyId },
        select: { openId: true, displayName: true, scopes: true, status: true },
      }),
      []
    ),
    safe(db.youTubeSettings.findUnique({ where: { companyId } }), null),
    safe(
      db.youTubeAccount.findMany({
        where: { companyId },
        select: { channelId: true, channelTitle: true, scopes: true, status: true },
      }),
      []
    ),
    safe(
      db.telegramConfig.findMany({
        where: { companyId, isActive: true, type: 'BOT' },
        select: { id: true, botUsername: true, botToken: true },
      }),
      []
    ),
    safe(db.telegramGroup.count({ where: { companyId } }), 0),
    safe(
      db.whatsAppSession.findMany({
        where: { companyId },
        select: { id: true, name: true, phoneNumber: true, status: true },
      }),
      []
    ),
  ]);

  const connectedFacebookPages = facebookPages.filter(
    (page) => page.status === 'connected' || page.pageAccessToken
  );
  const connectedInstagram = instagramPages.filter((page) => page.instagramAccountId);

  const tiktokAppMode = tiktokOAuthService.getAppMode(tiktokSettings);
  const tiktokCredentials = await tiktokOAuthService.getResolvedCredentials(tiktokSettings);
  const tiktokClientKey = tiktokCredentials.clientId;
  const tiktokClientSecret = tiktokCredentials.clientSecret;
  const tiktokRedirect =
    tiktokCredentials.redirectUri || tiktokOAuthService.getRedirectUri();
  const tiktokAccount = tiktokAccounts.find((account) => account.status === 'connected') || null;
  const tiktokPublishScope = tiktokAccount
    ? tiktokOAuthService.hasPublishScope(tiktokAccount.scopes)
    : false;

  const youtubeAppMode = youtubeOAuthService.getAppMode(youtubeSettings);
  const youtubeCredentials = await youtubeOAuthService.getResolvedCredentials(youtubeSettings);
  const youtubeClientId = youtubeCredentials.clientId;
  const youtubeClientSecret = youtubeCredentials.clientSecret;
  const youtubeAccount = youtubeAccounts.find((account) => account.status === 'connected') || null;
  const youtubeUploadScope = youtubeAccount
    ? String(youtubeAccount.scopes || '').includes('youtube.upload')
    : false;
  const youtubeRedirect =
    youtubeCredentials.redirectUri ||
    youtubeSettings?.redirectUri ||
    process.env.YOUTUBE_REDIRECT_URI ||
    `${PUBLIC_BASE}/api/v1/youtube/auth/callback`;

  const telegramBot = telegramBots.find((bot) => bot.botToken) || null;
  const whatsappConnected = whatsappSessions.filter((session) => session.status === 'CONNECTED');
  const whatsappGroups = whatsappConnected.length
    ? await safe(
        db.whatsAppContact.count({
          where: {
            sessionId: { in: whatsappConnected.map((session) => session.id) },
            isGroup: true,
          },
        }),
        0
      )
    : 0;

  const globalChecks = [
    requirement('public_url', 'دومين عام HTTPS للوسائط (PUBLIC_APP_URL)', publicUrlOk(), {
      hint: PUBLIC_BASE,
    }),
    requirement('uploads', 'مجلد الرفع قابل للكتابة', uploadsWritable()),
    requirement(
      'cron',
      'جدولة النشر تعمل (SOCIAL_PUBLISH_CRON غير off)',
      process.env.SOCIAL_PUBLISH_CRON !== 'off',
      { critical: false }
    ),
  ];

  const platforms = [
    platformPayload(
      'FACEBOOK',
      'فيسبوك',
      [
        requirement('facebook_app', 'Meta App ID + Secret', Boolean(fbConfig.appId && fbConfig.appSecret), {
          hint: 'Super Admin → Facebook OAuth',
        }),
        requirement('facebook_page', 'صفحة فيسبوك مربوطة', connectedFacebookPages.length > 0, {
          hint: 'الإعدادات → ربط صفحة فيسبوك',
        }),
        requirement('facebook_token', 'توكن صفحة صالح', connectedFacebookPages.some((p) => p.pageAccessToken)),
        requirement('public_url', 'دومين عام HTTPS للوسائط', publicUrlOk()),
        requirement(
          'facebook_review',
          'صلاحيات النشر والتعليقات معتمدة من Meta (App Review)',
          false,
          { critical: false, hint: 'pages_manage_posts + pages_manage_engagement + pages_messaging' }
        ),
      ],
      {
        connected: connectedFacebookPages.length,
        accounts: connectedFacebookPages.map((page) => page.pageName || page.pageId),
        credentials: { appId: Boolean(fbConfig.appId), appSecret: Boolean(fbConfig.appSecret) },
      }
    ),
    platformPayload(
      'INSTAGRAM',
      'إنستجرام',
      [
        requirement('facebook_app', 'Meta App ID + Secret', Boolean(fbConfig.appId && fbConfig.appSecret)),
        requirement('instagram_account', 'حساب Instagram Business مرتبط بصفحة', connectedInstagram.length > 0, {
          hint: 'اربط الصفحة من إعدادات فيسبوك',
        }),
        requirement('public_url', 'دومين عام HTTPS للوسائط', publicUrlOk()),
        requirement('instagram_review', 'صلاحية instagram_content_publish معتمدة', false, {
          critical: false,
          hint: 'Meta App Review',
        }),
      ],
      {
        connected: connectedInstagram.length,
        accounts: connectedInstagram.map((page) => page.instagramAccountName || page.instagramAccountId),
        credentials: { appId: Boolean(fbConfig.appId), appSecret: Boolean(fbConfig.appSecret) },
      }
    ),
    platformPayload(
      'TIKTOK',
      'تيك توك',
      [
        requirement(
          'tiktok_key',
          tiktokAppMode === 'own' ? 'تطبيقك: TikTok Client Key' : 'تطبيق MaxP: TikTok Client Key',
          Boolean(tiktokClientKey),
          { hint: tiktokAppMode === 'own' ? 'من صفحة إعدادات القنوات' : 'TIKTOK_CLIENT_KEY على السيرفر' }
        ),
        requirement(
          'tiktok_secret',
          tiktokAppMode === 'own' ? 'تطبيقك: TikTok Client Secret' : 'تطبيق MaxP: TikTok Client Secret',
          Boolean(tiktokClientSecret)
        ),
        requirement('tiktok_redirect', 'TikTok Redirect URI مسجل بنفس القيمة', Boolean(tiktokRedirect), {
          hint: 'TIKTOK_REDIRECT_URI',
        }),
        requirement('tiktok_account', 'حساب TikTok مربوط للنشر', Boolean(tiktokAccount)),
        requirement('tiktok_publish_scope', 'صلاحية video.publish', tiktokPublishScope, {
          hint: 'أعد الربط بعد اعتماد الصلاحية',
        }),
        requirement('public_url', 'دومين عام HTTPS للفيديو', publicUrlOk()),
        requirement('tiktok_audit', 'TikTok App Audit / Content Posting API معتمد', false, {
          critical: false,
        }),
      ],
      {
        connected: tiktokAccount ? 1 : 0,
        accounts: tiktokAccount ? [tiktokAccount.displayName || tiktokAccount.openId] : [],
        appMode: tiktokAppMode,
        credentials: {
          clientKey: Boolean(tiktokClientKey),
          clientSecret: Boolean(tiktokClientSecret),
          redirectUri: tiktokRedirect,
          source: tiktokCredentials.source,
        },
        accountScopes: tiktokAccount?.scopes || null,
      }
    ),
    platformPayload(
      'YOUTUBE',
      'يوتيوب',
      [
        requirement(
          'youtube_client',
          youtubeAppMode === 'own' ? 'تطبيقك: Google OAuth Client ID' : 'تطبيق MaxP: Google OAuth Client ID',
          Boolean(youtubeClientId),
          { hint: youtubeAppMode === 'own' ? 'إعدادات يوتيوب' : 'YOUTUBE_CLIENT_ID على السيرفر' }
        ),
        requirement(
          'youtube_secret',
          youtubeAppMode === 'own' ? 'تطبيقك: Google OAuth Client Secret' : 'تطبيق MaxP: Google OAuth Client Secret',
          Boolean(youtubeClientSecret)
        ),
        requirement('youtube_redirect', 'Redirect URI مسجل في Google Cloud', Boolean(youtubeRedirect)),
        requirement('youtube_account', 'قناة يوتيوب مربوطة', Boolean(youtubeAccount)),
        requirement('youtube_scope', 'صلاحية youtube.upload', youtubeUploadScope),
        ...(youtubeAppMode === 'platform'
          ? [
              requirement(
                'youtube_quota',
                'Quota تطبيق MaxP مشترك (~100 رفعة/يوم)',
                false,
                {
                  critical: false,
                  hint: 'للعملاء الكبار: استخدم تطبيقك الخاص أو اطلب رفع Quota',
                }
              ),
            ]
          : []),
        requirement('youtube_api', 'YouTube Data API v3 مفعّل + Quota', false, {
          critical: false,
          hint: 'Google Cloud Console',
        }),
      ],
      {
        connected: youtubeAccount ? 1 : 0,
        accounts: youtubeAccount ? [youtubeAccount.channelTitle || youtubeAccount.channelId] : [],
        appMode: youtubeAppMode,
        credentials: {
          clientId: Boolean(youtubeClientId),
          clientSecret: Boolean(youtubeClientSecret),
          redirectUri: youtubeRedirect,
          source: youtubeCredentials.source,
        },
      }
    ),
    platformPayload(
      'TELEGRAM',
      'تليجرام',
      [
        requirement('telegram_bot', 'بوت تليجرام نشط', Boolean(telegramBot), {
          hint: 'BotFather → التوكن في إعدادات تليجرام',
        }),
        requirement('telegram_target', 'قناة/جروب متاح للبوت', telegramGroups > 0, {
          hint: 'أضف البوت مشرفاً ثم استورد الجروب',
        }),
        requirement('telegram_admin', 'البوت مشرف في القناة/الجروب', false, {
          critical: false,
          hint: 'تحقق يدوي من إعدادات تليجرام',
        }),
      ],
      {
        connected: telegramBot ? 1 : 0,
        accounts: telegramBot ? [telegramBot.botUsername || telegramBot.id] : [],
        groups: telegramGroups,
      }
    ),
    platformPayload(
      'WHATSAPP',
      'واتساب',
      [
        requirement('whatsapp_session', 'جلسة واتساب متصلة', whatsappConnected.length > 0, {
          hint: 'امسح QR أو استخدم كود الاقتران',
        }),
        requirement('whatsapp_target', 'رقم/جروب متاح للإرسال', whatsappConnected.length > 0, {
          hint: 'الجلسة المتصلة توفر رقمها تلقائياً',
        }),
        requirement('whatsapp_groups', 'جروبات واتساب مستوردة', whatsappGroups > 0, {
          critical: false,
        }),
        requirement('whatsapp_official', 'Meta Cloud API الرسمي (اختياري)', false, {
          critical: false,
          hint: 'الوضع الحالي Baileys غير رسمي',
        }),
      ],
      {
        connected: whatsappConnected.length,
        accounts: whatsappConnected.map(
          (session) => session.name || session.phoneNumber || session.id
        ),
        groups: whatsappGroups,
      }
    ),
  ];

  return {
    global: {
      publicUrl: PUBLIC_BASE,
      requirements: globalChecks,
      ...summarize(globalChecks),
    },
    platforms,
  };
}

module.exports = {
  getReadiness,
  summarize,
  requirement,
};
