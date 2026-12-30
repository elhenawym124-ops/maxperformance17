'use strict';

/**
 * facebookHistorySyncService.js
 *
 * Unified two-stage Facebook Messenger history backfill service:
 * 1. Fast initial sync (first 50 messages, bounded timeout) on first contact
 *    for a conversation whose history has not been synced yet.
 * 2. Background full-thread continuation (cursor pagination to completion)
 *    with per-page pacing (<= 2 req/sec), X-Business-Use-Case-Usage header
 *    awareness, and Graph API rate-limit retry/backoff.
 *
 * Also fixes legacy bugs from the old manual sync path:
 * - Persists synced historical messages with `isRead: true` so unreadCount is
 *   not corrupted.
 * - Populates `Message.externalMessageId` and `Message.channel` for indexed
 *   deduplication alongside legacy `metadata.facebookMessageId` checks.
 * - Extracts Egyptian mobile numbers from historical customer messages and
 *   safely attaches them to the customer / conversation metadata without
 *   tripping `@@unique([companyId, phoneNormalized])`.
 */

const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const { getSharedPrismaClient } = require('./sharedDatabase');
const { getPageToken } = require('../controller/conversation/conversationShared');
const { getMetaGraphApiVersion } = require('../config/metaApi');
const { toAsciiDigits, toCanonicalE164 } = require('../utils/phoneNormalization');

const INITIAL_SYNC_LIMIT = 50;
const INITIAL_SYNC_TIMEOUT_MS = Number.parseInt(process.env.FB_INITIAL_HISTORY_SYNC_TIMEOUT_MS, 10) || 2500;
const FULL_SYNC_PAGE_TIMEOUT_MS = 25000;
const PAGE_PACE_MS = Number.parseInt(process.env.FB_HISTORY_SYNC_PACE_MS, 10) || 550; // ~1.8 req/sec per Page (< 2 req/sec Conversations limit)
const MAX_BACKGROUND_PAGES = Number.parseInt(process.env.FB_HISTORY_SYNC_MAX_PAGES, 10) || 40; // up to 2,000 messages per thread
const RETRYABLE_GRAPH_ERROR_CODES = new Set([4, 17, 32, 613, 80001]);
const NETWORK_ERROR_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'ECONNABORTED', 'EAI_AGAIN', 'ENOTFOUND']);

const GRAPH_MESSAGES_FIELDS =
  'id,message,from,to,created_time,attachments{id,type,file_url,url,mime_type,name,image_data{url},payload{template_type,text,buttons{type,title,url,payload}}},sticker,shares';

const EG_PHONE_REGEX = /(?<!\d)(?:\+?20|0020)?0?1[0125]\d{8}(?!\d)/;

// In-process locks & per-page pacing
const inFlightInitialSyncs = new Map(); // conversationId -> Promise
const inFlightFullSyncs = new Set(); // conversationId
const inFlightPageRecentSyncs = new Set(); // pageId
const pageLastCallAt = new Map(); // pageId -> epoch ms

const DEFAULT_RECENT_CONVERSATIONS_LIMIT =
  Number.parseInt(process.env.FB_CONNECT_RECENT_CONVERSATIONS_LIMIT, 10) || 40;
const DEFAULT_RECENT_LOOKBACK_DAYS =
  Number.parseInt(process.env.FB_CONNECT_RECENT_LOOKBACK_DAYS, 10) || 14;
const DEFAULT_RECENT_MESSAGES_PER_CONV =
  Number.parseInt(process.env.FB_CONNECT_RECENT_MESSAGES_LIMIT, 10) || 30;
// A page that comes back after being disconnected has a hole, not a cold start: every
// thread touched since the last stored message is fetched, up to this many.
const MAX_GAP_CONVERSATIONS = 1000;
const MAX_GAP_MESSAGE_PAGES = 5;
const MIN_GAP_MS = 60 * 60 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const parseJsonSafely = (value, fallback = {}) => {
  if (!value) return fallback;
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
};

const normalizeFacebookMessageText = (value = '') =>
  String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const normalizeFacebookMessageTimestamp = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
};

const buildFacebookMessageSignature = ({ content, type, isFromCustomer, createdAt }) => {
  const normalizedContent = normalizeFacebookMessageText(content);
  const normalizedType = String(type || 'TEXT').trim().toUpperCase();
  const timestamp = normalizeFacebookMessageTimestamp(createdAt);
  if (!normalizedContent || !timestamp) {
    return null;
  }
  return [
    isFromCustomer ? 'customer' : 'page',
    normalizedType,
    timestamp,
    normalizedContent,
  ].join('|');
};

/**
 * Inspect Meta rate-limit headers (`X-Business-Use-Case-Usage`, `X-Page-Usage`, `X-App-Usage`)
 * and return recommended delay in milliseconds before the next background call.
 */
const computeUsageBackoffMs = (headers = {}) => {
  if (!headers || typeof headers !== 'object') return 0;

  let maxPercent = 0;
  let regainMinutes = 0;

  const inspectEntry = (entry) => {
    if (!entry || typeof entry !== 'object') return;
    for (const key of ['call_count', 'total_cputime', 'total_time']) {
      const val = Number(entry[key]);
      if (Number.isFinite(val) && val > maxPercent) {
        maxPercent = val;
      }
    }
    const regain = Number(entry.estimated_time_to_regain_access);
    if (Number.isFinite(regain) && regain > regainMinutes) {
      regainMinutes = regain;
    }
  };

  const bucRaw = headers['x-business-use-case-usage'] || headers['X-Business-Use-Case-Usage'];
  if (bucRaw) {
    const buc = parseJsonSafely(bucRaw, {});
    for (const entries of Object.values(buc)) {
      if (Array.isArray(entries)) {
        entries.forEach(inspectEntry);
      } else {
        inspectEntry(entries);
      }
    }
  }

  for (const headerName of ['x-page-usage', 'X-Page-Usage', 'x-app-usage', 'X-App-Usage']) {
    if (headers[headerName]) {
      inspectEntry(parseJsonSafely(headers[headerName], {}));
    }
  }

  if (regainMinutes > 0) {
    return Math.min(regainMinutes * 60 * 1000, 60000);
  }
  if (maxPercent >= 90) return 15000;
  if (maxPercent >= 75) return 3000;
  return 0;
};

const getGraphErrorCode = (error) => {
  const code = Number(error?.response?.data?.error?.code);
  return Number.isFinite(code) ? code : null;
};

const isRetryableGraphError = (error) => {
  const code = getGraphErrorCode(error);
  if (code !== null && RETRYABLE_GRAPH_ERROR_CODES.has(code)) return true;
  if (error?.response?.status === 429) return true;
  if (error?.code && NETWORK_ERROR_CODES.has(error.code)) return true;
  return false;
};

const pacePageRequest = async (pageId, minIntervalMs = PAGE_PACE_MS) => {
  if (!pageId || minIntervalMs <= 0) return;
  const now = Date.now();
  const prev = pageLastCallAt.get(pageId) || 0;
  const waitMs = prev + minIntervalMs - now;
  if (waitMs > 0) {
    await sleep(waitMs);
  }
  pageLastCallAt.set(pageId, Date.now());
};

