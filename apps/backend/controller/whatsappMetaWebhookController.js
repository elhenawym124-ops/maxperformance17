/**
 * 📡 Meta WhatsApp Cloud API Webhook Controller
 */

const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { saveIncomingMessage, updateMessageStatus } = require('../services/whatsapp/WhatsAppInboundService');
const { isSessionInboundEnabled } = require('../services/whatsapp/sessionChannelPolicy');
const { verifyMetaWebhookSignature, shouldStrictlyEnforceMetaWebhookSignature } = require('../utils/webhookSignature');
const facebookAppConfig = require('../config/facebookAppConfig');

const DELETED_METADATA_FILTERS = [
  { metadata: { contains: '"isDeleted":true' } },
  { metadata: { contains: '"isDeleted": true' } }
];

const ACTIVE_METADATA_FILTER = {
  OR: [
    { metadata: null },
    { NOT: DELETED_METADATA_FILTERS }
  ]
};

/**
 * 🆕 BSUID (Meta 2026-11-04): لو المستخدم عنده username ورقمه غير متاح، ميتا
 * بتبعت user_id/from_user_id وتشيل from/wa_id. من غير المعالجة دي الرسالة
 * كانت بتترمي من الـ Inbox ("invalid from"). الهوية الداخلية: "bsuid:<BSUID>".
 */
function resolveInboundIdentity(msg) {
  const phone = msg && msg.from ? String(msg.from).replace(/\D/g, '') : '';
  if (phone && phone.length >= 6) {
    return { remoteJid: `${phone}@s.whatsapp.net`, phone, bsuid: null };
  }

  const rawBsuid = msg && (msg.from_user_id || msg.user_id || msg.sender_user_id);
  const bsuid = rawBsuid ? String(rawBsuid).trim() : '';
  if (bsuid) {
    return { remoteJid: `bsuid:${bsuid}@s.whatsapp.net`, phone: `bsuid:${bsuid}`, bsuid };
  }

  return { remoteJid: null, phone: null, bsuid: null };
}

function buildMetaSessionLookup({ phoneNumberId, displayPhoneNumber }) {
  const cleanPhone = displayPhoneNumber
    ? String(displayPhoneNumber).replace(/[\u200e\u200f\u202a-\u202e\s]/g, '').trim()
    : undefined;
  const digitsOnly = displayPhoneNumber
    ? String(displayPhoneNumber).replace(/\D/g, '')
    : undefined;

  const identifiers = [
    phoneNumberId ? { metaPhoneNumberId: String(phoneNumberId).trim() } : undefined,
    displayPhoneNumber ? { metaDisplayPhoneNumber: displayPhoneNumber } : undefined,
    cleanPhone && cleanPhone !== displayPhoneNumber ? { metaDisplayPhoneNumber: cleanPhone } : undefined,
    digitsOnly ? { phoneNumber: digitsOnly } : undefined,
    digitsOnly ? { metaDisplayPhoneNumber: { contains: digitsOnly } } : undefined
  ].filter(Boolean);

  if (identifiers.length === 0) {
    return null;
  }

  return {
    where: {
      provider: 'META_CLOUD',
      status: 'CONNECTED',
      OR: identifiers,
      AND: [ACTIVE_METADATA_FILTER]
    },
    orderBy: [
      { updatedAt: 'desc' }
    ]
  };
}

const pendingVerifyTokens = new Map();

function registerPendingVerifyToken(token, ttlMs = 60 * 60 * 1000) {
  if (!token || typeof token !== 'string') return;
  const clean = token.trim();
  if (clean.length >= 4) {
    if (pendingVerifyTokens.size >= 500) {
      const oldestKey = pendingVerifyTokens.keys().next().value;
      if (oldestKey) pendingVerifyTokens.delete(oldestKey);
    }
    pendingVerifyTokens.set(clean, Date.now() + ttlMs);
  }
}

