/**
 * 🆕 Meta media prefetch (2026-10-23 changelog: media IDs are downloadable for 7 days only).
 *
 * الـ webhook بيخزّن "meta-media:<id>" والبروكسي بيحمّل الصورة وقت الطلب — أي محادثة
 * قديمة (>7 أيام) بتفقد المرفقات. هنا بننزّل الوسيط فور وصوله ونخزّنه محليًا،
 * وبعدها بنبدّل mediaUrl بمسار محلي عام (/uploads/whatsapp-media/...).
 *
 * الفشل غير حرج: لو التنزيل فشل بنسيب المرجع القديم (البروكسي هيحاول وقت الطلب).
 */
const axios = require('axios');
const fs = require('fs/promises');
const path = require('path');
const { getSharedPrismaClient } = require('../sharedDatabase');
const { getMetaGraphApiVersion } = require('../../config/metaApi');

const MEDIA_ROOT = path.resolve(__dirname, '../../uploads/whatsapp-media');

const MIME_EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/3gpp': '.3gp',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/amr': '.amr',
  'application/pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'text/plain': '.txt'
};

const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // حد ميتا للوسائط

function resolveExtension(mimeType, mediaId) {
  const mime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (MIME_EXTENSIONS[mime]) return MIME_EXTENSIONS[mime];
  if (mime.startsWith('image/')) return '.jpg';
  if (mime.startsWith('video/')) return '.mp4';
  if (mime.startsWith('audio/')) return '.ogg';
  return path.extname(String(mediaId || '')) || '.bin';
}

function sanitizeSegment(value) {
  return String(value || '').replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 120);
}

function decryptSessionToken(session) {
  const raw = session?.metaAccessToken;
  if (!raw) return null;
  try {
    const { decryptField } = require('../../utils/fieldEncryption');
    return decryptField(raw) || raw;
  } catch (_) {
    return raw;
  }
}

async function fetchMediaInfo({ mediaId, accessToken, apiVersion }) {
  const url = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(mediaId)}`;
  const response = await axios.get(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: 20000
  });
  return response.data || {};
}

async function downloadMedia(url, accessToken) {
  const response = await axios.get(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    responseType: 'arraybuffer',
    timeout: 30000,
    maxContentLength: MAX_MEDIA_BYTES
  });
  return Buffer.from(response.data);
}

/**
 * ينزّل الوسيط ويخزّنه محليًا ويرجّع المسار العام.
 * @returns {Promise<{publicPath: string, mimeType: string, size: number}|null>}
 */
async function downloadAndStoreMedia({ session, mediaId }) {
  const accessToken = decryptSessionToken(session);
  if (!accessToken || !mediaId) return null;

  const apiVersion = session?.metaApiVersion || getMetaGraphApiVersion();
  const info = await fetchMediaInfo({ mediaId, accessToken, apiVersion });
  if (!info?.url) return null;
  if (Number(info.file_size || 0) > MAX_MEDIA_BYTES) {
    console.warn(`⚠️ [MEDIA-PREFETCH] skip oversized media ${mediaId} (${info.file_size} bytes)`);
    return null;
  }

  const buffer = await downloadMedia(info.url, accessToken);
  const ext = resolveExtension(info.mime_type, mediaId);
  const sessionDir = sanitizeSegment(session.id || 'session');
  const fileName = `${sanitizeSegment(mediaId)}${ext}`;
  const dir = path.join(MEDIA_ROOT, sessionDir);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, fileName), buffer);

  return {
    publicPath: `/uploads/whatsapp-media/${sessionDir}/${fileName}`,
    mimeType: info.mime_type || null,
    size: buffer.length
  };
}

/**
 * نقطة الدخول من الـ webhook: تنزيل + تحديث صف الرسالة. لا ترمي أبدًا.
 */
async function prefetchInboundMedia({ session, messageId, mediaId }) {
  try {
    const stored = await downloadAndStoreMedia({ session, mediaId });
    if (!stored) return { success: false, reason: 'not_downloaded' };

    if (messageId) {
      await getSharedPrismaClient().whatsAppMessage.update({
        where: { messageId },
        data: { mediaUrl: stored.publicPath }
      });
    }

    console.log(`📥 [MEDIA-PREFETCH] stored ${mediaId} -> ${stored.publicPath} (${stored.size}b)`);
    return { success: true, ...stored };
  } catch (error) {
    console.warn(`⚠️ [MEDIA-PREFETCH] failed for ${mediaId}:`, error?.message || error);
    return { success: false, reason: error?.message || 'prefetch_failed' };
  }
}

module.exports = {
  MEDIA_ROOT,
  MAX_MEDIA_BYTES,
  resolveExtension,
  downloadAndStoreMedia,
  prefetchInboundMedia
};