const withGraphRetry = async (label, run, { maxAttempts = 3, baseDelayMs = 800, pacePageId = null } = {}) => {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (pacePageId) {
      await pacePageRequest(pacePageId);
    }
    try {
      const response = await run(attempt);
      const usageDelay = computeUsageBackoffMs(response?.headers);
      if (usageDelay > 0 && pacePageId) {
        console.warn(`⚠️ [FB-HISTORY-SYNC] ${label} Meta usage high — pausing ${usageDelay}ms`);
        await sleep(usageDelay);
      }
      return response;
    } catch (error) {
      lastError = error;
      if (!isRetryableGraphError(error) || attempt >= maxAttempts) {
        throw error;
      }
      const headerDelay = computeUsageBackoffMs(error?.response?.headers);
      const delay = Math.max(headerDelay, baseDelayMs * Math.pow(2, attempt - 1));
      console.warn(
        `⚠️ [FB-HISTORY-SYNC] ${label} retryable Graph error (code=${getGraphErrorCode(error) ?? error?.code ?? 'n/a'}) — retry ${attempt}/${maxAttempts - 1} in ${delay}ms`,
      );
      await sleep(delay);
    }
  }
  throw lastError;
};

/**
 * Extract the most recent valid Egyptian mobile number mentioned in customer messages.
 */
const extractEgyptianPhoneFromMessages = (messages = []) => {
  if (!Array.isArray(messages) || messages.length === 0) return null;

  // Sort newest first so we pick the customer's most recent phone number
  const sorted = [...messages].sort((a, b) => {
    const aTime = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bTime = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
    return bTime - aTime;
  });

  for (const msg of sorted) {
    if (!msg?.isFromCustomer) continue;
    const raw = toAsciiDigits(msg.content || '');
    // Ignore URLs so image/cdn IDs do not match
    const textWithoutUrls = raw.replace(/https?:\/\/\S+/gi, ' ');
    const match = textWithoutUrls.match(EG_PHONE_REGEX);
    if (match?.[0]) {
      let digits = match[0].replace(/\D/g, '');
      if (digits.startsWith('0020')) digits = '0' + digits.slice(4);
      else if (digits.startsWith('20') && digits.length === 12) digits = '0' + digits.slice(2);
      else if (digits.length === 10 && digits.startsWith('1')) digits = '0' + digits;
      if (/^01[0125]\d{8}$/.test(digits)) {
        return digits;
      }
    }
  }
  return null;
};

/**
 * Safely attach an extracted phone number to the customer record without breaking
 * `@@unique([companyId, phoneNormalized])`.
 */
const attachExtractedPhoneToCustomer = async (prisma, { customerId, companyId, phone }) => {
  if (!prisma || !customerId || !companyId || !phone) return null;

  try {
    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, phone: true, phoneNormalized: true, metadata: true },
    });
    if (!customer) return null;

    if (customer.phone && String(customer.phone).trim().length >= 8) {
      return String(customer.phone).trim();
    }

    const canonical = toCanonicalE164(phone);
    let collision = null;
    if (canonical) {
      collision = await prisma.customer.findFirst({
        where: {
          companyId,
          phoneNormalized: canonical,
          id: { not: customerId },
        },
        select: { id: true },
      });
    }

    const existingMeta = parseJsonSafely(customer.metadata, {});
    const updatedMeta = {
      ...existingMeta,
      extractedPhoneFromHistory: phone,
      extractedPhoneAt: new Date().toISOString(),
      ...(collision ? { phoneMatchedExistingCustomerId: collision.id } : {}),
    };

    if (collision) {
      // Another Customer row already owns this phoneNormalized; store in metadata only.
      await prisma.customer.update({
        where: { id: customerId },
        data: {
          metadata: JSON.stringify(updatedMeta),
        },
      });
      return phone;
    }

    try {
      await prisma.customer.update({
        where: { id: customerId },
        data: {
          phone,
          ...(canonical ? { phoneNormalized: canonical } : {}),
          metadata: JSON.stringify(updatedMeta),
        },
      });
    } catch (updateErr) {
      if (updateErr?.code === 'P2002') {
        await prisma.customer.update({
          where: { id: customerId },
          data: { metadata: JSON.stringify(updatedMeta) },
        }).catch(() => {});
      } else {
        throw updateErr;
      }
    }

    return phone;
  } catch (err) {
    console.warn(`⚠️ [FB-HISTORY-SYNC] Failed attaching phone to customer ${customerId}:`, err.message);
    return phone;
  }
};

/** A number written while the page was cut off still needs a call; an old one does not. */
const RECENT_PHONE_MS = 3 * 24 * 60 * 60 * 1000;
const requestFollowUpForRecentPhone = async (prisma, { records, companyId, conversationId, customerId }) => {
  const phone = extractEgyptianPhoneFromMessages(
    (records || []).filter((r) => Date.now() - new Date(r.createdAt).getTime() < RECENT_PHONE_MS)
  );
  if (!phone) return;
  const { ensureChatLeadRequest } = require('./educationChatLeadService');
  await ensureChatLeadRequest(prisma, { companyId, phone, conversationId, customerId })
    .catch((err) => console.warn('⚠️ [FB-HISTORY-SYNC] follow-up request failed:', err.message));
};

/**
 * Map a Graph API message object into a Prisma `Message.createMany` record.
 */
