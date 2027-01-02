// Amazon bulk-upload template storage + export service. No API connection needed.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const storage = require('./marketplaceListingStorage');
const rules = require('./marketplaceListingRules');
const {
  parseTemplate,
  fillTemplate,
  parseColumnKey,
  fieldGroupKey,
  MAX_FILE_BYTES,
} = require('./marketplaceListingTemplateFile');
const { loadProductContext, resolveImages, productDisplayName } = require('./marketplaceListingContext');
const listingImages = require('./marketplaceListingImages');
const { applyIsolatedImages } = require('./marketplaceListingIsolation');
const opsService = require('./marketplaceHubOpsService');
const { listingError, invalidInput, normalizeListingCountry } = require('./marketplaceListingShared');

const TEMPLATE_CATEGORY = 'channel_template';
const MAX_OPTIONS = 60;
const EXTRA_EXCLUDED_FIELDS = ['product_type', 'record_action'];
const EXEMPT = /exempt|معف/i;
const REPORT_BASE_FALLBACK = 'https://maxp.online';

const memoryTemplates = new Map();
let memorySeq = 0;

function nowIso() {
  return new Date().toISOString();
}

function getPublicBaseUrl() {
  const envUrl = process.env.PUBLIC_BASE_URL
    || (process.env.WEBHOOK_BASE_URL ? process.env.WEBHOOK_BASE_URL.replace(/\/webhooks\/?$/i, '') : '')
    || process.env.APP_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl.replace(/\/+$/, '');
  return REPORT_BASE_FALLBACK;
}

function safeCompanyId(companyId) {
  return String(companyId || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
}

/**
 * No dedicated private folder persists across deploys: docker-compose only persists Postgres and
 * the deploy scripts keep uploads/ (public) and /var/www/shared. Store templates under
 * /var/www/shared/channel-templates on the server, or a local data folder elsewhere.
 */
function templateRoot() {
  if (process.env.MAXP_CHANNEL_TEMPLATE_DIR) return path.resolve(process.env.MAXP_CHANNEL_TEMPLATE_DIR);
  if (fs.existsSync('/var/www/shared')) return '/var/www/shared/channel-templates';
  return path.resolve(__dirname, '..', 'data', 'channel-templates');
}

function templateNotFound() {
  return listingError('TEMPLATE_NOT_FOUND', 404, 'القالب غير موجود');
}

function templateFileMissing() {
  return listingError('TEMPLATE_FILE_MISSING', 404, 'ملف القالب غير موجود. ارفع القالب مرة أخرى');
}

function listingNotFound() {
  return listingError('LISTING_NOT_FOUND', 404, 'الإعلان غير موجود');
}

function countryFromMarketplaceId(marketplaceId) {
  const raw = String(marketplaceId || '').trim();
  if (!raw) return null;
  const last = raw.split('.').pop();
  for (const country of ['EGY', 'KSA', 'UAE']) {
    const expected = opsService.resolveAmazonMarketplace({ country, mode: 'production' }).marketplaceId;
    if (expected && (last === expected || raw.endsWith(expected))) return country;
  }
  return null;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function extensionOf(fileName) {
  const match = /\.(xlsm|xlsx)$/i.exec(String(fileName || '').trim());
  return match ? `.${match[1].toLowerCase()}` : '.xlsx';
}

function memoryFind(companyId, predicate) {
  for (const row of memoryTemplates.values()) {
    if (row.companyId === companyId && row.category === TEMPLATE_CATEGORY && predicate(row)) return { ...row };
  }
  return null;
}

async function findTemplateRowById(prisma, companyId, id) {
  if (!prisma?.marketplaceHubConfig?.findFirst) {
    return memoryFind(companyId, (row) => row.id === String(id));
  }
  return prisma.marketplaceHubConfig.findFirst({
    where: { id: String(id), companyId: String(companyId), category: TEMPLATE_CATEGORY },
  });
}

async function findTemplateRowByKey(prisma, companyId, itemKey) {
  if (!prisma?.marketplaceHubConfig?.findFirst) {
    return memoryFind(companyId, (row) => row.itemKey === itemKey);
  }
  return prisma.marketplaceHubConfig.findFirst({
    where: { companyId: String(companyId), category: TEMPLATE_CATEGORY, itemKey },
  });
}

async function listTemplateRows(prisma, companyId, country) {
  if (!prisma?.marketplaceHubConfig?.findMany) {
    const out = [];
    for (const row of memoryTemplates.values()) {
      if (row.companyId === companyId && row.category === TEMPLATE_CATEGORY) out.push({ ...row });
    }
    return out;
  }
  const where = { companyId: String(companyId), category: TEMPLATE_CATEGORY };
  if (country) where.itemKey = { startsWith: `amazon:${country}:` };
  return prisma.marketplaceHubConfig.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 200 });
}

