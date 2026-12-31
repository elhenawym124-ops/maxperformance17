// @vitest-environment node
import os from 'os';
import path from 'path';
import { deflateRawSync } from 'zlib';
import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import { expect, it } from 'vitest';
import { extractXlsxPreview } from './xlsxReader';
import { listWorkspaceFiles, readWorkspaceFileForAgent } from './localWorkspace';

/** Minimal PKZIP builder for creating real valid .xlsx buffers in unit tests. */
function buildZip(entries: Record<string, string>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const [name, text] of Object.entries(entries)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.from(text, 'utf8');
    const compressed = deflateRawSync(raw);

    const loc = Buffer.alloc(30 + nameBuf.length);
    loc.writeUInt32LE(0x04034b50, 0);
    loc.writeUInt16LE(20, 4);
    loc.writeUInt16LE(8, 8); // deflate
    loc.writeUInt32LE(compressed.length, 18);
    loc.writeUInt32LE(raw.length, 22);
    loc.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(loc, 30);

    const cen = Buffer.alloc(46 + nameBuf.length);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(8, 10);
    cen.writeUInt32LE(compressed.length, 20);
    cen.writeUInt32LE(raw.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt32LE(offset, 42);
    nameBuf.copy(cen, 46);

    localParts.push(loc, compressed);
    centralParts.push(cen);
    offset += loc.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  const count = Object.keys(entries).length;
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function sampleArabicXlsx(): Buffer {
  return buildZip({
    'xl/workbook.xml':
      '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="مبيعات سوان" sheetId="1" r:id="rId1"/><sheet name="المرتجعات" sheetId="2" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml':
      '<?xml version="1.0" encoding="UTF-8"?><sst><si><t>المنتج</t></si><si><t>الكمية</t></si><si><t>الإجمالي</t></si><si><t>شوز كاجوال &amp; جلد</t></si></sst>',
    'xl/worksheets/sheet1.xml':
      '<?xml version="1.0" encoding="UTF-8"?><worksheet><sheetData>' +
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>' +
      '<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2"><v>12</v></c><c r="C2"><v>6480</v></c></row>' +
      '<row r="3"><c r="A3" t="inlineStr"><is><t>سنيكرز أبيض</t></is></c><c r="B3"><v>5</v></c><c r="C3"><v>2950</v></c></row>' +
      '</sheetData></worksheet>',
    'xl/worksheets/sheet2.xml': '<worksheet><sheetData/></worksheet>',
  });
}

it('extracts Arabic sheet names, sharedStrings, inlineStr, and numbers from .xlsx', () => {
  const result = extractXlsxPreview(sampleArabicXlsx());
  expect(result.sheetNames).toEqual(['مبيعات سوان', 'المرتجعات']);
  expect(result.activeSheet).toBe('مبيعات سوان');
  expect(result.totalRows).toBe(3);
  expect(result.truncated).toBe(false);
  expect(result.csv).toBe('المنتج,الكمية,الإجمالي\nشوز كاجوال & جلد,12,6480\nسنيكرز أبيض,5,2950');
});

it('lists nested subdirectory reports and reads .xlsx through readWorkspaceFileForAgent', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'maxp-xlsx-ws-'));
  try {
    await mkdir(path.join(dir, 'reports'), { recursive: true });
    await writeFile(path.join(dir, 'reports', 'swan-sales.xlsx'), sampleArabicXlsx());
    await writeFile(path.join(dir, 'reports', 'summary.csv'), 'k,v\norders,15', 'utf8');

    const listed = await listWorkspaceFiles(dir);
    expect(listed.map((f) => f.relativePath).sort()).toEqual(['reports/summary.csv', 'reports/swan-sales.xlsx']);

    const read = await readWorkspaceFileForAgent(dir, 'reports/swan-sales.xlsx');
    expect(read.kind).toBe('text');
    expect(read.activeSheet).toBe('مبيعات سوان');
    expect(read.sheetNames).toEqual(['مبيعات سوان', 'المرتجعات']);
    expect(read.content).toContain('شوز كاجوال & جلد,12,6480');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