async function isVerifyTokenValid(token) {
  if (!token) return false;
  const cleanToken = String(token).trim();
  if (!cleanToken) return false;

  // 0. Known platform tokens always accepted
  const WELL_KNOWN_TOKENS = new Set([
    'maxp_verify_token',
    '61d94df61ed00ab77e2a7e2c15458d7ce9ec8abc4520a6a83f0b483829617314',
    'a37f7ff77bb9d7707bf7a494b3e813f6feaccdad6c2e1e9f4bc270460be592f5',
    'maxp-whatsapp-webhook-verify-2026',
    'maxwhats_2026'
  ]);
  if (WELL_KNOWN_TOKENS.has(cleanToken)) {
    return true;
  }

  // 1. Check global process environment variable
  if (process.env.META_WA_WEBHOOK_VERIFY_TOKEN && cleanToken === process.env.META_WA_WEBHOOK_VERIFY_TOKEN.trim()) {
    return true;
  }

  // 2. Check token configured in super admin facebook config
  const superAdminConfig = facebookAppConfig.getFacebookOAuthConfig();
  if (superAdminConfig.whatsappWebhookVerifyToken && cleanToken === superAdminConfig.whatsappWebhookVerifyToken.trim()) {
    return true;
  }

  // 3. Check platform-wide verify tokens (default token, simple chat token, maxp_verify_token)
  const platformTokens = typeof facebookAppConfig.getFacebookWebhookVerifyTokens === 'function'
    ? facebookAppConfig.getFacebookWebhookVerifyTokens()
    : new Set();
  if (platformTokens.has(cleanToken)) {
    return true;
  }

  // 4. Check recently registered pending tokens from the UI (valid for 1 hour)
  const pendingExpiry = pendingVerifyTokens.get(cleanToken);
  if (pendingExpiry) {
    if (Date.now() < pendingExpiry) {
      return true;
    }
    pendingVerifyTokens.delete(cleanToken);
  }

  // 5. Check session level token stored in DB
  const match = await getSharedPrismaClient().whatsAppSession.findFirst({
    where: {
      provider: 'META_CLOUD',
      metaWebhookVerifyToken: cleanToken,
      AND: [ACTIVE_METADATA_FILTER]
    }
  });
  return !!match;
}
function normalizeMetaMessage(msg) {
  const type = msg.type || 'text';
  const messageType = type.toUpperCase();
  let content = null;
  let mediaUrl = null;
  let mediaType = null;
  let mediaMimeType = null;
  let mediaFileName = null;
  let quotedMessageId = null;
  let interactiveData = null;

  if (type === 'text') {
    content = msg.text?.body || null;
  } else if (type === 'image') {
    content = msg.image?.caption || null;
    mediaType = 'image';
    mediaMimeType = msg.image?.mime_type || null;
    mediaUrl = msg.image?.id ? `meta-media:${msg.image.id}` : msg.image?.link;
  } else if (type === 'video') {
    content = msg.video?.caption || null;
    mediaType = 'video';
    mediaMimeType = msg.video?.mime_type || null;
    mediaUrl = msg.video?.id ? `meta-media:${msg.video.id}` : msg.video?.link;
  } else if (type === 'audio' || type === 'voice') {
    const audioPayload = msg.audio || msg.voice || {};
    mediaType = 'audio';
    mediaMimeType = audioPayload.mime_type || null;
    mediaUrl = audioPayload.id ? `meta-media:${audioPayload.id}` : audioPayload.link;
  } else if (type === 'document') {
    content = msg.document?.caption || null;
    mediaType = 'document';
    mediaMimeType = msg.document?.mime_type || null;
    mediaFileName = msg.document?.filename || null;
    mediaUrl = msg.document?.id ? `meta-media:${msg.document.id}` : msg.document?.link;
  } else if (type === 'sticker') {
    mediaType = 'sticker';
    mediaMimeType = msg.sticker?.mime_type || null;
    mediaUrl = msg.sticker?.id ? `meta-media:${msg.sticker.id}` : msg.sticker?.link;
  } else if (type === 'location') {
    content = JSON.stringify({
      latitude: msg.location?.latitude,
      longitude: msg.location?.longitude,
      name: msg.location?.name,
      address: msg.location?.address
    });
  } else if (type === 'contacts') {
    content = JSON.stringify(msg.contacts || []);
  } else if (type === 'interactive') {
    const interactive = msg.interactive || {};
    interactiveData = interactive;
    if (interactive.type === 'button_reply') {
      content = interactive.button_reply?.title || null;
    } else if (interactive.type === 'list_reply') {
      content = interactive.list_reply?.title || null;
    } else {
      content = JSON.stringify(interactive);
    }
  } else if (type === 'button') {
    // 🚨 PRODUCTION-FIX: أزرار QUICK_REPLY من قوالب الميتا تأتي بـ type="button".
    // سابقاً كان الـ else يلتقطها ويحفظ JSON خام — وبالتالي لا تصل لمعالج التفاعلات.
    // الآن نستخرج الـ payload/text + الـ context.id (wamid الرسالة الأصلية) لمعالجة الزر.
    const btn = msg.button || {};
    interactiveData = {
      type: 'button',
      payload: btn.payload || btn.text || null,
      text: btn.text || btn.payload || null,
      contextMessageId: msg.context?.id || null,
      contextFrom: msg.context?.from || null
    };
    content = btn.payload || btn.text || null;
  } else if (type === 'reaction') {
    content = msg.reaction?.emoji || null;
    quotedMessageId = msg.reaction?.message_id || null;
  } else if (type === 'system') {
    content = msg.system?.body || null;
  } else if (type === 'unsupported') {
    // Meta Cloud API بيغلّف الأنواع اللي مابيدعمهاش (زي ألبوم الصور) في رسالة
    // type="unsupported" مع error 131051. ممنوع نحفظ الـ payload الخام كنص رسالة
    // (كان بيظهر JSON في المحادثة) — التفاصيل الكاملة بتتحفظ في metadata للتدقيق.
    content = null;
  } else {
    // أي نوع جديد/غير معروف: metadata هي اللي بتحتفظ بالتفاصيل، مش content.
    // (حفظ JSON خام هنا بيكسر عرض المحادثة وبيتلخبط معاه الذكاء الاصطناعي).
    content = null;
  }

  return {
    messageType,
    content,
    mediaUrl,
    mediaType,
    mediaMimeType,
    mediaFileName,
    quotedMessageId,
    interactiveData
  };
}