const mapGraphMessageToRecord = async (
  fbMessage,
  { conversationId, psid, pageId, accessToken, apiVer, resolveMissingAttachmentUrls = false },
) => {
  const facebookMessageId = String(fbMessage.id || '').trim();
  let messageType = 'TEXT';
  let content = fbMessage.message || '';

  const syncedAttachmentsData =
    fbMessage.attachments?.data && Array.isArray(fbMessage.attachments.data)
      ? fbMessage.attachments.data
          .map((att, idx) => {
            const attType = (
              att.type ||
              (att.image_data
                ? 'image'
                : att.mime_type?.startsWith('image/')
                  ? 'image'
                  : 'file')
            ).toLowerCase();
            const url =
              att.image_data?.url ||
              att.file_url ||
              att.url ||
              att.payload?.url ||
              att.image?.url ||
              '';
            return {
              id: att.id || null,
              type: attType,
              url,
              name: att.name || null,
              attachmentIndex: idx,
            };
          })
          .filter((a) => a.url)
      : [];

  if (fbMessage.attachments?.data?.length > 0) {
    const attachment = fbMessage.attachments.data[0];
    let attachmentType = attachment.type;
    if (!attachmentType) {
      if (attachment.mime_type) {
        if (attachment.mime_type.startsWith('image/')) attachmentType = 'image';
        else if (attachment.mime_type.startsWith('video/')) attachmentType = 'video';
        else if (attachment.mime_type.startsWith('audio/')) attachmentType = 'audio';
        else attachmentType = 'file';
      } else if (attachment.image_data) {
        attachmentType = 'image';
      } else if (attachment.payload) {
        attachmentType = attachment.payload.template_type ? 'template' : 'file';
      } else {
        attachmentType = 'file';
      }
    }

    if (attachment.image_data?.url && attachmentType !== 'template') {
      attachmentType = 'image';
    }

    if (attachmentType === 'template' && attachment.payload) {
      messageType = 'TEXT';
      const templatePayload = attachment.payload;
      let templateText = templatePayload.text || fbMessage.message || '';
      if (Array.isArray(templatePayload.buttons) && templatePayload.buttons.length > 0) {
        const buttonsText = templatePayload.buttons
          .map((btn, idx) => `${idx + 1}. ${btn.title || btn.text || 'زر'}`)
          .join('\n');
        templateText += '\n\n🔘 الأزرار:\n' + buttonsText;
      }
      content = templateText || 'رسالة تفاعلية';
    } else if (attachmentType === 'image' || attachmentType === 'animated_image') {
      messageType = 'IMAGE';
      let imageUrl =
        attachment.image_data?.url ||
        attachment.file_url ||
        attachment.url ||
        attachment.payload?.url ||
        attachment.image?.url ||
        '';

      if (!imageUrl && resolveMissingAttachmentUrls && accessToken) {
        try {
          const detailTarget = attachment.id || fbMessage.id;
          const detailFields = attachment.id
            ? 'url,image_data{url}'
            : 'attachments{id,image_data{url},file_url,url}';
          const detailResp = await axios.get(
            `https://graph.facebook.com/${apiVer}/${detailTarget}`,
            { params: { fields: detailFields, access_token: accessToken }, timeout: 5000 },
          );
          if (attachment.id) {
            imageUrl = detailResp.data?.image_data?.url || detailResp.data?.url || '';
          } else {
            const firstAtt = detailResp.data?.attachments?.data?.[0];
            imageUrl = firstAtt?.image_data?.url || firstAtt?.file_url || firstAtt?.url || '';
          }
        } catch {
          // best effort
        }
      }

      content = imageUrl;
      if (fbMessage.message && fbMessage.message.trim()) {
        content = `${fbMessage.message} |IMAGE_URL|${imageUrl}`;
      }
    } else if (attachmentType === 'file') {
      messageType = 'FILE';
      const fileUrl = attachment.file_url || attachment.url || attachment.payload?.url || attachment.name || '';
      content = fbMessage.message?.trim() ? `${fbMessage.message} |FILE_URL|${fileUrl}` : fileUrl;
    } else if (attachmentType === 'video') {
      messageType = 'FILE';
      const videoUrl = attachment.file_url || attachment.url || attachment.payload?.url || '';
      content = fbMessage.message?.trim() ? `${fbMessage.message} |VIDEO_URL|${videoUrl}` : videoUrl;
    } else if (attachmentType === 'audio') {
      messageType = 'FILE';
      const audioUrl = attachment.file_url || attachment.url || attachment.payload?.url || '';
      content = fbMessage.message?.trim() ? `${fbMessage.message} |AUDIO_URL|${audioUrl}` : audioUrl;
    } else if (attachmentType === 'sticker') {
      messageType = 'IMAGE';
      content = attachment.url || attachment.file_url || attachment.payload?.url || '';
    } else if (attachment.image_data?.url) {
      messageType = 'IMAGE';
      const imageUrl = attachment.image_data.url;
      content = fbMessage.message?.trim() ? `${fbMessage.message} |IMAGE_URL|${imageUrl}` : imageUrl;
    } else {
      const url = attachment.file_url || attachment.url || attachment.payload?.url || '';
      content = url || fbMessage.message || 'مرفق';
    }
  } else if (fbMessage.sticker) {
    messageType = 'IMAGE';
    content = fbMessage.sticker.url || fbMessage.sticker.file_url || '';
  } else if (fbMessage.shares) {
    messageType = 'TEXT';
    content = fbMessage.message?.trim() || 'محتوى مشترك';
  }

  let isFromCustomer = false;
  if (fbMessage.from?.id) {
    const fromId = String(fbMessage.from.id);
    if (fromId === String(psid)) {
      isFromCustomer = true;
    } else if (fromId === String(pageId)) {
      isFromCustomer = false;
    } else if (Array.isArray(fbMessage.to?.data) && fbMessage.to.data.length > 0) {
      const toIds = fbMessage.to.data.map((t) => String(t.id));
      const isSentToPsid = toIds.includes(String(psid));
      const isSentToPageId = toIds.includes(String(pageId));
      isFromCustomer = isSentToPageId && !isSentToPsid;
    }
  }

  const createdAt = fbMessage.created_time ? new Date(fbMessage.created_time) : new Date();

  let finalContent = content;
  if (messageType === 'IMAGE' && !finalContent) finalContent = '📷 صورة';
  else if (messageType === 'FILE' && !finalContent) finalContent = '📎 ملف';
  else if (messageType === 'TEXT' && (!finalContent || finalContent.trim() === '')) finalContent = 'رسالة';

  return {
    id: uuidv4(),
    content: finalContent,
    type: messageType,
    conversationId,
    channel: 'FACEBOOK',
    externalMessageId: facebookMessageId || null,
    isFromCustomer,
    // Historical messages pulled from Facebook must be marked read so they
    // do not inflate unreadCount for live incoming messages.
    isRead: true,
    attachments: syncedAttachmentsData.length > 0 ? JSON.stringify(syncedAttachmentsData) : null,
    metadata: JSON.stringify({
      platform: 'facebook',
      source: 'graph_api_sync',
      facebookMessageId,
      syncedAt: new Date().toISOString(),
      fromId: fbMessage.from?.id || null,
      toIds: fbMessage.to?.data?.map((t) => t.id) || [],
      originalMessage: fbMessage.message || null,
      hasAttachments: !!(fbMessage.attachments || fbMessage.sticker),
      hasButtons: !!(
        fbMessage.attachments?.data?.[0]?.type === 'template' &&
        fbMessage.attachments.data[0].payload?.buttons
      ),
      shares: fbMessage.shares || null,
      attachmentDetails: fbMessage.attachments?.data || null,
    }),
    createdAt,
    updatedAt: new Date(),
  };
};

/**
 * Deduplicate and persist a batch of Graph messages into `public.messages`.
 */
