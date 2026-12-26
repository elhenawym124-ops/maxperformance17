'use strict';

/**
 * legacyChatOrderService.js
 *
 * Extracts structured legacy/unregistered order candidates from synced Facebook
 * conversations and lets merchants approve (1-click convert to real Order via
 * orderService.createOrderFromConversation) or dismiss them without ever
 * polluting revenue reports with unverified AI guesses.
 */

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { getSharedPrismaClient } = require('./sharedDatabase');
const { toAsciiDigits } = require('../utils/phoneNormalization');
const {
  extractEgyptianPhoneFromMessages,
  attachExtractedPhoneToCustomer,
} = require('./facebookHistorySyncService');

const AI_CACHE_VERSION = 4;
const MAX_LEGACY_VISION_IMAGES = 4;
const MAX_LEGACY_VISION_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB per image cap
const MAX_LEGACY_VOICE_NOTES = 2;
const MAX_LEGACY_VOICE_BYTES = 5 * 1024 * 1024; // 5 MB per voice note cap
const UPLOADS_ROOT = path.resolve(__dirname, '..', 'uploads');

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
  '.mp4': 'audio/mp4',
};

const AUDIO_EXT_REGEX = /\.(?:ogg|opus|mp3|m4a|aac|wav|webm)(?:\?|$)/i;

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

const unwrapProxyImageUrl = (rawUrl) => {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/v1/proxy-image') || trimmed.startsWith('/api/proxy-image')) {
    try {
      const parsed = new URL(trimmed, 'https://maxp.online');
      const inner = parsed.searchParams.get('url');
      if (inner && /^https?:\/\//i.test(inner)) {
        return inner.trim();
      }
    } catch {
      // ignore malformed proxy URL
    }
  }
  return trimmed;
};

const isStickerUrl = (url) => {
  const lower = String(url || '').toLowerCase();
  // Facebook thumbs-up / Messenger stickers CDN path
  return lower.includes('/t39.1997-6/') || lower.includes('sticker');
};

const extractImageUrlsFromMessage = (msg) => {
  if (!msg) return [];
  const rawAttachments = parseJsonSafely(msg.attachments, null);
  const attList = Array.isArray(rawAttachments)
    ? rawAttachments
    : rawAttachments && typeof rawAttachments === 'object'
      ? [rawAttachments]
      : [];

  // Facebook stickers arrive with type='IMAGE' + a companion { type: 'sticker' } attachment.
  // Skip them completely so we never waste Vision tokens on thumbs-up stickers.
  if (attList.some((a) => String(a?.type || '').toLowerCase() === 'sticker')) {
    return [];
  }

  const urls = [];
  const pushClean = (candidate) => {
    const unwrapped = unwrapProxyImageUrl(candidate);
    if (!unwrapped) return;
    if (!/^(?:https?:\/\/|\/uploads\/)/i.test(unwrapped)) return;
    if (isStickerUrl(unwrapped)) return;
    if (!urls.includes(unwrapped)) urls.push(unwrapped);
  };

  for (const att of attList) {
    if (!att || typeof att !== 'object') continue;
    const kind = String(att.type || '').toLowerCase();
    const mime = String(att.mime_type || att.mimeType || '').toLowerCase();
    if (kind === 'image' || kind === 'photo' || kind === 'picture' || kind === 'animated_image' || mime.startsWith('image/')) {
      pushClean(att.url || att.payload?.url || att.image_url || att.imageUrl || att.file_url || att.fileUrl);
    }
  }

  const rawContent = String(msg.content || '').trim();
  const inlineImgMatch = rawContent.match(/\|IMAGE_URL\|(\S+)/i);
  if (inlineImgMatch?.[1]) {
    pushClean(inlineImgMatch[1]);
  }

  const msgType = String(msg.type || '').toUpperCase();
  if (
    msgType === 'IMAGE' ||
    rawContent.startsWith('/api/v1/proxy-image') ||
    rawContent.startsWith('/uploads/chat-media/')
  ) {
    const firstToken = rawContent.split(/\s+/)[0];
    pushClean(firstToken);
  }

  return urls;
};

