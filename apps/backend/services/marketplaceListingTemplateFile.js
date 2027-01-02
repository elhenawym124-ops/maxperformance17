// Pure Excel template reader and filler for Amazon bulk upload files. No I/O, no DB.
const JSZip = require('jszip');

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_UNZIPPED_BYTES = 120 * 1024 * 1024;
const MAX_COLUMNS = 2000;
const MAX_OPTIONS = 2000;
// Amazon names the helper sheets and the "Required" mark in the language of the template.
const VALID_VALUES_SHEETS = ['Valid Values', 'القيم الصحيحة'];
const DEFINITIONS_SHEETS = ['Data Definitions', 'تعريفات البيانات', 'تعريف البيانات'];
const REQUIRED_HEADER = /^(required|مطلوب|إلزامي)\s*[?؟]?$/i;
const REQUIRED_MARKS = new Set(['Required', 'مطلوب', 'إلزامي']);

function templateError(code, statusCode, message) {
  const err = new Error(message || code);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

function unrecognized() {
  return templateError('TEMPLATE_UNRECOGNIZED', 422, 'صيغة ملف القالب غير معروفة. نزّل قالب أمازون الرسمي وحاول مرة أخرى');
}

function tooLargeUnzipped() {
  return templateError('TEMPLATE_TOO_LARGE', 422, 'حجم ملف القالب بعد فك الضغط أكبر من الحد المسموح');
}

const OLE_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const ENCRYPTION_MARKERS = [Buffer.from('EncryptedPackage', 'utf16le'), Buffer.from('EncryptionInfo', 'utf16le')];

function assertZipContainer(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw unrecognized();
  if (buffer.length > MAX_FILE_BYTES) {
    throw templateError('TEMPLATE_FILE_TOO_LARGE', 413, 'حجم ملف القالب أكبر من 10 ميجابايت');
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(OLE_MAGIC)) {
    const encrypted = ENCRYPTION_MARKERS.some((marker) => buffer.includes(marker));
    if (encrypted) {
      throw templateError('TEMPLATE_ENCRYPTED', 422, 'ملف القالب مشفر أو محمي بكلمة مرور. أزل الحماية وأعد رفعه');
    }
    throw templateError('TEMPLATE_LEGACY_XLS', 422, 'ملف .xls القديم غير مدعوم. نزّل القالب بصيغة .xlsx أو .xlsm');
  }
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) throw unrecognized();
}

async function loadZip(buffer) {
  assertZipContainer(buffer);
  try {
    return await JSZip.loadAsync(buffer, { checkCRC32: false });
  } catch (err) {
    if (/encrypt/i.test(String(err?.message || ''))) {
      throw templateError('TEMPLATE_ENCRYPTED', 422, 'ملف القالب مشفر أو محمي بكلمة مرور. أزل الحماية وأعد رفعه');
    }
    throw unrecognized();
  }
}

function inflateEntry(entry, remaining) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    let stream;
    try {
      stream = entry.internalStream('nodebuffer');
    } catch {
      reject(unrecognized());
      return;
    }
    stream.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > remaining) {
        settled = true;
        try { stream.pause(); } catch { /* ignore */ }
        reject(tooLargeUnzipped());
        return;
      }
      chunks.push(buf);
    });
    stream.on('error', () => {
      if (settled) return;
      settled = true;
      reject(unrecognized());
    });
    stream.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    stream.resume();
  });
}

async function assertArchiveFits(zip) {
  let total = 0;
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const buf = await inflateEntry(entry, MAX_UNZIPPED_BYTES - total);
    total += buf.length;
  }
}

function makeReader(zip) {
  const cache = new Map();
  let used = 0;
  const findEntry = (name) => {
    if (zip.files[name]) return zip.files[name];
    const lower = String(name).toLowerCase();
    const key = Object.keys(zip.files).find((item) => item.toLowerCase() === lower);
    return key ? zip.files[key] : null;
  };
  const read = async (name) => {
    if (!name) return null;
    if (cache.has(name)) return cache.get(name);
    const entry = findEntry(name);
    if (!entry || entry.dir) return null;
    const buf = await inflateEntry(entry, MAX_UNZIPPED_BYTES - used);
    used += buf.length;
    cache.set(name, buf);
    return buf;
  };
  return { read, has: (name) => Boolean(findEntry(name)) };
}

function findZipPath(zip, name) {
  if (zip.files[name]) return name;
  const lower = String(name).toLowerCase();
  return Object.keys(zip.files).find((item) => item.toLowerCase() === lower) || null;
}

function decodeXml(text) {
  return String(text || '')
    .replace(/&#x([0-9a-fA-F]{1,6});/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d{1,7});/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function attrMap(rawTag) {
  const attrs = {};
  const re = /([A-Za-z_][\w.:-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = re.exec(rawTag))) {
    attrs[match[1]] = decodeXml(match[3] !== undefined ? match[3] : match[4]);
  }
  return attrs;
}

function findTagEnd(text, start) {
  let quote = '';
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function localNameAt(text, lt) {
  const match = /^<\s*\/?\s*(?:[A-Za-z_][\w.-]*:)?([A-Za-z_][\w.-]*)/.exec(text.slice(lt, lt + 80));
  return match ? match[1] : '';
}

function columnNumber(letters) {
  let num = 0;
  for (const ch of String(letters || '').toUpperCase()) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) return 0;
    num = num * 26 + (code - 64);
  }
  return num;
}

function columnLetters(num) {
  let n = Number(num) || 0;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || 'A';
}

function parseRef(ref) {
  const match = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(String(ref || '').trim());
  if (!match) return null;
  return { col: columnNumber(match[1]), row: Number(match[2]) };
}

function extractTextTags(inner) {
  let out = '';
  let pos = 0;
  while (pos < inner.length) {
    const lt = inner.indexOf('<', pos);
    if (lt < 0) break;
    const local = localNameAt(inner, lt);
    const tagEnd = findTagEnd(inner, lt);
    if (tagEnd < 0) break;
    const selfClosing = inner[tagEnd - 1] === '/';
    if (local === 't' && !selfClosing) {
      const closeRe = /<\/(?:[A-Za-z_][\w.-]*:)?t\s*>/g;
      closeRe.lastIndex = tagEnd + 1;
      const close = closeRe.exec(inner);
      if (!close) break;
      out += decodeXml(inner.slice(tagEnd + 1, close.index));
      pos = close.index + close[0].length;
    } else {
      pos = tagEnd + 1;
    }
  }
  return out;
}