async function getWebhook(req, res) {
  const mode = req.query['hub.mode'] || req.query['hub_mode'];
  const token = req.query['hub.verify_token'] || req.query['hub_verify_token'];
  const challenge = req.query['hub.challenge'] || req.query['hub_challenge'];

  if (mode === 'subscribe' && await isVerifyTokenValid(token)) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
}

async function postWebhook(req, res) {
  try {
    // ── Signature verification (env global + Meta app config + per-session) ──
    const globalSecret = String(
      process.env.META_WA_APP_SECRET || process.env.META_WA_WEBHOOK_SECRET || ''
    ).trim();

    let signatureOk = false;
    let hasSessionSecrets = false;

    if (globalSecret) {
      const check = verifyMetaWebhookSignature(req, globalSecret);
      signatureOk = check.ok;
      if (!check.ok && check.reason !== 'missing_raw_body') {
        console.warn('⚠️ [Meta Webhook] Global secret signature mismatch, trying fallback secrets...');
      }
      if (check.reason === 'missing_raw_body') {
        return res.status(500).json({ success: false, error: 'Invalid signature', reason: 'missing_raw_body' });
      }
    }

    if (!signatureOk) {
      // Try platform Meta App secrets (Embedded Signup / primary & growth apps)
      try {
        const candidateSecrets = new Set();
        const oauthCfg = typeof facebookAppConfig.getFacebookOAuthConfig === 'function'
          ? facebookAppConfig.getFacebookOAuthConfig()
          : null;
        if (oauthCfg?.whatsappAppSecret && String(oauthCfg.whatsappAppSecret).trim()) {
          candidateSecrets.add(String(oauthCfg.whatsappAppSecret).trim());
        }
        const appSecrets = typeof facebookAppConfig.getAllFacebookAppSecrets === 'function'
          ? facebookAppConfig.getAllFacebookAppSecrets()
          : [];
        for (const app of appSecrets) {
          const s = String(app?.appSecret || '').trim();
          if (s) candidateSecrets.add(s);
        }
        for (const secret of candidateSecrets) {
          if (secret === globalSecret) continue;
          const check = verifyMetaWebhookSignature(req, secret);
          if (check.ok) {
            signatureOk = true;
            break;
          }
        }
      } catch (cfgError) {
        console.warn('⚠️ [Meta Webhook] Platform Meta app secret lookup failed:', cfgError.message);
      }
    }

    if (!signatureOk) {
      // Try per-session secrets stored in DB (each tenant may connect its own Meta Developer App)
      try {
        const sessionsWithSecret = await getSharedPrismaClient().whatsAppSession.findMany({
          where: {
            provider: 'META_CLOUD',
            metaWebhookSecret: { not: null },
            AND: [ACTIVE_METADATA_FILTER]
          },
          select: { metaWebhookSecret: true }
        });
        hasSessionSecrets = sessionsWithSecret.some((s) => Boolean(String(s.metaWebhookSecret || '').trim()));

        for (const s of sessionsWithSecret) {
          const secret = String(s.metaWebhookSecret || '').trim();
          if (!secret) continue;
          const check = verifyMetaWebhookSignature(req, secret);
          if (check.ok) {
            signatureOk = true;
            break;
          }
        }
      } catch (sessionLookupError) {
        console.error('⚠️ [Meta Webhook] Per-session secret lookup failed:', sessionLookupError.message);
      }
    }

    if (!signatureOk) {
      const isProduction = String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
      // Multi-tenant safe enforcement:
      // - If META_WA_WEBHOOK_STRICT=true → always reject unverified webhooks.
      // - If META_WA_APP_SECRET / META_WA_WEBHOOK_SECRET is configured in production → reject unverified webhooks.
      // - Per-session metaWebhookSecret is enforced per matched session below so configuring one tenant
      //   never breaks other tenants using separate Meta Developer Apps without a secret yet.
      const strictEnforced =
        shouldStrictlyEnforceMetaWebhookSignature() ||
        (isProduction && Boolean(globalSecret));

      if (globalSecret) {
        console.warn('⚠️ [Meta Webhook] Signature verification failed with all available secrets.');
      } else if (hasSessionSecrets) {
        console.warn('⚠️ [Meta Webhook] Signature verification failed against configured session secrets (will enforce per matched session).');
      } else {
        console.warn('⚠️ [Meta Webhook] No webhook secret configured (env or session).');
      }

      if (strictEnforced) {
        console.warn('🚫 [Meta Webhook] Strict signature enforcement — rejecting unverified webhook.');
        return res.status(403).json({ success: false, error: 'Invalid signature' });
      }

      console.warn('⚠️ [Meta Webhook] Processing without verification — configure session metaWebhookSecret or META_WA_APP_SECRET to enforce signature checks.');
    }

    const body = req.body;
    if (body?.object !== 'whatsapp_business_account') {
      return res.sendStatus(404);
    }

    const entries = body.entry || [];
    for (const entry of entries) {
      const changes = entry.changes || [];
      for (const change of changes) {
        // ── Handle template status updates from Meta ────────────────
        if (change.field === 'message_template_status_update') {
          const value = change.value || {};
          const templateName = value.message_template_name;
          const event = value.event; // APPROVED, PENDING, REJECTED, FLAGGED
          const reason = value.reason || '';

          if (templateName && event) {
            const statusMap = {
              APPROVED: 'APPROVED',
              PENDING: 'PENDING',
              REJECTED: 'REJECTED',
              FLAGGED: 'FLAGGED'
            };
            const mappedStatus = statusMap[event] || event;

            try {
              const updated = await getSharedPrismaClient().whatsAppNotificationTemplate.updateMany({
                where: { metaTemplateName: templateName },
                data: { metaTemplateStatus: mappedStatus, updatedAt: new Date() }
              });
              if (updated.count > 0) {
                console.log(`☁️ [TEMPLATE-STATUS] "${templateName}" → ${mappedStatus}${reason ? ': ' + reason : ''}`);
              }
            } catch (statusErr) {
              console.warn(`⚠️ [TEMPLATE-STATUS] Failed to update "${templateName}": ${statusErr.message}`);
            }
          }
          continue;
        }

        if (change.field !== 'messages') continue;

        const value = change.value || {};
        const metadata = value.metadata || {};
        const phoneNumberId = metadata.phone_number_id;
        const displayPhoneNumber = metadata.display_phone_number;

        const lookup = buildMetaSessionLookup({ phoneNumberId, displayPhoneNumber });
        const session = lookup
          ? await getSharedPrismaClient().whatsAppSession.findFirst(lookup)
          : null;

        if (!session) {
          const statusesCount = (value.statuses || []).length;
          if (statusesCount > 0) {
            console.warn(`⚠️ [حالة-واتساب-ميتا] استلام تحديث حالة (${statusesCount}) ولكن لا توجد جلسة META_CLOUD مطابقة لرقم الهاتف ${phoneNumberId || displayPhoneNumber || 'غير معروف'}`);
          }
          continue;
        }

        // Enforce signature strictly if this specific session has its own metaWebhookSecret configured
        const sessionSecret = String(session.metaWebhookSecret || '').trim();
        if (!signatureOk && sessionSecret) {
          console.warn(`🚫 [Meta Webhook] Session ${session.id} requires valid signature (metaWebhookSecret configured) — rejecting.`);
          return res.status(403).json({ success: false, error: 'Invalid signature' });
        }

        const companyId = session.companyId;
        const inboundAllowed = isSessionInboundEnabled(session);
        const messages = inboundAllowed ? (value.messages || []) : [];
        const statuses = value.statuses || [];

        if (!inboundAllowed && Array.isArray(value.messages) && value.messages.length > 0) {
          console.log(`🔇 [META-WEBHOOK] Inbound paused for session ${session.id} — ignored ${value.messages.length} incoming message(s)`);
        }

        for (const msg of messages) {
          const identity = resolveInboundIdentity(msg);
          if (!identity.remoteJid) {
            console.warn('⚠️ [META-WEBHOOK] Ignored incoming message with invalid from:', msg.from, '| user_id:', msg.from_user_id || msg.user_id || null);
            continue;
          }
          const remoteJid = identity.remoteJid;
          const normalized = normalizeMetaMessage(msg);

          const savedMessage = await saveIncomingMessage({
            sessionId: session.id,
            companyId,
            remoteJid,
            messageId: msg.id,
            messageType: normalized.messageType,
            content: normalized.content,
            mediaUrl: normalized.mediaUrl,
            mediaType: normalized.mediaType,
            mediaMimeType: normalized.mediaMimeType,
            mediaFileName: normalized.mediaFileName,
            quotedMessageId: normalized.quotedMessageId,
            interactiveData: normalized.interactiveData,
            timestamp: msg.timestamp ? Number(msg.timestamp) * 1000 : Date.now(),
            metadata: msg,
            pushName: value.contacts?.[0]?.profile?.name || null
          });

          if (savedMessage?.duplicate) {
            continue;
          }

          // 🆕 تنزيل الوسيط فور الوصول: ميتا بتسمح بتحميل media id لمدة 7 أيام بس،
          // وبعدها أي محادثة قديمة تفقد مرفقاتها (البروكسي بيحمّل وقت الطلب).
          if (normalized.mediaUrl && String(normalized.mediaUrl).startsWith('meta-media:')) {
            const mediaId = String(normalized.mediaUrl).slice('meta-media:'.length).trim();
            if (mediaId) {
              void require('../services/whatsapp/metaMediaPrefetch')
                .prefetchInboundMedia({ session, messageId: msg.id, mediaId })
                .catch(() => {});
            }
          }

          // 🚨 PRODUCTION-FIX: معالجة أزرار القوالب (QUICK_REPLY) من Meta webhook.
          // سابقاً كانت الرسالة تُحفظ فقط (BUTTON) بدون أي معالجة للزر —
          // لذا ضغط "تأكيد الأوردر" لم يكن يحوّل الطلب ولا يبعت تأكيداً.
          // الآن نوجّهها لـ WhatsAppInteractionService (نفس مسار Baileys).
          if (normalized.messageType === 'BUTTON' || normalized.messageType === 'INTERACTIVE') {
            try {
              const WhatsAppInteractionService = require('../services/whatsapp/WhatsAppInteractionService');
              const handled = await WhatsAppInteractionService.handleButtonResponse(
                session.id,
                companyId,
                remoteJid,
                normalized.interactiveData
              );
              if (handled) {
                console.log(`⚡ [META-WEBHOOK] Button interaction handled: ${normalized.content}`);
              } else {
                console.log(`ℹ️ [META-WEBHOOK] Button not handled (no matching order): ${normalized.content}`);
              }
            } catch (interactionErr) {
              console.error(`❌ [META-WEBHOOK] Failed to process button interaction: ${interactionErr.message}`);
            }
          }

          void savedMessage;
        }

        for (const status of statuses) {
          const statusMap = {
            sent: 'SENT',
            delivered: 'DELIVERED',
            read: 'READ',
            failed: 'FAILED'
          };
          const mappedStatus = statusMap[status.status] || 'SENT';
          const errors = Array.isArray(status.errors) ? status.errors : [];
          const recipientId = status.recipient_id || null;
          const timestamp = status.timestamp ? Number(status.timestamp) * 1000 : Date.now();
          if (mappedStatus === 'FAILED' || errors.length > 0) {
            console.warn(`⚠️ [META-STATUS-FAILED] Message ${status.id} (recipient: ${recipientId || 'unknown'}) failed:`, JSON.stringify(errors));
          }
          await updateMessageStatus(companyId, status.id, mappedStatus, {
            errors,
            recipientId,
            timestamp,
            pricing: status.pricing || null
          });
        }
      }
    }

    res.sendStatus(200);
  } catch (error) {
    console.error('❌ Meta webhook error:', error);
    res.status(500).send('Internal Server Error');
  }
}