async function createTemplateRow(prisma, companyId, itemKey, payload) {
  const payloadJson = JSON.stringify(payload);
  if (!prisma?.marketplaceHubConfig?.create) {
    memorySeq += 1;
    const row = {
      id: `template-${memorySeq}`,
      companyId,
      category: TEMPLATE_CATEGORY,
      itemKey,
      payloadJson,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    memoryTemplates.set(`${companyId}|${row.id}`, row);
    return row;
  }
  return prisma.marketplaceHubConfig.create({
    data: { companyId: String(companyId), category: TEMPLATE_CATEGORY, itemKey, payloadJson },
  });
}

function parsePayload(row) {
  try {
    const payload = JSON.parse(row?.payloadJson || '{}');
    return payload && typeof payload === 'object' ? payload : {};
  } catch {
    return {};
  }
}

function templateMeta(row, payload, parsed) {
  return {
    id: row.id,
    fileName: payload.fileName || '',
    country: payload.country || '',
    productTypes: parsed ? parsed.productTypes : (Array.isArray(payload.productTypes) ? payload.productTypes : []),
    columnCount: parsed ? parsed.columns.length : Number(payload.columnCount || 0),
    requiredCount: parsed
      ? parsed.columns.filter((c) => c.required).length
      : Number(payload.requiredCount || 0),
    uploadedAt: payload.uploadedAt || (row.createdAt ? new Date(row.createdAt).toISOString() : null),
  };
}

function resolveStoredPath(payload) {
  const root = path.resolve(templateRoot());
  const abs = path.resolve(root, String(payload.storedPath || ''));
  if (!abs.startsWith(`${root}${path.sep}`)) throw templateFileMissing();
  return abs;
}

async function loadTemplate(companyId, id, prismaArg) {
  const prisma = storage.resolvePrisma(prismaArg);
  const row = await findTemplateRowById(prisma, companyId, id);
  if (!row) throw templateNotFound();
  const payload = parsePayload(row);
  const abs = resolveStoredPath(payload);
  if (!fs.existsSync(abs)) throw templateFileMissing();
  const buffer = fs.readFileSync(abs);
  const parsed = await parseTemplate(buffer);
  return { row, payload, buffer, parsed };
}

async function importTemplate(companyId, { fileName, contentBase64, country } = {}, prismaArg) {
  const prisma = storage.resolvePrisma(prismaArg);
  const rawName = path.basename(String(fileName || '').trim().slice(0, 255).replace(/\\/g, '/'));
  if (!rawName || rawName === '.' || rawName === '..') throw invalidInput('اسم الملف مطلوب');
  const rawBase64 = String(contentBase64 || '').trim().replace(/^data:[^;]+;base64,/, '');
  if (!rawBase64) throw invalidInput('محتوى الملف مطلوب');
  const buffer = Buffer.from(rawBase64, 'base64');
  if (!buffer.length) throw invalidInput('محتوى الملف مطلوب');
  if (buffer.length > MAX_FILE_BYTES) {
    throw listingError('TEMPLATE_FILE_TOO_LARGE', 413, 'حجم ملف القالب أكبر من 10 ميجابايت');
  }

  const parsed = await parseTemplate(buffer);
  const templateCountry = countryFromMarketplaceId(parsed.marketplaceId);
  const hasRequested = country !== undefined && country !== null && String(country).trim() !== '';
  const requested = hasRequested ? normalizeListingCountry(country) : null;
  if (templateCountry && requested && templateCountry !== requested) {
    throw listingError(
      'TEMPLATE_COUNTRY_MISMATCH',
      422,
      `القالب خاص بدولة ${templateCountry} ولا يطابق الدولة المختارة ${requested}`,
    );
  }
  const resolvedCountry = templateCountry || requested;
  if (!resolvedCountry) throw invalidInput('دولة القالب مطلوبة');

  const hash = sha256(buffer);
  const itemKey = `amazon:${resolvedCountry}:${hash}`;
  const existing = await findTemplateRowByKey(prisma, companyId, itemKey);
  if (existing) {
    const payload = parsePayload(existing);
    const abs = resolveStoredPath(payload);
    if (!fs.existsSync(abs)) {
      fs.mkdirSync(path.dirname(abs), { recursive: true, mode: 0o700 });
      fs.writeFileSync(abs, buffer, { mode: 0o600 });
    }
    return templateMeta(existing, payload, parsed);
  }

  const safeCompany = safeCompanyId(companyId);
  const ext = extensionOf(rawName);
  const storedPath = `${safeCompany}/${hash}${ext}`;
  const root = templateRoot();
  const abs = path.join(root, storedPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true, mode: 0o700 });
  fs.writeFileSync(abs, buffer, { mode: 0o600 });

  const payload = {
    fileName: rawName,
    country: resolvedCountry,
    sha256: hash,
    storedPath,
    size: buffer.length,
    productTypes: parsed.productTypes,
    columnCount: parsed.columns.length,
    requiredCount: parsed.columns.filter((c) => c.required).length,
    marketplaceId: parsed.marketplaceId,
    languageTag: parsed.languageTag,
    layout: parsed.layout,
    uploadedAt: nowIso(),
  };
  try {
    const created = await createTemplateRow(prisma, companyId, itemKey, payload);
    return templateMeta(created, payload, parsed);
  } catch (err) {
    if (err?.code === 'P2002') {
      const raced = await findTemplateRowByKey(prisma, companyId, itemKey);
      if (raced) return templateMeta(raced, parsePayload(raced), parsed);
    }
    throw err;
  }
}