const persistGraphMessagesBatch = async (
  prisma,
  graphMessages,
  { conversationId, psid, pageId, accessToken, apiVer, resolveMissingAttachmentUrls = false },
) => {
  if (!Array.isArray(graphMessages) || graphMessages.length === 0) {
    return { saved: 0, skipped: 0, errors: 0, savedRecords: [], oldestCreatedAt: null };
  }

  const incomingFbIds = graphMessages
    .map((m) => String(m?.id || '').trim())
    .filter(Boolean);

  // Check existing messages by indexed externalMessageId OR recent signature
  const existingMessages = await prisma.message.findMany({
    where: { conversationId },
    select: {
      id: true,
      externalMessageId: true,
      metadata: true,
      content: true,
      type: true,
      isFromCustomer: true,
      createdAt: true,
    },
  });

  const existingFacebookIds = new Set();
  const existingSignatures = new Set();

  for (const msg of existingMessages) {
    if (msg.externalMessageId) {
      existingFacebookIds.add(String(msg.externalMessageId));
    }
    const meta = parseJsonSafely(msg.metadata, {});
    if (meta.facebookMessageId) {
      existingFacebookIds.add(String(meta.facebookMessageId));
    }
    const sig = buildFacebookMessageSignature({
      content: msg.content,
      type: msg.type,
      isFromCustomer: msg.isFromCustomer,
      createdAt: msg.createdAt,
    });
    if (sig) existingSignatures.add(sig);
  }

  const batchFacebookIds = new Set();
  const batchSignatures = new Set();
  const recordsToSave = [];
  let skipped = 0;
  let errors = 0;
  let oldestCreatedAt = null;

  for (const fbMsg of graphMessages) {
    try {
      const createdDate = fbMsg?.created_time ? new Date(fbMsg.created_time) : null;
      if (createdDate && !Number.isNaN(createdDate.getTime())) {
        if (!oldestCreatedAt || createdDate < oldestCreatedAt) {
          oldestCreatedAt = createdDate;
        }
      }

      const fbId = String(fbMsg?.id || '').trim();
      if (fbId && (existingFacebookIds.has(fbId) || batchFacebookIds.has(fbId))) {
        skipped += 1;
        continue;
      }

      const record = await mapGraphMessageToRecord(fbMsg, {
        conversationId,
        psid,
        pageId,
        accessToken,
        apiVer,
        resolveMissingAttachmentUrls,
      });

      const sig = buildFacebookMessageSignature({
        content: record.content,
        type: record.type,
        isFromCustomer: record.isFromCustomer,
        createdAt: record.createdAt,
      });
      if (sig && (existingSignatures.has(sig) || batchSignatures.has(sig))) {
        skipped += 1;
        continue;
      }

      if (fbId) batchFacebookIds.add(fbId);
      if (sig) batchSignatures.add(sig);
      recordsToSave.push(record);
    } catch (parseErr) {
      console.error(`❌ [FB-HISTORY-SYNC] Failed parsing message ${fbMsg?.id}:`, parseErr.message);
      errors += 1;
    }
  }

  let saved = 0;
  if (recordsToSave.length > 0) {
    try {
      const res = await prisma.message.createMany({
        data: recordsToSave,
        skipDuplicates: true,
      });
      saved = res.count || 0;
    } catch (bulkErr) {
      console.warn('⚠️ [FB-HISTORY-SYNC] createMany failed, falling back to single creates:', bulkErr.message);
      for (const rec of recordsToSave) {
        try {
          await prisma.message.create({ data: rec });
          saved += 1;
        } catch (indErr) {
          errors += 1;
        }
      }
    }
  }

  // Also check existing messages for oldest timestamp if graphMessages didn't have one
  if (!oldestCreatedAt && incomingFbIds.length > 0) {
    const oldestExisting = existingMessages.reduce((min, m) => {
      const d = m.createdAt ? new Date(m.createdAt) : null;
      return d && (!min || d < min) ? d : min;
    }, null);
    oldestCreatedAt = oldestExisting;
  }

  return { saved, skipped, errors, savedRecords: recordsToSave, oldestCreatedAt };
};

const updateConversationSyncMetadata = async (prisma, conversationId, patch = {}) => {
  try {
    const conv = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { metadata: true },
    });
    if (!conv) return null;
    const currentMeta = parseJsonSafely(conv.metadata, {});
    const nextMeta = { ...currentMeta, ...patch };
    await prisma.conversation.update({
      where: { id: conversationId },
      data: {
        metadata: JSON.stringify(nextMeta),
        updatedAt: new Date(),
      },
    });
    return nextMeta;
  } catch (err) {
    console.warn(`⚠️ [FB-HISTORY-SYNC] Failed updating conversation metadata ${conversationId}:`, err.message);
    return null;
  }
};

/**
 * Resolve pageId, accessToken, and connectedAt for a conversation if not already provided.
 */
const resolvePageContext = async (prisma, { companyId, conversation, pageId, pageAccessToken, pageConnectedAt }) => {
  let resolvedPageId = pageId || parseJsonSafely(conversation?.metadata, {}).pageId || null;
  let resolvedConnectedAt = pageConnectedAt ? new Date(pageConnectedAt) : null;

  if (!resolvedPageId || !resolvedConnectedAt) {
    const pageRow = await prisma.facebookPage.findFirst({
      where: resolvedPageId
        ? { companyId, pageId: String(resolvedPageId) }
        : { companyId, status: 'connected' },
      orderBy: { connectedAt: 'desc' },
      select: { pageId: true, connectedAt: true, pageAccessToken: true },
    });
    if (pageRow) {
      resolvedPageId = resolvedPageId || pageRow.pageId;
      resolvedConnectedAt = resolvedConnectedAt || (pageRow.connectedAt ? new Date(pageRow.connectedAt) : null);
      if (!pageAccessToken && pageRow.pageAccessToken) {
        pageAccessToken = pageRow.pageAccessToken;
      }
    }
  }

  let resolvedToken = pageAccessToken || null;
  if (!resolvedToken && resolvedPageId) {
    const pageData = await getPageToken(resolvedPageId);
    resolvedToken = pageData?.pageAccessToken || null;
  }

  return {
    pageId: resolvedPageId,
    accessToken: resolvedToken,
    pageConnectedAt: resolvedConnectedAt,
  };
};

/**
 * Schedule Stage 2 (background full-thread sync) via BullMQ when Redis is available,
 * falling back to an in-process background runner.
 */
const scheduleBackgroundFullHistorySync = async (payload) => {
  const { conversationId } = payload || {};
  if (!conversationId) return false;
  if (inFlightFullSyncs.has(conversationId)) return false;

  try {
    const { webhookQueue, addWebhookJob } = require('../queues/webhookQueue');
    if (webhookQueue && typeof addWebhookJob === 'function') {
      await addWebhookJob('facebook-history-sync', payload);
      return true;
    }
  } catch (queueErr) {
    console.warn(`⚠️ [FB-HISTORY-SYNC] BullMQ unavailable, using in-process background runner:`, queueErr.message);
  }

  setImmediate(() => {
    syncFullFacebookConversationHistory(payload).catch((err) => {
      console.error(`❌ [FB-HISTORY-SYNC] In-process background sync failed for ${conversationId}:`, err.message);
    });
  });
  return true;
};

/**
 * Schedule silent recent-window backfill when a Facebook Page is connected.
 */
const scheduleRecentPageConversationsSync = async (payload) => {
  if (process.env.FB_SILENT_CONNECT_SYNC_DISABLED === 'true') {
    return false;
  }
  const { pageId, companyId } = payload || {};
  if (!pageId || !companyId) return false;
  if (inFlightPageRecentSyncs.has(pageId)) return false;

  try {
    const { webhookQueue, addWebhookJob } = require('../queues/webhookQueue');
    if (webhookQueue && typeof addWebhookJob === 'function') {
      await addWebhookJob('facebook-page-recent-sync', payload);
      return true;
    }
  } catch (queueErr) {
    console.warn(`⚠️ [FB-CONNECT-SYNC] BullMQ unavailable, using in-process runner:`, queueErr.message);
  }

  setImmediate(() => {
    syncRecentPageConversations(payload).catch((err) => {
      console.error(`❌ [FB-CONNECT-SYNC] In-process recent sync failed for page ${pageId}:`, err.message);
    });
  });
  return true;
};

/**
 * When the page was connected before, return the time of its last message stored before
 * this connection (the start of the hole). Null for a first connection or a short gap.
 */
const findReconnectGapStart = async (prisma, { companyId, pageId, connectedAt }) => {
  if (!connectedAt) return null;
  const last = await prisma.conversation.findFirst({
    where: {
      companyId,
      channel: 'FACEBOOK',
      metadata: { contains: String(pageId) },
      lastMessageAt: { lt: connectedAt },
    },
    orderBy: { lastMessageAt: 'desc' },
    select: { lastMessageAt: true },
  });
  if (!last?.lastMessageAt) return null;
  const start = new Date(last.lastMessageAt);
  return connectedAt.getTime() - start.getTime() >= MIN_GAP_MS ? start : null;
};

