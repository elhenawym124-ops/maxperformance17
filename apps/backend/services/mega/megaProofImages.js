/**
 * Mega (ميجا) status images (proof of delivery / refusal) sent as base64 in the webhook.
 *
 * Saved under uploads/shipping-proof/<companyId>/ (private upload prefix: dashboard session
 * required). Only real JPEG/PNG/WEBP bytes are kept: the type comes from the file signature,
 * never from the payload, so nothing executable or HTML can be served back. File names are a
 * content hash, so Mega retries of the same event do not duplicate files.
 */

const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_BASE_DIR = path.resolve(__dirname, '../../uploads/shipping-proof');
const PUBLIC_PREFIX = '/uploads/shipping-proof';
const MAX_IMAGES_PER_EVENT = 5;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_KEPT_IMAGES = 12;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const sniffImageType = (buffer) => {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return 'png';
  if (buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'webp';
  }
  return null;
};

const safeSegment = (value, fallback) =>
  String(value ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || fallback;

/**
 * @returns {Promise<Array<{url: string, statusId: string|null, at: string}>>}
 */
const saveMegaProofImages = async ({ companyId, trackingNumber, statusId, images, baseDir = DEFAULT_BASE_DIR }) => {
  if (!Array.isArray(images) || images.length === 0) return [];
  const company = safeSegment(companyId, null);
  if (!company) return [];
  const tracking = safeSegment(trackingNumber, 'unknown');
  const dir = path.join(baseDir, company);
  const maxBase64Length = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 4;

  const saved = [];
  for (const raw of images.slice(0, MAX_IMAGES_PER_EVENT)) {
    if (typeof raw !== 'string') continue;
    const base64 = raw.replace(/^data:[^;,]+;base64,/, '').replace(/\s+/g, '');
    if (!base64 || base64.length > maxBase64Length) continue;
    const buffer = Buffer.from(base64, 'base64');
    const ext = sniffImageType(buffer);
    if (!ext || buffer.length > MAX_IMAGE_BYTES) continue;

    const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 20);
    const fileName = `${tracking}-${hash}.${ext}`;
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, fileName), buffer, { flag: 'w' });
    saved.push({
      url: `${PUBLIC_PREFIX}/${company}/${fileName}`,
      statusId: statusId === null || statusId === undefined ? null : String(statusId),
      at: new Date().toISOString(),
    });
  }
  return saved;
};

/** Append new images to a stored list, dropping duplicates and keeping the newest ones. */
const mergeProofImages = (existing, added) => {
  const list = [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(added) ? added : [])];
  const seen = new Set();
  const unique = [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const item = list[i];
    if (!item || !item.url || seen.has(item.url)) continue;
    seen.add(item.url);
    unique.unshift(item);
  }
  return unique.slice(-MAX_KEPT_IMAGES);
};

module.exports = {
  saveMegaProofImages,
  mergeProofImages,
  sniffImageType,
  MAX_IMAGES_PER_EVENT,
  MAX_IMAGE_BYTES,
};