async function listTemplates(companyId, { country } = {}, prismaArg) {
  const prisma = storage.resolvePrisma(prismaArg);
  let normalizedCountry = null;
  if (country !== undefined && country !== null && String(country).trim() !== '') {
    normalizedCountry = normalizeListingCountry(country);
  }
  const rows = await listTemplateRows(prisma, companyId, normalizedCountry);
  const templates = (Array.isArray(rows) ? rows : [])
    .map((row) => ({ row, payload: parsePayload(row) }))
    .filter(({ payload }) => !normalizedCountry || payload.country === normalizedCountry)
    .map(({ row, payload }) => templateMeta(row, payload, null))
    .sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')));
  return { templates };
}

function buildTemplateFieldList(parsed) {
  const groups = new Map();
  for (const col of parsed.columns) {
    const info = parseColumnKey(col.key, parsed.languageTag);
    const key = fieldGroupKey(info);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, { key, columns: [] });
    groups.get(key).columns.push({ col, info });
  }
  const fields = [];
  for (const { key, columns } of groups.values()) {
    const options = [];
    const optionSeen = new Set();
    const unitOptions = [];
    const unitSeen = new Set();
    const valueColumns = new Set();
    let localizable = false;
    for (const { col, info } of columns) {
      if (info.selectors && info.selectors.language_tag) localizable = true;
      const leaf = info.segments.length > 1 ? String(info.segments[info.segments.length - 1].name).toLowerCase() : '';
      const isUnit = leaf === 'unit' || info.baseLower.endsWith('_unit');
      for (const opt of col.options || []) {
        const text = String(opt);
        if (isUnit) {
          if (!unitSeen.has(text)) { unitSeen.add(text); unitOptions.push(text); }
        } else if (!optionSeen.has(text)) {
          optionSeen.add(text);
          options.push(text);
        }
      }
      if (!isUnit) {
        const idx = info.segments[0].index || '';
        valueColumns.add(`${info.baseLower}:${idx}:${leaf}`);
      }
    }
    const label = (columns.find((c) => c.col.label)?.col.label || key).slice(0, 120);
    const field = {
      key,
      label,
      required: columns.some((c) => c.col.required),
      localizable,
      multiple: valueColumns.size > 1,
    };
    if (options.length) {
      field.type = 'select';
      field.options = options.slice(0, MAX_OPTIONS);
      if (options.length > MAX_OPTIONS) field.optionsTruncated = true;
    } else {
      field.type = 'text';
    }
    if (unitOptions.length) field.unitOptions = unitOptions.slice(0, MAX_OPTIONS);
    fields.push(field);
  }
  return fields;
}

function buildTemplateFields(parsed) {
  return rules.sortRequiredFirst(rules.filterAttributeFields(buildTemplateFieldList(parsed), EXTRA_EXCLUDED_FIELDS));
}