const resolveLocalUploadImage = async (rawUrl) => {
  let pathname = '';
  if (rawUrl.startsWith('/uploads/')) {
    pathname = rawUrl;
  } else if (/^https?:\/\//i.test(rawUrl)) {
    try {
      const parsed = new URL(rawUrl);
      const publicOrigin = (process.env.PUBLIC_BASE_URL || 'https://maxp.online').replace(/\/+$/, '');
      let allowedHost = 'maxp.online';
      try {
        allowedHost = new URL(publicOrigin).hostname.toLowerCase();
      } catch {
        // default maxp.online
      }
      if (parsed.hostname.toLowerCase() === allowedHost && parsed.pathname.startsWith('/uploads/')) {
        pathname = parsed.pathname;
      }
    } catch {
      return null;
    }
  }

  if (!pathname.startsWith('/uploads/')) return null;

  const relPath = decodeURIComponent(pathname.replace(/^\/uploads\//, ''));
  const resolvedPath = path.resolve(UPLOADS_ROOT, relPath);
  if (!resolvedPath.startsWith(UPLOADS_ROOT + path.sep)) {
    return null;
  }

  try {
    const stat = await fs.promises.stat(resolvedPath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_LEGACY_VISION_IMAGE_BYTES) {
      return null;
    }
    const buf = await fs.promises.readFile(resolvedPath);
    const ext = path.extname(resolvedPath).toLowerCase();
    const mimeType = MIME_BY_EXT[ext] || 'image/jpeg';
    return {
      data_url: `data:${mimeType};base64,${buf.toString('base64')}`,
      mime_type: mimeType,
    };
  } catch {
    return null;
  }
};

const resolveChatImageToDataUrl = async (rawUrl) => {
  const local = await resolveLocalUploadImage(rawUrl);
  if (local) return local;

  if (!/^https?:\/\//i.test(rawUrl)) return null;

  try {
    const resp = await axios.get(rawUrl, {
      responseType: 'arraybuffer',
      timeout: 5000,
      maxContentLength: MAX_LEGACY_VISION_IMAGE_BYTES,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });
    if (resp.status !== 200 || !resp.data) return null;
    const rawCt = String(resp.headers?.['content-type'] || 'image/jpeg').split(';')[0].trim().toLowerCase();
    if (!rawCt.startsWith('image/')) return null;
    const buf = Buffer.from(resp.data);
    if (buf.length === 0 || buf.length > MAX_LEGACY_VISION_IMAGE_BYTES) return null;
    return {
      data_url: `data:${rawCt};base64,${buf.toString('base64')}`,
      mime_type: rawCt,
    };
  } catch {
    return null;
  }
};

/**
 * Select up to MAX_LEGACY_VISION_IMAGES non-sticker images from the latest 50 messages,
 * prioritizing customer images (product photos, receipts, handwritten order info),
 * then page images, and pre-encoding them as Base64 data URLs.
 */
const collectVisionImagesForMessages = async (sortedAsc) => {
  const seenUrls = new Set();
  const candidates = [];

  for (let i = 0; i < sortedAsc.length; i += 1) {
    const m = sortedAsc[i];
    const msgIdx = i;
    const urls = extractImageUrlsFromMessage(m);
    for (const url of urls) {
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      candidates.push({
        msgIdx,
        sender: m.isFromCustomer ? 'customer' : 'page',
        createdAt: m.createdAt ? new Date(m.createdAt).toISOString() : null,
        url,
      });
    }
  }

  if (candidates.length === 0) {
    return { images: [], imageIndicesByMsgIdx: new Map() };
  }

  // Prioritize customer images (newest first), then page images (newest first), up to cap
  const customerCandidates = candidates.filter((c) => c.sender === 'customer').reverse();
  const pageCandidates = candidates.filter((c) => c.sender !== 'customer').reverse();
  const selected = [...customerCandidates, ...pageCandidates]
    .slice(0, MAX_LEGACY_VISION_IMAGES)
    .sort((a, b) => a.msgIdx - b.msgIdx);

  const resolved = await Promise.all(
    selected.map(async (item) => {
      const encoded = await resolveChatImageToDataUrl(item.url);
      if (!encoded) return null;
      return {
        ...item,
        data_url: encoded.data_url,
        mime_type: encoded.mime_type,
      };
    }),
  );

  const images = [];
  const imageIndicesByMsgIdx = new Map();
  let nextIdx = 1;

  for (const item of resolved) {
    if (!item) continue;
    const imageIndex = nextIdx;
    nextIdx += 1;
    images.push({
      index: imageIndex,
      sender: item.sender,
      created_at: item.createdAt,
      data_url: item.data_url,
      mime_type: item.mime_type,
    });
    const list = imageIndicesByMsgIdx.get(item.msgIdx) || [];
    list.push(imageIndex);
    imageIndicesByMsgIdx.set(item.msgIdx, list);
  }

  return { images, imageIndicesByMsgIdx };
};

const extractAudioUrlsFromMessage = (msg) => {
  if (!msg) return [];
  const rawAttachments = parseJsonSafely(msg.attachments, null);
  const attList = Array.isArray(rawAttachments) ? rawAttachments : [];
  const urls = [];
  const pushClean = (candidate) => {
    const trimmed = String(candidate || '').trim();
    if (!trimmed) return;
    if (!/^(?:https?:\/\/|\/uploads\/)/i.test(trimmed)) return;
    if (!urls.includes(trimmed)) urls.push(trimmed);
  };

  for (const att of attList) {
    if (!att || typeof att !== 'object') continue;
    const kind = String(att.type || '').toLowerCase();
    const mime = String(att.mime_type || att.mimeType || '').toLowerCase();
    const attUrl = String(att.url || att.file_url || att.fileUrl || '').trim();
    if (
      kind === 'audio' ||
      kind === 'voice' ||
      kind === 'voice_note' ||
      mime.startsWith('audio/') ||
      (attUrl && (AUDIO_EXT_REGEX.test(attUrl) || /audioclip/i.test(attUrl)))
    ) {
      pushClean(attUrl);
    }
  }

  const rawContent = String(msg.content || '').trim();
  const inlineAudioMatch = rawContent.match(/\|AUDIO_URL\|(\S+)/i);
  if (inlineAudioMatch?.[1]) {
    pushClean(inlineAudioMatch[1]);
  }

  const msgType = String(msg.type || '').toUpperCase();
  if (msgType === 'AUDIO' || (msgType === 'FILE' && (AUDIO_EXT_REGEX.test(rawContent) || /audioclip/i.test(rawContent)))) {
    const firstToken = rawContent.split(/\s+/)[0];
    pushClean(firstToken);
  }

  return urls;
};

const resolveChatAudioToDataUrl = async (rawUrl) => {
  // Check local /uploads/ first
  let pathname = '';
  if (rawUrl.startsWith('/uploads/')) {
    pathname = rawUrl;
  } else if (/^https?:\/\//i.test(rawUrl)) {
    try {
      const parsed = new URL(rawUrl);
      const publicOrigin = (process.env.PUBLIC_BASE_URL || 'https://maxp.online').replace(/\/+$/, '');
      let allowedHost = 'maxp.online';
      try {
        allowedHost = new URL(publicOrigin).hostname.toLowerCase();
      } catch {
        // default
      }
      if (parsed.hostname.toLowerCase() === allowedHost && parsed.pathname.startsWith('/uploads/')) {
        pathname = parsed.pathname;
      }
    } catch {
      // ignore
    }
  }

  if (pathname.startsWith('/uploads/')) {
    const relPath = decodeURIComponent(pathname.replace(/^\/uploads\//, ''));
    const resolvedPath = path.resolve(UPLOADS_ROOT, relPath);
    if (resolvedPath.startsWith(UPLOADS_ROOT + path.sep)) {
      try {
        const stat = await fs.promises.stat(resolvedPath);
        if (stat.isFile() && stat.size > 0 && stat.size <= MAX_LEGACY_VOICE_BYTES) {
          const buf = await fs.promises.readFile(resolvedPath);
          const ext = path.extname(resolvedPath).toLowerCase();
          const mimeType = MIME_BY_EXT[ext] || 'audio/ogg';
          return { data_url: `data:${mimeType};base64,${buf.toString('base64')}`, mime_type: mimeType };
        }
      } catch {
        // fall through to HTTP fetch
      }
    }
  }

  if (!/^https?:\/\//i.test(rawUrl)) return null;

  try {
    const resp = await axios.get(rawUrl, {
      responseType: 'arraybuffer',
      timeout: 5000,
      maxContentLength: MAX_LEGACY_VOICE_BYTES,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });
    if (resp.status !== 200 || !resp.data) return null;
    const rawCt = String(resp.headers?.['content-type'] || 'audio/ogg').split(';')[0].trim().toLowerCase();
    if (!rawCt.startsWith('audio/') && rawCt !== 'video/mp4' && rawCt !== 'application/octet-stream') return null;
    const normalizedMime = rawCt === 'video/mp4' || rawCt === 'application/octet-stream' ? 'audio/mp4' : rawCt;
    const buf = Buffer.from(resp.data);
    if (buf.length === 0 || buf.length > MAX_LEGACY_VOICE_BYTES) return null;
    return {
      data_url: `data:${normalizedMime};base64,${buf.toString('base64')}`,
      mime_type: normalizedMime,
    };
  } catch {
    return null;
  }
};

const collectVoiceNotesForMessages = async (messagesAsc) => {
  const seenUrls = new Set();
  const candidates = [];

  for (let i = 0; i < messagesAsc.length; i += 1) {
    const m = messagesAsc[i];
    const urls = extractAudioUrlsFromMessage(m);
    for (const url of urls) {
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      candidates.push({
        msgIdx: i,
        sender: m.isFromCustomer ? 'customer' : 'page',
        createdAt: m.createdAt ? new Date(m.createdAt).toISOString() : null,
        url,
      });
    }
  }

  if (candidates.length === 0) {
    return { audios: [], audioIndicesByMsgIdx: new Map() };
  }

  // Prioritize customer voice notes (newest first), then page voice notes, up to cap
  const customerCandidates = candidates.filter((c) => c.sender === 'customer').reverse();
  const pageCandidates = candidates.filter((c) => c.sender !== 'customer').reverse();
  const selected = [...customerCandidates, ...pageCandidates]
    .slice(0, MAX_LEGACY_VOICE_NOTES)
    .sort((a, b) => a.msgIdx - b.msgIdx);

  const resolved = await Promise.all(
    selected.map(async (item) => {
      const encoded = await resolveChatAudioToDataUrl(item.url);
      if (!encoded) return null;
      return { ...item, data_url: encoded.data_url, mime_type: encoded.mime_type };
    }),
  );

  const audios = [];
  const audioIndicesByMsgIdx = new Map();
  let nextIdx = 1;

  for (const item of resolved) {
    if (!item) continue;
    const audioIndex = nextIdx;
    nextIdx += 1;
    audios.push({
      index: audioIndex,
      sender: item.sender,
      created_at: item.createdAt,
      data_url: item.data_url,
      mime_type: item.mime_type,
    });
    const list = audioIndicesByMsgIdx.get(item.msgIdx) || [];
    list.push(audioIndex);
    audioIndicesByMsgIdx.set(item.msgIdx, list);
  }

  return { audios, audioIndicesByMsgIdx };
};

const buildEgyptianPhoneVariants = (rawPhones) => {
  const variants = new Set();
  for (const raw of rawPhones || []) {
    if (!raw) continue;
    const ascii = toAsciiDigits(String(raw)).replace(/\D/g, '');
    let local11 = '';
    if (ascii.startsWith('0020') && ascii.length === 14) local11 = '0' + ascii.slice(4);
    else if (ascii.startsWith('20') && ascii.length === 12) local11 = '0' + ascii.slice(2);
    else if (ascii.length === 10 && ascii.startsWith('1')) local11 = '0' + ascii;
    else if (ascii.length === 11 && ascii.startsWith('01')) local11 = ascii;

    if (local11 && /^01[0125]\d{8}$/.test(local11)) {
      variants.add(local11);
      variants.add(`2${local11}`);
      variants.add(`+2${local11}`);
      variants.add(`002${local11}`);
    } else if (String(raw).trim().length >= 8) {
      variants.add(String(raw).trim());
    }
  }
  return Array.from(variants);
};

/**
 * Re-read fresh conversation.metadata right before writing to prevent clobbering
 * concurrent webhook or background history-sync metadata updates during AI calls.
 */
const mergeConversationMetadata = async (prisma, conversationId, patch, fallbackMeta = {}) => {
  let latestMeta = fallbackMeta;
  if (typeof prisma.conversation?.findUnique === 'function') {
    try {
      const fresh = await prisma.conversation.findUnique({
        where: { id: conversationId },
        select: { metadata: true },
      });
      if (fresh) {
        latestMeta = parseJsonSafely(fresh.metadata, fallbackMeta);
      }
    } catch {
      // keep fallbackMeta
    }
  }
  const merged = { ...latestMeta, ...patch };
  await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      metadata: JSON.stringify(merged),
      updatedAt: new Date(),
    },
  });
  return merged;
};

/**
 * Smart message windowing for very long VIP threads (> 50 messages):
 * Keeps the latest 35 messages verbatim AND pulls up to 15 highest-signal earlier
 * booking messages (phone, address, confirmation, price/product, photo/audio) so
 * original booking details never drop out of the AI context window.
 */
const selectSmartMessageWindow = (sortedAsc, { maxTotal = 50, keepRecent = 35 } = {}) => {
  if (!Array.isArray(sortedAsc) || sortedAsc.length <= maxTotal) {
    return sortedAsc || [];
  }

  const recentStart = Math.max(0, sortedAsc.length - keepRecent);
  // Reserve 1 slot for the synthetic gap marker so total returned stays <= maxTotal
  const olderBudget = Math.max(1, maxTotal - keepRecent - 1);

  const scoredOlder = [];
  for (let i = 0; i < recentStart; i += 1) {
    const m = sortedAsc[i];
    const txt = toAsciiDigits(String(m?.content || ''));
    let score = 0;
    if (/(?:01[0125]\d{8})/.test(txt)) score += 5;
    if (ORDER_CONFIRMED_REGEX.test(txt)) score += 4;
    if (ADDRESS_HINT_REGEX.test(txt)) score += 3;
    if (ORDER_INTENT_REGEX.test(txt)) score += 2;
    if (/\b[1-9]\d{2,4}\b/.test(txt)) score += 1;
    if (extractImageUrlsFromMessage(m).length > 0) score += 2;
    if (extractAudioUrlsFromMessage(m).length > 0) score += 3;
    if (score > 0) {
      scoredOlder.push({ idx: i, score });
    }
  }

  if (scoredOlder.length === 0) {
    return sortedAsc.slice(-maxTotal);
  }

  // Pick top-scored older messages (breaking ties in favor of more recent ones)
  scoredOlder.sort((a, b) => b.score - a.score || b.idx - a.idx);
  const selectedIndices = new Set();
  for (const item of scoredOlder) {
    if (selectedIndices.size >= olderBudget) break;
    selectedIndices.add(item.idx);
    if (selectedIndices.size < olderBudget && item.idx + 1 < recentStart) {
      selectedIndices.add(item.idx + 1);
    }
  }

  const orderedOlderIdx = Array.from(selectedIndices).sort((a, b) => a - b).slice(0, olderBudget);
  const olderSlice = orderedOlderIdx.map((idx) => sortedAsc[idx]);
  const omittedCount = recentStart - olderSlice.length;

  const recentSlice = sortedAsc.slice(recentStart);
  if (omittedCount > 0 && olderSlice.length > 0) {
    return [
      ...olderSlice,
      {
        id: '__window_gap__',
        isFromCustomer: false,
        type: 'TEXT',
        content: `[... تم اختصار ${omittedCount} رسالة سابقة غير مرتبطة بالحجز بين التفاصيل القديمة والمتابعة الأخيرة ...]`,
        createdAt: null,
        __synthetic: true,
      },
      ...recentSlice,
    ];
  }

  return [...olderSlice, ...recentSlice];
};

const ORDER_INTENT_REGEX =
  /(اوردر|أوردر|الاوردر|الأوردر|طلب|طلبي|طلبت|حجز|احجز|احجزلي|تأكيد|اكد|توصيل|الشحن|شحن|العنوان|المندوب|وصل|فين\s+حاجت|استبدال|تبديل|مرتجع|فاتور|بوليص|تم\s+تسجيل|تم\s+التأكيد)/i;

const PAGE_FORM_PROMPT_REGEX =
  /(?:لتاكيد\s+الاوردر\s+ممكن|لطلب\s+الاوردر\s*[:\s]|الاسم\s*:\s*رقم\s+الموبايل)/i;

const ORDER_CONFIRMED_REGEX =
  /(?:تم\s+حجز\s+الاوردر|تم\s+حجز\s+الأوردر|تم\s+تسجيل\s+(?:الاوردر|الأوردر|طلبك)|تم\s+تأكيد\s+(?:الاوردر|الأوردر|طلبك)|طلع\s+ل\s*شرك[هة]\s+الشحن)/i;

const ORDER_CANCELLED_REGEX =
  /(?:الغ[يیى]\s+(?:الاوردر|الأوردر|الطلب)|نلغ[يیى]\s+(?:الاوردر|الأوردر|الطلب)|الغيه|الغيها|تم\s+الالغاء|تم\s+الإلغاء|ملغ[يیى])/i;

// Note: Arabic 'ش' (abbreviation for شارع) MUST be preceded by start/whitespace so it never matches
// words ending in ش like مش / مفيش / مجاش / مقدرش.
const ADDRESS_HINT_REGEX =
  /(?:(?:^|\s)ش(?:\.|\s)\s*[\u0600-\u06FFa-zA-Z0-9]|شارع|عمارة|عماره|برج\s|الدور|شقة|شقه|ميدان|بجوار|أمام|امام|ناصية|ناصيه|كومباوند|كمبوند|حدائق|حدايق|محطة|محطه|طريق\s|الحي\s|منطقة|منطقه|قرية|قريه|(?:\s|^)حي\s)/i;

const EGYPT_GOVERNORATES = [
  { canonical: 'القاهرة', patterns: [/القاهره|القاهرة|cairo|مدينة نصر|المعادي|مصر الجديدة|حلوان|شبرا|الزمالك|التجمع|الشروق|الرحاب|العبور|عين شمس|المطرية/i] },
  { canonical: 'الجيزة', patterns: [/الجيزه|الجيزة|giza|المهندسين|الدقي|الهرم|فيصل|اكتوبر|أكتوبر|الشيخ زايد|زايد|حدائق|العمرانية|امبابة|إمبابة|الوراق|البدرشين/i] },
  { canonical: 'الإسكندرية', patterns: [/الاسكندرية|الإسكندرية|الاسكندريه|اسكندرية|اسكندريه|alexandria|سموحة|ميامي|المنتزه|سيدي بشر|سيدي جابر|العجمي|محرم بك|لوران/i] },
  { canonical: 'الدقهلية', patterns: [/الدقهلية|الدقهليه|المنصورة|المنصوره|ميت غمر|طلخا/i] },
  { canonical: 'الشرقية', patterns: [/الشرقية|الشرقيه|الزقازيق|العاشر من رمضان|بلبيس/i] },
  { canonical: 'الغربية', patterns: [/الغربية|الغربيه|طنطا|المحلة|المحله/i] },
  { canonical: 'القليوبية', patterns: [/القليوبية|القليوبيه|بنها|شبرا الخيمة|قليوب/i] },
  { canonical: 'المنوفية', patterns: [/المنوفية|المنوفيه|شبين الكوم|السادات|منوف/i] },
  { canonical: 'البحيرة', patterns: [/البحيرة|البحيره|دمنهور|كفر الدوار/i] },
  { canonical: 'كفر الشيخ', patterns: [/كفر الشيخ|دسوق/i] },
  { canonical: 'دمياط', patterns: [/دمياط|راس البر|رأس البر/i] },
  { canonical: 'بورسعيد', patterns: [/بورسعيد|بور سعيد/i] },
  { canonical: 'الإسماعيلية', patterns: [/الاسماعيلية|الإسماعيلية|الاسماعيليه/i] },
  { canonical: 'السويس', patterns: [/السويس/i] },
  { canonical: 'الفيوم', patterns: [/الفيوم/i] },
  { canonical: 'بني سويف', patterns: [/بني سويف|بنى سويف/i] },
  { canonical: 'المنيا', patterns: [/المنيا/i] },
  { canonical: 'أسيوط', patterns: [/اسيوط|أسيوط/i] },
  { canonical: 'سوهاج', patterns: [/سوهاج/i] },
  { canonical: 'قنا', patterns: [/قنا|نجع حمادي/i] },
  { canonical: 'الأقصر', patterns: [/الاقصر|الأقصر/i] },
  { canonical: 'أسوان', patterns: [/اسوان|أسوان/i] },
  { canonical: 'مطروح', patterns: [/مطروح|مرسى مطروح/i] },
  { canonical: 'البحر الأحمر', patterns: [/البحر الاحمر|البحر الأحمر|الغردقة|الغردقه/i] },
  { canonical: 'الوادي الجديد', patterns: [/الوادي الجديد/i] },
  { canonical: 'شمال سيناء', patterns: [/شمال سيناء|العريش/i] },
  { canonical: 'جنوب سيناء', patterns: [/جنوب سيناء|شرم الشيخ|دهب/i] },
];

const ARABIC_COLORS = [
  'أوف وايت',
  'اوف وايت',
  'أبيض',
  'ابيض',
  'أسود',
  'اسود',
  'بيج',
  'جملي',
  'هافان',
  'كحلي',
  'نبيتي',
  'كشمير',
  'زيتي',
  'بني',
  'رمادي',
  'جراي',
  'أحمر',
  'احمر',
  'أزرق',
  'ازرق',
  'أخضر',
  'اخضر',
  'بينك',
  'وردي',
  'موف',
  'رصاصي',
  'فضي',
  'ذهبي',
  'سماوي',
  'جنزاري',
  'مستردة',
  'تركواز',
];

const isGenericCustomerName = (name) => {
  const clean = String(name || '').trim();
  if (!clean || clean.length < 2) return true;
  return /^(عميل فيسبوك|عميل جديد|facebook|user|مستخدم)/i.test(clean);
};

const extractPriceFromText = (text) => {
  const normalized = toAsciiDigits(text || '').replace(/,/g, '');
  // Priority 1: Explicit total/price label
  const labeled = normalized.match(
    /(?:الإجمالي|الاجمالي|اجمالي|توتال|total|السعر|سعره|بـ|ب)\s*[:=]?\s*(\d{2,5}(?:\.\d{1,2})?)\s*(?:ج\.?م|جنيه|جنيهات|ج\b|egp)?/i,
  );
  if (labeled?.[1]) {
    const val = Number(labeled[1]);
    if (val >= 30 && val <= 50000) return val;
  }

  // Priority 2: Amount followed by Egyptian currency unit
  const currency = normalized.match(/(\d{2,5}(?:\.\d{1,2})?)\s*(?:ج\.?م|جنيه|جنيهات|egp|ج(?=\s|$|[،.,]))/i);
  if (currency?.[1]) {
    const val = Number(currency[1]);
    if (val >= 30 && val <= 50000) return val;
  }

  return null;
};

const extractSizeFromText = (text) => {
  const normalized = toAsciiDigits(text || '');
  const numeric = normalized.match(/(?:مقاس|المقاس|سايز|size)\s*[:=]?\s*(3[5-9]|4[0-8]|5[0-4])\b/i);
  if (numeric?.[1]) return numeric[1];

  const letter = normalized.match(
    /(?:مقاس|المقاس|سايز|size)\s*[:=]?\s*(3xl|2xl|xxl|xl|xs|s|m|l|سمول|ميديم|لارج|اكس لارج|إكس لارج|دبل اكس)\b/i,
  );
  if (letter?.[1]) return letter[1].toUpperCase();

  return null;
};

const extractColorFromText = (text) => {
  const str = String(text || '');
  for (const color of ARABIC_COLORS) {
    if (str.includes(color)) return color;
  }
  return null;
};

const extractQuantityFromText = (text) => {
  const normalized = toAsciiDigits(text || '');
  if (/(?:قطعتين|جوزين|اتنين|اثنين|2\s*(?:قطع|قطعه|قطعة|جوز))/i.test(normalized)) return 2;
  const match = normalized.match(/(\d)\s*(?:قطع|قطعه|قطعة|جوز)/i);
  if (match?.[1]) {
    const q = Number(match[1]);
    if (q >= 1 && q <= 10) return q;
  }
  return 1;
};

const extractGovernorateFromText = (text) => {
  const str = String(text || '');
  for (const gov of EGYPT_GOVERNORATES) {
    if (gov.patterns.some((re) => re.test(str))) {
      return gov.canonical;
    }
  }
  return null;
};

/**
 * Pure deterministic extractor for legacy/unregistered chat orders.
 * Returns null if the conversation lacks enough order signals.
 */
const extractLegacyOrderCandidate = (
  messages = [],
  { customer = null, products = [], conversationMeta = {} } = {},
) => {
  if (!Array.isArray(messages) || messages.length === 0) return null;

  const sortedAsc = [...messages]
    .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
    .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());

  if (sortedAsc.length === 0) return null;

  const combinedAllText = sortedAsc.map((m) => m.content).join('\n');
  const customerOnlyText = sortedAsc
    .filter((m) => m.isFromCustomer)
    .map((m) => m.content)
    .join('\n');
  const pageNonFormText = sortedAsc
    .filter((m) => !m.isFromCustomer && !PAGE_FORM_PROMPT_REGEX.test(m.content || ''))
    .map((m) => m.content)
    .join('\n');

  const hasCustomerOrderIntent = ORDER_INTENT_REGEX.test(customerOnlyText);
  const hasPageConfirmedOrder = ORDER_CONFIRMED_REGEX.test(pageNonFormText);
  const hasOrderIntent = hasCustomerOrderIntent || hasPageConfirmedOrder;

  // Detect explicit cancellation near the end of the thread (last 5 messages)
  const tailText = sortedAsc.slice(-5).map((m) => m.content).join('\n');
  const isLikelyCancelled = ORDER_CANCELLED_REGEX.test(tailText);

  // Extract phone (customer messages first, then conversation meta / customer record)
  const phoneFromMsgs = extractEgyptianPhoneFromMessages(sortedAsc);
  const customerPhone =
    phoneFromMsgs ||
    (conversationMeta?.extractedPhone ? String(conversationMeta.extractedPhone).trim() : null) ||
    (customer?.phone && String(customer.phone).trim().length >= 8 ? String(customer.phone).trim() : null);

  // Extract governorate & detailed address (prefer newest customer message with address hints)
  let city = null;
  let customerAddress = null;
  let productColor = null;
  let productSize = null;
  let productPrice = null;
  let quantity = 1;
  const evidenceSnippets = [];

  // Walk newest-first to capture latest choices (in case customer changed size/address)
  const sortedDesc = [...sortedAsc].reverse();

  for (const msg of sortedDesc) {
    const text = String(msg.content || '').trim();
    const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ').trim();
    if (!withoutUrls) continue;

    let msgContributed = false;

    if (!city) {
      const foundGov = extractGovernorateFromText(withoutUrls);
      if (foundGov) {
        city = foundGov;
        msgContributed = true;
      }
    }

    if (!customerAddress && msg.isFromCustomer && ADDRESS_HINT_REGEX.test(withoutUrls) && withoutUrls.length >= 10) {
      customerAddress = withoutUrls.slice(0, 220);
      msgContributed = true;
    }

    if (!productSize) {
      const foundSize = extractSizeFromText(withoutUrls);
      if (foundSize) {
        productSize = foundSize;
        msgContributed = true;
      }
    }

    if (!productColor) {
      const foundColor = extractColorFromText(withoutUrls);
      if (foundColor) {
        productColor = foundColor;
        msgContributed = true;
      }
    }

    if (productPrice === null) {
      const foundPrice = extractPriceFromText(withoutUrls);
      if (foundPrice !== null) {
        productPrice = foundPrice;
        msgContributed = true;
      }
    }

    if (quantity === 1 && msg.isFromCustomer) {
      const foundQty = extractQuantityFromText(withoutUrls);
      if (foundQty > 1) {
        quantity = foundQty;
        msgContributed = true;
      }
    }

    if (
      (msgContributed || (msg.isFromCustomer && ORDER_INTENT_REGEX.test(withoutUrls))) &&
      evidenceSnippets.length < 3
    ) {
      evidenceSnippets.push({
        sender: msg.isFromCustomer ? 'customer' : 'page',
        text: withoutUrls.slice(0, 140),
        createdAt: msg.createdAt || null,
      });
    }
  }

  // Match product name against company's active catalog (exact full name first, then strong token match)
  let matchedProduct = null;
  if (Array.isArray(products) && products.length > 0) {
    const normalizedAll = combinedAllText.toLowerCase();
    const candidates = products
      .filter((p) => p?.name && String(p.name).trim().length >= 3)
      .sort((a, b) => String(b.name).length - String(a.name).length);

    for (const prod of candidates) {
      if (normalizedAll.includes(String(prod.name).trim().toLowerCase())) {
        matchedProduct = prod;
        break;
      }
    }

    // Fallback: match distinctive product keywords (e.g., "سوت", "بنطلون", "جاكت") when uniquely or best matched
    if (!matchedProduct) {
      const stopWords = new Set(['طقم', 'شتوي', 'صيفي', 'قطعتين', 'قطع', 'قطعة', 'لون', 'مقاس', 'جديد', 'كلاسيك', 'حريمي', 'رجالي', 'مع', 'من', 'على']);
      let bestMatch = null;
      let bestHits = 0;
      for (const prod of candidates) {
        const tokens = String(prod.name)
          .toLowerCase()
          .split(/[\s+\-\/،,]+/)
          .filter((t) => t.length >= 3 && !stopWords.has(t));
        const hits = tokens.filter((t) => normalizedAll.includes(t)).length;
        if (hits > bestHits) {
          bestHits = hits;
          bestMatch = prod;
        }
      }
      if (bestMatch && bestHits >= 1) {
        matchedProduct = bestMatch;
      }
    }
  }

  const productName = matchedProduct?.name || null;
  if (productPrice === null && matchedProduct?.price != null) {
    const catalogPrice = Number(matchedProduct.price);
    if (Number.isFinite(catalogPrice) && catalogPrice > 0) {
      productPrice = catalogPrice;
    }
  }

  // Do not suggest creating an order if the customer explicitly cancelled it at the end of the chat
  if (isLikelyCancelled && !hasPageConfirmedOrder) {
    return null;
  }

  // Compute confidence score (0..1)
  let score = 0;
  if (hasOrderIntent) score += 0.3;
  if (hasPageConfirmedOrder) score += 0.2;
  if (customerPhone) score += 0.3;
  if (customerAddress || city) score += 0.2;
  if (productName || productPrice !== null || productSize || productColor) score += 0.2;

  // Require real contact/booking evidence so casual size/color questions + page form templates
  // never trigger false-positive order suggestions:
  // Either customer provided a phone number, OR the page confirmed booking with address/city.
  const hasActionableOrderData = Boolean(
    customerPhone || (hasPageConfirmedOrder && (customerAddress || city)),
  );
  if (score < 0.5 || !hasActionableOrderData) {
    return null;
  }

  const rawCustomerName = [customer?.firstName, customer?.lastName].filter(Boolean).join(' ').trim();
  const customerName = isGenericCustomerName(rawCustomerName) ? '' : rawCustomerName;

  return {
    customerName,
    customerPhone: customerPhone || '',
    productName: productName || 'طلب من المحادثة القديمة',
    productId: matchedProduct?.id || null,
    productColor: productColor || '',
    productSize: productSize || '',
    productPrice: productPrice !== null ? productPrice : 0,
    quantity,
    city: city || '',
    customerAddress: customerAddress || '',
    confidence: Number(Math.min(1, score).toFixed(2)),
    hasPreConnectionHistory: Boolean(conversationMeta?.hasPreConnectionHistory),
    evidenceSnippets: evidenceSnippets.reverse(),
  };
};

/**
 * Inspect a Facebook conversation and return an unverified legacy order suggestion
 * using AI-first extraction (cached in conversation.metadata per latestMessageId + messageCount)
 * with graceful fallback if AI service is unavailable.
 */
const getLegacyOrderSuggestion = async (companyId, conversationId, options = {}) => {
  const prisma = getSharedPrismaClient();
  const forceRefresh = Boolean(options?.forceRefresh);

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, companyId, channel: 'FACEBOOK' },
    include: {
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          email: true,
          facebookId: true,
        },
      },
    },
  });

  if (!conversation) {
    const err = new Error('المحادثة غير موجودة أو ليست محادثة Facebook');
    err.statusCode = 404;
    throw err;
  }

  const convMeta = parseJsonSafely(conversation.metadata, {});
  const syncState = {
    hasPreConnectionHistory: Boolean(convMeta.hasPreConnectionHistory),
    historySyncedAt: convMeta.historySyncedAt || null,
    historyComplete: Boolean(convMeta.historyComplete),
    historySyncInProgress: Boolean(convMeta.historySyncInProgress),
    extractedPhone: convMeta.extractedPhone || null,
  };

  if (convMeta.legacyOrderDismissedAt) {
    return { hasSuggestion: false, reason: 'dismissed', suggestion: null, syncState };
  }

  if (convMeta.legacyOrderConvertedOrderId) {
    return {
      hasSuggestion: false,
      reason: 'already_converted',
      convertedOrderId: convMeta.legacyOrderConvertedOrderId,
      convertedOrderNumber: convMeta.legacyOrderConvertedOrderNumber || null,
      suggestion: null,
      syncState,
    };
  }

  // Skip if a non-cancelled order is already linked directly to this conversation
  const existingOrder = await prisma.order.findFirst({
    where: {
      companyId,
      conversationId,
      status: { notIn: ['CANCELLED', 'REFUNDED'] },
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true, orderNumber: true, status: true },
  });
  if (existingOrder) {
    return {
      hasSuggestion: false,
      reason: 'already_has_order',
      matchedBy: 'conversation',
      existingOrderId: existingOrder.id,
      existingOrderNumber: existingOrder.orderNumber,
      suggestion: null,
      syncState,
    };
  }

  const [messages, products] = await Promise.all([
    prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: 120,
      select: {
        id: true,
        content: true,
        attachments: true,
        isFromCustomer: true,
        type: true,
        createdAt: true,
      },
    }),
    prisma.product.findMany({
      where: { companyId, isActive: true },
      take: 200,
      select: { id: true, name: true, price: true },
    }),
  ]);

  if (!messages || messages.length === 0) {
    return { hasSuggestion: false, reason: 'no_messages', suggestion: null, syncState };
  }

  // Messages were fetched DESC; reverse to chronological ASC for LLM reasoning
  const sortedAsc = [...messages].reverse();
  const latestMessageId = sortedAsc[sortedAsc.length - 1]?.id || null;
  const messageCount = sortedAsc.length;

  // Also check if the merchant already created a recent/active order for this customer or phone
  // (e.g. manually in Dashboard, POS, Storefront, or WhatsApp where conversationId is null).
  const quickExtractedPhone = extractEgyptianPhoneFromMessages(sortedAsc);
  const phoneVariants = buildEgyptianPhoneVariants([
    conversation.customer?.phone,
    convMeta.extractedPhone,
    quickExtractedPhone,
  ]);
  const customerOrClauses = [];
  if (conversation.customer?.id) {
    customerOrClauses.push({ customerId: conversation.customer.id });
  }
  if (phoneVariants.length > 0) {
    customerOrClauses.push({ customerPhone: { in: phoneVariants } });
  }
  if (customerOrClauses.length > 0) {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const existingByCustomerOrPhone = await prisma.order.findFirst({
      where: {
        companyId,
        OR: customerOrClauses,
        AND: [
          {
            OR: [
              {
                status: {
                  in: ['PENDING', 'CONFIRMED', 'SCHEDULED', 'READY_FOR_PROCESSING', 'PROCESSING', 'SHIPPED'],
                },
                createdAt: { gte: thirtyDaysAgo },
              },
              {
                status: { notIn: ['CANCELLED', 'REFUNDED', 'RETURNED', 'DUPLICATE_ORDER'] },
                createdAt: { gte: sevenDaysAgo },
              },
            ],
          },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, orderNumber: true, status: true },
    });
    if (existingByCustomerOrPhone) {
      return {
        hasSuggestion: false,
        reason: 'already_has_order',
        matchedBy: 'customer_or_phone',
        existingOrderId: existingByCustomerOrPhone.id,
        existingOrderNumber: existingByCustomerOrPhone.orderNumber,
        suggestion: null,
        syncState,
      };
    }
  }

  // Serve cached AI verdict when the conversation hasn't changed (0ms, 0 token cost)
  const cachedAi = convMeta.legacyOrderAiCache;
  if (
    !forceRefresh &&
    cachedAi &&
    cachedAi.cacheVersion === AI_CACHE_VERSION &&
    cachedAi.latestMessageId === latestMessageId &&
    cachedAi.messageCount === messageCount
  ) {
    return {
      hasSuggestion: Boolean(cachedAi.hasSuggestion && cachedAi.suggestion),
      reason: cachedAi.reason || (cachedAi.hasSuggestion ? 'detected_ai_cached' : 'no_order_signals'),
      extractionSource: 'ai',
      cached: true,
      model: cachedAi.model || null,
      imagesAnalyzed: Number(cachedAi.imagesAnalyzed || cachedAi.suggestion?.imagesAnalyzed || 0),
      audiosAnalyzed: Number(cachedAi.audiosAnalyzed || cachedAi.suggestion?.audiosAnalyzed || 0),
      orderStatus: cachedAi.orderStatus || null,
      statusNote: cachedAi.statusNote || '',
      suggestion: cachedAi.suggestion || null,
      syncState,
    };
  }

  // Skip calling LLM for trivial 1-message greetings without phone numbers, real images, or voice notes
  const hasQuickPhone = Boolean(quickExtractedPhone);
  const hasAnyRealImage = sortedAsc.some((m) => extractImageUrlsFromMessage(m).length > 0);
  const hasAnyAudio = sortedAsc.some((m) => extractAudioUrlsFromMessage(m).length > 0);
  const combinedLen = sortedAsc.reduce((sum, m) => sum + String(m.content || '').trim().length, 0);
  if (messageCount < 2 && !hasQuickPhone && !hasAnyRealImage && !hasAnyAudio && combinedLen < 25) {
    return {
      hasSuggestion: false,
      reason: 'too_short',
      extractionSource: 'skipped',
      suggestion: null,
      syncState,
    };
  }

  // Primary path: AI-powered structured extraction (text + Vision images + voice notes) via ai-service
  const rawCustomerName = [conversation.customer?.firstName, conversation.customer?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  const resolvedCustomerPhone =
    convMeta.extractedPhone ||
    (conversation.customer?.phone && String(conversation.customer.phone).trim()) ||
    quickExtractedPhone ||
    null;

  try {
    const aiSdkClient = require('./aiSdkClient');
    if (typeof aiSdkClient.extractLegacyChatOrder === 'function') {
      const windowedAsc = selectSmartMessageWindow(sortedAsc, { maxTotal: 50, keepRecent: 35 });
      const [
        { images: visionImages, imageIndicesByMsgIdx },
        { audios: voiceAudios, audioIndicesByMsgIdx },
      ] = await Promise.all([
        collectVisionImagesForMessages(windowedAsc),
        collectVoiceNotesForMessages(windowedAsc),
      ]);

      const aiPayload = await aiSdkClient.extractLegacyChatOrder({
        companyId,
        conversationId,
        customerName: isGenericCustomerName(rawCustomerName) ? null : rawCustomerName,
        customerPhone: resolvedCustomerPhone,
        hasPreConnectionHistory: Boolean(convMeta.hasPreConnectionHistory),
        pageConnectedAt: convMeta.pageConnectedAt || null,
        messages: windowedAsc.map((m, idx) => ({
          sender: m.isFromCustomer ? 'customer' : 'page',
          content: String(m.content || ''),
          type: String(m.type || 'TEXT'),
          created_at: m.createdAt ? new Date(m.createdAt).toISOString() : null,
          image_indices: imageIndicesByMsgIdx.get(idx) || [],
          audio_indices: audioIndicesByMsgIdx.get(idx) || [],
        })),
        images: visionImages,
        audios: voiceAudios,
        products: (products || []).map((p) => ({
          id: String(p.id || ''),
          name: String(p.name || ''),
          price: p.price != null ? Number(p.price) : null,
        })),
      });

      const aiData = aiPayload?.data;
      if (aiPayload?.success && aiData && typeof aiData === 'object') {
        const hasSuggestion = Boolean(aiData.has_order && aiData.suggestion);
        const orderStatus = aiData.order_status || (hasSuggestion ? 'confirmed_or_active' : 'inquiry_only');
        const statusNote = aiData.status_note || '';
        const imagesAnalyzed = Number(
          aiData.images_analyzed ?? aiPayload.images_analyzed ?? aiData.suggestion?.imagesAnalyzed ?? 0,
        );
        const audiosAnalyzed = Number(
          aiData.audios_analyzed ?? aiPayload.audios_analyzed ?? aiData.suggestion?.audiosAnalyzed ?? 0,
        );
        const reason = hasSuggestion
          ? 'detected_ai'
          : orderStatus === 'cancelled'
            ? 'cancelled'
            : 'no_order_signals';

        const cacheEntry = {
          cacheVersion: AI_CACHE_VERSION,
          latestMessageId,
          messageCount,
          computedAt: new Date().toISOString(),
          model: aiPayload.model || null,
          imagesAnalyzed,
          audiosAnalyzed,
          hasSuggestion,
          reason,
          orderStatus,
          statusNote,
          suggestion: hasSuggestion ? aiData.suggestion : null,
        };

        // Atomically merge into fresh conversation.metadata so concurrent webhook/sync fields are never clobbered
        await mergeConversationMetadata(
          prisma,
          conversationId,
          { legacyOrderAiCache: cacheEntry },
          convMeta,
        ).catch(() => {});

        return {
          hasSuggestion,
          reason,
          extractionSource: 'ai',
          cached: false,
          model: aiPayload.model || null,
          imagesAnalyzed,
          audiosAnalyzed,
          orderStatus,
          statusNote,
          suggestion: hasSuggestion ? aiData.suggestion : null,
          syncState,
        };
      }
    }
  } catch (aiErr) {
    console.warn(
      `⚠️ [LEGACY-ORDER-AI] AI extraction unavailable for conv=${conversationId}, falling back to deterministic extractor:`,
      aiErr.message,
    );
  }

  // Fallback ONLY when AI service is unreachable or unconfigured
  const fallbackSuggestion = extractLegacyOrderCandidate(messages, {
    customer: conversation.customer,
    products,
    conversationMeta: convMeta,
  });

  if (fallbackSuggestion) {
    fallbackSuggestion.extractionSource = 'fallback';
  }

  return {
    hasSuggestion: Boolean(fallbackSuggestion),
    reason: fallbackSuggestion ? 'detected_fallback' : 'no_order_signals',
    extractionSource: 'fallback',
    cached: false,
    suggestion: fallbackSuggestion,
    syncState,
  };
};

/**
 * 1-click approve: convert the reviewed legacy suggestion into a real Order in DB.
 */
const approveLegacyOrderSuggestion = async ({
  companyId,
  conversationId,
  userId = null,
  userName = null,
  overrides = {},
}) => {
  const prisma = getSharedPrismaClient();

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, companyId, channel: 'FACEBOOK' },
    include: {
      customer: {
        select: { id: true, firstName: true, lastName: true, phone: true, email: true },
      },
    },
  });

  if (!conversation) {
    const err = new Error('المحادثة غير موجودة أو ليست محادثة Facebook');
    err.statusCode = 404;
    throw err;
  }

  const convMeta = parseJsonSafely(conversation.metadata, {});
  const current = await getLegacyOrderSuggestion(companyId, conversationId);
  const base = current.suggestion || {};

  const customerName = String(
    overrides.customerName ??
      base.customerName ??
      ([conversation.customer?.firstName, conversation.customer?.lastName].filter(Boolean).join(' ').trim() ||
        'عميل فيسبوك'),
  ).trim();
  const customerPhone = String(overrides.customerPhone ?? base.customerPhone ?? conversation.customer?.phone ?? '').trim();
  const productName = String(overrides.productName ?? base.productName ?? 'طلب من المحادثة القديمة').trim();
  const productColor = String(overrides.productColor ?? base.productColor ?? '').trim() || undefined;
  const productSize = String(overrides.productSize ?? base.productSize ?? '').trim() || undefined;
  const quantity = Math.max(1, Number.parseInt(overrides.quantity ?? base.quantity ?? 1, 10) || 1);
  const rawPrice = Number(overrides.productPrice ?? base.productPrice ?? 0);
  const productPrice = Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : 0;
  const rawShipping = overrides.shippingCost ?? base.shippingCost;
  const shippingCost =
    rawShipping !== undefined && rawShipping !== null && rawShipping !== '' && Number.isFinite(Number(rawShipping))
      ? Number(rawShipping)
      : undefined;
  const city = String(overrides.city ?? base.city ?? '').trim() || undefined;
  const customerAddress = String(overrides.customerAddress ?? base.customerAddress ?? '').trim() || undefined;
  const orderStatus = base.orderStatus || current.orderStatus || 'confirmed_or_active';
  const multiItems = Array.isArray(overrides.items) && overrides.items.length > 0
    ? overrides.items
    : Array.isArray(base.items) && base.items.length > 1
      ? base.items
      : undefined;
  const extraNotes = String(overrides.notes || '').trim();
  const notes = [
    orderStatus === 'waitlist_or_preorder'
      ? '[⚠️ حجز انتظار (Waitlist) — المنتج/اللون غير متوفر حالياً بالمخزن، يُرجى التأكيد مع العميل قبل الشحن]'
      : '[طلب قديم معتمد من محادثة فيسبوك قبل ربط النظام]',
    customerAddress ? `العنوان: ${customerAddress}` : null,
    extraNotes || null,
  ]
    .filter(Boolean)
    .join('\n');

  const orderService = require('./orderService');
  const created = await orderService.createOrderFromConversation({
    conversationId,
    customerId: conversation.customer?.id,
    companyId,
    productId: base.productId || undefined,
    productName,
    productColor,
    productSize,
    productPrice,
    ...(multiItems ? { items: multiItems } : {}),
    ...(shippingCost !== undefined ? { shipping: shippingCost } : {}),
    quantity,
    customerName,
    customerPhone,
    customerAddress,
    city,
    notes,
    createdBy: userId || undefined,
    createdByName: userName || undefined,
  });

  if (created?.duplicate && !created?.success) {
    return {
      success: false,
      duplicate: true,
      order: created.order || null,
      message: created.message || 'يوجد طلب مطابق مسجل بالفعل لهذا العميل',
    };
  }

  const orderRecord = created?.order || created;

  if (customerPhone && conversation.customer?.id) {
    await attachExtractedPhoneToCustomer(prisma, {
      customerId: conversation.customer.id,
      companyId,
      phone: customerPhone,
    });
  }

  await mergeConversationMetadata(
    prisma,
    conversationId,
    {
      legacyOrderConvertedOrderId: orderRecord?.id || null,
      legacyOrderConvertedOrderNumber: orderRecord?.orderNumber || null,
      legacyOrderConvertedAt: new Date().toISOString(),
      legacyOrderConvertedBy: userId || null,
    },
    convMeta,
  );

  return {
    success: true,
    order: orderRecord,
    message: `تم تسجيل الطلب بنجاح${orderRecord?.orderNumber ? ` (#${orderRecord.orderNumber})` : ''}`,
  };
};

