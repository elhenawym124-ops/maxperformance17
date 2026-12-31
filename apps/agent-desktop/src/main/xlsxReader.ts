/**
 * Zero-dependency, zip-bomb-safe OOXML (.xlsx) reader for MaxP Agent Studio.
 * Extracts sheet names and a clean RFC-4180 CSV preview of the primary worksheet
 * using Node's built-in `zlib` (no external Excel packages or native binaries).
 */
import { inflateRawSync } from 'zlib';

const MAX_XLSX_BYTES = 10 * 1024 * 1024;
const MAX_XML_ENTRY_BYTES = 16 * 1024 * 1024;
const MAX_PREVIEW_ROWS = 150;
const MAX_PREVIEW_COLS = 40;

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

export interface XlsxPreviewResult {
  csv: string;
  sheetNames: string[];
  activeSheet: string;
  totalRows: number;
  truncated: boolean;
}

interface ZipEntryMeta {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function readZipCentralDirectory(buf: Buffer): Map<string, ZipEntryMeta> {
  const minEocd = Math.max(0, buf.length - 65_557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minEocd; i -= 1) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('ملف Excel غير صالح أو تالف');

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (cdOffset + cdSize > buf.length || totalEntries > 2000) {
    throw new Error('بنية ملف Excel غير صالحة');
  }

  const entries = new Map<string, ZipEntryMeta>();
  let pos = cdOffset;
  for (let idx = 0; idx < totalEntries && pos + 46 <= buf.length; idx += 1) {
    if (buf.readUInt32LE(pos) !== CEN_SIG) break;
    const method = buf.readUInt16LE(pos + 10);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8').replace(/^\/+/, '');
    entries.set(name, { name, method, compressedSize, uncompressedSize, localHeaderOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readZipEntryText(buf: Buffer, entries: Map<string, ZipEntryMeta>, entryName: string): string | null {
  const meta = entries.get(entryName);
  if (!meta) return null;
  if (meta.uncompressedSize > MAX_XML_ENTRY_BYTES) {
    throw new Error('ورقة Excel ضخمة جدًا للمعاينة السريعة — احفظها كـ CSV أو قلّل حجمها');
  }
  const off = meta.localHeaderOffset;
  if (off + 30 > buf.length || buf.readUInt32LE(off) !== LOC_SIG) return null;
  const nameLen = buf.readUInt16LE(off + 26);
  const extraLen = buf.readUInt16LE(off + 28);
  const dataStart = off + 30 + nameLen + extraLen;
  const dataEnd = dataStart + meta.compressedSize;
  if (dataEnd > buf.length) return null;

  const slice = buf.subarray(dataStart, dataEnd);
  if (meta.method === 0) {
    return slice.toString('utf8');
  }
  if (meta.method === 8) {
    const out = inflateRawSync(slice, { maxOutputLength: MAX_XML_ENTRY_BYTES });
    return out.toString('utf8');
  }
  throw new Error('طريقة ضغط ملف Excel غير مدعومة');
}

function decodeXmlEntities(raw: string): string {
  return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, ent: string) => {
    if (ent === 'amp') return '&';
    if (ent === 'lt') return '<';
    if (ent === 'gt') return '>';
    if (ent === 'quot') return '"';
    if (ent === 'apos') return "'";
    if (ent.startsWith('#x') || ent.startsWith('#X')) {
      const code = Number.parseInt(ent.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    if (ent.startsWith('#')) {
      const code = Number.parseInt(ent.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    return '';
  });
}

function parseSharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRe.exec(xml)) !== null) {
    const body = siMatch[1];
    let text = '';
    tRe.lastIndex = 0;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRe.exec(body)) !== null) {
      text += decodeXmlEntities(tMatch[1]);
    }
    strings.push(text);
  }
  return strings;
}

function resolveSheets(
  workbookXml: string | null,
  relsXml: string | null,
  entries: Map<string, ZipEntryMeta>,
): Array<{ name: string; path: string }> {
  const relMap = new Map<string, string>();
  if (relsXml) {
    const relRe = /<Relationship\b([^>]+)\/?>/g;
    let m: RegExpExecArray | null;
    while ((m = relRe.exec(relsXml)) !== null) {
      const attrs = m[1];
      const id = /\bId="([^"]+)"/.exec(attrs)?.[1];
      const target = /\bTarget="([^"]+)"/.exec(attrs)?.[1];
      if (id && target) {
        const clean = target.replace(/^\/+/, '');
        relMap.set(id, clean.startsWith('xl/') ? clean : `xl/${clean.replace(/^\.\//, '')}`);
      }
    }
  }

  const sheets: Array<{ name: string; path: string }> = [];
  if (workbookXml) {
    const sheetRe = /<sheet\b([^>]+)\/?>/g;
    let m: RegExpExecArray | null;
    while ((m = sheetRe.exec(workbookXml)) !== null) {
      const attrs = m[1];
      const name = decodeXmlEntities(/\bname="([^"]+)"/.exec(attrs)?.[1] ?? '');
      const rid = /\br:id="([^"]+)"/.exec(attrs)?.[1];
      const target = rid ? relMap.get(rid) : undefined;
      if (name && target && entries.has(target)) {
        sheets.push({ name, path: target });
      }
    }
  }

  if (sheets.length === 0) {
    const fallback = [...entries.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k)).sort();
    for (const p of fallback) {
      sheets.push({ name: p.replace(/^xl\/worksheets\/|\.xml$/gi, ''), path: p });
    }
  }
  return sheets;
}