async function getTemplateFields(companyId, id, prismaArg) {
  const { parsed } = await loadTemplate(companyId, id, prismaArg);
  const fields = buildTemplateFields(parsed);
  const keptKeys = new Set(fields.map((field) => field.key));
  const autoFilled = buildTemplateFieldList(parsed)
    .filter((field) => field.required && !field.key.endsWith('_unit') && !keptKeys.has(field.key))
    .map(({ key, label }) => ({ key, label }));
  return {
    category: parsed.productTypes?.[0] || 'amazon',
    productTypes: parsed.productTypes || [],
    fields,
    autoFilled,
  };
}

// ── export ──────────────────────────────────────────────────────────────────

function barcodeTypeOf(barcode) {
  return { 12: 'upc', 13: 'ean' }[String(barcode || '').length] || 'gtin';
}

function pickRecordAction(options) {
  if (!Array.isArray(options) || !options.length) return '';
  const norm = (opt) => String(opt).trim().toLowerCase();
  const usable = options.filter((opt) => !/partial|delete|جزئي|حذف/.test(norm(opt)));
  const pick = (test) => usable.find(test);
  return pick((opt) => /^(create(\b|$)|إنشاء)/.test(norm(opt)))
    || pick((opt) => /full[\s_-]*update|replace|تحديث كامل|استبدال/.test(norm(opt)))
    || pick((opt) => norm(opt).includes('create'))
    || pick((opt) => /^update(\b|$)/.test(norm(opt)))
    || pick((opt) => norm(opt).includes('update') && !norm(opt).includes('partial'))
    || '';
}

function lookupAttr(attrs, name) {
  if (Object.prototype.hasOwnProperty.call(attrs, name)) return { found: true, value: attrs[name] };
  const lower = String(name).toLowerCase();
  const key = Object.keys(attrs).find((k) => k.toLowerCase() === lower);
  return key ? { found: true, value: attrs[key] } : { found: false, value: undefined };
}

function readDraftAttribute(draft, info) {
  const attrs = draft?.attributes && typeof draft.attributes === 'object' && !Array.isArray(draft.attributes)
    ? draft.attributes
    : {};
  const segs = info.segments;
  const baseLookup = lookupAttr(attrs, info.base);
  let current = baseLookup.value;
  const leafName = segs.length > 1 ? String(segs[segs.length - 1].name).toLowerCase() : '';

  for (let si = 0; si < segs.length; si += 1) {
    const seg = segs[si];
    if (si > 0) {
      const segName = String(seg.name);
      const lower = segName.toLowerCase();
      if (current && typeof current === 'object' && !Array.isArray(current)) {
        const key = Object.prototype.hasOwnProperty.call(current, segName)
          ? segName
          : Object.keys(current).find((k) => k.toLowerCase() === lower);
        current = key ? current[key] : undefined;
      } else if (lower === 'value' && ['string', 'number', 'boolean'].includes(typeof current)) {
        // primitive already holds the value
      } else {
        current = undefined;
      }
    }
    if (seg.index != null && Array.isArray(current)) current = current[seg.index - 1];
    // One value belongs in the first of Amazon's repeated columns, never in all of them.
    else if (seg.index > 1) return undefined;
  }

  const isUnitColumn = leafName === 'unit' || info.baseLower.endsWith('_unit');
  if (isUnitColumn) {
    let unit = current;
    if (unit && typeof unit === 'object' && !Array.isArray(unit)) {
      const uk = Object.keys(unit).find((k) => k.toLowerCase() === 'unit');
      unit = uk ? unit[uk] : undefined;
    }
    if (unit === undefined || unit === null || unit === '' || typeof unit === 'object') {
      let fb = lookupAttr(attrs, `${info.base}_unit`);
      if (!fb.found && info.baseLower.endsWith('_unit')) {
        const stem = info.base.slice(0, -5);
        fb = lookupAttr(attrs, `${stem}_unit`);
        if (!fb.found) {
          const stemVal = lookupAttr(attrs, stem);
          if (stemVal.found && stemVal.value && typeof stemVal.value === 'object' && !Array.isArray(stemVal.value)) {
            const uk = Object.keys(stemVal.value).find((k) => k.toLowerCase() === 'unit');
            if (uk) return stemVal.value[uk];
          }
        }
      }
      if (fb.found) unit = fb.value;
    }
    return unit;
  }
  if (current && typeof current === 'object' && !Array.isArray(current)) {
    const vk = Object.keys(current).find((k) => k.toLowerCase() === 'value');
    if (vk) current = current[vk];
  }
  return current;
}

