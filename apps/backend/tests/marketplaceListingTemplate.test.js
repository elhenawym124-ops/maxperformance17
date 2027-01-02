process.env.JWT_SECRET = process.env.JWT_SECRET || 'marketplace-template-test-secret';

jest.mock('../services/marketplaceListingImages', () => ({
  inspectImages: jest.fn(async () => ({ blockers: [], warnings: [] })),
}));

const fs = require('fs');
const os = require('os');
const path = require('path');
const JSZip = require('jszip');
const ExcelJS = require('exceljs');
const XLSX = require('xlsx');
const templateFile = require('../services/marketplaceListingTemplateFile');
const service = require('../services/marketplaceListingTemplateService');
const storage = require('../services/marketplaceListingStorage');
const listingImages = require('../services/marketplaceListingImages');

const GTIN = '4006381333931';
const UAE_MP = 'amzn1.mp.o.A2V65YY00OI03U';
const EGY_MP = 'amzn1.mp.o.ARBP9OOSHTCHU';
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'maxp-template-test-'));
const createdUploadDirs = [];

function esc(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function cell(ref, value, style) {
  if (value === undefined || value === null || value === '') return '';
  const s = style ? ` s="${style}"` : '';
  return `<c r="${ref}"${s} t="inlineStr"><is><t>${esc(value)}</t></is></c>`;
}

function sheetXml(rows, extra = '') {
  const body = rows.map((r) => (typeof r === 'string' ? r : (r && r.xml ? r.xml : ''))).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + '<dimension ref="A1:U20"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>'
    + `<sheetData>${body}</sheetData>${extra}</worksheet>`;
}

function row(r, cells) {
  const inner = cells.filter(Boolean).join('');
  return `<row r="${r}">${inner}</row>`;
}

function colLetter(n) {
  let x = n;
  let out = '';
  while (x > 0) {
    const rem = (x - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    x = Math.floor((x - 1) / 26);
  }
  return out;
}

const EMPTY_SHEET = sheetXml([row(1, [cell('A1', 'nothing')])]);

function stylesXml() {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>'
    + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
    + '</styleSheet>';
}

async function buildWorkbookZip({ sheets, definedNames = '', vba = true, giantSheet = null }) {
  const zip = new JSZip();
  const overrides = sheets.map((s, i) => (
    `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  )).join('');
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.ms-excel.sheet.macroEnabled.main+xml"/>'
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + `${overrides}</Types>`);
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
    + '</Relationships>');
  const sheetTags = sheets.map((s, i) => (
    `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
  )).join('');
  zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + `<sheets>${sheetTags}</sheets>${definedNames}<calcPr calcId="0"/></workbook>`);
  const rels = sheets.map((s, i) => (
    `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
  )).join('') + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`;
  zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`);
  zip.file('xl/styles.xml', stylesXml());
  sheets.forEach((s, i) => {
    if (giantSheet && i === 0) return;
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, s.xml);
  });
  if (giantSheet) zip.file('xl/worksheets/sheet1.xml', giantSheet);
  if (vba) zip.file('xl/vbaProject.bin', Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe, 0x7f, 0x80, 0x00, 0x41, 0x42]));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

const CURRENT_COLUMNS = [
  { col: 1, key: 'contribution_sku#1.value', label: 'Seller SKU', required: true },
  { col: 2, key: 'product_type#1.value', label: 'Product Type', required: true },
  { col: 3, key: '::record_action', label: 'Record Action', required: false },
  { col: 4, key: `item_name[marketplace_id=${UAE_MP}][language_tag=en_AE]#1.value`, label: 'Title', required: true },
  { col: 5, key: `bullet_point[marketplace_id=${UAE_MP}][language_tag=en_AE]#1.value`, label: 'Bullet 1', required: false },
  { col: 6, key: `bullet_point[marketplace_id=${UAE_MP}][language_tag=en_AE]#2.value`, label: 'Bullet 2', required: false },
  { col: 7, key: `brand[marketplace_id=${UAE_MP}]#1.value`, label: 'Brand', required: true },
  { col: 8, key: `purchasable_offer[marketplace_id=${UAE_MP}][audience=ALL]#1.our_price#1.schedule#1.value_with_tax`, label: 'Price', required: true },
  { col: 9, key: 'fulfillment_availability#1.quantity', label: 'Stock', required: true },
  { col: 10, key: `main_product_image_locator[marketplace_id=${UAE_MP}]#1.media_location`, label: 'Main Image', required: true },
  { col: 11, key: `other_product_image_locator_1[marketplace_id=${UAE_MP}]#1.media_location`, label: 'Other Image 1', required: false },
  { col: 12, key: `externally_assigned_product_identifier[marketplace_id=${UAE_MP}]#1.type`, label: 'Product ID Type', required: false },
  { col: 13, key: `externally_assigned_product_identifier[marketplace_id=${UAE_MP}]#1.value`, label: 'Product ID Value', required: false },
  { col: 14, key: `supplier_declared_has_product_identifier_exemption[marketplace_id=${UAE_MP}]#1.value`, label: 'Exemption', required: false },
  { col: 15, key: `item_weight[marketplace_id=${UAE_MP}]#1.value`, label: 'Item Weight', required: false },
  { col: 16, key: `item_weight[marketplace_id=${UAE_MP}]#1.unit`, label: 'Weight Unit', required: false },
  { col: 17, key: `material[marketplace_id=${UAE_MP}][language_tag=en_AE]#1.value`, label: 'Material', required: false },
  { col: 18, key: `color[marketplace_id=${UAE_MP}][language_tag=en_AE]#1.value`, label: 'Color', required: false },
  { col: 19, key: `size[marketplace_id=${UAE_MP}][language_tag=en_AE]#1.value`, label: 'Size', required: true },
  { col: 20, key: `condition_type[marketplace_id=${UAE_MP}]#1.value`, label: 'Condition', required: false },
  { col: 21, key: `recommended_browse_nodes[marketplace_id=${UAE_MP}]#1.value`, label: 'Browse Node', required: false },
];

async function buildCurrentTemplate(options = {}) {
  const {
    attributeRow = 5,
    labelRow = 4,
    dataRow = 7,
    marketplaceId = UAE_MP,
    languageTag = 'en_AE',
  } = options;
  const col = (n) => colLetter(n);
  const settings = `settings=attributeRow=${attributeRow}&labelRow=${labelRow}&dataRow=${dataRow}&primaryMarketplaceId=${marketplaceId}&contentLanguageTag=${languageTag}&name=Home%20%26%20Kitchen`;
  const labelCells = CURRENT_COLUMNS.map((c) => cell(`${col(c.col)}${labelRow}`, c.label));
  const attrCells = CURRENT_COLUMNS.map((c) => cell(`${col(c.col)}${attributeRow}`, c.key));
  const exampleCells = CURRENT_COLUMNS.map((c) => {
    if (c.col === 1) return cell(`A${dataRow}`, 'EXAMPLE-SKU', 1);
    if (c.col === 2) return cell(`B${dataRow}`, 'OLD-TYPE');
    return cell(`${col(c.col)}${dataRow}`, `OLD-${c.col}`);
  });
  const leftoverCells = [cell(`A${dataRow + 1}`, 'LEFTOVER-SKU'), cell(`D${dataRow + 1}`, 'Old leftover title')];
  const noteRow = row(dataRow + 2, [cell(`D${dataRow + 2}`, 'Keep this instruction row')]);
  const rows = [];
  rows.push(row(1, [cell('A1', settings)]));
  rows.push(row(labelRow, labelCells));
  rows.push(row(attributeRow, attrCells));
  rows.push(row(dataRow, exampleCells));
  rows.push(row(dataRow + 1, leftoverCells));
  rows.push(noteRow);

  const sq = (n) => `${col(n)}${dataRow}:${col(n)}1000`;
  const validations = '<dataValidations count="8">'
    + `<dataValidation type="list" sqref="${sq(2)}"><formula1>'Valid Values'!$A$2:$A$4</formula1></dataValidation>`
    + `<dataValidation type="list" sqref="${sq(3)}"><formula1>"Create,Update,Delete"</formula1></dataValidation>`
    + `<dataValidation type="list" sqref="${sq(12)}"><formula1>"ean,upc,gtin"</formula1></dataValidation>`
    + `<dataValidation type="list" sqref="${sq(14)}"><formula1>"true,false"</formula1></dataValidation>`
    + `<dataValidation type="list" sqref="${sq(16)}"><formula1>"kg,lb"</formula1></dataValidation>`
    + `<dataValidation type="list" sqref="${sq(17)}"><formula1>INDIRECT("MaterialList")</formula1></dataValidation>`
    + `<dataValidation type="list" showErrorMessage="1" sqref="${sq(18)}"><formula1>ColorList</formula1></dataValidation>`
    + '</dataValidations>';
  const extLst = '<extLst><ext uri="{78C0D931-6437-407d-A8EE-F0AAD7539E65}" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main">'
    + '<x14:dataValidations count="1" xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main">'
    + `<x14:dataValidation type="list" sqref="${sq(20)}"><x14:formula1><xm:f>"new,used"</xm:f></x14:formula1></x14:dataValidation>`
    + '</x14:dataValidations></ext></extLst>';
  const mainXml = sheetXml(rows, validations + extLst);

  const validValuesRows = [
    row(1, [cell('A1', 'Product Type'), cell('B1', 'Color'), cell('D1', 'Size')]),
    row(2, [cell('A2', 'HOME'), cell('B2', 'RED'), cell('D2', 'S')]),
    row(3, [cell('A3', 'ELECTRONICS'), cell('B3', 'BLUE'), cell('D3', 'M')]),
    row(4, [cell('A4', 'FURNITURE'), cell('D4', 'L')]),
  ];
  // Same shape as Amazon's sheet: a group row, then one row per field with "Required?" on the right.
  const defRows = [
    row(1, [cell('A1', 'Group Name'), cell('B1', 'Field Name'), cell('C1', 'Local Label Name'), cell('D1', 'Definition and Use'), cell('G1', 'Required?')]),
    row(2, [cell('A2', 'Required')]),
    ...CURRENT_COLUMNS.map((c, i) => row(i + 3, [
      cell(`B${i + 3}`, c.col === 7 ? c.key.toUpperCase() : c.key),
      cell(`C${i + 3}`, c.label),
      cell(`D${i + 3}`, 'Title'),
      cell(`G${i + 3}`, c.required ? 'Required' : (c.col === 5 ? 'required' : 'Optional')),
    ])),
  ];
  const sheets = [
    { name: 'Template', xml: mainXml },
    { name: 'Valid Values', xml: sheetXml(validValuesRows) },
    { name: 'Data Definitions', xml: sheetXml(defRows) },
  ];
  const definedNames = `<definedNames><definedName name="ColorList">'Valid Values'!$B$2:$B$3</definedName></definedNames>`;
  const buffer = await buildWorkbookZip({ sheets, definedNames });
  return {
    buffer,
    columns: CURRENT_COLUMNS,
    dataRow,
    attributeRow,
    labelRow,
  };
}

async function buildLegacyTemplate(options = {}) {
  const keys = [
    ['item_sku', 'Seller SKU'],
    ['item_name', 'Title'],
    ['brand_name', 'Brand'],
    ['external_product_id', 'Product ID'],
    ['external_product_id_type', 'Product ID Type'],
    ['standard_price', 'Price'],
    ['quantity', 'Quantity'],
    ['main_image_url', 'Main Image'],
    ['other_image_url1', 'Other Image 1'],
    ['bullet_point1', 'Bullet 1'],
    ['product_description', 'Description'],
    ['feed_product_type', 'Product Type'],
    ['update_delete', 'Update Delete'],
  ];
  const labelRow = row(2, keys.map(([, label], i) => cell(`${colLetter(i + 1)}2`, label)));
  const attrRow = row(3, keys.map(([key], i) => cell(`${colLetter(i + 1)}3`, key)));
  const exampleRow = row(4, [cell('A4', 'OLD-EXAMPLE'), cell('B4', 'Old example title', 1)]);
  const leftoverRow = row(5, [cell('A5', 'OLD-LEFTOVER'), cell('B5', 'Old leftover')]);
  const validations = '<dataValidations count="3">'
    + '<dataValidation type="list" sqref="L4:L100"><formula1>"home,electronics"</formula1></dataValidation>'
    + '<dataValidation type="list" sqref="M4:M100"><formula1>"Update,PartialUpdate,Delete"</formula1></dataValidation>'
    + '<dataValidation type="list" sqref="E4:E100"><formula1>"EAN,UPC"</formula1></dataValidation>'
    + '</dataValidations>';
  const mainXml = sheetXml([row(1, [cell('A1', 'TemplateType=Products&Version=1')]), labelRow, attrRow, exampleRow, leftoverRow], validations);
  const needed = ['item_sku', 'item_name', 'brand_name', 'standard_price', 'quantity', 'main_image_url', 'feed_product_type', 'update_delete'];
  const defRows = [
    row(1, [cell('B1', 'Field Name'), cell('C1', 'Local Label Name'), cell('G1', 'Required?')]),
    ...keys.map(([key, label], i) => row(i + 2, [
      cell(`B${i + 2}`, key), cell(`C${i + 2}`, label), cell(`G${i + 2}`, needed.includes(key) ? 'Required' : 'Optional'),
    ])),
  ];
  const buffer = await buildWorkbookZip({
    sheets: [
      { name: 'Products', xml: mainXml },
      { name: 'Data Definitions', xml: sheetXml(defRows) },
    ],
    vba: false,
  });
  return { buffer };
}

function makePrisma(seed = {}) {
  const configs = new Map();
  const products = new Map((seed.products || []).map((p) => [p.id, p]));
  const variants = new Map((seed.variants || []).map((v) => [v.id, v]));
  let seq = 0;
  const matchCfg = (row, w = {}) => {
    if (w.id && row.id !== w.id) return false;
    if (w.companyId && row.companyId !== w.companyId) return false;
    if (w.category && row.category !== w.category) return false;
    if (w.payloadJson !== undefined && row.payloadJson !== w.payloadJson) return false;
    if (typeof w.itemKey === 'string' && row.itemKey !== w.itemKey) return false;
    if (w.itemKey && typeof w.itemKey === 'object' && w.itemKey.startsWith && !row.itemKey.startsWith(w.itemKey.startsWith)) return false;
    return true;
  };
  return {
    __configs: configs,
    marketplaceHubConfig: {
      findFirst: async ({ where }) => {
        for (const r of configs.values()) if (matchCfg(r, where)) return { ...r };
        return null;
      },
      findMany: async ({ where }) => [...configs.values()].filter((r) => matchCfg(r, where)).map((r) => ({ ...r })),
      create: async ({ data }) => {
        for (const r of configs.values()) {
          if (r.companyId === data.companyId && r.category === data.category && r.itemKey === data.itemKey) {
            const err = new Error('Unique constraint');
            err.code = 'P2002';
            throw err;
          }
        }
        seq += 1;
        const row = { id: `cfg-${seq}`, ...data, createdAt: new Date(), updatedAt: new Date() };
        configs.set(`cfg-${seq}`, row);
        return { ...row };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const [k, r] of configs) {
          if (matchCfg(r, where)) {
            configs.set(k, { ...r, ...data, updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
    },
    product: {
      findFirst: async ({ where }) => {
        for (const p of products.values()) {
          if (p.id === where.id && p.companyId === where.companyId && !p.deletedAt) return { ...p };
        }
        return null;
      },
    },
    productVariant: {
      count: async ({ where }) => [...variants.values()].filter((v) => v.productId === where.productId && v.isActive !== false).length,
      findFirst: async ({ where }) => {
        const v = variants.get(where.id);
        return v && v.productId === where.productId ? { ...v } : null;
      },
    },
    company: {
      findUnique: async () => ({ currency: 'AED' }),
    },
  };
}

function product(id, sku, over = {}) {
  return {
    id,
    companyId: 'co-a',
    name: 'قهوة',
    nameEn: `Product ${id}`,
    sku,
    barcode: GTIN,
    price: 500,
    cost: null,
    stock: 7,
    weight: 0.5,
    images: JSON.stringify([`https://cdn.example.com/${id}.jpg`]),
    mainImage: null,
    deletedAt: null,
    ...over,
  };
}

async function makeListing(prisma, over = {}) {
  const companyId = over.companyId || 'co-a';
  const productId = over.productId || 'p1';
  const listing = {
    platform: 'amazon',
    country: 'UAE',
    productId,
    variantId: null,
    productName: 'قهوة',
    sku: over.sku || 'SKU-1',
    status: 'READY',
    draft: {
      category: 'HOME',
      brand: 'Acme',
      titleEn: 'Useful English Product Title',
      descriptionEn: 'Useful English description',
      bulletsEn: ['First bullet', 'Second bullet'],
      barcode: GTIN,
      price: 500,
      stock: 7,
      attributes: {
        size: 'm',
        color: 'red',
        material: 'Cotton',
        item_weight: { value: 0.5, unit: 'kg' },
        recommended_browse_nodes: ['123'],
      },
      ...(over.draft || {}),
    },
    images: [`https://cdn.example.com/${productId}.jpg`],
    blockers: [],
    warnings: [],
    pricing: null,
    remote: over.remote !== undefined ? over.remote : null,
    publishedAt: over.publishedAt !== undefined ? over.publishedAt : null,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...(over.listing || {}),
  };
  const itemKey = storage.buildItemKey('amazon', 'UAE', productId, over.variantId || '');
  const row = await storage.createListingRow(companyId, itemKey, listing, prisma);
  return { ...listing, id: row.id };
}

function readConfigRow(prisma, id) {
  for (const row of prisma.__configs.values()) {
    if (row.id === id) return { row, payload: JSON.parse(row.payloadJson) };
  }
  return null;
}

function findConfigById(prisma, id) {
  for (const row of prisma.__configs.values()) if (row.id === id) return row;
  return null;
}

beforeAll(() => {
  process.env.MAXP_CHANNEL_TEMPLATE_DIR = tempRoot;
});

afterAll(() => {
  delete process.env.MAXP_CHANNEL_TEMPLATE_DIR;
  try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch { /* ignore */ }
  for (const dir of createdUploadDirs) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

afterEach(() => {
  listingImages.inspectImages.mockClear();
  listingImages.inspectImages.mockImplementation(async () => ({ blockers: [], warnings: [] }));
});

describe('template file parser', () => {
  test('parses current layout from settings with validations, defined names, x14 and fallback', async () => {
    const { buffer } = await buildCurrentTemplate();
    const parsed = await templateFile.parseTemplate(buffer);
    expect(parsed.layout).toBe('current');
    expect(parsed.attributeRow).toBe(5);
    expect(parsed.labelRow).toBe(4);
    expect(parsed.dataRow).toBe(7);
    expect(parsed.marketplaceId).toBe(UAE_MP);
    expect(parsed.languageTag).toBe('en_AE');
    expect(parsed.productTypes).toEqual(expect.arrayContaining(['HOME', 'ELECTRONICS', 'FURNITURE']));
    expect(parsed.columns).toHaveLength(CURRENT_COLUMNS.length);

    const byCol = new Map(parsed.columns.map((c) => [c.col, c]));
    expect(byCol.get(1)).toMatchObject({ key: 'contribution_sku#1.value', label: 'Seller SKU', required: true, options: [] });
    expect(byCol.get(2).options).toEqual(['HOME', 'ELECTRONICS', 'FURNITURE']);
    expect(byCol.get(3).options).toEqual(['Create', 'Update', 'Delete']);
    expect(byCol.get(5).required).toBe(false);
    expect(byCol.get(7).required).toBe(true);
    expect(byCol.get(12).options).toEqual(['ean', 'upc', 'gtin']);
    expect(byCol.get(14).options).toEqual(['true', 'false']);
    expect(byCol.get(16).options).toEqual(['kg', 'lb']);
    expect(byCol.get(17).options).toEqual([]); // INDIRECT dependent list
    expect(byCol.get(18).options).toEqual(['RED', 'BLUE']); // defined name
    expect(byCol.get(19).options).toEqual(['S', 'M', 'L']); // Valid Values fallback
    expect(byCol.get(19).required).toBe(true);
    expect(byCol.get(20).options).toEqual(['new', 'used']); // x14 extLst
  });

  test('reads attributeRow/labelRow/dataRow from settings instead of hardcoding', async () => {
    const { buffer } = await buildCurrentTemplate({
      attributeRow: 2,
      labelRow: 1 + 1, // labelRow 2 would clash with attributes; use distinct rows below
      dataRow: 6,
    });
    // rebuild with distinct rows: label row 2, attribute row 3, data row 6
    const custom = await buildCurrentTemplate({ attributeRow: 3, labelRow: 2, dataRow: 6, marketplaceId: EGY_MP });
    const parsed = await templateFile.parseTemplate(custom.buffer);
    expect(parsed.attributeRow).toBe(3);
    expect(parsed.labelRow).toBe(2);
    expect(parsed.dataRow).toBe(6);
    expect(parsed.marketplaceId).toBe(EGY_MP);
    expect(parsed.columns.find((c) => c.col === 2).options).toEqual(['HOME', 'ELECTRONICS', 'FURNITURE']);
    expect(buffer).toBeTruthy();
  });

  test('parses legacy TemplateType layout', async () => {
    const { buffer } = await buildLegacyTemplate();
    const parsed = await templateFile.parseTemplate(buffer);
    expect(parsed.layout).toBe('legacy');
    expect(parsed.attributeRow).toBe(3);
    expect(parsed.labelRow).toBe(2);
    expect(parsed.dataRow).toBe(4);
    expect(parsed.marketplaceId).toBeNull();
    expect(parsed.columns.map((c) => c.key)).toEqual(expect.arrayContaining([
      'item_sku', 'item_name', 'brand_name', 'external_product_id', 'external_product_id_type', 'standard_price',
      'quantity', 'main_image_url', 'other_image_url1', 'bullet_point1', 'product_description', 'feed_product_type', 'update_delete',
    ]));
    const byKey = new Map(parsed.columns.map((c) => [c.key, c]));
    expect(byKey.get('feed_product_type').options).toEqual(['home', 'electronics']);
    expect(byKey.get('update_delete').options).toEqual(['Update', 'PartialUpdate', 'Delete']);
    expect(byKey.get('item_sku').required).toBe(true);
    expect(parsed.productTypes).toEqual(expect.arrayContaining(['home', 'electronics']));
  });

  test('rejects unrecognized, legacy xls and encrypted files', async () => {
    await expect(templateFile.parseTemplate(Buffer.from('not a zip at all'))).rejects.toMatchObject({ code: 'TEMPLATE_UNRECOGNIZED', statusCode: 422 });
    const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(64)]);
    await expect(templateFile.parseTemplate(ole)).rejects.toMatchObject({ code: 'TEMPLATE_LEGACY_XLS', statusCode: 422 });
    const encrypted = Buffer.concat([
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
      Buffer.from('EncryptedPackage', 'utf16le'),
    ]);
    await expect(templateFile.parseTemplate(encrypted)).rejects.toMatchObject({ code: 'TEMPLATE_ENCRYPTED', statusCode: 422 });
    const blank = await buildWorkbookZip({ sheets: [{ name: 'Sheet1', xml: sheetXml([row(1, [cell('A1', 'hello')])]) }], vba: false });
    await expect(templateFile.parseTemplate(blank)).rejects.toMatchObject({ code: 'TEMPLATE_UNRECOGNIZED', statusCode: 422 });
  });

  test('rejects files larger than 10 MB and zip bombs over 120 MB inflated', async () => {
    await expect(templateFile.parseTemplate(Buffer.alloc(templateFile.MAX_FILE_BYTES + 1, 0x50)))
      .rejects.toMatchObject({ code: 'TEMPLATE_FILE_TOO_LARGE', statusCode: 413 });
    const giant = Buffer.alloc(templateFile.MAX_UNZIPPED_BYTES + 1024, 0x20);
    const bomb = await buildWorkbookZip({
      sheets: [{ name: 'Template', xml: '' }],
      vba: false,
      giantSheet: giant,
    });
    expect(bomb.length).toBeLessThan(templateFile.MAX_FILE_BYTES);
    await expect(templateFile.parseTemplate(bomb)).rejects.toMatchObject({ code: 'TEMPLATE_TOO_LARGE', statusCode: 422 });
  });
});

describe('template file filler', () => {
  test('fills current template, keeps other parts byte-identical, preserves styles and clears examples', async () => {
    const { buffer, dataRow } = await buildCurrentTemplate();
    const parsed = await templateFile.parseTemplate(buffer);
    const rows = new Map();
    rows.set(1, 'SKU-1');
    rows.set(2, 'HOME');
    rows.set(3, 'Create');
    rows.set(4, 'قهوة & شاي <ساخن> "جديد" =SUM(A1)');
    rows.set(8, 500);
    rows.set(9, 7);
    rows.set(10, 'https://cdn.example.com/a.jpg');
    rows.set(21, '123');

    const out = await templateFile.fillTemplate(buffer, parsed, [rows]);
    const originalZip = await JSZip.loadAsync(buffer);
    const outZip = await JSZip.loadAsync(out);
    const names = Object.keys(originalZip.files).filter((n) => !originalZip.files[n].dir);
    for (const name of names) {
      const a = await originalZip.file(name).async('nodebuffer');
      const b = await outZip.file(name).async('nodebuffer');
      if (name === parsed.sheetPath) expect(b.equals(a)).toBe(false);
      else expect(b.equals(a)).toBe(true);
    }
    expect(outZip.file('xl/vbaProject.bin')).toBeTruthy();

    const sheetOut = (await outZip.file(parsed.sheetPath).async('nodebuffer')).toString('utf8');
    expect(sheetOut).toContain(`<c r="A${dataRow}" s="1"`);
    expect(sheetOut).toContain('t="inlineStr"');
    expect(sheetOut).not.toContain('<f>');
    expect(sheetOut).not.toContain('EXAMPLE-SKU');
    expect(sheetOut).not.toContain('LEFTOVER-SKU');
    expect(sheetOut).toContain('Keep this instruction row');
    expect(sheetOut).toContain('<dataValidations');
    expect(sheetOut).toContain('<x14:dataValidations');
    // leftover row with a SKU is gone, instruction row stays
    expect(sheetOut).not.toMatch(new RegExp(`<row r="${dataRow + 1}"`));
    expect(sheetOut).toMatch(new RegExp(`<row r="${dataRow + 2}"`));

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(out);
    const ws = wb.getWorksheet(parsed.sheetName);
    expect(ws.getCell(`A${dataRow}`).value).toBe('SKU-1');
    expect(ws.getCell(`B${dataRow}`).value).toBe('HOME');
    expect(ws.getCell(`D${dataRow}`).value).toBe('قهوة & شاي <ساخن> "جديد" =SUM(A1)');
    expect(ws.getCell(`H${dataRow}`).value).toBe(500);
    expect(ws.getCell(`I${dataRow}`).value).toBe(7);
    expect(ws.getCell(`U${dataRow}`).value).toBe('123');
  });

  test('fills legacy template and opens with xlsx', async () => {
    const { buffer } = await buildLegacyTemplate();
    const parsed = await templateFile.parseTemplate(buffer);
    const rows = {
      1: 'SKU-1',
      2: 'قهوة & شاي',
      3: 'Acme',
      4: GTIN,
      5: 'EAN',
      6: 500,
      7: 7,
      8: 'https://cdn.example.com/a.jpg',
      9: 'https://cdn.example.com/b.jpg',
      10: 'First bullet',
      11: 'وصف المنتج',
      12: 'home',
      13: 'Update',
    };
    const out = await templateFile.fillTemplate(buffer, parsed, [rows]);
    const wb = XLSX.read(out, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const at = (addr) => ws[addr]?.v;
    expect(at('A4')).toBe('SKU-1');
    expect(at('B4')).toBe('قهوة & شاي');
    expect(at('F4')).toBe(500);
    expect(at('L4')).toBe('home');
    expect(at('M4')).toBe('Update');
    const cellText = await (async () => {
      const zip = await JSZip.loadAsync(out);
      return (await zip.file('xl/worksheets/sheet1.xml').async('nodebuffer')).toString('utf8');
    })();
    expect(cellText).not.toContain('OLD-EXAMPLE');
    expect(cellText).not.toContain('OLD-LEFTOVER');
    expect(cellText).toContain('t="inlineStr"');
  });

  test('drops illegal control chars and keeps leading equals as text', async () => {
    const { buffer, dataRow } = await buildCurrentTemplate();
    const parsed = await templateFile.parseTemplate(buffer);
    const value = '=1+1\u0007 & "ok"';
    const out = await templateFile.fillTemplate(buffer, parsed, [{ 4: value }]);
    const zip = await JSZip.loadAsync(out);
    const sheetOut = (await zip.file(parsed.sheetPath).async('nodebuffer')).toString('utf8');
    expect(sheetOut).not.toContain('\u0007');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(out);
    const ws = wb.getWorksheet(parsed.sheetName);
    expect(ws.getCell(`D${dataRow}`).value).toBe('=1+1 & "ok"');
  });
});

describe('template service', () => {
  test('imports template, dedupes same file, lists and returns fields', async () => {
    const prisma = makePrisma();
    const { buffer } = await buildCurrentTemplate();
    const contentBase64 = buffer.toString('base64');
    const meta = await service.importTemplate('co-a', { fileName: 'home.xlsm', contentBase64, country: 'UAE' }, prisma);
    expect(meta).toMatchObject({ fileName: 'home.xlsm', country: 'UAE', columnCount: CURRENT_COLUMNS.length, requiredCount: 8 });
    expect(meta.productTypes).toEqual(expect.arrayContaining(['HOME', 'ELECTRONICS']));
    expect(typeof meta.id).toBe('string');
    const again = await service.importTemplate('co-a', { fileName: 'home-again.xlsm', contentBase64 }, prisma);
    expect(again.id).toBe(meta.id);
    const templateRows = [...prisma.__configs.values()].filter((r) => r.category === 'channel_template');
    expect(templateRows).toHaveLength(1);
    const stored = JSON.parse(templateRows[0].payloadJson);
    expect(stored.columns).toBeUndefined();
    expect(fs.existsSync(path.join(tempRoot, stored.storedPath))).toBe(true);

    const listed = await service.listTemplates('co-a', { country: 'UAE' }, prisma);
    expect(listed.templates).toHaveLength(1);
    expect(listed.templates[0].id).toBe(meta.id);
    expect(listed.templates[0].fileName).toBe('home.xlsm');
    expect((await service.listTemplates('co-a', { country: 'EGY' }, prisma)).templates).toHaveLength(0);

    const fields = await service.getTemplateFields('co-a', meta.id, prisma);
    expect(fields.productTypes).toEqual(expect.arrayContaining(['HOME', 'ELECTRONICS']));
    expect(fields.category).toBe(fields.productTypes[0]);
    const keys = fields.fields.map((f) => f.key);
    expect(keys).toEqual(expect.arrayContaining(['size', 'color', 'material', 'item_weight', 'recommended_browse_nodes']));
    expect(keys).not.toContain('sku');
    expect(keys).not.toContain('item_name');
    expect(keys).not.toContain('product_type');
    expect(keys).not.toContain('record_action');
    expect(keys).not.toContain('purchasable_offer');
    expect(keys).not.toContain('main_product_image_locator');
    const sizeField = fields.fields.find((f) => f.key === 'size');
    expect(sizeField).toMatchObject({ required: true, type: 'select', options: ['S', 'M', 'L'] });
    const weight = fields.fields.find((f) => f.key === 'item_weight');
    expect(weight.multiple).toBe(false);
    expect(weight.unitOptions).toEqual(['kg', 'lb']);
    const color = fields.fields.find((f) => f.key === 'color');
    expect(color.options).toEqual(['RED', 'BLUE']);

    const autoKeys = fields.autoFilled.map((f) => f.key);
    expect(autoKeys).toEqual(expect.arrayContaining([
      'sku', 'item_name', 'brand', 'purchasable_offer', 'fulfillment_availability', 'main_product_image_locator',
    ]));
    expect(autoKeys).not.toContain('size');
    ['bullet_point', 'other_product_image_locator', 'externally_assigned_product_identifier',
      'supplier_declared_has_product_identifier_exemption', 'item_weight', 'material', 'color', 'condition_type',
      'recommended_browse_nodes', 'record_action'].forEach((optionalKey) => expect(autoKeys).not.toContain(optionalKey));
    expect(autoKeys.some((key) => key.endsWith('_unit'))).toBe(false);
    expect(fields.autoFilled.find((f) => f.key === 'sku')).toEqual({ key: 'sku', label: 'Seller SKU' });
    fields.autoFilled.forEach((f) => {
      expect(typeof f.label).toBe('string');
      expect(f.label.length).toBeGreaterThan(0);
      expect(keys).not.toContain(f.key);
    });
    expect(keys.some((key) => autoKeys.includes(key))).toBe(false);
  });

  test('rejects country mismatch and missing country when template has no marketplace', async () => {
    const prisma = makePrisma();
    const { buffer } = await buildCurrentTemplate();
    await expect(service.importTemplate('co-a', {
      fileName: 'home.xlsx', contentBase64: buffer.toString('base64'), country: 'EGY',
    }, prisma)).rejects.toMatchObject({ code: 'TEMPLATE_COUNTRY_MISMATCH', statusCode: 422 });

    const legacy = await buildLegacyTemplate();
    await expect(service.importTemplate('co-a', {
      fileName: 'old.xlsx', contentBase64: legacy.buffer.toString('base64'),
    }, prisma)).rejects.toMatchObject({ code: 'INVALID_INPUT', statusCode: 400 });
    const meta = await service.importTemplate('co-a', {
      fileName: 'old.xlsx', contentBase64: legacy.buffer.toString('base64'), country: 'UAE',
    }, prisma);
    expect(meta.country).toBe('UAE');
    expect(meta.productTypes).toEqual(expect.arrayContaining(['home', 'electronics']));
  });

  test('tenant isolation on templates and listings', async () => {
    const prisma = makePrisma({ products: [product('p1', 'SKU-1')] });
    const { buffer } = await buildCurrentTemplate();
    const meta = await service.importTemplate('co-a', {
      fileName: 'home.xlsm', contentBase64: buffer.toString('base64'), country: 'UAE',
    }, prisma);
    expect((await service.listTemplates('co-b', {}, prisma)).templates).toHaveLength(0);
    await expect(service.getTemplateFields('co-b', meta.id, prisma)).rejects.toMatchObject({ code: 'TEMPLATE_NOT_FOUND', statusCode: 404 });
    const listing = await makeListing(prisma);
    await expect(service.exportListings('co-b', meta.id, { listingIds: [listing.id] }, prisma))
      .rejects.toMatchObject({ code: 'TEMPLATE_NOT_FOUND', statusCode: 404 });
    // co-b cannot export co-a's listing through its own template either
    const metaB = await service.importTemplate('co-b', {
      fileName: 'home.xlsm', contentBase64: buffer.toString('base64'), country: 'UAE',
    }, prisma);
    await expect(service.exportListings('co-b', metaB.id, { listingIds: [listing.id] }, prisma))
      .rejects.toMatchObject({ code: 'LISTING_NOT_FOUND', statusCode: 404 });
  });

  test('exports valid listings, skips blocked ones, writes file and keeps status/remote/publishedAt', async () => {
    const prisma = makePrisma({
      products: [
        product('p1', 'SKU-1'),
        product('p2', 'SKU-2', { nameEn: 'Second' }),
      ],
    });
    const { buffer } = await buildCurrentTemplate();
    const meta = await service.importTemplate('co-a', {
      fileName: 'home.xlsm', contentBase64: buffer.toString('base64'), country: 'UAE',
    }, prisma);
    createdUploadDirs.push(path.resolve(__dirname, '..', 'uploads', 'channel-files', 'co-a'));
    const good = await makeListing(prisma, {
      productId: 'p1',
      sku: 'SKU-1',
      remote: { id: 'remote-1', status: 'LIVE', messages: [] },
      publishedAt: '2026-01-01T00:00:00.000Z',
      draft: { titleEn: 'Useful English Product Title' },
    });
    const blocked = await makeListing(prisma, {
      productId: 'p2',
      sku: 'SKU-2',
      draft: { titleEn: 'Second Useful Product Title', brand: '', descriptionEn: 'Second description' },
    });

    const result = await service.exportListings('co-a', meta.id, { listingIds: [good.id, blocked.id] }, prisma);
    expect(result.url).toMatch(/\/uploads\/channel-files\/co-a\/[0-9a-f-]+\.xlsm$/);
    expect(result.fileName).toBe('home.xlsm');
    expect(result.exported).toHaveLength(1);
    expect(result.exported[0]).toMatchObject({
      listingId: good.id, sku: 'SKU-1', price: 500, currency: 'AED', stock: 7,
    });
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0].listingId).toBe(blocked.id);
    expect(result.skipped[0].blockers.some((b) => b.field === 'brand')).toBe(true);
    expect(Array.isArray(result.warnings)).toBe(true);

    // exported row is present in the produced file at the right columns
    const filePath = path.resolve(__dirname, '..', 'uploads', 'channel-files', 'co-a', path.basename(new URL(result.url).pathname));
    expect(fs.existsSync(filePath)).toBe(true);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(fs.readFileSync(filePath));
    const ws = wb.getWorksheet('Template');
    expect(ws.getCell('A7').value).toBe('SKU-1');
    expect(ws.getCell('B7').value).toBe('HOME');
    expect(ws.getCell('C7').value).toBe('Create');
    expect(ws.getCell('D7').value).toBe('Useful English Product Title');
    expect(ws.getCell('E7').value).toBe('First bullet');
    expect(ws.getCell('F7').value).toBe('Second bullet');
    expect(ws.getCell('G7').value).toBe('Acme');
    expect(ws.getCell('H7').value).toBe(500);
    expect(ws.getCell('I7').value).toBe(7);
    expect(ws.getCell('J7').value).toBe('https://cdn.example.com/p1.jpg');
    expect(ws.getCell('L7').value).toBe('ean');
    expect(ws.getCell('M7').value).toBe(GTIN);
    expect(ws.getCell('O7').value).toBe(0.5);
    expect(ws.getCell('P7').value).toBe('kg');
    expect(ws.getCell('Q7').value).toBe('Cotton');
    expect(ws.getCell('R7').value).toBe('RED');
    expect(ws.getCell('S7').value).toBe('M');
    expect(ws.getCell('T7').value).toBeNull();
    expect(ws.getCell('U7').value).toBe('123');
    expect(ws.getCell('A8').value).toBeNull();

    const savedGood = readConfigRow(prisma, good.id).payload;
    expect(savedGood.status).toBe('READY');
    expect(savedGood.remote).toEqual({ id: 'remote-1', status: 'LIVE', messages: [] });
    expect(savedGood.publishedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(savedGood.fileExport).toMatchObject({ templateId: meta.id, sku: 'SKU-1', price: 500 });
    expect(typeof savedGood.fileExport.at).toBe('string');
    const savedBlocked = readConfigRow(prisma, blocked.id).payload;
    expect(savedBlocked.fileExport).toBeUndefined();
  });

  test('blockers: closed list value, missing required label, duplicate SKU, all skipped -> HAS_BLOCKERS', async () => {
    const prisma = makePrisma({
      products: [
        product('p1', 'SKU-DUP'),
        product('p2', 'SKU-DUP', { nameEn: 'Second' }),
        product('p3', 'SKU-3', { nameEn: 'Third' }),
      ],
    });
    const { buffer } = await buildCurrentTemplate();
    const meta = await service.importTemplate('co-a', {
      fileName: 'home.xlsm', contentBase64: buffer.toString('base64'), country: 'UAE',
    }, prisma);
    createdUploadDirs.push(path.resolve(__dirname, '..', 'uploads', 'channel-files', 'co-a'));
    const l1 = await makeListing(prisma, {
      productId: 'p1', sku: 'SKU-DUP', draft: { titleEn: 'First Distinct Title' },
    });
    const l2 = await makeListing(prisma, {
      productId: 'p2', sku: 'SKU-DUP', draft: { titleEn: 'Second Distinct Title' },
    });
    const l3 = await makeListing(prisma, {
      productId: 'p3', sku: 'SKU-3',
      draft: {
        titleEn: 'Third Distinct Title',
        attributes: { color: 'XL', material: 'Cotton', item_weight: { value: 0.5, unit: 'kg' } },
      },
    });
    let failure;
    try {
      await service.exportListings('co-a', meta.id, { listingIds: [l1.id, l2.id, l3.id] }, prisma);
    } catch (err) {
      failure = err;
    }
    expect(failure).toMatchObject({ code: 'HAS_BLOCKERS', statusCode: 422 });
    expect(Array.isArray(failure.errors)).toBe(true);
    const byListing = (id) => failure.errors.filter((e) => e.listingId === id);
    expect(byListing(l1.id).some((e) => /SKU/.test(e.message))).toBe(true);
    expect(byListing(l2.id).some((e) => /SKU/.test(e.message))).toBe(true);
    expect(byListing(l3.id).some((e) => e.field.includes('color'))).toBe(true);
    expect(byListing(l3.id).some((e) => /XL/.test(e.message))).toBe(true);

    // missing required template column names its label; all skipped throws
    const prisma2 = makePrisma({ products: [product('p1', 'SKU-1')] });
    const meta2 = await service.importTemplate('co-a', {
      fileName: 'home.xlsm', contentBase64: buffer.toString('base64'), country: 'UAE',
    }, prisma2);
    const missingSize = await makeListing(prisma2, {
      productId: 'p1', sku: 'SKU-1',
      draft: { attributes: { color: 'red', material: 'Cotton', item_weight: { value: 0.5, unit: 'kg' } } },
    });
    let missingFailure;
    try {
      await service.exportListings('co-a', meta2.id, { listingIds: [missingSize.id] }, prisma2);
    } catch (err) {
      missingFailure = err;
    }
    expect(missingFailure.code).toBe('HAS_BLOCKERS');
    expect(missingFailure.errors.some((e) => e.message.includes('Size') && e.field.includes('size'))).toBe(true);
  });

  test('selling price never lands in sale, minimum or business price columns', async () => {
    const offer = (audience, part) => `purchasable_offer[marketplace_id=${UAE_MP}][audience=${audience}]#1.${part}#1.schedule#1.value_with_tax`;
    const extra = [
      { col: 22, key: offer('ALL', 'discounted_price'), label: 'Sale Price' },
      { col: 23, key: offer('ALL', 'minimum_seller_allowed_price'), label: 'Minimum Price' },
      { col: 24, key: offer('B2B', 'our_price'), label: 'Business Price' },
      { col: 25, key: 'fulfillment_availability#1.fulfillment_channel_code', label: 'Channel' },
    ];
    CURRENT_COLUMNS.push(...extra);
    try {
      const prisma = makePrisma({ products: [product('p1', 'SKU-1')] });
      const { buffer } = await buildCurrentTemplate();
      const meta = await service.importTemplate('co-a', {
        fileName: 'home.xlsm', contentBase64: buffer.toString('base64'), country: 'UAE',
      }, prisma);
      createdUploadDirs.push(path.resolve(__dirname, '..', 'uploads', 'channel-files', 'co-a'));
      // A value outside a list that Excel does not enforce is a warning, not a refusal.
      const listing = await makeListing(prisma, {
        draft: { attributes: { size: 'XL', color: 'red' } },
        listing: { isolatedImage: { url: 'https://cdn.example.com/white.jpg', sourceUrl: 'https://cdn.example.com/p1.jpg', status: 'APPROVED' } },
      });
      const result = await service.exportListings('co-a', meta.id, { listingIds: [listing.id] }, prisma);
      expect(result.warnings.some((w) => /XL/.test(w.message))).toBe(true);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(fs.readFileSync(path.resolve(__dirname, '..', 'uploads', 'channel-files', 'co-a', path.basename(result.url))));
      const ws = wb.getWorksheet('Template');
      expect(ws.getCell('J7').value).toBe('https://cdn.example.com/white.jpg'); // the white-background photo the merchant approved
      expect(ws.getCell('H7').value).toBe(500);
      ['V7', 'W7', 'X7'].forEach((ref) => expect(ws.getCell(ref).value).toBeNull());
      expect(ws.getCell('Y7').value).toBe('DEFAULT');
    } finally {
      CURRENT_COLUMNS.splice(-extra.length);
    }
  });

  test('inspectImages runs at most 3 listings at a time', async () => {
    const prisma = makePrisma({
      products: ['p1', 'p2', 'p3', 'p4'].map((id, i) => product(id, `SKU-${i + 1}`, { nameEn: `Prod ${i + 1}` })),
    });
    const { buffer } = await buildCurrentTemplate();
    const meta = await service.importTemplate('co-a', {
      fileName: 'home.xlsm', contentBase64: buffer.toString('base64'), country: 'UAE',
    }, prisma);
    createdUploadDirs.push(path.resolve(__dirname, '..', 'uploads', 'channel-files', 'co-a'));
    let active = 0;
    let maxActive = 0;
    listingImages.inspectImages.mockImplementation(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 10));
      active -= 1;
      return { blockers: [], warnings: [] };
    });
    const listings = [];
    for (let i = 1; i <= 4; i += 1) {
      listings.push(await makeListing(prisma, {
        productId: `p${i}`,
        sku: `SKU-${i}`,
        draft: { titleEn: `Distinct Product Title ${i}`, descriptionEn: `Description ${i}` },
      }));
    }
    const result = await service.exportListings('co-a', meta.id, { listingIds: listings.map((l) => l.id) }, prisma);
    expect(result.exported).toHaveLength(4);
    expect(maxActive).toBeLessThanOrEqual(3);
  });
});

// Field keys, sheet names and wording of Amazon Egypt's Arabic template.
const AR = '[marketplace_id=ARBP9OOSHTCHU]';
const AR_TEXT = `${AR}[language_tag=ar_AE]`;
const ARABIC_COLUMNS = [
  ['contribution_sku#1.value', 'SKU', '', true],
  ['product_type#1.value', 'نوع المنتج', 'DRINKING_CUP', true],
  ['::record_action', 'إجراء تفاصيل المنتج', 'إنشاء أو استبدال (تحديث كامل),تحرير (تحديث جزئي),حذف'],
  [`item_name${AR_TEXT}#1.value`, 'اسم السلعة', '', true],
  [`brand${AR_TEXT}#1.value`, 'اسم العلامة التجارية', '', true],
  ['amzn1.volt.ca.product_id_type', 'نوع معرِّف المنتج', 'EAN,معفٍ من رقم GTIN'],
  ['amzn1.volt.ca.product_id_value', 'معرِّف المنتج', ''],
  [`main_product_image_locator${AR}#1.media_location`, 'عنوان URL الرئيسي للصورة', ''],
  [`product_description${AR_TEXT}#1.value`, 'وصف المنتج', ''],
  [`bullet_point${AR_TEXT}#2.value`, 'نقطة تعداد', ''],
  [`material${AR_TEXT}#1.value`, 'مواد', null],
  [`material${AR_TEXT}#2.value`, 'مواد', null],
  [`is_microwaveable${AR}#1.value`, 'هل يمكن استخدام العنصر في الميكروويف؟', 'نعم,لا'],
  [`unit_count${AR}#1.type[language_tag=ar_AE].value`, 'نوع عدد الوحدات', 'العد,غرام'],
  [`unit_count${AR}#1.value`, 'إحصاء الوحدات', ''],
  [`item_weight${AR}#1.unit`, 'وحدة وزن السلعة', 'غرام,كيلوغرام'],
  [`item_weight${AR}#1.value`, 'وزن السلعة', '', true],
  ['fulfillment_availability#1.fulfillment_channel_code', 'رمز قناة تنفيذ الطلبات (EG)', 'أمازون,التاجر'],
  ['fulfillment_availability#1.quantity', 'الكمية (EG)', ''],
  [`purchasable_offer${AR}[audience=ALL]#1.our_price#1.schedule#1.value_with_tax`, 'سعر البيع EGP', ''],
  [`purchasable_offer${AR}[audience=ALL]#1.discounted_price#1.schedule#1.value_with_tax`, 'السعر بعد الخصم EGP', ''],
];

async function buildArabicTemplate(settingsCell) {
  const at = (r, i) => `${colLetter(i + 1)}${r}`;
  const rows = [
    row(1, [cell('A1', 'تعليمات')]),
    row(2, settingsCell ? [cell('A2', settingsCell)] : [cell('A2', 'هوية المنتج')]),
    row(4, ARABIC_COLUMNS.map(([, label], i) => cell(at(4, i), label))),
    row(5, ARABIC_COLUMNS.map(([key], i) => cell(at(5, i), key))),
    row(6, [cell('A6', 'ABC123'), cell('D6', 'مثال أمازون')]),
    row(7, [cell('A7', 'OLD-SKU')]),
  ];
  const lists = ARABIC_COLUMNS.map(([, , options], i) => (options
    ? `<dataValidation type="list" showErrorMessage="1" sqref="${at(7, i)}:${at(1000, i)}"><formula1>"${options}"</formula1></dataValidation>` : '')).join('');
  return buildWorkbookZip({
    sheets: [
      { name: 'النموذج', xml: sheetXml(rows, `<dataValidations>${lists}</dataValidations>`) },
      { name: 'القيم الصحيحة', xml: sheetXml([row(3, [cell('B3', 'مواد - [ DRINKING_CUP ]'), cell('C3', 'زجاج'), cell('D3', 'سيراميك')])]) },
      { name: 'تعريفات البيانات', xml: sheetXml([
        row(1, [cell('B1', 'اسم الحقل'), cell('C1', 'التسمية'), cell('G1', 'مطلوب؟')]),
        ...ARABIC_COLUMNS.map(([key, label, , required], i) => row(i + 2, [
          cell(`B${i + 2}`, key), cell(`C${i + 2}`, label), cell(`G${i + 2}`, required ? 'مطلوب' : 'اختياري'),
        ])),
      ]) },
    ],
  });
}

describe('Arabic Amazon Egypt template', () => {
  test.each([
    ['settings in row 2', 'settings=attributeRow=5&labelRow=4&dataRow=7&primaryMarketplaceId=amzn1.mp.o.ARBP9OOSHTCHU&contentLanguageTag=ar_AE'],
    ['no readable settings', null],
  ])('exports an Arabic row with %s', async (_, settings) => {
    const prisma = makePrisma({ products: [product('p1', 'CUP-1', { companyId: 'co-eg', barcode: null })] });
    const buffer = await buildArabicTemplate(settings);
    const parsed = await templateFile.parseTemplate(buffer);
    expect(parsed).toMatchObject({ sheetName: 'النموذج', attributeRow: 5, labelRow: 4, dataRow: 7, languageTag: 'ar_AE' });
    expect(parsed.columns.filter((c) => c.required)).toHaveLength(5);

    const meta = await service.importTemplate('co-eg', { fileName: 'cups.xlsm', contentBase64: buffer.toString('base64') }, prisma);
    expect(meta).toMatchObject({ country: 'EGY', productTypes: ['DRINKING_CUP'] });
    const { fields } = await service.getTemplateFields('co-eg', meta.id, prisma);
    expect(fields.find((f) => f.key === 'material').options).toEqual(['زجاج', 'سيراميك']);

    createdUploadDirs.push(path.resolve(__dirname, '..', 'uploads', 'channel-files', 'co-eg'));
    const row1 = await storage.createListingRow('co-eg', storage.buildItemKey('amazon', 'EGY', 'p1', ''), {
      platform: 'amazon',
      country: 'EGY',
      productId: 'p1',
      variantId: null,
      sku: 'CUP-1',
      status: 'READY',
      draft: {
        category: 'DRINKING_CUP',
        brand: 'Generic',
        titleAr: 'كوب زجاج حراري شفاف',
        descriptionAr: 'كوب زجاج للمشروبات الساخنة',
        bulletsAr: ['زجاج حراري', 'سهل التنظيف'],
        barcodeExempt: true,
        price: 250,
        stock: 0,
        attributes: {
          material: 'زجاج',
          is_microwaveable: true,
          unit_count: { value: 1, type: 'العد' },
          item_weight: { value: 400, unit: 'غرام' },
        },
      },
    }, prisma);
    const result = await service.exportListings('co-eg', meta.id, { listingIds: [row1.id] }, prisma);
    expect(result.skipped).toEqual([]);

    const file = path.resolve(__dirname, '..', 'uploads', 'channel-files', 'co-eg', path.basename(new URL(result.url).pathname));
    const sheet = XLSX.read(fs.readFileSync(file)).Sheets['النموذج'];
    const values = ARABIC_COLUMNS.map((_c, i) => sheet[`${colLetter(i + 1)}7`]?.v ?? '');
    expect(values).toEqual([
      'CUP-1', 'DRINKING_CUP', 'إنشاء أو استبدال (تحديث كامل)', 'كوب زجاج حراري شفاف', 'Generic', 'معفٍ من رقم GTIN', '',
      'https://cdn.example.com/p1.jpg', 'كوب زجاج للمشروبات الساخنة', 'سهل التنظيف', 'زجاج', '', 'نعم', 'العد', 1, 'غرام', 400,
      'التاجر', 0, 250, '',
    ]);
    expect(sheet.A6.v).toBe('ABC123');
  });
});