function extractFirstTagText(inner, names) {
  for (const name of names) {
    const re = new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${name}\\b`, 'g');
    const match = re.exec(inner);
    if (!match) continue;
    const lt = match.index;
    const tagEnd = findTagEnd(inner, lt);
    if (tagEnd < 0) continue;
    if (inner[tagEnd - 1] === '/') return '';
    const closeRe = new RegExp(`</(?:[A-Za-z_][\\w.-]*:)?${name}\\s*>`, 'g');
    closeRe.lastIndex = tagEnd + 1;
    const close = closeRe.exec(inner);
    if (!close) continue;
    const content = inner.slice(tagEnd + 1, close.index);
    // x14 formula wraps the text in xm:f
    if (content.includes('<')) return extractTextTags(content) || decodeXml(content.replace(/<[^>]*>/g, ''));
    return decodeXml(content);
  }
  return null;
}

function parseSheetXml(xml, sharedStrings) {
  const result = {
    xml,
    rows: new Map(),
    prefix: xml,
    suffix: '',
    sheetDataInnerStart: -1,
    sheetDataInnerEnd: -1,
    dimensionTag: null,
  };
  const openIdx = xml.search(/<(?:[A-Za-z_][\w.-]*:)?sheetData\b/);
  if (openIdx < 0) return result;
  const openTagEnd = findTagEnd(xml, openIdx);
  if (openTagEnd < 0) return result;
  if (xml[openTagEnd - 1] === '/') {
    result.prefix = xml.slice(0, openTagEnd - 1) + '>';
    result.sheetDataInnerStart = result.prefix.length;
    result.sheetDataInnerEnd = result.sheetDataInnerStart;
    result.suffix = xml.slice(openTagEnd + 1);
    return result;
  }
  const closeRe = /<\/(?:[A-Za-z_][\w.-]*:)?sheetData\s*>/g;
  closeRe.lastIndex = openTagEnd + 1;
  const close = closeRe.exec(xml);
  if (!close) return result;
  const inner = xml.slice(openTagEnd + 1, close.index);
  result.prefix = xml.slice(0, openTagEnd + 1);
  result.sheetDataInnerStart = openTagEnd + 1;
  result.sheetDataInnerEnd = close.index;
  result.suffix = xml.slice(close.index);

  const dimOpen = xml.search(/<(?:[A-Za-z_][\w.-]*:)?dimension\b/);
  if (dimOpen >= 0) {
    const dimEnd = findTagEnd(xml, dimOpen);
    if (dimEnd >= 0) result.dimensionTag = { start: dimOpen, end: dimEnd + 1, raw: xml.slice(dimOpen, dimEnd + 1) };
  }

  let pos = 0;
  let lastRow = 0;
  while (pos < inner.length) {
    const lt = inner.indexOf('<', pos);
    if (lt < 0) break;
    if (inner.startsWith('<!--', lt)) {
      const end = inner.indexOf('-->', lt);
      pos = end < 0 ? inner.length : end + 3;
      continue;
    }
    const local = localNameAt(inner, lt);
    const tagEnd = findTagEnd(inner, lt);
    if (tagEnd < 0) break;
    if (local !== 'row') {
      pos = tagEnd + 1;
      continue;
    }
    const rawOpen = inner.slice(lt, tagEnd + 1);
    const attrs = attrMap(rawOpen);
    const selfClosing = rawOpen.endsWith('/>');
    let rowInner = '';
    let nextPos = tagEnd + 1;
    if (!selfClosing) {
      const rowCloseRe = /<\/(?:[A-Za-z_][\w.-]*:)?row\s*>/g;
      rowCloseRe.lastIndex = tagEnd + 1;
      const rowClose = rowCloseRe.exec(inner);
      if (!rowClose) break;
      rowInner = inner.slice(tagEnd + 1, rowClose.index);
      nextPos = rowClose.index + rowClose[0].length;
    }
    const rowNum = Number(attrs.r) || lastRow + 1;
    lastRow = rowNum;
    const tagPrefixMatch = /^<\s*((?:[A-Za-z_][\w.-]*:)?row)/.exec(rawOpen);
    const tagPrefix = tagPrefixMatch ? tagPrefixMatch[1] : 'row';
    let attrsText = '';
    if (rawOpen.length > tagPrefix.length + 2) {
      attrsText = rawOpen.slice(rawOpen.indexOf(tagPrefix) + tagPrefix.length, rawOpen.length - (selfClosing ? 2 : 1)).trim();
    }
    const row = { r: rowNum, tagPrefix, attrsText, attrs, cells: new Map() };
    // cells
    let cpos = 0;
    let lastCol = 0;
    while (rowInner && cpos < rowInner.length) {
      const clt = rowInner.indexOf('<', cpos);
      if (clt < 0) break;
      if (rowInner.startsWith('<!--', clt)) {
        const end = rowInner.indexOf('-->', clt);
        cpos = end < 0 ? rowInner.length : end + 3;
        continue;
      }
      const cLocal = localNameAt(rowInner, clt);
      const cTagEnd = findTagEnd(rowInner, clt);
      if (cTagEnd < 0) break;
      if (cLocal !== 'c') {
        cpos = cTagEnd + 1;
        continue;
      }
      const cRawOpen = rowInner.slice(clt, cTagEnd + 1);
      const cAttrs = attrMap(cRawOpen);
      const cSelfClosing = cRawOpen.endsWith('/>');
      let cInner = '';
      let cNext = cTagEnd + 1;
      let cRaw = cRawOpen;
      if (!cSelfClosing) {
        const cCloseRe = /<\/(?:[A-Za-z_][\w.-]*:)?c\s*>/g;
        cCloseRe.lastIndex = cTagEnd + 1;
        const cClose = cCloseRe.exec(rowInner);
        if (!cClose) break;
        cInner = rowInner.slice(cTagEnd + 1, cClose.index);
        cRaw = rowInner.slice(clt, cClose.index + cClose[0].length);
        cNext = cClose.index + cClose[0].length;
      }
      const parsedRef = parseRef(cAttrs.r);
      const col = parsedRef?.col || lastCol + 1;
      lastCol = col;
      const ref = cAttrs.r || `${columnLetters(col)}${rowNum}`;
      const style = cAttrs.s !== undefined ? cAttrs.s : null;
      const type = cAttrs.t || '';
      let text = '';
      if (type === 'inlineStr') {
        const isMatch = /<(?:[A-Za-z_][\w.-]*:)?is\b/.exec(cInner);
        if (isMatch) {
          const isEnd = findTagEnd(cInner, isMatch.index);
          const closeIs = /<\/(?:[A-Za-z_][\w.-]*:)?is\s*>/g;
          closeIs.lastIndex = isEnd + 1;
          const cis = closeIs.exec(cInner);
          text = extractTextTags(cis ? cInner.slice(isEnd + 1, cis.index) : cInner.slice(isEnd + 1));
        } else {
          text = extractTextTags(cInner);
        }
      } else {
        const v = extractFirstTagText(cInner, ['v']);
        if (v !== null) {
          if (type === 's') text = sharedStrings[Number(v)] || '';
          else if (type === 'b') text = v === '1' ? 'TRUE' : 'FALSE';
          else text = v;
        }
      }
      row.cells.set(col, {
        col,
        ref,
        style,
        attrs: cAttrs,
        raw: cRaw,
        inner: cInner,
        text,
        type,
        isEmpty: cInner.trim() === '',
      });
      cpos = cNext;
    }
    result.rows.set(rowNum, row);
    pos = nextPos;
  }
  return result;
}

function parseSharedStrings(xml) {
  const out = [];
  if (!xml) return out;
  let pos = 0;
  while (pos < xml.length) {
    const lt = xml.indexOf('<', pos);
    if (lt < 0) break;
    const local = localNameAt(xml, lt);
    const tagEnd = findTagEnd(xml, lt);
    if (tagEnd < 0) break;
    if (local !== 'si') {
      pos = tagEnd + 1;
      continue;
    }
    if (xml[tagEnd - 1] === '/') {
      out.push('');
      pos = tagEnd + 1;
      continue;
    }
    const closeRe = /<\/(?:[A-Za-z_][\w.-]*:)?si\s*>/g;
    closeRe.lastIndex = tagEnd + 1;
    const close = closeRe.exec(xml);
    if (!close) break;
    out.push(extractTextTags(xml.slice(tagEnd + 1, close.index)));
    pos = close.index + close[0].length;
  }
  return out;
}

function resolveZipPath(baseDir, target) {
  let clean = String(target || '').replace(/\\/g, '/');
  if (clean.startsWith('/')) return clean.slice(1);
  const parts = `${baseDir}/${clean}`.split('/');
  const out = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

async function readWorkbook(reader) {
  const wbBuf = await reader.read('xl/workbook.xml');
  if (!wbBuf) throw unrecognized();
  const wbXml = wbBuf.toString('utf8');
  const relsBuf = await reader.read('xl/_rels/workbook.xml.rels');
  const rels = {};
  if (relsBuf) {
    const relsXml = relsBuf.toString('utf8');
    const re = /<(?:\w+:)?Relationship\b[^>]*>/g;
    let m;
    while ((m = re.exec(relsXml))) {
      const attrs = attrMap(m[0]);
      if (attrs.Id && attrs.Target && String(attrs.TargetMode || '').toLowerCase() !== 'external') {
        rels[attrs.Id] = resolveZipPath('xl', attrs.Target);
      }
    }
  }
  const sheets = [];
  const sheetRe = /<(?:\w+:)?sheet\b[^>]*>/g;
  let sm;
  while ((sm = sheetRe.exec(wbXml))) {
    const attrs = attrMap(sm[0]);
    const relId = attrs['r:id'] || Object.entries(attrs).find(([k]) => k.toLowerCase().endsWith(':id'))?.[1];
    const path = relId ? rels[relId] : null;
    if (attrs.name && path) sheets.push({ name: attrs.name, path });
  }
  const definedNames = new Map();
  const dnRe = /<(?:\w+:)?definedName\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?definedName\s*>/g;
  let dm;
  while ((dm = dnRe.exec(wbXml))) {
    const attrs = attrMap(dm[1]);
    if (attrs.name) definedNames.set(attrs.name.toLowerCase(), decodeXml(dm[2]).trim());
  }
  return { sheets, definedNames };
}

function safeDecodeQuery(value) {
  try { return decodeURIComponent(String(value).replace(/\+/g, ' ')); } catch { return String(value); }
}

function parseQueryPairs(text) {
  const pairs = {};
  for (const part of String(text || '').split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = safeDecodeQuery(part.slice(0, eq)).trim();
    const value = safeDecodeQuery(part.slice(eq + 1)).trim();
    if (key) pairs[key] = value;
  }
  return pairs;
}

function parseSettingsValue(raw) {
  let text = String(raw || '').trim();
  const at = text.indexOf('settings=');
  if (at < 0) return null;
  text = text.slice(at).replace(/^[?&]+/, '');
  let pairs = parseQueryPairs(text);
  if (!pairs.attributeRow) {
    // Amazon sometimes writes settings=<nested query> or settings=<value>&attributeRow=...
    const afterFirst = text.slice(text.indexOf('=') + 1).replace(/^&+/, '');
    const nested = parseQueryPairs(afterFirst);
    if (nested.attributeRow) pairs = { ...pairs, ...nested };
    else if (pairs.settings && pairs.settings.includes('=')) {
      const inner = parseQueryPairs(pairs.settings);
      if (inner.attributeRow) pairs = { ...pairs, ...inner };
    }
  }
  return pairs;
}

function rowText(sheet, rowNum, col) {
  const cell = sheet.rows.get(rowNum)?.cells.get(col);
  return cell ? String(cell.text ?? '').trim() : '';
}

function parseColumnKey(rawKey, defaultLanguage) {
  const raw = String(rawKey || '').trim();
  if (raw.startsWith('::')) {
    const name = raw.slice(2).trim();
    return {
      raw,
      special: name,
      base: name,
      baseLower: name.toLowerCase(),
      selectors: {},
      segments: [{ name, index: null }],
      language: defaultLanguage || 'en',
    };
  }
  const specialIdx = raw.search(/[\[#]/);
  const baseRaw = specialIdx < 0 ? raw : raw.slice(0, specialIdx);
  const rest = specialIdx < 0 ? '' : raw.slice(specialIdx);
  const selectors = {};
  let i = 0;
  while (rest[i] === '[') {
    const end = rest.indexOf(']', i);
    if (end < 0) break;
    const inside = rest.slice(i + 1, end);
    const eq = inside.indexOf('=');
    if (eq > 0) selectors[inside.slice(0, eq).trim().toLowerCase()] = inside.slice(eq + 1).trim();
    i = end + 1;
  }
  // A selector can also sit deeper in the key: unit_count[...]#1.type[language_tag=ar_AE].value
  const tail = rest.slice(i).replace(/\[([^\]=]+)=([^\]]*)\]/g, (_, name, value) => {
    const key = name.trim().toLowerCase();
    if (!selectors[key]) selectors[key] = value.trim();
    return '';
  });
  const segments = [{ name: baseRaw, index: null }];
  const tokenRe = /#(\d+)|([A-Za-z0-9_]+)/g;
  let match;
  while ((match = tokenRe.exec(tail))) {
    if (match[1]) {
      segments[segments.length - 1].index = Number(match[1]);
    } else {
      segments.push({ name: match[2], index: null });
    }
  }
  const langSel = selectors.language_tag || selectors.languagetag;
  const language = langSel
    ? (String(langSel).toLowerCase().startsWith('ar') ? 'ar' : 'en')
    : (defaultLanguage || 'en');
  return {
    raw,
    special: null,
    base: baseRaw,
    baseLower: baseRaw.toLowerCase(),
    selectors,
    segments,
    language,
  };
}

/** Canonical attribute name used for grouping columns into fields and for filtering. */
function fieldGroupKey(info) {
  const b = info.baseLower;
  if (info.special) return b;
  if (/^other_product_image_locator_\d+$/.test(b)) return 'other_product_image_locator';
  if (/^other_image_url\d+$/.test(b)) return 'other_product_image_locator';
  if (/^bullet_point\d+$/.test(b)) return 'bullet_point';
  if (b === 'brand_name') return 'brand';
  if (b === 'standard_price') return 'price';
  if (b === 'external_product_id' || b === 'external_product_id_type') return 'barcode';
  if (b === 'main_image_url') return 'main_image';
  if (b === 'feed_product_type') return 'product_type';
  if (b === 'update_delete') return 'record_action';
  if (b === 'contribution_sku' || b === 'item_sku' || b === 'seller_sku' || b === 'merchant_sku') return 'sku';
  if (b.startsWith('amzn1.volt.ca.product_id')) return 'barcode';
  return b;
}

function parseSqref(sqref) {
  const ranges = [];
  for (const token of String(sqref || '').split(/\s+/)) {
    if (!token) continue;
    const match = /^\$?([A-Za-z]{1,3})(?:\$?(\d+))?(?::\$?([A-Za-z]{1,3})(?:\$?(\d+))?)?$/.exec(token);
    if (!match) continue;
    const c1 = columnNumber(match[1]);
    const r1 = match[2] ? Number(match[2]) : 1;
    const c2 = match[3] ? columnNumber(match[3]) : c1;
    const r2 = match[4] ? Number(match[4]) : (match[2] ? r1 : 1048576);
    ranges.push({ c1: Math.min(c1, c2), c2: Math.max(c1, c2), r1: Math.min(r1, r2), r2: Math.max(r1, r2) });
  }
  return ranges;
}

function rangeCovers(ranges, col, row) {
  return ranges.some((range) => col >= range.c1 && col <= range.c2 && row >= range.r1 && row <= range.r2);
}

function extractValidations(xml) {
  const out = [];
  let pos = 0;
  while (pos < xml.length) {
    const lt = xml.indexOf('<', pos);
    if (lt < 0) break;
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt);
      pos = end < 0 ? xml.length : end + 3;
      continue;
    }
    const local = localNameAt(xml, lt);
    const tagEnd = findTagEnd(xml, lt);
    if (tagEnd < 0) break;
    if (local !== 'dataValidation') {
      pos = tagEnd + 1;
      continue;
    }
    const rawOpen = xml.slice(lt, tagEnd + 1);
    const attrs = attrMap(rawOpen);
    const selfClosing = rawOpen.endsWith('/>');
    let inner = '';
    let nextPos = tagEnd + 1;
    if (!selfClosing) {
      const closeRe = /<\/(?:[A-Za-z_][\w.-]*:)?dataValidation\s*>/g;
      closeRe.lastIndex = tagEnd + 1;
      const close = closeRe.exec(xml);
      if (!close) break;
      inner = xml.slice(tagEnd + 1, close.index);
      nextPos = close.index + close[0].length;
    }
    const type = String(attrs.type || '').toLowerCase();
    if (type === 'list') {
      const formula = selfClosing ? null : extractFirstTagText(inner, ['formula1']);
      // Excel refuses other values only when the list shows a "stop" error.
      const strict = /^(1|true)$/i.test(attrs.showErrorMessage || '') && (attrs.errorStyle || 'stop') === 'stop';
      out.push({ formula: formula || '', strict, ranges: parseSqref(attrs.sqref) });
    }
    pos = nextPos;
  }
  return out;
}

function gridText(grid, row, col) {
  return grid.get(row)?.get(col) ?? '';
}

function sheetToGrid(sheet) {
  const grid = new Map();
  for (const [r, row] of sheet.rows) {
    grid.set(r, new Map());
    for (const [c, cell] of row.cells) {
      if (cell.text !== '' && cell.text !== undefined && cell.text !== null) grid.get(r).set(c, String(cell.text));
    }
  }
  return grid;
}

function createParsedContext(zip, reader, workbook, selectedXml, selectedSheet, sharedStrings) {
  const parsedSheets = new Map([[selectedSheet.name.toLowerCase(), parseSheetXml(selectedXml, sharedStrings)]]);
  const gridCache = new Map();
  const getSheetXmlByName = async (name) => {
    const found = workbook.sheets.find((s) => s.name.trim().toLowerCase() === String(name).trim().toLowerCase());
    if (!found) return null;
    const buf = await reader.read(found.path);
    return buf ? buf.toString('utf8') : null;
  };
  const getGrid = async (name) => {
    const key = String(name).trim().toLowerCase();
    if (gridCache.has(key)) return gridCache.get(key);
    const found = workbook.sheets.find((s) => s.name.trim().toLowerCase() === key);
    if (!found) {
      gridCache.set(key, null);
      return null;
    }
    let sheet;
    if (parsedSheets.has(key)) sheet = parsedSheets.get(key);
    else {
      const xml = await getSheetXmlByName(found.name);
      if (!xml) { gridCache.set(key, null); return null; }
      sheet = parseSheetXml(xml, sharedStrings);
      parsedSheets.set(key, sheet);
    }
    const grid = sheetToGrid(sheet);
    gridCache.set(key, grid);
    return grid;
  };
  return { zip, reader, workbook, selectedSheet, selectedXml, sharedStrings, parsedSheets, getGrid };
}

async function firstGrid(ctx, names) {
  for (const name of names) {
    const grid = await ctx.getGrid(name);
    if (grid) return grid;
  }
  return null;
}

function unquoteSheetName(name) {
  let s = String(name || '').trim();
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) s = s.slice(1, -1).replace(/''/g, "'");
  return s;
}

async function readRangeOptions(rangeRef, defaultSheetName, ctx, depth) {
  let sheetName = defaultSheetName;
  let rangePart = rangeRef;
  const bang = rangeRef.indexOf('!');
  if (bang >= 0) {
    sheetName = unquoteSheetName(rangeRef.slice(0, bang));
    rangePart = rangeRef.slice(bang + 1);
  }
  const clean = rangePart.replace(/\$/g, '');
  const parts = clean.split(':');
  if (parts.length !== 2) return null;
  const a = parseRef(parts[0]);
  const b = parseRef(parts[1]);
  if (!a || !b) return null;
  const grid = await ctx.getGrid(sheetName);
  if (!grid) return [];
  const out = [];
  const seen = new Set();
  const maxRow = Math.min(Math.max(a.row, b.row), a.row + 5000);
  for (let r = a.row; r <= maxRow && out.length < MAX_OPTIONS; r += 1) {
    for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col) && out.length < MAX_OPTIONS; c += 1) {
      const val = String(gridText(grid, r, c)).trim();
      if (!val || seen.has(val)) continue;
      seen.add(val);
      out.push(val);
    }
  }
  return out;
}

async function resolveFormulaOptions(formula, defaultSheetName, ctx, depth = 0) {
  if (depth > 4) return [];
  let text = String(formula || '').trim();
  if (!text) return null;
  if (text.startsWith('=')) text = text.slice(1).trim();
  if (/^INDIRECT\s*\(/i.test(text)) return [];
  // inline list, e.g. "Red,Green,Blue"
  if (text.startsWith('"')) {
    let body = text;
    if (body.endsWith('"') && body.length >= 2) body = body.slice(1, -1);
    else body = body.replace(/^"+/, '');
    return body.replace(/""/g, '"').split(',').map((v) => v.trim()).filter(Boolean).slice(0, MAX_OPTIONS);
  }
  const hasBang = text.includes('!');
  const looksLikeRange = /^\$?[A-Za-z]{1,3}\$?\d+:\$?[A-Za-z]{1,3}\$?\d+$/.test(text) || /^'?[^!]+'?!.*:\$?[A-Za-z]{1,3}\$?\d+$/.test(text);
  if (!hasBang && !looksLikeRange) {
    if (text.includes(',')) {
      return text.split(',').map((v) => v.trim()).filter(Boolean).slice(0, MAX_OPTIONS);
    }
    const def = ctx.workbook.definedNames.get(text.toLowerCase());
    if (def) return resolveFormulaOptions(def, defaultSheetName, ctx, depth + 1);
    return null;
  }
  return readRangeOptions(text, defaultSheetName, ctx, depth);
}

/** Names compare without case and without the " - [ PRODUCT_TYPE ]" ending the Valid Values sheet adds. */
function normName(value) {
  const text = String(value ?? '').trim();
  const at = text.lastIndexOf(' - [');
  return (at > 0 && text.endsWith(']') ? text.slice(0, at) : text).trim().toLowerCase();
}

async function optionsFromValidValuesSheet(ctx, columnInfo, column) {
  const grid = await firstGrid(ctx, VALID_VALUES_SHEETS);
  if (!grid) return [];
  const targets = new Set(
    [column.key, column.label, columnInfo.base].map((v) => String(v || '').trim().toLowerCase()).filter(Boolean),
  );
  if (columnInfo.baseLower && columnInfo.baseLower.includes('[')) {
    targets.add(columnInfo.baseLower.replace(/\[.*$/, ''));
  }
  const known = ctx.knownTargets || new Set();
  const rowNums = [...grid.keys()].sort((a, b) => a - b);
  if (!ctx.validValueCells) {
    // One pass over the sheet, kept for every column: name -> where it appears, top to bottom.
    ctx.validValueCells = new Map();
    for (const r of rowNums) {
      for (const [c, text] of [...grid.get(r).entries()].sort((a, b) => a[0] - b[0])) {
        const name = normName(text);
        if (!known.has(name)) continue;
        if (!ctx.validValueCells.has(name)) ctx.validValueCells.set(name, []);
        ctx.validValueCells.get(name).push([r, c]);
      }
    }
  }
  const places = [...targets].flatMap((name) => (ctx.validValueCells.get(name) || []).map(([r, c]) => [r, c, name]))
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [r, c, label] of places) {
    const right = [];
    const collectRight = (rowNum) => {
      const rowCells = grid.get(rowNum);
      if (!rowCells) return;
      for (const [cc, val] of [...rowCells.entries()].sort((a, b) => a[0] - b[0])) {
        if (cc > c && String(val).trim()) right.push(String(val).trim());
      }
    };
    collectRight(r);
    for (const rr of rowNums) {
      if (rr <= r) continue;
      if (normName(gridText(grid, rr, c)) === label) collectRight(rr);
    }
    const below = [];
    for (const rr of rowNums) {
      if (rr <= r) continue;
      const val = String(gridText(grid, rr, c)).trim();
      if (val) below.push(val);
      if (below.length >= MAX_OPTIONS) break;
    }
    // Header table has values below; attribute/value pair table repeats the name in one column.
    const belowLooksLikeLabels = below.some((val) => known.has(normName(val)));
    if (below.length && !belowLooksLikeLabels) return [...new Set(below)];
    if (right.length) return [...new Set(right)];
    if (below.length) return [...new Set(below)];
  }
  return [];
}

/** Field names marked exactly "Required" in the Data Definitions sheet: one row per field, under a "Required?" header. */
async function requiredNames(ctx) {
  const names = new Set();
  const grid = await firstGrid(ctx, DEFINITIONS_SHEETS);
  if (!grid) return names;
  let requiredCol = 0;
  for (const r of [...grid.keys()].sort((a, b) => a - b)) {
    const cells = grid.get(r);
    if (!requiredCol) {
      requiredCol = [...cells].find(([, text]) => REQUIRED_HEADER.test(String(text).trim()))?.[0] || 0;
      continue;
    }
    if (!REQUIRED_MARKS.has(String(cells.get(requiredCol) ?? '').trim())) continue;
    for (const [c, text] of cells) {
      if (c < requiredCol && c <= 3) names.add(normName(text));
    }
  }
  return names;
}

async function buildColumns(ctx, parsedSheet, dataRow, productTypeKeyCheck) {
  // collect columns from attribute row
  const attributeRow = parsedSheet.attributeRow;
  const labelRow = parsedSheet.labelRow;
  const attrCells = parsedSheet.sheet.rows.get(attributeRow)?.cells || new Map();
  const rawKeys = [];
  for (const [col, cell] of [...attrCells.entries()].sort((a, b) => a[0] - b[0])) {
    const key = String(cell.text ?? '').trim();
    if (!key) continue;
    if (col > MAX_COLUMNS) {
      throw templateError('TEMPLATE_TOO_MANY_COLUMNS', 422, 'عدد أعمدة القالب أكبر من 2000 عمود');
    }
    rawKeys.push({ col, key });
  }
  if (!rawKeys.length) throw unrecognized();

  ctx.knownTargets = new Set();
  for (const item of rawKeys) {
    const info = parseColumnKey(item.key, productTypeKeyCheck.languageTag);
    const label = rowText(parsedSheet.sheet, labelRow, item.col) || item.key;
    [item.key, info.base, label, String(info.baseLower || '').replace(/\[.*$/, '')].forEach((name) => {
      if (String(name || '').trim()) ctx.knownTargets.add(String(name).trim().toLowerCase());
    });
  }

  const required = await requiredNames(ctx);
  const validations = extractValidations(ctx.selectedXml);
  const validationByCol = new Map();
  for (const v of validations) {
    for (const item of rawKeys) {
      if (validationByCol.has(item.col)) continue;
      if (rangeCovers(v.ranges, item.col, dataRow)) validationByCol.set(item.col, v);
    }
  }

  const columns = [];
  for (const item of rawKeys) {
    const label = rowText(parsedSheet.sheet, labelRow, item.col) || item.key;
    const info = parseColumnKey(item.key, productTypeKeyCheck.languageTag);
    let options = [];
    const validation = validationByCol.get(item.col);
    if (validation) {
      const resolved = await resolveFormulaOptions(validation.formula, ctx.selectedSheet.name, ctx);
      if (Array.isArray(resolved)) options = resolved;
    }
    const strict = options.length > 0 && validation.strict;
    if (!options.length) {
      options = await optionsFromValidValuesSheet(ctx, info, { key: item.key, label });
    }
    options = [...new Set(options.map((v) => String(v).trim()).filter(Boolean))].slice(0, MAX_OPTIONS);
    columns.push({
      col: item.col,
      key: item.key,
      label: String(label).slice(0, 200),
      required: [item.key, info.base, label].some((name) => required.has(normName(name))),
      options,
      strict,
    });
  }
  return columns;
}

function collectProductTypes(parsedSheet, dataRow, columns) {
  const out = [];
  const seen = new Set();
  const add = (value) => {
    const text = String(value ?? '').trim();
    if (!text || seen.has(text)) return;
    seen.add(text);
    out.push(text);
  };
  const ptColumn = columns.find((c) => {
    const info = parseColumnKey(c.key);
    return fieldGroupKey(info) === 'product_type' || info.baseLower === 'product_type' || info.baseLower === 'feed_product_type';
  });
  if (ptColumn) {
    ptColumn.options.forEach(add);
    const sheet = parsedSheet.sheet;
    const rowNums = [...sheet.rows.keys()].filter((r) => r >= dataRow).sort((a, b) => a - b);
    for (const r of rowNums) {
      const cell = sheet.rows.get(r)?.cells.get(ptColumn.col);
      const text = String(cell?.text ?? '').trim();
      if (text) add(text);
      if (out.length >= 200) break;
    }
  }
  return out;
}

/** Amazon's current layout when the settings cell is missing or cut: field keys by row 10, one example row, then data. */
function settingsFromKeys(sheetXml) {
  for (let r = 1; r <= 10; r += 1) {
    const keys = [...(sheetXml.rows.get(r)?.cells.values() || [])].map((cell) => String(cell.text ?? '').trim());
    if (keys.some((key) => /^contribution_sku#\d/.test(key))) return { attributeRow: r, labelRow: r - 1, dataRow: r + 2 };
  }
  return null;
}

/** First value of a selector (marketplace_id, language_tag) written in the field keys. */
function selectorFromColumns(columns, name) {
  for (const column of columns) {
    const value = parseColumnKey(column.key).selectors[name];
    if (value) return value;
  }
  return null;
}

async function parseTemplate(buffer) {
  const zip = await loadZip(buffer);
  await assertArchiveFits(zip);
  const reader = makeReader(zip);
  const workbook = await readWorkbook(reader);
  if (!workbook.sheets.length) throw unrecognized();
  const ssBuf = await reader.read('xl/sharedStrings.xml');
  const sharedStrings = parseSharedStrings(ssBuf ? ssBuf.toString('utf8') : '');

  let selected = null;
  for (const sheet of workbook.sheets) {
    const buf = await reader.read(sheet.path);
    if (!buf) continue;
    const xml = buf.toString('utf8');
    const sheetXml = parseSheetXml(xml, sharedStrings);
    const row1 = sheetXml.rows.get(1);
    let settings = null;
    let legacy = false;
    for (const r of [1, 2, 3]) {
      for (const cell of sheetXml.rows.get(r)?.cells.values() || []) {
        const text = String(cell.text ?? '').trim();
        if (!settings && /\bsettings=/.test(text)) settings = parseSettingsValue(text);
        if (r === 1 && cell.col === 1 && text.startsWith('TemplateType=')) legacy = true;
      }
    }
    if (!legacy && !(settings?.attributeRow && settings?.dataRow)) {
      const found = settingsFromKeys(sheetXml);
      if (found) settings = { ...settings, ...found };
    }
    if (settings && settings.attributeRow && settings.dataRow) {
      selected = { sheet, xml, sheetXml, layout: 'current', settings };
      break;
    }
    if (legacy) {
      // row 1 may still carry URL-like pairs
      let pairs = null;
      const firstCell = row1.cells.get(1);
      if (firstCell) {
        const text = String(firstCell.text || '').trim();
        const idx = text.indexOf('=');
        if (idx > 0) {
          pairs = {};
          for (const part of text.split('&')) {
            const eq = part.indexOf('=');
            if (eq > 0) pairs[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
          }
        }
      }
      selected = { sheet, xml, sheetXml, layout: 'legacy', settings: pairs || {} };
      break;
    }
  }
  if (!selected) throw unrecognized();

  const ctx = createParsedContext(zip, reader, workbook, selected.xml, selected.sheet, sharedStrings);

  let attributeRow;
  let labelRow;
  let dataRow;
  let marketplaceId = null;
  let languageTag = null;
  if (selected.layout === 'current') {
    const s = selected.settings;
    attributeRow = Number.parseInt(s.attributeRow, 10);
    labelRow = Number.parseInt(s.labelRow || String(attributeRow - 1), 10);
    dataRow = Number.parseInt(s.dataRow, 10);
    if (![attributeRow, labelRow, dataRow].every((n) => Number.isInteger(n) && n > 0 && n <= 1048576)) throw unrecognized();
    if (dataRow <= attributeRow) throw unrecognized();
    marketplaceId = s.primaryMarketplaceId || s.marketplaceId || s.marketplace_id || null;
    languageTag = s.contentLanguageTag || s.languageTag || s.language_tag || null;
  } else {
    attributeRow = 3;
    labelRow = 2;
    dataRow = 4;
    const s = selected.settings || {};
    marketplaceId = s.primaryMarketplaceId || s.marketplaceId || s.marketplace_id || null;
    languageTag = s.contentLanguageTag || s.languageTag || s.language_tag || null;
  }

  const parsedSheet = {
    attributeRow,
    labelRow,
    dataRow,
    sheet: selected.sheetXml,
    sheetName: selected.sheet.name,
  };
  const fallbackLang = String(languageTag || '').toLowerCase().startsWith('ar') ? 'ar' : 'en';
  const columns = await buildColumns(ctx, parsedSheet, dataRow, { languageTag: fallbackLang });
  const productTypes = collectProductTypes(parsedSheet, dataRow, columns);
  marketplaceId = marketplaceId || selectorFromColumns(columns, 'marketplace_id');
  languageTag = languageTag || selectorFromColumns(columns, 'language_tag');

  return {
    layout: selected.layout,
    sheetPath: selected.sheet.path,
    sheetName: selected.sheet.name,
    attributeRow,
    labelRow,
    dataRow,
    marketplaceId: marketplaceId ? String(marketplaceId) : null,
    languageTag: languageTag ? String(languageTag) : null,
    productTypes,
    columns,
  };
}

// ── fill ────────────────────────────────────────────────────────────────────

function stripIllegalXml(value) {
  return String(value)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

function escapeXmlText(value) {
  return stripIllegalXml(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function rowEntries(row) {
  if (!row) return [];
  if (row instanceof Map) return [...row.entries()];
  if (typeof row === 'object') return Object.entries(row);
  return [];
}

function colKeyToNumber(key) {
  if (typeof key === 'number' && Number.isInteger(key) && key > 0) return key;
  const text = String(key ?? '').trim();
  if (/^\d+$/.test(text)) return Number(text);
  if (/^[A-Za-z]{1,3}$/.test(text)) return columnNumber(text);
  return 0;
}

function cellStyleAttr(style) {
  return style !== null && style !== undefined && style !== '' ? ` s="${String(style).replace(/"/g, '')}"` : '';
}