/**
 * Dismiss a legacy order suggestion so it doesn't keep appearing for this conversation.
 */
const dismissLegacyOrderSuggestion = async ({ companyId, conversationId, userId = null }) => {
  const prisma = getSharedPrismaClient();
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, companyId, channel: 'FACEBOOK' },
    select: { id: true, metadata: true },
  });

  if (!conversation) {
    const err = new Error('المحادثة غير موجودة أو ليست محادثة Facebook');
    err.statusCode = 404;
    throw err;
  }

  const convMeta = parseJsonSafely(conversation.metadata, {});
  await mergeConversationMetadata(
    prisma,
    conversationId,
    {
      legacyOrderDismissedAt: new Date().toISOString(),
      legacyOrderDismissedBy: userId || null,
    },
    convMeta,
  );

  return { success: true, message: 'تم تجاهل مقترح الطلب القديم' };
};

module.exports = {
  extractLegacyOrderCandidate,
  getLegacyOrderSuggestion,
  approveLegacyOrderSuggestion,
  dismissLegacyOrderSuggestion,
  __testables: {
    extractPriceFromText,
    extractSizeFromText,
    extractColorFromText,
    extractQuantityFromText,
    extractGovernorateFromText,
    unwrapProxyImageUrl,
    isStickerUrl,
    extractImageUrlsFromMessage,
    collectVisionImagesForMessages,
    extractAudioUrlsFromMessage,
    collectVoiceNotesForMessages,
    buildEgyptianPhoneVariants,
    selectSmartMessageWindow,
    mergeConversationMetadata,
    AI_CACHE_VERSION,
  },
};