function scalarValue(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value;
  const flat = rules.flattenAttributeValues(value);
  return flat.length ? flat[0] : '';
}

function columnRawValue(column, info, ctx) {
  const { listing, draft, resolved, images, price, currency, stock, barcode, barcodeExempt } = ctx;
  const group = fieldGroupKey(info);
  const leaf = info.segments.length > 1 ? String(info.segments[info.segments.length - 1].name).toLowerCase() : '';
  switch (group) {
    case 'sku':
      return resolved.sku || listing.sku || '';
    case 'product_type':
      return draft.category || '';
    case 'record_action':
      return pickRecordAction(column.options);
    case 'item_name':
    case 'title':
      return info.language === 'ar' ? (draft.titleAr || '') : (draft.titleEn || '');
    case 'product_description':
      return info.language === 'ar' ? (draft.descriptionAr || '') : (draft.descriptionEn || '');
    case 'bullet_point': {
      const list = info.language === 'ar' ? draft.bulletsAr : draft.bulletsEn;
      let index = info.segments[0].index;
      if (index == null) {
        const m = /(\d+)$/.exec(info.baseLower);
        if (m) index = Number(m[1]);
      }
      const arr = Array.isArray(list) ? list : [];
      return arr[(index || 1) - 1] ?? '';
    }
    case 'brand':
      return draft.brand || '';
    case 'purchasable_offer':
      if (leaf === 'currency') return currency;
      // Sale, minimum, maximum and business prices share the same ending: never fill those with the selling price.
      if (info.segments.some((seg) => seg.name === 'our_price') && leaf.startsWith('value')
        && String(info.selectors.audience || 'ALL').toUpperCase() === 'ALL') return price;
      return scalarValue(readDraftAttribute(draft, info));
    case 'price':
      return price;
    case 'fulfillment_availability':
      if (leaf === 'quantity') return stock;
      if (leaf !== 'fulfillment_channel_code') return '';
      return column.options.find((opt) => /default|merchant|التاجر|افتراضي/i.test(opt)) || (column.options.length ? '' : 'DEFAULT');
    case 'quantity':
      return stock;
    case 'main_image':
    case 'main_product_image_locator':
      return images[0] || '';
    case 'other_product_image_locator': {
      let n = Number((/_(\d+)$/.exec(info.baseLower) || [])[1] || 0);
      if (!n) {
        const old = /^other_image_url(\d+)$/.exec(info.baseLower);
        n = info.segments[0].index || (old ? Number(old[1]) : 1);
      }
      return images[n] || '';
    }
    case 'barcode':
    case 'externally_assigned_product_identifier': {
      const isType = info.baseLower === 'external_product_id_type'
        || info.baseLower === 'amzn1.volt.ca.product_id_type'
        || leaf === 'type';
      if (isType) {
        if (barcode) {
          const type = barcodeTypeOf(barcode);
          return column.options.find((opt) => !EXEMPT.test(opt) && new RegExp(`\\b${type}\\b`, 'i').test(opt)) || type;
        }
        return (barcodeExempt && column.options.find((opt) => EXEMPT.test(opt))) || '';
      }
      return barcode || '';
    }
    case 'supplier_declared_has_product_identifier_exemption':
      return barcodeExempt ? true : '';
    default:
      return scalarValue(readDraftAttribute(draft, info));
  }
}

function optionMatch(options, value) {
  const target = String(value).trim().toLowerCase();
  return options.find((opt) => String(opt).trim().toLowerCase() === target);
}

