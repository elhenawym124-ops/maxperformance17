import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  AUTOMOTIVE_CATALOG,
  CAFE_CATALOG,
  FASHION_CATALOG,
  GIFTS_CATALOG,
  PETS_CATALOG,
  SPORTS_CATALOG,
  STATIONERY_CATALOG,
  resolveArchetypeCatalog,
} from '../archetypeDatasets';

// 2026-12-22: القوالب 085–088 (قطع غيار سيارات) كانت بترجع FASHION_CATALOG في
// المعاينة لأن DELIVERED_CATALOG مفيهاش مفاتيحهم. التست ده بيقفل الباب على أي
// رجوع: كل معرّف في نطاق 080–099 (الاسم + الـalias) لازم يرجع الكتالوج الصح.
const EXPECTED_BY_NUMBER: Record<string, typeof FASHION_CATALOG> = {
  '080': CAFE_CATALOG,
  '081': PETS_CATALOG,
  '082': PETS_CATALOG,
  '083': PETS_CATALOG,
  '084': PETS_CATALOG,
  '085': AUTOMOTIVE_CATALOG,
  '086': AUTOMOTIVE_CATALOG,
  '087': AUTOMOTIVE_CATALOG,
  '088': AUTOMOTIVE_CATALOG,
  '089': SPORTS_CATALOG,
  '090': SPORTS_CATALOG,
  '091': SPORTS_CATALOG,
  '092': SPORTS_CATALOG,
  '093': STATIONERY_CATALOG,
  '094': STATIONERY_CATALOG,
  '095': STATIONERY_CATALOG,
  '096': STATIONERY_CATALOG,
  '097': GIFTS_CATALOG,
  '098': GIFTS_CATALOG,
  '099': GIFTS_CATALOG,
};

// كل المعرّفات المسجلة في themeLoaders.ts للنطاق 080–099 (الاسم + الـalias).
const DELIVERED_THEME_IDS = [
  'tpl-080-furn-al-hara',
  'tpl-080-original-bakery',
  'tpl-081-motion-story-pets',
  'tpl-081-rafiq-sunroom',
  'tpl-082-marketplace-multi-pets',
  'tpl-082-miao-playhouse',
  'tpl-083-anees-supply',
  'tpl-083-gulf-market-pets',
  'tpl-084-kufuf-care',
  'tpl-084-original-pets',
  'tpl-085-dense-catalog-automotive',
  'tpl-085-nileline-parts',
  'tpl-086-fast-versatile-automotive',
  'tpl-086-flexbay-parts',
  'tpl-087-gulf-market-automotive',
  'tpl-087-souq-auto-market',
  'tpl-088-original-automotive',
  'tpl-088-warsha-auto',
  'tpl-089-image-led-sports',
  'tpl-089-nafas-athletic',
  'tpl-090-hadid-gym',
  'tpl-090-multi-department-sports',
  'tpl-091-gulf-market-sports',
  'tpl-091-midan-sports',
  'tpl-092-khatwa-daily',
  'tpl-092-original-sports',
  'tpl-093-friendly-craft-stationery',
  'tpl-093-waraq-books',
  'tpl-094-commercial-grid-stationery',
  'tpl-094-nile-library',
  'tpl-095-gulf-market-stationery',
  'tpl-095-qalam-stationery',
  'tpl-096-original-stationery',
  'tpl-096-raff-home-library',
  'tpl-097-hadiya-boxes',
  'tpl-097-symmetric-clean-gifts',
  'tpl-098-fast-blocks-gifts',
  'tpl-098-sanaa-crafts',
  'tpl-099-gulf-market-gifts',
  'tpl-099-zeina-gifts',
];

const automotiveCategoryIds = AUTOMOTIVE_CATALOG.categories.map((c) => c.id).sort();

describe('resolveArchetypeCatalog — mapping القوالب المسلّمة 080–099', () => {
  it.each(DELIVERED_THEME_IDS)('%s → الكتالوج المتوقّع بالرقم', (themeId) => {
    const number = themeId.slice(4, 7);
    expect(resolveArchetypeCatalog(themeId)).toBe(EXPECTED_BY_NUMBER[number]);
  });

  it('مفيش أي معرّف في النطاق بيرجع FASHION_CATALOG', () => {
    const fallenBack = DELIVERED_THEME_IDS.filter(
      (id) => resolveArchetypeCatalog(id) === FASHION_CATALOG,
    );
    expect(fallenBack).toEqual([]);
  });

  it('الأسماء والـalias لنفس القالب بيرجعوا نفس الكتالوج (085–088)', () => {
    expect(resolveArchetypeCatalog('tpl-085-nileline-parts')).toBe(
      resolveArchetypeCatalog('tpl-085-dense-catalog-automotive'),
    );
    expect(resolveArchetypeCatalog('tpl-087-souq-auto-market')).toBe(
      resolveArchetypeCatalog('tpl-087-gulf-market-automotive'),
    );
    expect(resolveArchetypeCatalog('tpl-088-warsha-auto')).toBe(
      resolveArchetypeCatalog('tpl-088-original-automotive'),
    );
  });
});

describe('AUTOMOTIVE_CATALOG — تكامل البيانات', () => {
  it('٦ أقسام بنفس slugs اللي قوالب 085–088 بتشاور عليها', () => {
    expect(automotiveCategoryIds).toEqual([
      'brakes',
      'filters',
      'ignition',
      'oils',
      'suspension',
      'tires',
    ]);
  });

  it('كل منتج له categoryId موجود + السعر أكبر من الصفر + اسم/وصف عربي', () => {
    expect(AUTOMOTIVE_CATALOG.products.length).toBeGreaterThanOrEqual(8);
    for (const product of AUTOMOTIVE_CATALOG.products) {
      expect(automotiveCategoryIds).toContain(product.categoryId);
      expect(product.price).toBeGreaterThan(0);
      expect(product.name.trim().length).toBeGreaterThan(3);
      expect(product.description.trim().length).toBeGreaterThan(10);
    }
  });

  it('فيه منتج brake-pads-ceramic (اللي tpl-087-souq-auto-market بيشاور عليه في collageProductSlug)', () => {
    const product = AUTOMOTIVE_CATALOG.products.find(
      (p) => p.slug === 'brake-pads-ceramic',
    );
    expect(product).toBeDefined();
    expect(product?.categoryId).toBe('brakes');
  });

  it('كل صور الكتالوج (أقسام + منتجات) موجودة فعلًا تحت public/assets', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const urls = [
      ...AUTOMOTIVE_CATALOG.categories.map((c) => c.image),
      ...AUTOMOTIVE_CATALOG.products.flatMap((p) => p.images),
    ].filter((u): u is string => Boolean(u));

    expect(urls.length).toBeGreaterThanOrEqual(22);
    for (const url of urls) {
      expect(url.startsWith('/assets/themes/')).toBe(true);
      expect(fs.existsSync(path.join(publicDir, url))).toBe(true);
    }
  });
});
