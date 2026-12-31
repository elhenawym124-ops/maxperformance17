// Cleans the draft fields a client may send. Unknown keys are ignored.
const { invalidInput } = require('./marketplaceListingShared');

const TEXT_LIMITS = {
  category: 300, brand: 120, titleEn: 500, titleAr: 500, descriptionEn: 10000, descriptionAr: 10000,
  barcode: 20, warehouseCode: 80,
};
const LIST_KEYS = ['bulletsEn', 'bulletsAr'];
const NUMBER_KEYS = ['price', 'stock'];
const FLAG_KEYS = ['barcodeExempt', 'acceptLoss'];
const MAX_ATTRIBUTES_CHARS = 60000;

function pickDraftFields(body = {}) {
  const out = {};
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
  Object.entries(TEXT_LIMITS).forEach(([key, limit]) => {
    if (!has(key)) return;
    const value = body[key];
    if (value !== null && !['string', 'number'].includes(typeof value)) throw invalidInput(`قيمة ${key} غير صالحة`);
    const text = value === null ? '' : String(value).trim();
    if (text.length > limit) throw invalidInput(`قيمة ${key} أطول من ${limit} حرف`);
    out[key] = text;
  });
  LIST_KEYS.forEach((key) => {
    if (!has(key)) return;
    const value = body[key] === null ? [] : body[key];
    if (!Array.isArray(value) || value.length > 10) throw invalidInput(`${key} يجب أن تكون قائمة من 10 نقاط بحد أقصى`);
    out[key] = value.map((item) => String(item ?? '').trim().slice(0, 1000)).filter(Boolean);
  });
  NUMBER_KEYS.forEach((key) => {
    if (!has(key)) return;
    if (body[key] === null || body[key] === '') { out[key] = null; return; }
    const num = Number(body[key]);
    if (!Number.isFinite(num) || num < 0) throw invalidInput(`قيمة ${key} غير صالحة`);
    out[key] = key === 'stock' ? Math.floor(num) : Math.round(num * 100) / 100;
  });
  FLAG_KEYS.forEach((key) => {
    if (has(key)) out[key] = body[key] === true;
  });
  if (has('attributes')) {
    const value = body.attributes === null ? {} : body.attributes;
    if (typeof value !== 'object' || Array.isArray(value)) throw invalidInput('attributes يجب أن تكون كائنًا');
    if (JSON.stringify(value).length > MAX_ATTRIBUTES_CHARS) throw invalidInput('attributes أكبر من الحد المسموح');
    out.attributes = value;
  }
  return out;
}

module.exports = { pickDraftFields };
