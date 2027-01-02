// Real image inspection for marketplace listings (download, decode, size/format/background checks).
const crypto = require('crypto');
const sharp = require('sharp');
const safeOutboundUrl = require('../utils/safeOutboundUrl');

const MAX_IMAGES = 9;
const TIMEOUT_MS = 8000;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const LIMIT_PIXELS = 100000000;

function issue(field, message) {
  return { field, message };
}

function isDnsError(err) {
  const code = String(err?.code || '');
  const message = String(err?.message || '');
  return ['ENOTFOUND', 'EAI_AGAIN', 'EAI_FAIL'].includes(code)
    || message.includes('DNS')
    || /getaddrinfo|ENOTFOUND|EAI_AGAIN/i.test(message);
}

function isTimeoutError(err) {
  return ['TimeoutError', 'AbortError'].includes(err?.name)
    || /timeout|aborted/i.test(String(err?.message || ''));
}

async function readCapped(res) {
  if (res?.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > MAX_BYTES) {
        try { await reader.cancel(); } catch { /* ignore */ }
        return { tooLarge: true };
      }
      chunks.push(chunk);
    }
    return { buffer: Buffer.concat(chunks) };
  }
  let buffer = null;
  if (typeof res?.arrayBuffer === 'function') {
    buffer = Buffer.from(await res.arrayBuffer());
  } else if (typeof res?.buffer === 'function') {
    buffer = Buffer.from(await res.buffer());
  }
  if (!buffer) return { notImage: true };
  if (buffer.length > MAX_BYTES) return { tooLarge: true };
  return { buffer };
}

async function fetchImage(rawUrl, number, platform) {
  let current = String(rawUrl || '').trim();
  const label = `الصورة رقم ${number}`;
  for (let redirects = 0; ; redirects += 1) {
    try {
      await safeOutboundUrl.assertSafeOutboundUrl(current);
    } catch (err) {
      if (isDnsError(err)) {
        return { warning: issue('images', `تعذر التحقق من نطاق ${label} مؤقتًا`), kind: 'warning' };
      }
      return { blocker: issue('images', `رابط ${label} غير مسموح أو غير صالح`), kind: 'blocker' };
    }
    let res;
    try {
      res = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      if (isTimeoutError(err) || isDnsError(err)) {
        return { warning: issue('images', `تعذر تحميل ${label} مؤقتًا (مهلة أو مشكلة اتصال)`), kind: 'warning' };
      }
      return { warning: issue('images', `تعذر تحميل ${label} مؤقتًا`), kind: 'warning' };
    }
    const status = Number(res?.status ?? 0);
    if (status >= 300 && status < 400) {
      const location = res?.headers && typeof res.headers.get === 'function' ? res.headers.get('location') : null;
      if (!location || redirects >= MAX_REDIRECTS) {
        return { blocker: issue('images', `تعذر تحميل ${label} (تحويلات كثيرة أو وجهة غير صالحة)`), kind: 'blocker' };
      }
      try {
        current = new URL(location, current).toString();
      } catch {
        return { blocker: issue('images', `تعذر تحميل ${label} (رابط تحويل غير صالح)`), kind: 'blocker' };
      }
      continue;
    }
    if (status >= 500) {
      return { warning: issue('images', `تعذر تحميل ${label} مؤقتًا (خطأ من خادم الصور)`), kind: 'warning' };
    }
    if (status >= 400 || status < 200) {
      return { blocker: issue('images', `تعذر تحميل ${label} (HTTP ${status})`), kind: 'blocker' };
    }
    const contentType = res?.headers && typeof res.headers.get === 'function'
      ? res.headers.get('content-type')
      : null;
    // Some storage hosts serve images as octet-stream; the decoder decides for those.
    if (contentType && !/^(image\/|(application|binary)\/octet-stream)/i.test(String(contentType).trim())) {
      return { blocker: issue('images', `${label} ليست ملف صورة`), kind: 'blocker' };
    }
    let read;
    try {
      read = await readCapped(res);
    } catch {
      return { warning: issue('images', `تعذر قراءة ${label} مؤقتًا`), kind: 'warning' };
    }
    if (read.tooLarge) {
      const tooLarge = issue('images', `حجم ${label} أكبر من 10 ميجابايت`);
      return platform === 'noon' ? { blocker: tooLarge, kind: 'blocker' } : { warning: tooLarge, kind: 'warning' };
    }
    if (read.notImage) {
      return { blocker: issue('images', `${label} ليست ملف صورة`), kind: 'blocker' };
    }
    if (read.buffer.length < 1000) {
      return { blocker: issue('images', `${label} تالفة أو صغيرة جدًا`), kind: 'blocker' };
    }
    return { buffer: read.buffer };
  }
}