/**
 * Silent Recent-Window Backfill on Page Connect:
 * Pulls the latest 30-50 active conversations within the last `lookbackDays` (default 14)
 * so beginner merchants immediately see recent chats and AI has immediate context
 * without overwhelming Meta limits or inflating unread counts.
 *
 * Reconnect: when the page already had conversations, everything since its last stored
 * message is pulled instead (`gapSince` overrides the detected start).
 */
const syncRecentPageConversations = async ({
  companyId,
  pageId,
  pageAccessToken = null,
  pageName = null,
  pageConnectedAt = null,
  maxConversations = DEFAULT_RECENT_CONVERSATIONS_LIMIT,
  lookbackDays = DEFAULT_RECENT_LOOKBACK_DAYS,
  messagesPerConversation = DEFAULT_RECENT_MESSAGES_PER_CONV,
  gapSince = null,
}) => {
  if (!companyId || !pageId) {
    return { success: false, reason: 'missing_params' };
  }
  if (inFlightPageRecentSyncs.has(pageId)) {
    return { success: true, alreadyRunning: true };
  }

  inFlightPageRecentSyncs.add(pageId);
  const prisma = getSharedPrismaClient();
  const apiVer = getMetaGraphApiVersion();

  try {
    let resolvedToken = pageAccessToken;
    let resolvedConnectedAt = pageConnectedAt ? new Date(pageConnectedAt) : null;
    let resolvedPageName = pageName || null;

    if (!resolvedToken || !resolvedConnectedAt) {
      const pageRow = await prisma.facebookPage.findFirst({
        where: { companyId, pageId: String(pageId) },
        select: { pageAccessToken: true, pageName: true, connectedAt: true },
      });
      if (pageRow) {
        resolvedToken = resolvedToken || pageRow.pageAccessToken;
        resolvedPageName = resolvedPageName || pageRow.pageName;
        resolvedConnectedAt = resolvedConnectedAt || (pageRow.connectedAt ? new Date(pageRow.connectedAt) : null);
      }
    }
    if (!resolvedToken) {
      const tokenData = await getPageToken(pageId);
      resolvedToken = tokenData?.pageAccessToken || null;
      resolvedPageName = resolvedPageName || tokenData?.pageName || null;
    }
    if (!resolvedToken) {
      return { success: false, reason: 'missing_page_token' };
    }

    const lookbackMs = Date.now() - Math.max(1, Number(lookbackDays) || DEFAULT_RECENT_LOOKBACK_DAYS) * 24 * 60 * 60 * 1000;
    const gapStart = gapSince
      ? new Date(gapSince)
      : await findReconnectGapStart(prisma, { companyId, pageId, connectedAt: resolvedConnectedAt });
    const fillingGap = Boolean(gapStart);
    const convLimit = fillingGap
      ? 50
      : Math.max(1, Math.min(Number(maxConversations) || DEFAULT_RECENT_CONVERSATIONS_LIMIT, 50));
    const msgLimit = fillingGap
      ? 50
      : Math.max(5, Math.min(Number(messagesPerConversation) || DEFAULT_RECENT_MESSAGES_PER_CONV, 50));
    // An explicit start is trusted as is; a detected one never reaches past the lookback window.
    const cutoffMs = gapSince
      ? gapStart.getTime()
      : Math.max(lookbackMs, fillingGap ? gapStart.getTime() : 0);

    const listResp = await withGraphRetry(
      `list recent conversations for page ${pageId}`,
      () =>
        axios.get(`https://graph.facebook.com/${apiVer}/${pageId}/conversations`, {
          params: {
            fields: 'id,updated_time,snippet,participants{id,name}',
            limit: convLimit,
            access_token: resolvedToken,
          },
          timeout: 20000,
        }),
      { pacePageId: pageId },
    );

    const threads = Array.isArray(listResp.data?.data) ? [...listResp.data.data] : [];
    if (fillingGap) {
      // Threads come newest first: keep paging until one is older than the hole.
      let nextThreadsUrl = listResp.data?.paging?.next || null;
      while (nextThreadsUrl && threads.length < MAX_GAP_CONVERSATIONS) {
        const oldest = threads[threads.length - 1];
        if (oldest?.updated_time && new Date(oldest.updated_time).getTime() < cutoffMs) break;
        const url = nextThreadsUrl;
        const pageResp = await withGraphRetry(
          `list more conversations for page ${pageId}`,
          () => axios.get(url, { timeout: 20000 }),
          { pacePageId: pageId },
        );
        const more = Array.isArray(pageResp.data?.data) ? pageResp.data.data : [];
        if (more.length === 0) break;
        threads.push(...more);
        nextThreadsUrl = pageResp.data?.paging?.next || null;
      }
      if (threads.length >= MAX_GAP_CONVERSATIONS) {
        console.warn(`⚠️ [FB-CONNECT-SYNC] Page ${pageId} hit the ${MAX_GAP_CONVERSATIONS} conversation cap; older ones were not fetched`);
      }
    }
    let syncedConversations = 0;
    let totalMessagesSaved = 0;
    let skippedOld = 0;
    let errors = 0;

    for (const thread of threads) {
      try {
        const updatedMs = thread.updated_time ? new Date(thread.updated_time).getTime() : 0;
        if (updatedMs && updatedMs < cutoffMs) {
          skippedOld += 1;
          continue;
        }

        const participants = Array.isArray(thread.participants?.data) ? thread.participants.data : [];
        const customerParticipant = participants.find((p) => p?.id && String(p.id) !== String(pageId));
        if (!customerParticipant?.id) {
          continue;
        }

        const psid = String(customerParticipant.id);
        const rawName = String(customerParticipant.name || '').trim();
        const nameParts = rawName ? rawName.split(/\s+/) : [];
        const firstName = nameParts[0] || 'عميل فيسبوك';
        const lastName = nameParts.slice(1).join(' ') || (nameParts[0] ? '' : psid.slice(-4));

        // 1. Find or create Customer
        let customer = await prisma.customer.findFirst({
          where: { facebookId: psid, companyId },
        });
        if (!customer) {
          try {
            customer = await prisma.customer.create({
              data: {
                facebookId: psid,
                firstName,
                lastName,
                email: null,
                phone: '',
                companyId,
                metadata: JSON.stringify({
                  source: 'facebook_connect_recent_sync',
                  importedAt: new Date().toISOString(),
                }),
              },
            });
          } catch (createErr) {
            if (createErr?.code === 'P2002') {
              customer = await prisma.customer.findFirst({
                where: { facebookId: psid, companyId },
              });
            } else {
              throw createErr;
            }
          }
        }
        if (!customer) continue;

        // 2. Find or create Conversation (without inflating unreadCount)
        let conversation = await prisma.conversation.findFirst({
          where: { customerId: customer.id, companyId, channel: 'FACEBOOK' },
          orderBy: { updatedAt: 'desc' },
        });

        const threadUpdatedAt = thread.updated_time ? new Date(thread.updated_time) : new Date();
        const isNewConversation = !conversation;
        let alreadySynced = false;
        if (!conversation) {
          conversation = await prisma.conversation.create({
            data: {
              customerId: customer.id,
              companyId,
              channel: 'FACEBOOK',
              status: 'ACTIVE',
              lastMessageAt: threadUpdatedAt,
              lastMessagePreview: String(thread.snippet || '').slice(0, 120) || null,
              lastMessageIsFromCustomer: false,
              unreadCount: 0,
              isRead: true,
              metadata: JSON.stringify({
                platform: 'facebook',
                source: 'messenger',
                pageId: String(pageId),
                pageName: resolvedPageName,
                fbConversationId: thread.id,
                importedOnConnect: true,
              }),
            },
          });
        } else {
          const existingMeta = parseJsonSafely(conversation.metadata, {});
          alreadySynced = Boolean(existingMeta.historySyncedAt);
          if (alreadySynced && !fillingGap) {
            // Already synced — skip redundant Graph calls
            continue;
          }
        }

        // 3. Fetch latest messages for this thread
        const msgResp = await withGraphRetry(
          `connect-sync messages conv=${conversation.id}`,
          () =>
            axios.get(`https://graph.facebook.com/${apiVer}/${thread.id}/messages`, {
              params: {
                fields: GRAPH_MESSAGES_FIELDS,
                limit: msgLimit,
                access_token: resolvedToken,
              },
              timeout: 20000,
            }),
          { pacePageId: pageId },
        );

        const batch = Array.isArray(msgResp.data?.data) ? [...msgResp.data.data] : [];
        let nextUrl = msgResp.data?.paging?.next || null;
        for (let page = 1; fillingGap && nextUrl && page < MAX_GAP_MESSAGE_PAGES; page += 1) {
          const oldest = batch[batch.length - 1];
          if (!oldest?.created_time || new Date(oldest.created_time).getTime() < cutoffMs) break;
          const url = nextUrl;
          const moreResp = await withGraphRetry(
            `connect-sync older messages conv=${conversation.id}`,
            () => axios.get(url, { timeout: 20000 }),
            { pacePageId: pageId },
          );
          batch.push(...(Array.isArray(moreResp.data?.data) ? moreResp.data.data : []));
          nextUrl = moreResp.data?.paging?.next || null;
        }
        const persisted = await persistGraphMessagesBatch(prisma, batch, {
          conversationId: conversation.id,
          psid,
          pageId: String(pageId),
          accessToken: resolvedToken,
          apiVer,
          resolveMissingAttachmentUrls: false,
        });

        await requestFollowUpForRecentPhone(prisma, {
          records: persisted.savedRecords, companyId, conversationId: conversation.id, customerId: customer.id,
        });
        const extractedPhone = extractEgyptianPhoneFromMessages(persisted.savedRecords);
        const attachedPhone = extractedPhone
          ? await attachExtractedPhoneToCustomer(prisma, {
              customerId: customer.id,
              companyId,
              phone: extractedPhone,
            })
          : null;

        const oldestMs = persisted.oldestCreatedAt ? persisted.oldestCreatedAt.getTime() : null;
        const connectedMs = resolvedConnectedAt ? resolvedConnectedAt.getTime() : null;
        const hasPreConnectionHistory = Boolean(
          (oldestMs && connectedMs && oldestMs < connectedMs) || persisted.saved > 0,
        );

        // A conversation synced earlier keeps its own history cursor.
        if (!alreadySynced) {
          await updateConversationSyncMetadata(prisma, conversation.id, {
            pageId: String(pageId),
            pageName: resolvedPageName,
            fbConversationId: thread.id,
            historySyncedAt: new Date().toISOString(),
            historyComplete: !nextUrl,
            historyNextCursor: nextUrl || null,
            historySyncInProgress: false,
            hasPreConnectionHistory,
            importedOnConnect: true,
            oldestSyncedMessageAt: persisted.oldestCreatedAt ? persisted.oldestCreatedAt.toISOString() : null,
            pageConnectedAt: resolvedConnectedAt ? resolvedConnectedAt.toISOString() : null,
            ...(attachedPhone ? { extractedPhone: attachedPhone } : {}),
          });
        }

        // Update preview from newest message if available (keeping unreadCount unchanged)
        const newestRecord = persisted.savedRecords.reduce((best, r) => {
          if (!best) return r;
          return new Date(r.createdAt).getTime() > new Date(best.createdAt).getTime() ? r : best;
        }, null);
        // Older messages filled into a live conversation must not pull it back in time.
        const newestIsLatest =
          isNewConversation ||
          !conversation.lastMessageAt ||
          (newestRecord && new Date(newestRecord.createdAt) >= new Date(conversation.lastMessageAt));
        if (newestRecord && newestIsLatest) {
          await prisma.conversation.update({
            where: { id: conversation.id },
            data: {
              lastMessageAt: newestRecord.createdAt,
              lastMessagePreview: String(newestRecord.content || '').slice(0, 120) || null,
              lastMessageIsFromCustomer: Boolean(newestRecord.isFromCustomer),
              updatedAt: new Date(),
            },
          }).catch(() => {});
        }

        syncedConversations += 1;
        totalMessagesSaved += persisted.saved;
      } catch (threadErr) {
        console.warn(`⚠️ [FB-CONNECT-SYNC] Failed syncing thread ${thread?.id} on page ${pageId}:`, threadErr.message);
        errors += 1;
      }
    }

    if (syncedConversations > 0) {
      try {
        const socketService = require('./socketService');
        const io = socketService.getIO();
        if (io) {
          io.to(`company_${companyId}`).emit('facebook_page_recent_synced', {
            companyId,
            pageId: String(pageId),
            pageName: resolvedPageName,
            syncedConversations,
            totalMessagesSaved,
          });
        }
      } catch {
        // best effort
      }
    }

    console.log(
      `✅ [FB-CONNECT-SYNC] Finished silent recent sync for page ${pageId}: convs=${syncedConversations}, msgs=${totalMessagesSaved}, skippedOld=${skippedOld}, errors=${errors}`,
    );

    return {
      success: true,
      pageId: String(pageId),
      syncedConversations,
      totalMessagesSaved,
      skippedOld,
      errors,
    };
  } catch (error) {
    console.warn(
      `⚠️ [FB-CONNECT-SYNC] Failed recent sync for page ${pageId}:`,
      error?.response?.data?.error?.message || error.message,
    );
    return {
      success: false,
      reason: error?.response?.data?.error?.message || error.message,
    };
  } finally {
    inFlightPageRecentSyncs.delete(pageId);
  }
};