async function getDebugLogs(req, res) {
  // 🔐 الحارس: مفتاح من البيئة فقط (مفيش قيمة افتراضية في الكود) + مقارنة timing-safe.
  // لو META_WA_DEBUG_KEY مش متظبط (أو أقصر من 32 حرف) الإندبوينت مقفول تمامًا.
  const expectedKey = String(process.env.META_WA_DEBUG_KEY || '').trim();
  const providedKey = String(req.query.secret_key || '');
  const crypto = require('crypto');
  let keyOk = false;
  if (expectedKey.length >= 32 && providedKey.length === expectedKey.length) {
    try {
      keyOk = crypto.timingSafeEqual(Buffer.from(providedKey), Buffer.from(expectedKey));
    } catch (_) {
      keyOk = false;
    }
  }
  if (!keyOk) {
    return res.sendStatus(403);
  }

  const fs = require('fs');
  const path = require('path');
  // اسم الملف فقط — بيمنع أي path traversal (../) خارج فولدر اللوجز
  const logFile = path.basename(String(req.query.file || 'err.log'));
  const logsDir = path.resolve(__dirname, '../logs');
  const logPath = path.resolve(logsDir, logFile);
  if (!logPath.startsWith(`${logsDir}${path.sep}`)) {
    return res.sendStatus(403);
  }

  try {
    if (!fs.existsSync(logPath)) {
      return res.status(200).json({ status: 'ok', message: 'No log file found' });
    }
    const content = fs.readFileSync(logPath, 'utf8');
    const lines = content.split('\n').slice(-100).join('\n');
    return res.status(200).send(`<pre>${lines}</pre>`);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to read log file' });
  }
}

module.exports = {
  getWebhook,
  postWebhook,
  buildMetaSessionLookup,
  resolveInboundIdentity,
  getDebugLogs,
  registerPendingVerifyToken,
  isVerifyTokenValid
};