function colRefToIndex(ref: string): number {
  const letters = /^[A-Z]+/i.exec(ref)?.[0]?.toUpperCase() ?? '';
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function escapeCsvCell(val: string): string {
  const clean = val.replace(/\r?\n/g, ' ').trim();
  if (/[",]/.test(clean)) return `"${clean.replace(/"/g, '""')}"`;
  return clean;
}

/** Extracts sheet names and a clean RFC-4180 CSV preview from an `.xlsx` buffer. */
export function extractXlsxPreview(buf: Buffer, maxRows = MAX_PREVIEW_ROWS): XlsxPreviewResult {
  if (buf.length > MAX_XLSX_BYTES) {
    throw new Error('حجم ملف Excel أكبر من 10 ميجابايت — احفظه كـ CSV للمعالجة الضخمة');
  }
  const entries = readZipCentralDirectory(buf);
  const workbookXml = readZipEntryText(buf, entries, 'xl/workbook.xml');
  const relsXml = readZipEntryText(buf, entries, 'xl/_rels/workbook.xml.rels');
  const sheets = resolveSheets(workbookXml, relsXml, entries);
  if (sheets.length === 0) {
    throw new Error('لم يتم العثور على أوراق بيانات داخل ملف Excel');
  }

  const sharedStrings = parseSharedStrings(readZipEntryText(buf, entries, 'xl/sharedStrings.xml'));
  const firstSheet = sheets[0];
  const sheetXml = readZipEntryText(buf, entries, firstSheet.path);
  if (!sheetXml) {
    throw new Error('تعذر قراءة ورقة البيانات من ملف Excel');
  }

  const rows: string[][] = [];
  let totalRows = 0;
  let maxColSeen = 0;

  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(sheetXml)) !== null) {
    totalRows += 1;
    if (rows.length >= maxRows) continue;

    const cells: string[] = [];
    let fallbackCol = 0;
    cellRe.lastIndex = 0;
    let cMatch: RegExpExecArray | null;
    while ((cMatch = cellRe.exec(rowMatch[1])) !== null) {
      const attrs = cMatch[1] ?? '';
      const inner = cMatch[2] ?? '';
      const ref = /\br="([A-Z]+\d+)"/i.exec(attrs)?.[1];
      const col = ref ? colRefToIndex(ref) : fallbackCol;
      fallbackCol = col + 1;
      if (col >= MAX_PREVIEW_COLS) continue;

      const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? '';
      let value = '';
      if (type === 'inlineStr') {
        const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tm: RegExpExecArray | null;
        while ((tm = tRe.exec(inner)) !== null) value += decodeXmlEntities(tm[1]);
      } else {
        const vRaw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '';
        if (type === 's') {
          const idx = Number.parseInt(vRaw, 10);
          value = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
        } else if (type === 'b') {
          value = vRaw === '1' ? 'نعم' : 'لا';
        } else {
          value = decodeXmlEntities(vRaw);
        }
      }

      while (cells.length <= col) cells.push('');
      cells[col] = value;
      if (col + 1 > maxColSeen) maxColSeen = col + 1;
    }

    if (cells.some((c) => c.trim().length > 0)) {
      rows.push(cells);
    }
  }

  const colCount = Math.max(1, maxColSeen);
  const csv = rows
    .map((r) => {
      const padded = [...r];
      while (padded.length < colCount) padded.push('');
      return padded.slice(0, colCount).map(escapeCsvCell).join(',');
    })
    .join('\n');

  return {
    csv,
    sheetNames: sheets.map((s) => s.name),
    activeSheet: firstSheet.name,
    totalRows,
    truncated: totalRows > maxRows,
  };
}