function applyColumnOptions(column, raw) {
  if (raw === undefined || raw === null) return { value: '' };
  const options = Array.isArray(column.options) ? column.options : [];
  if (typeof raw === 'boolean') {
    const synonyms = raw ? ['true', 'yes', 'y', '1', 'نعم', 'صحيح'] : ['false', 'no', 'n', '0', 'لا', 'خطأ'];
    if (options.length) {
      for (const word of synonyms) {
        const match = optionMatch(options, word);
        if (match !== undefined) return { value: match };
      }
      return {
        blocker: {
          field: column.key,
          message: `القيمة "${raw ? 'true' : 'false'}" غير مسموحة للحقل ${column.label || column.key}`,
        },
      };
    }
    return { value: raw ? 'true' : 'false' };
  }
  let value = raw;
  if (typeof value === 'string' && value.trim() === '') return { value: '' };
  if (typeof value === 'number' && !Number.isFinite(value)) return { value: '' };
  if (Array.isArray(value) || typeof value === 'object') value = scalarValue(value);
  if (typeof value === 'string' && value.trim() === '') return { value: '' };
  if (value === '') return { value: '' };
  if (options.length) {
    const match = optionMatch(options, value);
    if (match === undefined) {
      const issue = {
        field: column.key,
        message: `القيمة "${String(value)}" غير مسموحة للحقل ${column.label || column.key}`,
      };
      if (column.strict) return { blocker: issue };
      return { value, warning: { ...issue, message: `القيمة "${String(value)}" ليست في قائمة الحقل ${column.label || column.key}` } };
    }
    return { value: match };
  }
  return { value };
}

function isEmptyCellValue(value) {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  return false;
}

// rules.validateListing compares options exactly; accept the template spelling case-insensitively.
function normalizeDraftAttributesForFields(draft, fields) {
  const attributes = draft?.attributes && typeof draft.attributes === 'object' && !Array.isArray(draft.attributes)
    ? { ...draft.attributes }
    : null;
  if (!attributes) return draft;
  let changed = false;
  const mapValue = (options, value) => {
    if (!Array.isArray(options) || !options.length) return value;
    if (typeof value === 'string' || typeof value === 'number') {
      const match = optionMatch(options, value);
      return match === undefined ? value : match;
    }
    return value;
  };
  for (const field of fields) {
    if (!field?.key) continue;
    const key = Object.keys(attributes).find((k) => k.toLowerCase() === String(field.key).toLowerCase());
    if (!key) continue;
    const raw = attributes[key];
    if (Array.isArray(field.options) && field.options.length) {
      const mapped = Array.isArray(raw)
        ? raw.map((item) => (item && typeof item === 'object' ? { ...item, value: mapValue(field.options, item.value) } : mapValue(field.options, item)))
        : (raw && typeof raw === 'object' && 'value' in raw
          ? { ...raw, value: mapValue(field.options, raw.value) }
          : mapValue(field.options, raw));
      if (JSON.stringify(mapped) !== JSON.stringify(raw)) {
        attributes[key] = mapped;
        changed = true;
      }
    }
    if (Array.isArray(field.unitOptions) && field.unitOptions.length) {
      const first = Array.isArray(raw) ? raw[0] : raw;
      const unitKey = Object.keys(attributes).find((k) => k.toLowerCase() === `${key}_unit`.toLowerCase());
      const unitValue = (unitKey ? attributes[unitKey] : undefined)
        ?? (first && typeof first === 'object' ? first.unit : undefined);
      const mappedUnit = mapValue(field.unitOptions, unitValue);
      if (mappedUnit !== undefined && mappedUnit !== unitValue) {
        attributes[unitKey || `${key}_unit`] = mappedUnit;
        changed = true;
      }
    }
  }
  return changed ? { ...draft, attributes } : draft;
}