/**
 * Stage 1 (Fast, bounded): Ensure the most recent 50 messages from Facebook are
 * synced for a conversation before bot/AI processing.
 *
 * - Safe to call concurrently: deduplicated by `inFlightInitialSyncs` per conversationId.
 * - Never throws: returns structured status so webhook handling is never broken.
 */
const ensureInitialFacebookHistorySynced = async ({
  conversationId,
  companyId,
  customerId,
  psid,
  pageId = null,
  pageAccessToken = null,
  pageConnectedAt = null,
  timeoutMs = INITIAL_SYNC_TIMEOUT_MS,
  scheduleFullSync = true,
}) => {
  if (!conversationId || !companyId || !psid) {
    return { synced: false, skipped: true, reason: 'missing_params' };
  }

  if (inFlightInitialSyncs.has(conversationId)) {
    return inFlightInitialSyncs.get(conversationId);
  }

  const runPromise = (async () => {
    const startedAt = Date.now();
    const prisma = getSharedPrismaClient();
    if (!prisma) {
      return { synced: false, reason: 'prisma_unavailable' };
    }

    try {
      const conversation = await prisma.conversation.findUnique({
        where: { id: conversationId },
        select: { id: true, customerId: true, metadata: true },
      });
      if (!conversation) {
        return { synced: false, reason: 'conversation_not_found' };
      }

      const convMeta = parseJsonSafely(conversation.metadata, {});
      if (convMeta.historySyncedAt) {
        return {
          synced: true,
          alreadySynced: true,
          hasPreConnectionHistory: Boolean(convMeta.hasPreConnectionHistory),
          historyComplete: Boolean(convMeta.historyComplete),
          historySyncInProgress: Boolean(convMeta.historySyncInProgress),
          extractedPhone: convMeta.extractedPhone || null,
          pageConnectedAt: convMeta.pageConnectedAt || (pageConnectedAt ? new Date(pageConnectedAt).toISOString() : null),
        };
      }

      const resolved = await resolvePageContext(prisma, {
        companyId,
        conversation,
        pageId,
        pageAccessToken,
        pageConnectedAt,
      });

      if (!resolved.pageId || !resolved.accessToken) {
        return { synced: false, reason: 'missing_page_token' };
      }

      const apiVer = getMetaGraphApiVersion();
      const perCallTimeout = Math.max(800, Math.min(timeoutMs, 10000));

      // Step 1: Resolve Facebook conversation thread ID for this PSID
      let fbConversationId = convMeta.fbConversationId || null;
      if (!fbConversationId) {
        const convUrl = `https://graph.facebook.com/${apiVer}/${resolved.pageId}/conversations`;
        const convResp = await axios.get(convUrl, {
          params: { user_id: psid, fields: 'id', access_token: resolved.accessToken },
          timeout: perCallTimeout,
        });
        fbConversationId = convResp.data?.data?.[0]?.id || null;
      }

      if (!fbConversationId) {
        // Brand-new thread not yet indexed on Graph API — do not permanently stamp
        // historySyncedAt so a retry can still succeed if needed, or return clean state.
        return {
          synced: false,
          reason: 'fb_conversation_not_found',
          hasPreConnectionHistory: false,
          pageConnectedAt: resolved.pageConnectedAt ? resolved.pageConnectedAt.toISOString() : null,
        };
      }

      // Step 2: Fetch the first page (up to 50 most recent messages)
      const remainingTimeout = Math.max(800, timeoutMs - (Date.now() - startedAt));
      const messagesUrl = `https://graph.facebook.com/${apiVer}/${fbConversationId}/messages`;
      const msgResp = await axios.get(messagesUrl, {
        params: {
          fields: GRAPH_MESSAGES_FIELDS,
          limit: INITIAL_SYNC_LIMIT,
          access_token: resolved.accessToken,
        },
        timeout: Math.max(remainingTimeout, 1200),
      });

      const batch = Array.isArray(msgResp.data?.data) ? msgResp.data.data : [];
      const nextUrl = msgResp.data?.paging?.next || null;
      const historyComplete = !nextUrl;

      const persisted = await persistGraphMessagesBatch(prisma, batch, {
        conversationId,
        psid,
        pageId: resolved.pageId,
        accessToken: resolved.accessToken,
        apiVer,
        resolveMissingAttachmentUrls: false,
      });

      // Determine whether this customer had messages prior to page connection (or prior to this inbound turn)
      const oldestMs = persisted.oldestCreatedAt ? persisted.oldestCreatedAt.getTime() : null;
      const connectedMs = resolved.pageConnectedAt ? resolved.pageConnectedAt.getTime() : null;
      const hasPreConnectionHistory = Boolean(
        (oldestMs && connectedMs && oldestMs < connectedMs) ||
        persisted.saved > 0,
      );

      // Extract Egyptian phone from synced customer messages if available
      const effectiveCustomerId = customerId || conversation.customerId;
      await requestFollowUpForRecentPhone(prisma, {
        records: persisted.savedRecords, companyId, conversationId: conversationId, customerId: effectiveCustomerId,
      });
      const extractedPhoneRaw = extractEgyptianPhoneFromMessages(persisted.savedRecords);
      const attachedPhone = extractedPhoneRaw
        ? await attachExtractedPhoneToCustomer(prisma, {
            customerId: effectiveCustomerId,
            companyId,
            phone: extractedPhoneRaw,
          })
        : null;

      const willContinueInBackground = Boolean(scheduleFullSync && nextUrl);

      await updateConversationSyncMetadata(prisma, conversationId, {
        fbConversationId,
        historySyncedAt: new Date().toISOString(),
        historyComplete,
        historyNextCursor: nextUrl || null,
        historySyncInProgress: willContinueInBackground,
        hasPreConnectionHistory,
        oldestSyncedMessageAt: persisted.oldestCreatedAt ? persisted.oldestCreatedAt.toISOString() : null,
        pageConnectedAt: resolved.pageConnectedAt ? resolved.pageConnectedAt.toISOString() : null,
        ...(attachedPhone ? { extractedPhone: attachedPhone } : {}),
      });

      if (willContinueInBackground) {
        await scheduleBackgroundFullHistorySync({
          conversationId,
          companyId,
          customerId: effectiveCustomerId,
          psid,
          pageId: resolved.pageId,
          fbConversationId,
          nextUrl,
          pageConnectedAt: resolved.pageConnectedAt ? resolved.pageConnectedAt.toISOString() : null,
        });
      }

      console.log(
        `✅ [FB-HISTORY-SYNC] Initial sync conv=${conversationId} saved=${persisted.saved} skipped=${persisted.skipped} preConn=${hasPreConnectionHistory} complete=${historyComplete} in ${Date.now() - startedAt}ms`,
      );

      return {
        synced: true,
        alreadySynced: false,
        totalFetched: batch.length,
        saved: persisted.saved,
        skipped: persisted.skipped,
        errors: persisted.errors,
        hasPreConnectionHistory,
        historyComplete,
        historySyncInProgress: willContinueInBackground,
        extractedPhone: attachedPhone,
        pageConnectedAt: resolved.pageConnectedAt ? resolved.pageConnectedAt.toISOString() : null,
        fbConversationId,
      };
    } catch (err) {
      const timedOut = err?.code === 'ECONNABORTED' || /timeout/i.test(err?.message || '');
      console.warn(
        `⚠️ [FB-HISTORY-SYNC] Initial sync failed for conv=${conversationId} (timedOut=${timedOut}):`,
        err?.response?.data?.error?.message || err.message,
      );
      return {
        synced: false,
        timedOut,
        reason: err?.response?.data?.error?.message || err.message,
      };
    } finally {
      inFlightInitialSyncs.delete(conversationId);
    }
  })();

  inFlightInitialSyncs.set(conversationId, runPromise);
  return runPromise;
};