async function analyzeMainImage(buffer, label, platform, warnings) {
  let raw;
  try {
    raw = await sharp(buffer, { failOn: 'truncated', limitInputPixels: LIMIT_PIXELS })
      .rotate()
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .resize({ width: 200, height: 200, fit: 'inside', withoutEnlargement: false })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    return;
  }
  const { data, info } = raw;
  const width = info.width;
  const height = info.height;
  const channels = info.channels;
  if (!width || !height || channels < 3) return;
  const border = Math.max(1, Math.floor(Math.min(width, height) * 0.03));
  let total = 0;
  let nonWhite = 0;
  let borderTotal = 0;
  let borderWhite = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * channels;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const white = r >= 245 && g >= 245 && b >= 245;
      total += 1;
      if (!white) nonWhite += 1;
      if (x < border || x >= width - border || y < border || y >= height - border) {
        borderTotal += 1;
        if (white) borderWhite += 1;
      }
    }
  }
  if (borderTotal > 0 && (borderWhite / borderTotal) < 0.9) {
    warnings.push(issue('images', `${label}: الخلفية ليست بيضاء نقية`));
  }
  if (platform === 'amazon' && total > 0 && (nonWhite / total) < 0.15) {
    warnings.push(issue('images', `${label}: المنتج صغير جدًا داخل إطار الصورة`));
  }
}

async function inspectOne(fetched, index, platform) {
  const number = index + 1;
  const label = `الصورة رقم ${number}`;
  const blockers = [];
  const warnings = [];
  if (fetched.kind === 'blocker') return { blockers: [fetched.blocker], warnings, hash: null };
  if (fetched.kind === 'warning') return { blockers, warnings: [fetched.warning], hash: null };
  const buffer = fetched.buffer;
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');
  let meta;
  try {
    meta = await sharp(buffer, { failOn: 'truncated', limitInputPixels: LIMIT_PIXELS }).metadata();
    await sharp(buffer, { failOn: 'truncated', limitInputPixels: LIMIT_PIXELS }).stats();
  } catch {
    return { blockers: [issue('images', `${label} تالفة أو غير قابلة للقراءة`)], warnings, hash };
  }
  const width = Number(meta?.width || 0);
  const height = Number(meta?.height || 0);
  if (!width || !height) {
    return { blockers: [issue('images', `${label} تالفة أو غير قابلة للقراءة`)], warnings, hash };
  }
  const shortest = Math.min(width, height);
  if (platform === 'noon') {
    if (width < 660) {
      blockers.push(issue('images', `${label}: العرض ${width} بكسل أقل من 660 بكسل المطلوبة في Noon`));
    }
    if (String(meta.format || '').toLowerCase() !== 'jpeg') {
      blockers.push(issue('images', `${label}: صيغة الصورة غير مقبولة في Noon (JPG فقط)`));
    }
  } else if (platform === 'amazon') {
    if (shortest < 500) {
      blockers.push(issue('images', `${label}: أقصر ضلع ${shortest} بكسل أقل من 500 بكسل`));
    } else if (shortest < 1000) {
      warnings.push(issue('images', `${label}: الدقة ${width}x${height} أقل من 1000 بكسل فلن تتوفر خاصية التكبير`));
    }
  } else if (platform === 'jumia') {
    if (shortest < 500) {
      blockers.push(issue('images', `${label}: أقصر ضلع ${shortest} بكسل أقل من 500 بكسل`));
    }
  }
  if (index === 0) {
    await analyzeMainImage(buffer, label, platform, warnings);
  }
  return { blockers, warnings, hash };
}

async function inspectImages({ images, platform } = {}) {
  const out = { blockers: [], warnings: [] };
  try {
    const plat = String(platform || '').toLowerCase();
    const list = (Array.isArray(images) ? images : [])
      .map((img) => (typeof img === 'string' ? img.trim() : String(img?.url || '').trim()))
      .filter(Boolean)
      .slice(0, MAX_IMAGES);
    if (!list.length) return out;
    const downloads = await Promise.all(list.map((url, index) => fetchImage(url, index + 1, plat)));
    const results = [];
    // Decode one at a time: a full-size photo takes a lot of memory.
    for (let index = 0; index < downloads.length; index += 1) {
      results.push(await inspectOne(downloads[index], index, plat).catch(() => null));
    }
    const seenHashes = new Map();
    results.forEach((result, index) => {
      if (!result) return;
      (result.blockers || []).forEach((item) => out.blockers.push(item));
      (result.warnings || []).forEach((item) => out.warnings.push(item));
      if (!result.hash) return;
      const number = index + 1;
      if (seenHashes.has(result.hash)) {
        const first = seenHashes.get(result.hash);
        out.warnings.push(issue('images', `الصورة رقم ${first} والصورة رقم ${number} متطابقتان (صورة مكررة)`));
      } else {
        seenHashes.set(result.hash, number);
      }
    });
  } catch {
    // Never throws by contract.
  }
  return out;
}

module.exports = { inspectImages, fetchImage };
