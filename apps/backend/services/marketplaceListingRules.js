// Pure rule functions for marketplace channel listings. No I/O here.
const { calculateMarketplaceProfit } = require('./marketplaceHubCalculatorService');
const { policyIssues } = require('./marketplaceListingPolicy');

const CURRENCY_BY_COUNTRY = { EGY: 'EGP', KSA: 'SAR', UAE: 'AED' };

const SERVICE_FILLED_KEYS = new Set([
  'title', 'titleen', 'titlear', 'name', 'product_title', 'item_name',
  'description', 'descriptionen', 'descriptionar', 'long_description', 'product_description',
  'bullets', 'bulletsen', 'bulletsar', 'feature_bullet', 'bullet_point',
  'brand', 'image', 'main_image', 'main_product_image_locator',
  'other_product_image_locator', 'purchasable_offer', 'fulfillment_availability',
  'externally_assigned_product_identifier', 'supplier_declared_has_product_identifier_exemption', 'images',
  'price', 'stock', 'quantity', 'barcode', 'gtin', 'ean', 'upc', 'sku', 'seller_sku', 'partner_sku',
]);

function round2(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function toNumberOrNull(value) {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function isValidGtin(value) {
  const digits = String(value === undefined || value === null ? '' : value).trim();
  if (!/^\d+$/.test(digits)) return false;
  if (![8, 12, 13, 14].includes(digits.length)) return false;
  let sum = 0;
  let weight = 3;
  for (let i = digits.length - 2; i >= 0; i -= 1) {
    sum += Number(digits[i]) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === Number(digits[digits.length - 1]);
}

function isValidSkuBarcode(value, sku) {
  const digits = String(value === undefined || value === null ? '' : value).trim();
  const cleanSku = String(sku === undefined || sku === null ? '' : sku).trim();
  if (!isValidGtin(digits)) return false;
  if (cleanSku && digits === cleanSku) return false;
  return true;
}

function resolveListingValues({ listing, product, variant }) {
  const draft = listing?.draft || {};
  const sku = String(listing?.sku || (variant ? variant.sku : product?.sku) || '').trim();

  const draftPrice = toNumberOrNull(draft.price);
  const variantPrice = toNumberOrNull(variant?.price);
  const productPrice = toNumberOrNull(product?.price);
  const price = draftPrice !== null ? draftPrice : (variantPrice !== null ? variantPrice : productPrice);

  const draftStock = toNumberOrNull(draft.stock);
  const variantStock = toNumberOrNull(variant?.stock);
  const productStock = toNumberOrNull(product?.stock);
  const stockRaw = draftStock !== null ? draftStock : (variantStock !== null ? variantStock : productStock);
  const stock = stockRaw !== null ? Math.max(0, Math.floor(stockRaw)) : 0;

  const rawBarcode = draft.barcode !== undefined && draft.barcode !== null && String(draft.barcode).trim() !== ''
    ? draft.barcode
    : (variant?.barcode || product?.barcode || '');
  const barcode = isValidSkuBarcode(rawBarcode, sku) ? String(rawBarcode).trim() : null;

  const costSource = variant?.cost !== undefined && variant?.cost !== null && variant?.cost !== ''
    ? variant.cost
    : product?.cost;
  const cost = toNumberOrNull(costSource);
  const weight = toNumberOrNull(product?.weight);

  return { sku, price: price !== null ? price : 0, stock, barcode, cost, weight };
}

function isPublicHttpsImage(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      if (host.startsWith('10.') || host.startsWith('127.') || host.startsWith('192.168.') || host.startsWith('169.254.')) {
        return false;
      }
      if (host.startsWith('172.')) {
        const second = Number(host.split('.')[1]);
        if (second >= 16 && second <= 31) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function isBlank(value) {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0 || value.every((v) => isBlank(v));
  if (typeof value === 'object') {
    return Object.values(value).every((v) => isBlank(v));
  }
  return false;
}

function flattenAttributeValues(value) {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.flatMap((item) => flattenAttributeValues(item));
  if (typeof value === 'object') {
    return Object.values(value).flatMap((item) => flattenAttributeValues(item));
  }
  const text = String(value).trim();
  return text ? [text] : [];
}

function validateAttributeFields(draft, fields, blockers) {
  const attributes = draft?.attributes && typeof draft.attributes === 'object' ? draft.attributes : {};
  (Array.isArray(fields) ? fields : []).forEach((field) => {
    const key = field?.key;
    if (!key) return;
    const rawValue = attributes[key];
    const value = isBlank(rawValue) ? null : rawValue;
    if (field.required && value === null) {
      blockers.push({ field: `attributes.${key}`, message: `الحقل ${field.label || key} مطلوب لهذه الفئة` });
      return;
    }
    if (value === null) return;
    if (Array.isArray(field.options) && field.options.length > 0 && field.type === 'select') {
      const allowed = new Set(field.options.map((opt) => String(opt)));
      flattenAttributeValues(value).forEach((candidate) => {
        if (!allowed.has(candidate)) {
          blockers.push({ field: `attributes.${key}`, message: `القيمة ${candidate} غير مسموحة للحقل ${field.label || key}` });
        }
      });
    }
    if (Array.isArray(field.unitOptions) && field.unitOptions.length > 0) {
      const unitKey = `${key}_unit`;
      const first = Array.isArray(value) ? value[0] : value;
      const unitValue = attributes[unitKey] ?? first?.unit;
      if (isBlank(unitValue)) {
        blockers.push({ field: `attributes.${unitKey}`, message: `وحدة القياس مطلوبة للحقل ${field.label || key}` });
      } else {
        const allowedUnits = new Set(field.unitOptions.map((opt) => String(opt)));
        flattenAttributeValues(unitValue).forEach((candidate) => {
          if (!allowedUnits.has(candidate)) {
            blockers.push({ field: `attributes.${unitKey}`, message: `الوحدة ${candidate} غير مسموحة للحقل ${field.label || key}` });
          }
        });
      }
    }
  });
}

function validateListing({
  listing, product, variant, images = [], fields = [], platform, country, storeCurrency = 'EGP', hasVariants = false,
}) {
  const draft = listing?.draft || {};
  const plat = String(platform || listing?.platform || '').toLowerCase();
  const ctry = String(country || listing?.country || 'EGY').toUpperCase();
  const blockers = [];
  const warnings = [];
  const resolved = resolveListingValues({ listing, product, variant });

  const currency = CURRENCY_BY_COUNTRY[ctry] || 'EGP';
  const sameCurrency = String(storeCurrency || 'EGP').toUpperCase() === currency;
  // The store price is in the store's own currency: 500 EGP must never be listed as 500 SAR.
  if (!sameCurrency && toNumberOrNull(draft.price) === null) resolved.price = 0;

  if (hasVariants && !variant) blockers.push({ field: 'variantId', message: 'المنتج له أكثر من نسخة: اختر النسخة المطلوب نشرها' });
  if (!resolved.sku) blockers.push({ field: 'sku', message: 'رمز SKU للمنتج مطلوب' });
  if (isBlank(draft.brand)) blockers.push({ field: 'brand', message: 'العلامة التجارية مطلوبة' });
  if (isBlank(draft.category)) blockers.push({ field: 'category', message: 'الفئة مطلوبة' });
  if (isBlank(draft.titleEn)) blockers.push({ field: 'titleEn', message: 'العنوان الإنجليزي مطلوب' });
  if (isBlank(draft.descriptionEn)) blockers.push({ field: 'descriptionEn', message: 'الوصف الإنجليزي مطلوب' });
  if (!Array.isArray(images) || !images.some((url) => isPublicHttpsImage(url))) {
    blockers.push({ field: 'images', message: 'يجب وجود صورة واحدة على الأقل برابط https عام' });
  }
  if (!(resolved.price > 0)) blockers.push({
    field: 'price',
    message: sameCurrency ? 'السعر يجب أن يكون أكبر من صفر' : `حدد سعر البيع بعملة المنصة (${currency})`,
  });

  if (!resolved.barcode) {
    if (plat === 'amazon' && !draft.barcodeExempt) {
      blockers.push({ field: 'barcode', message: 'الباركود (GTIN) مطلوب لأمازون أو فعّل الإعفاء' });
    } else if (plat !== 'amazon') {
      warnings.push({ field: 'barcode', message: 'الباركود (GTIN) غير موجود أو غير صالح' });
    }
  }

  if (plat === 'jumia' && !isBlank(draft.titleEn)) {
    const len = String(draft.titleEn).trim().length;
    if (len < 15 || len > 60) {
      blockers.push({ field: 'titleEn', message: 'عنوان Jumia يجب أن يكون بين 15 و60 حرفًا' });
    }
  }

  validateAttributeFields(draft, fields, blockers);

  let pricing;
  if (resolved.cost === null || !sameCurrency) {
    pricing = { price: resolved.price, currency, breakEven: null, estimatedNet: null, estimated: true };
    warnings.push({
      field: 'cost',
      message: sameCurrency ? 'لا توجد تكلفة للمنتج، تعذر التحقق من الربحية' : `تكلفة المنتج بعملة ${storeCurrency}، تعذر التحقق من الربحية`,
    });
  } else {
    try {
      const calc = calculateMarketplaceProfit({
        platform: plat,
        country: ctry,
        productCost: resolved.cost,
        weightKg: resolved.weight !== null ? resolved.weight : 0,
        profitMarginPct: 0,
      });
      const breakEven = round2(calc.finalSellingPrice);
      const variableFees = (calc.feesBreakdown.commissionFee || 0)
        + (calc.feesBreakdown.costGroupPctFee || 0)
        + (calc.feesBreakdown.vatAmount || 0)
        + (calc.feesBreakdown.vatOnFees || 0);
      const fixedFees = (calc.feesBreakdown.shippingFee || 0) + (calc.feesBreakdown.storageFee || 0);
      const variableRate = breakEven > 0 ? variableFees / breakEven : 0;
      const estimatedNet = round2(resolved.price - calc.landedCost - fixedFees - (variableRate * resolved.price));
      pricing = {
        price: resolved.price,
        currency: calc.currency || currency,
        breakEven,
        estimatedNet,
        estimated: true,
      };
      if (breakEven !== null && resolved.price > 0 && resolved.price < breakEven && !draft.acceptLoss) {
        blockers.push({
          field: 'price',
          message: `السعر أقل من سعر التعادل (${breakEven}) — رفع السعر أو قبول الخسارة`,
        });
      }
    } catch (err) {
      pricing = { price: resolved.price, currency, breakEven: null, estimatedNet: null, estimated: true };
      warnings.push({ field: 'pricing', message: err?.message || 'تعذر حساب الربحية' });
    }
  }

  const policy = policyIssues({ platform: plat, draft, images });
  blockers.push(...policy.blockers);
  warnings.push(...policy.warnings);

  return { blockers, warnings, pricing, resolved };
}

function filterAttributeFields(fields, extraExcluded = []) {
  const excluded = new Set([...SERVICE_FILLED_KEYS, ...extraExcluded.map((k) => String(k).toLowerCase())]);
  return (Array.isArray(fields) ? fields : []).filter((field) => {
    const key = String(field?.key || '').toLowerCase();
    if (!key || excluded.has(key)) return false;
    if (key.endsWith('_unit')) return false;
    return true;
  });
}

function sortRequiredFirst(fields) {
  return [...fields].sort((a, b) => Number(Boolean(b.required)) - Number(Boolean(a.required)));
}

function productDataIssues({ product, variant, imageCount }) {
  const missing = [];
  const sku = String(variant?.sku || product?.sku || '').trim();
  if (!sku) missing.push({ field: 'sku', message: 'رمز SKU غير موجود' });
  const barcode = variant?.barcode || product?.barcode || '';
  const barcodeOk = isValidSkuBarcode(barcode, sku);
  if (!barcodeOk) missing.push({ field: 'barcode', message: 'الباركود غير موجود أو غير صالح' });
  const price = toNumberOrNull(variant?.price) ?? toNumberOrNull(product?.price);
  if (!(price > 0)) missing.push({ field: 'price', message: 'السعر غير صالح' });
  if (imageCount === 0) missing.push({ field: 'images', message: 'لا توجد صور' });
  if (toNumberOrNull(variant?.cost ?? product?.cost) === null) missing.push({ field: 'cost', message: 'التكلفة غير مسجلة' });
  return missing;
}

function normalizeTitle(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function mainImageOf(listing) {
  const list = Array.isArray(listing?.images) ? listing.images : [];
  const first = list[0];
  if (!first) return '';
  return typeof first === 'string' ? first.trim() : String(first?.url || '').trim();
}

/**
 * Duplicate listing issues against other rows of the same company + platform + country.
 * Pure: `others` is the list of parsed listing objects from storage.
 */
function duplicateIssues(listing, others) {
  const blockers = [];
  const warnings = [];
  if (!listing || typeof listing !== 'object') return { blockers, warnings };
  const title = normalizeTitle(listing?.draft?.titleEn);
  const sku = String(listing.sku || '').trim();
  const image = mainImageOf(listing);
  (Array.isArray(others) ? others : []).forEach((other) => {
    if (!other || typeof other !== 'object') return;
    if (listing.id && other.id && String(other.id) === String(listing.id)) return;
    const otherTitle = normalizeTitle(other?.draft?.titleEn);
    const sameProduct = String(other.productId || '') === String(listing.productId || '');
    if (title && otherTitle && title === otherTitle) {
      if (!sameProduct) {
        blockers.push({ field: 'titleEn', message: 'يوجد إعلان آخر لمنتج مختلف بنفس العنوان الإنجليزي على نفس المنصة' });
      } else if (String(other.variantId || '') !== String(listing.variantId || '')) {
        warnings.push({ field: 'titleEn', message: 'نسخة أخرى من نفس المنتج لها نفس العنوان الإنجليزي' });
      }
    }
    if (sku && String(other.sku || '').trim() === sku) {
      blockers.push({ field: 'sku', message: 'رمز SKU مستخدم بالفعل في إعلان آخر على نفس المنصة' });
    }
    if (image && mainImageOf(other) === image && !sameProduct) {
      warnings.push({ field: 'images', message: 'الصورة الرئيسية مستخدمة في منتج آخر على نفس المنصة' });
    }
  });
  return { blockers, warnings };
}

module.exports = {
  CURRENCY_BY_COUNTRY,
  duplicateIssues,
  normalizeTitle,
  SERVICE_FILLED_KEYS,
  isValidGtin,
  isValidSkuBarcode,
  isValidPublicHttpsImage: isPublicHttpsImage,
  resolveListingValues,
  validateListing,
  filterAttributeFields,
  sortRequiredFirst,
  productDataIssues,
  flattenAttributeValues,
  isBlank,
};