/**
 * Stage 2 (Background / Full): Walk remaining pagination cursors until the entire
 * conversation thread is synced (up to `maxPages`), paced safely under Meta's
 * 2 req/sec Conversations API ceiling and responsive to `X-Business-Use-Case-Usage`.
 */
const syncFullFacebookConversationHistory = async ({
  conversationId,
  companyId,
  customerId = null,
  psid = null,
  pageId = null,
  pageAccessToken = null,
  fbConversationId = null,
  nextUrl = null,
  pageConnectedAt = null,
  maxPages = MAX_BACKGROUND_PAGES,
  resolveMissingAttachmentUrls = false,
}) => {
  if (!conversationId || !companyId) {
    return { success: false, reason: 'missing_params' };
  }
  if (inFlightFullSyncs.has(conversationId)) {
    return { success: true, alreadyRunning: true };
  }

  inFlightFullSyncs.add(conversationId);
  const prisma = getSharedPrismaClient();
  const apiVer = getMetaGraphApiVersion();

  try {
    const conversation = await prisma.conversation.findFirst({
      where: { id: conversationId, companyId, channel: 'FACEBOOK' },
      include: {
        customer: { select: { id: true, facebookId: true, phone: true } },
      },
    });
    if (!conversation) {
      return { success: false, reason: 'conversation_not_found' };
    }

    const effectivePsid = psid || conversation.customer?.facebookId;
    const effectiveCustomerId = customerId || conversation.customer?.id;
    if (!effectivePsid) {
      return { success: false, reason: 'missing_customer_psid' };
    }

    const convMeta = parseJsonSafely(conversation.metadata, {});
    const resolved = await resolvePageContext(prisma, {
      companyId,
      conversation,
      pageId,
      pageAccessToken,
      pageConnectedAt: pageConnectedAt || convMeta.pageConnectedAt,
    });
    if (!resolved.pageId || !resolved.accessToken) {
      await updateConversationSyncMetadata(prisma, conversationId, { historySyncInProgress: false });
      return { success: false, reason: 'missing_page_token' };
    }

    let resolvedFbConvId = fbConversationId || convMeta.fbConversationId || null;
    if (!resolvedFbConvId) {
      const convResp = await withGraphRetry(
        `resolve fbConversationId ${conversationId}`,
        () =>
          axios.get(`https://graph.facebook.com/${apiVer}/${resolved.pageId}/conversations`, {
            params: { user_id: effectivePsid, fields: 'id', access_token: resolved.accessToken },
            timeout: 15000,
          }),
        { pacePageId: resolved.pageId },
      );
      resolvedFbConvId = convResp.data?.data?.[0]?.id || null;
    }

    if (!resolvedFbConvId) {
      await updateConversationSyncMetadata(prisma, conversationId, { historySyncInProgress: false });
      return { success: false, reason: 'fb_conversation_not_found' };
    }

    let cursorUrl =
      nextUrl ||
      `https://graph.facebook.com/${apiVer}/${resolvedFbConvId}/messages?fields=${encodeURIComponent(
        GRAPH_MESSAGES_FIELDS,
      )}&limit=${INITIAL_SYNC_LIMIT}&access_token=${encodeURIComponent(resolved.accessToken)}`;

    let pagesFetched = 0;
    let totalFetched = 0;
    let totalSaved = 0;
    let totalSkipped = 0;
    let totalErrors = 0;
    let oldestCreatedAt = convMeta.oldestSyncedMessageAt ? new Date(convMeta.oldestSyncedMessageAt) : null;
    let attachedPhone = convMeta.extractedPhone || (conversation.customer?.phone?.trim() || null);

    while (cursorUrl && pagesFetched < maxPages) {
      const response = await withGraphRetry(
        `fetch messages page ${pagesFetched + 1} conv=${conversationId}`,
        () => axios.get(cursorUrl, { timeout: FULL_SYNC_PAGE_TIMEOUT_MS }),
        { pacePageId: resolved.pageId },
      );

      const data = response.data || {};
      const batch = Array.isArray(data.data) ? data.data : [];
      totalFetched += batch.length;

      if (batch.length > 0) {
        const persisted = await persistGraphMessagesBatch(prisma, batch, {
          conversationId,
          psid: effectivePsid,
          pageId: resolved.pageId,
          accessToken: resolved.accessToken,
          apiVer,
          resolveMissingAttachmentUrls,
        });
        totalSaved += persisted.saved;
        totalSkipped += persisted.skipped;
        totalErrors += persisted.errors;

        if (persisted.oldestCreatedAt && (!oldestCreatedAt || persisted.oldestCreatedAt < oldestCreatedAt)) {
          oldestCreatedAt = persisted.oldestCreatedAt;
        }

        if (!attachedPhone) {
          const foundPhone = extractEgyptianPhoneFromMessages(persisted.savedRecords);
          if (foundPhone) {
            attachedPhone = await attachExtractedPhoneToCustomer(prisma, {
              customerId: effectiveCustomerId,
              companyId,
              phone: foundPhone,
            });
          }
        }
      }

      pagesFetched += 1;
      cursorUrl = data.paging?.next || null;
    }

    const historyComplete = !cursorUrl;
    const connectedMs = resolved.pageConnectedAt ? resolved.pageConnectedAt.getTime() : null;
    const oldestMs = oldestCreatedAt ? oldestCreatedAt.getTime() : null;
    const hasPreConnectionHistory = Boolean(
      convMeta.hasPreConnectionHistory ||
        (oldestMs && connectedMs && oldestMs < connectedMs) ||
        totalSaved > 0,
    );

    await updateConversationSyncMetadata(prisma, conversationId, {
      fbConversationId: resolvedFbConvId,
      historySyncedAt: new Date().toISOString(),
      historyComplete,
      historyNextCursor: cursorUrl || null,
      historySyncInProgress: false,
      hasPreConnectionHistory,
      oldestSyncedMessageAt: oldestCreatedAt ? oldestCreatedAt.toISOString() : null,
      pageConnectedAt: resolved.pageConnectedAt ? resolved.pageConnectedAt.toISOString() : null,
      ...(attachedPhone ? { extractedPhone: attachedPhone } : {}),
    });

    // Notify live inbox viewers when older messages arrive
    if (totalSaved > 0) {
      try {
        const socketService = require('./socketService');
        const io = socketService.getIO();
        if (io) {
          io.to(`company_${companyId}`).emit('conversation_history_synced', {
            conversationId,
            companyId,
            saved: totalSaved,
            totalFetched,
            historyComplete,
            hasPreConnectionHistory,
            extractedPhone: attachedPhone || null,
          });
        }
      } catch {
        // socket broadcast is best-effort
      }
    }

    console.log(
      `✅ [FB-HISTORY-SYNC] Full sync finished conv=${conversationId} pages=${pagesFetched} fetched=${totalFetched} saved=${totalSaved} complete=${historyComplete}`,
    );

    return {
      success: true,
      totalFetched,
      saved: totalSaved,
      skipped: totalSkipped,
      errors: totalErrors,
      pagesFetched,
      historyComplete,
      hasPreConnectionHistory,
      extractedPhone: attachedPhone || null,
    };
  } catch (error) {
    console.error(
      `❌ [FB-HISTORY-SYNC] Full sync failed for conv=${conversationId}:`,
      error?.response?.data?.error?.message || error.message,
    );
    await updateConversationSyncMetadata(prisma, conversationId, { historySyncInProgress: false });
    throw error;
  } finally {
    inFlightFullSyncs.delete(conversationId);
  }
};

module.exports = {
  ensureInitialFacebookHistorySynced,
  syncFullFacebookConversationHistory,
  scheduleBackgroundFullHistorySync,
  syncRecentPageConversations,
  scheduleRecentPageConversationsSync,
  extractEgyptianPhoneFromMessages,
  attachExtractedPhoneToCustomer,
  computeUsageBackoffMs,
  normalizeFacebookMessageText,
  buildFacebookMessageSignature,
  __testables: {
    parseJsonSafely,
    normalizeFacebookMessageText,
    normalizeFacebookMessageTimestamp,
    buildFacebookMessageSignature,
    computeUsageBackoffMs,
    extractEgyptianPhoneFromMessages,
    isRetryableGraphError,
    getGraphErrorCode,
    inFlightInitialSyncs,
    inFlightFullSyncs,
    inFlightPageRecentSyncs,
    pageLastCallAt,
  },
};