function mergeIssues(existing, extra) {
  const out = Array.isArray(existing) ? [...existing] : [];
  const seen = new Set(out.map((item) => `${item.field}|${item.message}`));
  (Array.isArray(extra) ? extra : []).forEach((item) => {
    if (!item) return;
    const key = `${item.field}|${item.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  });
  return out;
}

/** The shared rules ask for English text; an Arabic-only template has no column for it and needs the Arabic text instead. */
function textBlockersForTemplate(blockers, draft, arabicOnly) {
  if (!arabicOnly) return blockers;
  const out = (blockers || []).filter((b) => b.field !== 'titleEn' && b.field !== 'descriptionEn');
  if (!String(draft?.titleAr || '').trim()) out.push({ field: 'titleAr', message: 'العنوان العربي مطلوب' });
  if (!String(draft?.descriptionAr || '').trim()) out.push({ field: 'descriptionAr', message: 'الوصف العربي مطلوب' });
  return out;
}

async function exportListings(companyId, id, { listingIds } = {}, prismaArg) {
  const prisma = storage.resolvePrisma(prismaArg);
  if (!Array.isArray(listingIds)) throw invalidInput('اختر إعلانًا واحدًا على الأقل للتصدير');
  const ids = listingIds.map((v) => String(v ?? '').trim()).filter(Boolean);
  if (ids.length < 1 || ids.length > 100 || ids.length !== listingIds.length) {
    throw invalidInput('عدد الإعلانات المطلوب تصديرها يجب أن يكون بين 1 و 100');
  }
  const template = await loadTemplate(companyId, id, prisma);
  const { parsed, row: templateRow, payload: templatePayload, buffer: templateBuffer } = template;
  const country = templatePayload.country;
  // Only "is it filled" here: the column itself checks values, with its full list of options.
  const fields = buildTemplateFields(parsed).map(({ key, label, required }) => ({ key, label, required }));
  const productTypes = Array.isArray(parsed.productTypes) ? parsed.productTypes : [];
  const columnInfos = parsed.columns.map((column) => ({ column, info: parseColumnKey(column.key, parsed.languageTag) }));
  const titleLanguages = columnInfos.filter(({ info }) => ['item_name', 'title'].includes(fieldGroupKey(info))).map(({ info }) => info.language);
  const arabicOnly = titleLanguages.length > 0 && titleLanguages.every((language) => language === 'ar');

  const rows = [];
  for (const listingId of ids) {
    const row = await storage.getListingRow(companyId, listingId, prisma);
    if (!row) throw listingNotFound();
    rows.push({ row, listing: storage.parseListingRow(row) });
  }
  for (const { listing } of rows) {
    if (listing.platform !== 'amazon') throw invalidInput('قالب أمازون لا يصدّر إلا إعلانات أمازون');
    if (listing.country !== country) {
      throw invalidInput('الإعلان لا يطابق دولة القالب');
    }
  }

  const others = await storage.listListingRows(companyId, { platform: 'amazon', country }, prisma);
  const items = [];
  for (const { row, listing } of rows) {
    const item = {
      listingId: String(listing.id || row.id),
      row,
      listing,
      name: listing.productName || listing.sku || '',
      sku: '',
      blockers: [],
      warnings: [],
      images: [],
      resolved: null,
      pricing: null,
    };
    const ctx = { companyId, platform: 'amazon', country, prisma };
    Object.assign(ctx, await loadProductContext(companyId, listing.productId, listing.variantId, prisma));
    const images = applyIsolatedImages(
      resolveImages(ctx.product, ctx.variant).filter(rules.isValidPublicHttpsImage),
      listing,
    );
    const validationListing = {
      ...listing,
      draft: normalizeDraftAttributesForFields(listing.draft || {}, fields),
    };
    const result = rules.validateListing({
      listing: validationListing,
      product: ctx.product,
      variant: ctx.variant,
      images,
      fields,
      platform: 'amazon',
      country,
      storeCurrency: ctx.storeCurrency,
      hasVariants: ctx.hasVariants,
    });
    item.name = productDisplayName(ctx.product, ctx.variant) || item.name;
    item.images = images;
    item.resolved = result.resolved;
    item.pricing = result.pricing;
    item.sku = String(result.resolved?.sku || listing.sku || '').trim();
    item.blockers = mergeIssues(item.blockers, textBlockersForTemplate(result.blockers, listing.draft, arabicOnly));
    item.warnings = mergeIssues(item.warnings, result.warnings);
    const duplicates = rules.duplicateIssues(listing, others);
    item.blockers = mergeIssues(item.blockers, duplicates.blockers);
    item.warnings = mergeIssues(item.warnings, duplicates.warnings);
    const category = String(listing.draft?.category || '').trim();
    if (productTypes.length && !productTypes.includes(category)) {
      item.blockers.push({
        field: 'category',
        message: `فئة الإعلان ${category || 'غير محددة'} يجب أن تكون إحدى فئات القالب: ${productTypes.join('، ')}`,
      });
    }
    items.push(item);
  }

  // Image inspection in batches of 3 so downloads never pile up.
  for (let i = 0; i < items.length; i += 3) {
    const batch = items.slice(i, i + 3);
    await Promise.all(batch.map(async (item) => {
      if (!item.images.length) return;
      let result;
      try {
        result = await listingImages.inspectImages({ images: item.images, platform: 'amazon' });
      } catch {
        result = null;
      }
      item.blockers = mergeIssues(item.blockers, result?.blockers);
      item.warnings = mergeIssues(item.warnings, result?.warnings);
    }));
  }

  // Same SKU twice in one export blocks both listings.
  const skuCounts = new Map();
  for (const item of items) {
    if (!item.sku) continue;
    skuCounts.set(item.sku, (skuCounts.get(item.sku) || 0) + 1);
  }
  for (const item of items) {
    if (item.sku && skuCounts.get(item.sku) > 1) {
      item.blockers.push({
        field: 'sku',
        message: 'رمز SKU مكرر بين الإعلانات المختارة في نفس التصدير',
      });
    }
  }

  const exported = [];
  const skipped = [];
  const exportRows = [];
  const allWarnings = [];
  for (const item of items) {
    const listing = item.listing;
    const draft = listing.draft && typeof listing.draft === 'object' ? listing.draft : {};
    const resolved = item.resolved || rules.resolveListingValues({
      listing,
      product: null,
      variant: null,
    });
    const pricing = item.pricing || {};
    const price = pricing.price !== undefined ? pricing.price : resolved.price;
    const currency = pricing.currency || rules.CURRENCY_BY_COUNTRY[country] || 'EGP';
    const stock = resolved.stock ?? 0;
    const valueCtx = {
      listing,
      draft,
      resolved,
      images: item.images,
      price,
      currency,
      stock,
      barcode: resolved.barcode,
      barcodeExempt: draft.barcodeExempt === true,
    };
    const rowValues = new Map();
    for (const { column, info } of columnInfos) {
      const raw = columnRawValue(column, info, valueCtx);
      const applied = applyColumnOptions(column, raw);
      if (applied.blocker) item.blockers.push(applied.blocker);
      if (applied.warning) item.warnings.push(applied.warning);
      const value = applied.value;
      if (!applied.blocker && !isEmptyCellValue(value)) rowValues.set(column.col, value);
      if (column.required && !applied.blocker && isEmptyCellValue(value)) {
        item.blockers.push({
          field: column.key,
          message: `الحقل ${column.label || column.key} مطلوب في القالب`,
        });
      }
    }
    item.blockers = mergeIssues([], item.blockers);
    item.warnings = mergeIssues([], item.warnings);
    item.warnings.forEach((warning) => {
      allWarnings.push({ listingId: item.listingId, name: item.name, field: warning.field, message: warning.message });
    });

    if (item.blockers.length) {
      skipped.push({ listingId: item.listingId, name: item.name, blockers: item.blockers });
    } else {
      exported.push({
        listingId: item.listingId,
        sku: item.sku,
        name: item.name,
        price,
        currency,
        stock,
      });
      exportRows.push(rowValues);
      item.exportMeta = { price };
    }
  }

  if (!exported.length) {
    const errors = skipped.flatMap((item) => item.blockers.map((blocker) => ({
      listingId: item.listingId,
      name: item.name,
      ...blocker,
    })));
    throw listingError('HAS_BLOCKERS', 422, 'لا يمكن تصدير أي إعلان: توجد أخطاء تمنع التصدير', { errors, skipped });
  }

  const outBuffer = await fillTemplate(templateBuffer, parsed, exportRows);
  const safeCompany = safeCompanyId(companyId);
  const dir = path.resolve(__dirname, '..', 'uploads', 'channel-files', safeCompany);
  fs.mkdirSync(dir, { recursive: true });
  const ext = extensionOf(templatePayload.fileName);
  const storedName = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(dir, storedName), outBuffer);
  const url = `${getPublicBaseUrl()}/uploads/channel-files/${safeCompany}/${storedName}`;

  const at = nowIso();
  for (const item of items) {
    if (!item.exportMeta) continue;
    const listing = item.listing;
    const next = {
      ...listing,
      fileExport: {
        at,
        templateId: templateRow.id,
        sku: item.sku,
        price: item.exportMeta.price,
      },
      updatedAt: at,
    };
    const itemKey = storage.buildItemKey('amazon', country, listing.productId, listing.variantId || '');
    const count = await storage.saveListingConditional(companyId, itemKey, item.row.payloadJson, next, prisma);
    if (count === 0) {
      throw listingError('DRAFT_CHANGED', 409, 'تم تعديل المسودة بعد القراءة. أعد تحميل الإعلان وحاول مرة أخرى');
    }
  }

  return {
    url,
    fileName: templatePayload.fileName || `amazon-${country}${ext}`,
    exported,
    skipped,
    warnings: allWarnings,
  };
}

module.exports = {
  importTemplate,
  listTemplates,
  getTemplateFields,
  exportListings,
  // exported for tests
  buildTemplateFields,
  countryFromMarketplaceId,
  templateRoot,
};