function rawCellXml(ref, style, value) {
  const styleAttr = cellStyleAttr(style);
  if (value === undefined || value === null) return `<c r="${ref}"${styleAttr}/>`;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return `<c r="${ref}"${styleAttr}/>`;
    return `<c r="${ref}"${styleAttr}><v>${value}</v></c>`;
  }
  const text = stripIllegalXml(String(value));
  if (text === '') return `<c r="${ref}"${styleAttr}/>`;
  return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(text).replace(/"/g, '&quot;')}</t></is></c>`;
}

async function fillTemplate(buffer, parsed, rows) {
  assertZipContainer(buffer);
  if (!parsed?.sheetPath) throw unrecognized();
  const zip = await loadZip(buffer);
  const reader = makeReader(zip);
  const sheetBuf = await reader.read(parsed.sheetPath);
  if (!sheetBuf) throw unrecognized();
  const xml = sheetBuf.toString('utf8');
  const sheet = parseSheetXml(xml, []);
  const dataRow = Number(parsed.dataRow);
  if (!dataRow || sheet.sheetDataInnerStart < 0) throw unrecognized();

  const skuCols = new Set();
  for (const col of parsed.columns || []) {
    const info = parseColumnKey(col.key, parsed.languageTag);
    if (fieldGroupKey(info) === 'sku') skuCols.add(col.col);
  }
  const writtenRows = new Set();
  const inputRows = Array.isArray(rows) ? rows : [];

  // Clone rows structure
  const working = new Map();
  for (const [r, row] of sheet.rows) {
    working.set(r, {
      r,
      tagPrefix: row.tagPrefix,
      attrsText: row.attrsText,
      attrs: row.attrs,
      cells: new Map([...row.cells].map(([c, cell]) => [c, { ...cell, state: 'keep', newValue: undefined }])),
    });
  }

  inputRows.forEach((rowInput, index) => {
    const rowNum = dataRow + index;
    writtenRows.add(rowNum);
    if (!working.has(rowNum)) {
      working.set(rowNum, { r: rowNum, tagPrefix: 'row', attrsText: `r="${rowNum}"`, attrs: { r: String(rowNum) }, cells: new Map() });
    }
    const row = working.get(rowNum);
    for (const cell of row.cells.values()) {
      cell.state = 'empty';
      cell.newValue = undefined;
    }
    for (const [rawCol, value] of rowEntries(rowInput)) {
      const col = colKeyToNumber(rawCol);
      if (!col) continue;
      if (col > MAX_COLUMNS) {
        throw templateError('TEMPLATE_TOO_MANY_COLUMNS', 422, 'عدد أعمدة القالب أكبر من 2000 عمود');
      }
      let cell = row.cells.get(col);
      if (!cell) {
        cell = { col, ref: `${columnLetters(col)}${rowNum}`, style: null, state: 'value', newValue: value, raw: null };
        row.cells.set(col, cell);
      } else {
        cell.state = 'value';
        cell.newValue = value;
      }
    }
  });

  // Leftover rows below our data that still carry a SKU are old examples: drop them.
  if (skuCols.size) {
    for (const [r, row] of [...working]) {
      if (r < dataRow || writtenRows.has(r)) continue;
      let hasSku = false;
      for (const c of skuCols) {
        const cell = row.cells.get(c);
        if (cell && !cell.isEmpty && String(cell.text ?? '').trim() !== '') { hasSku = true; break; }
      }
      if (hasSku) working.delete(r);
    }
  }

  // Sort rows/cells and build sheetData
  const sortedRows = [...working.values()].sort((a, b) => a.r - b.r);
  let minCol = Infinity;
  let maxCol = 0;
  let minRow = Infinity;
  let maxRow = 0;
  const parts = [];
  for (const row of sortedRows) {
    const tagPrefix = row.tagPrefix || 'row';
    const attrText = row.attrsText ? ` ${row.attrsText}` : '';
    const cells = [...row.cells.values()].sort((a, b) => a.col - b.col);
    let rowXml = '';
    for (const cell of cells) {
      const ref = cell.ref || `${columnLetters(cell.col)}${row.r}`;
      let xmlCell;
      if (cell.state === 'keep') {
        xmlCell = cell.raw;
      } else if (cell.state === 'empty') {
        xmlCell = rawCellXml(ref, cell.style, undefined);
      } else {
        xmlCell = rawCellXml(ref, cell.style, cell.newValue);
      }
      if (xmlCell) {
        rowXml += xmlCell;
        if (cell.state !== 'keep' || !cell.isEmpty) {
          if (cell.col < minCol) minCol = cell.col;
          if (cell.col > maxCol) maxCol = cell.col;
        }
      }
      if (cell.state === 'keep' && !cell.isEmpty) {
        if (cell.col < minCol) minCol = cell.col;
        if (cell.col > maxCol) maxCol = cell.col;
      }
    }
    if (row.cells.size > 0) {
      if (row.r < minRow) minRow = row.r;
      if (row.r > maxRow) maxRow = row.r;
    }
    if (!rowXml && row.attrsText && row.cells.size === 0) {
      parts.push(`<${tagPrefix}${attrText}/>`);
    } else {
      parts.push(`<${tagPrefix}${attrText}>${rowXml}</${tagPrefix}>`);
    }
  }
  const newSheetData = parts.join('');
  let newXml = `${sheet.prefix}${newSheetData}${sheet.suffix}`;
  if (sheet.dimensionTag && Number.isFinite(minCol) && maxCol >= minCol && minRow <= maxRow) {
    const ref = `${columnLetters(Math.max(1, Math.min(minCol, 1)))}${Math.max(1, minRow)}:${columnLetters(maxCol)}${maxRow}`;
    const dimIdx = newXml.search(/<(?:[A-Za-z_][\w.-]*:)?dimension\b/);
    if (dimIdx >= 0) {
      const dimEnd = findTagEnd(newXml, dimIdx);
      if (dimEnd >= 0) {
        const replacedDim = newXml.slice(dimIdx, dimEnd + 1).replace(/\bref\s*=\s*(["'])[^"']*\1/, `ref="${ref}"`);
        newXml = `${newXml.slice(0, dimIdx)}${replacedDim}${newXml.slice(dimEnd + 1)}`;
      }
    }
  }
  const targetPath = findZipPath(zip, parsed.sheetPath) || parsed.sheetPath;
  zip.file(targetPath, newXml);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

module.exports = {
  parseTemplate,
  fillTemplate,
  // exported for the service and tests
  parseColumnKey,
  fieldGroupKey,
  MAX_FILE_BYTES,
  MAX_UNZIPPED_BYTES,
  MAX_COLUMNS,
  findZipPath,
  _internal: { parseSheetXml, parseSharedStrings, parseSettingsValue, columnNumber, columnLetters },
};
