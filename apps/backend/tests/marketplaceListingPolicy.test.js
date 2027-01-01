const { policyIssues } = require('../services/marketplaceListingPolicy');
const rules = require('../services/marketplaceListingRules');

function has(list, field, text) {
  return list.some((item) => item.field === field && item.message.includes(text));
}

function count(list, field, text) {
  return list.filter((item) => item.field === field && item.message.includes(text)).length;
}

const repeatText = (ch, n) => ch.repeat(n);

describe('policyIssues amazon', () => {
  test('title length: <=75 clean, 76-200 warning, >200 blocker for En and Ar', () => {
    const at75 = policyIssues({ platform: 'amazon', draft: { titleEn: repeatText('a', 75) } });
    expect(at75.blockers).toHaveLength(0);
    expect(at75.warnings).toHaveLength(0);

    const at76 = policyIssues({ platform: 'amazon', draft: { titleEn: repeatText('a', 76) } });
    expect(has(at76.warnings, 'titleEn', '75')).toBe(true);
    expect(at76.blockers).toHaveLength(0);

    const at200 = policyIssues({ platform: 'amazon', draft: { titleEn: repeatText('a', 200) } });
    expect(has(at200.warnings, 'titleEn', '75')).toBe(true);
    expect(at200.blockers).toHaveLength(0);

    const at201 = policyIssues({ platform: 'amazon', draft: { titleEn: repeatText('a', 201) } });
    expect(has(at201.blockers, 'titleEn', '200')).toBe(true);
    expect(has(at201.warnings, 'titleEn', '75')).toBe(false);

    const ar = policyIssues({ platform: 'amazon', draft: { titleAr: repeatText('ح', 201) } });
    expect(has(ar.blockers, 'titleAr', '200')).toBe(true);

    const arShort = policyIssues({ platform: 'amazon', draft: { titleAr: repeatText('ح', 76) } });
    expect(has(arShort.warnings, 'titleAr', '75')).toBe(true);
  });

  test('banned characters block unless they are inside the brand', () => {
    const banned = ['!', '$', '?', '_', '{', '}', '^', '¬', '¦'];
    banned.forEach((ch) => {
      const res = policyIssues({ platform: 'amazon', draft: { titleEn: `Great ${ch} Product`, brand: 'Acme' } });
      expect(has(res.blockers, 'titleEn', 'رموز')).toBe(true);
    });

    const brand = policyIssues({
      platform: 'amazon',
      draft: { titleEn: 'Acme!Co Wireless Mouse', titleAr: 'ماوس لاسلكي Acme!Co', brand: 'Acme!Co' },
    });
    expect(has(brand.blockers, 'titleEn', 'رموز')).toBe(false);
    expect(has(brand.blockers, 'titleAr', 'رموز')).toBe(false);

    const outside = policyIssues({
      platform: 'amazon',
      draft: { titleEn: 'Acme!Co Wireless Mouse?', brand: 'Acme!Co' },
    });
    expect(has(outside.blockers, 'titleEn', 'رموز')).toBe(true);
  });

  test('repeated word warning ignores case, plural s, stop words and numbers', () => {
    const thrice = policyIssues({ platform: 'amazon', draft: { titleEn: 'Shoe Shoe shoe bag' } });
    expect(has(thrice.warnings, 'titleEn', 'تكرار')).toBe(true);

    const twice = policyIssues({ platform: 'amazon', draft: { titleEn: 'Shoe shoe bag' } });
    expect(has(twice.warnings, 'titleEn', 'تكرار')).toBe(false);

    const plural = policyIssues({ platform: 'amazon', draft: { titleEn: 'Shoe Shoes SHOE bag' } });
    expect(has(plural.warnings, 'titleEn', 'تكرار')).toBe(true);

    const stops = policyIssues({ platform: 'amazon', draft: { titleEn: 'the the the and and and for 5 5 5 bag' } });
    expect(has(stops.warnings, 'titleEn', 'تكرار')).toBe(false);

    const arabic = policyIssues({ platform: 'amazon', draft: { titleAr: 'منتج منتج منتج' } });
    expect(has(arabic.warnings, 'titleAr', 'تكرار')).toBe(true);

    const arabicStops = policyIssues({ platform: 'amazon', draft: { titleAr: 'في في في من من من' } });
    expect(has(arabicStops.warnings, 'titleAr', 'تكرار')).toBe(false);
  });
});

describe('policyIssues noon', () => {
  test('title length boundaries', () => {
    const len4 = policyIssues({ platform: 'noon', draft: { titleEn: repeatText('a', 4) } });
    expect(has(len4.blockers, 'titleEn', '5')).toBe(true);

    const len5 = policyIssues({ platform: 'noon', draft: { titleEn: repeatText('a', 5) } });
    expect(has(len5.warnings, 'titleEn', 'قصير')).toBe(true);
    expect(len5.blockers).toHaveLength(0);

    const len19 = policyIssues({ platform: 'noon', draft: { titleEn: 'abcdefghijklmnopqrs' } });
    expect(has(len19.warnings, 'titleEn', 'قصير')).toBe(true);

    const len20 = policyIssues({ platform: 'noon', draft: { titleEn: 'abcdefghijklmnopqrst' } });
    expect(len20.warnings).toHaveLength(0);
    expect(len20.blockers).toHaveLength(0);

    const len160 = policyIssues({ platform: 'noon', draft: { titleEn: repeatText('a', 160) } });
    expect(len160.warnings).toHaveLength(0);

    const len161 = policyIssues({ platform: 'noon', draft: { titleEn: repeatText('a', 161) } });
    expect(has(len161.warnings, 'titleEn', 'طويل')).toBe(true);

    const len200 = policyIssues({ platform: 'noon', draft: { titleEn: repeatText('a', 200) } });
    expect(has(len200.warnings, 'titleEn', 'طويل')).toBe(true);

    const len201 = policyIssues({ platform: 'noon', draft: { titleEn: repeatText('a', 201) } });
    expect(has(len201.blockers, 'titleEn', '200')).toBe(true);

    const ar4 = policyIssues({ platform: 'noon', draft: { titleAr: 'حذاء' } });
    expect(has(ar4.blockers, 'titleAr', '5')).toBe(true);

    const ar201 = policyIssues({ platform: 'noon', draft: { titleAr: repeatText('ح', 201) } });
    expect(has(ar201.blockers, 'titleAr', '200')).toBe(true);
  });

  test('banned characters warn and stay one per field', () => {
    const res = policyIssues({ platform: 'noon', draft: { titleEn: 'Nice @^*#&$ Item With @ Again' } });
    expect(count(res.warnings, 'titleEn', 'رموز')).toBe(1);

    const clean = policyIssues({ platform: 'noon', draft: { titleEn: 'Nice Item For Home' } });
    expect(has(clean.warnings, 'titleEn', 'رموز')).toBe(false);
  });

  test('all caps title warning and Arabic is not treated as caps', () => {
    const caps = policyIssues({ platform: 'noon', draft: { titleEn: 'HOME ITEM' } });
    expect(has(caps.warnings, 'titleEn', 'كبيرة')).toBe(true);

    const mixed = policyIssues({ platform: 'noon', draft: { titleEn: 'HOME Item' } });
    expect(has(mixed.warnings, 'titleEn', 'كبيرة')).toBe(false);

    const arabic = policyIssues({ platform: 'noon', draft: { titleAr: 'حذاء رياضي للجري' } });
    expect(has(arabic.warnings, 'titleAr', 'كبيرة')).toBe(false);
  });

  test('any repeated word warns', () => {
    const res = policyIssues({ platform: 'noon', draft: { titleEn: 'Sports Shoes shoes for run' } });
    expect(has(res.warnings, 'titleEn', 'تكرار')).toBe(true);

    const clean = policyIssues({ platform: 'noon', draft: { titleEn: 'Sports Shoes for running' } });
    expect(has(clean.warnings, 'titleEn', 'تكرار')).toBe(false);

    const ar = policyIssues({ platform: 'noon', draft: { titleAr: 'حذاء رياضي حذاء للجري' } });
    expect(has(ar.warnings, 'titleAr', 'تكرار')).toBe(true);
  });

  test('brand inside title warns as whole word unless Generic', () => {
    const res = policyIssues({ platform: 'noon', draft: { titleEn: 'Acme Sports Shoes', brand: 'Acme' } });
    expect(has(res.warnings, 'titleEn', 'العلامة')).toBe(true);

    const substring = policyIssues({ platform: 'noon', draft: { titleEn: 'Acmes Sports Shoes', brand: 'Acme' } });
    expect(has(substring.warnings, 'titleEn', 'العلامة')).toBe(false);

    const generic = policyIssues({ platform: 'noon', draft: { titleEn: 'Generic Sports Shoes', brand: 'Generic' } });
    expect(has(generic.warnings, 'titleEn', 'العلامة')).toBe(false);

    const ar = policyIssues({ platform: 'noon', draft: { titleAr: 'حذاء أكمي رياضي', brand: 'أكمي' } });
    expect(has(ar.warnings, 'titleAr', 'العلامة')).toBe(true);
  });

  test('bullet length: 250 ok, 251 blocker; Arabic too', () => {
    const at250 = policyIssues({ platform: 'noon', draft: { bulletsEn: [repeatText('a', 250)] } });
    expect(at250.blockers).toHaveLength(0);

    const at251 = policyIssues({ platform: 'noon', draft: { bulletsEn: ['ok', repeatText('a', 251)] } });
    expect(has(at251.blockers, 'bulletsEn', '250')).toBe(true);
    expect(count(at251.blockers, 'bulletsEn', '250')).toBe(1);

    const ar = policyIssues({ platform: 'noon', draft: { bulletsAr: [repeatText('ح', 251)] } });
    expect(has(ar.blockers, 'bulletsAr', '250')).toBe(true);
  });

  test('description length boundaries', () => {
    const at249 = policyIssues({ platform: 'noon', draft: { descriptionEn: repeatText('a', 249) } });
    expect(has(at249.warnings, 'descriptionEn', 'قصير')).toBe(true);

    const at250 = policyIssues({ platform: 'noon', draft: { descriptionEn: repeatText('a', 250) } });
    expect(at250.warnings).toHaveLength(0);
    expect(at250.blockers).toHaveLength(0);

    const at4000 = policyIssues({ platform: 'noon', draft: { descriptionEn: repeatText('a', 4000) } });
    expect(at4000.blockers).toHaveLength(0);

    const at4001 = policyIssues({ platform: 'noon', draft: { descriptionEn: repeatText('a', 4001) } });
    expect(has(at4001.blockers, 'descriptionEn', '4000')).toBe(true);

    const ar = policyIssues({ platform: 'noon', draft: { descriptionAr: repeatText('ح', 249) } });
    expect(has(ar.warnings, 'descriptionAr', 'قصير')).toBe(true);
  });

  test('first image must be jpg/jpeg ignoring query string', () => {
    const jpg = policyIssues({ platform: 'noon', draft: {}, images: ['https://cdn.example.com/a.JPG?w=800'] });
    expect(jpg.warnings).toHaveLength(0);

    const jpeg = policyIssues({ platform: 'noon', draft: {}, images: ['https://cdn.example.com/a.jpeg'] });
    expect(jpeg.warnings).toHaveLength(0);

    const png = policyIssues({ platform: 'noon', draft: {}, images: ['https://cdn.example.com/a.png?x=1', 'https://cdn.example.com/b.jpg'] });
    expect(has(png.warnings, 'images', 'JPG')).toBe(true);

    const none = policyIssues({ platform: 'noon', draft: {}, images: [] });
    expect(none.warnings).toHaveLength(0);
  });
});

describe('policyIssues all platforms', () => {
  test('link, email and HTML blockers on noon; HTML allowed in jumia description only', () => {
    const noon = policyIssues({
      platform: 'noon',
      draft: {
        titleEn: 'Best Item https://x.com',
        descriptionEn: 'Contact a@b.com for details',
        bulletsEn: ['<b>Strong</b> claim'],
      },
    });
    expect(has(noon.blockers, 'titleEn', 'رابط')).toBe(true);
    expect(has(noon.blockers, 'descriptionEn', 'بريد')).toBe(true);
    expect(has(noon.blockers, 'bulletsEn', 'HTML')).toBe(true);
    expect(noon.warnings.some((w) => w.message.includes('رابط'))).toBe(false);

    const jumiaDescHtml = policyIssues({
      platform: 'jumia',
      draft: { descriptionEn: '<p>Hello <b>world</b></p>' },
    });
    expect(has(jumiaDescHtml.warnings, 'descriptionEn', 'HTML')).toBe(false);

    const jumiaTitleHtml = policyIssues({
      platform: 'jumia',
      draft: { titleEn: 'Nice <b>Item</b>' },
    });
    expect(has(jumiaTitleHtml.warnings, 'titleEn', 'HTML')).toBe(true);

    const amazon = policyIssues({
      platform: 'amazon',
      draft: { descriptionEn: 'Visit www.example.com or mail a@b.com <br/> done' },
    });
    expect(has(amazon.warnings, 'descriptionEn', 'رابط')).toBe(true);
    expect(has(amazon.warnings, 'descriptionEn', 'بريد')).toBe(true);
    expect(has(amazon.warnings, 'descriptionEn', 'HTML')).toBe(true);
    expect(amazon.blockers).toHaveLength(0);
  });

  test('promo phrases warn in title and bullets only, as whole phrases', () => {
    const res = policyIssues({
      platform: 'amazon',
      draft: {
        titleEn: 'Free Shipping Mouse',
        titleAr: 'شحن مجاني للماوس',
        bulletsEn: ['discount on all items'],
        bulletsAr: ['أفضل سعر هنا'],
        descriptionEn: 'We offer sale and free shipping',
      },
    });
    expect(has(res.warnings, 'titleEn', 'ترويجية')).toBe(true);
    expect(has(res.warnings, 'titleAr', 'ترويجية')).toBe(true);
    expect(has(res.warnings, 'bulletsEn', 'ترويجية')).toBe(true);
    expect(has(res.warnings, 'bulletsAr', 'ترويجية')).toBe(true);
    expect(has(res.warnings, 'descriptionEn', 'ترويجية')).toBe(false);

    const wholesale = policyIssues({ platform: 'noon', draft: { titleEn: 'Wholesale Mouse Pad' } });
    expect(has(wholesale.warnings, 'titleEn', 'ترويجية')).toBe(false);

    const arabicWhole = policyIssues({ platform: 'amazon', draft: { titleAr: 'منتج الخصم الجديد' } });
    expect(has(arabicWhole.warnings, 'titleAr', 'ترويجية')).toBe(false);

    const arabicPhrase = policyIssues({ platform: 'amazon', draft: { titleAr: 'منتج الأكثر مبيعا الآن' } });
    expect(has(arabicPhrase.warnings, 'titleAr', 'ترويجية')).toBe(true);
  });

  test('jumia does not repeat title length checks', () => {
    const res = policyIssues({ platform: 'jumia', draft: { titleEn: 'Short' } });
    expect(res.blockers).toHaveLength(0);
    expect(res.warnings).toHaveLength(0);
  });

  test('blank fields produce no issues', () => {
    const res = policyIssues({ platform: 'noon', draft: { titleEn: '   ', titleAr: '', descriptionEn: null } });
    expect(res.blockers).toHaveLength(0);
    expect(res.warnings).toHaveLength(0);
  });
});

describe('validateListing integration', () => {
  const baseProduct = {
    id: 'p1', name: 'Test Product', sku: 'SKU-1', barcode: '4006381333931',
    price: 500, cost: 100, stock: 10, weight: 0.5,
  };

  test('appends policy results while keeping existing behaviour', () => {
    const res = rules.validateListing({
      platform: 'noon',
      country: 'EGY',
      listing: {
        platform: 'noon',
        country: 'EGY',
        sku: 'SKU-1',
        draft: {
          category: 'home',
          brand: 'Acme',
          titleEn: 'Nice! Shoe https://x.com',
          descriptionEn: 'short',
          bulletsEn: ['ok'],
          barcode: '4006381333931',
          price: 500,
        },
      },
      product: baseProduct,
      images: ['https://cdn.example.com/a.png'],
      fields: [],
    });
    expect(res.blockers.some((b) => b.field === 'titleEn' && b.message.includes('رابط'))).toBe(true);
    expect(res.warnings.some((w) => w.field === 'images' && w.message.includes('JPG'))).toBe(true);
    expect(res.warnings.some((w) => w.field === 'descriptionEn' && w.message.includes('قصير'))).toBe(true);
    expect(res.warnings.some((w) => w.field === 'barcode')).toBe(false);
  });
});

describe('foreign brand guard', () => {
  test('blocks foreign famous brands on amazon/noon and warns on jumia', () => {
    const amazon = policyIssues({ platform: 'amazon', draft: { brand: 'Acme', titleEn: 'Samsung Wireless Charger' } });
    expect(has(amazon.blockers, 'titleEn', 'Samsung')).toBe(true);
    expect(amazon.blockers.find((b) => b.field === 'titleEn' && b.message.includes('Samsung')).message).toContain('أو أزل');

    const noon = policyIssues({ platform: 'noon', draft: { brand: 'Acme', titleAr: 'هاتف سامسونج' } });
    expect(has(noon.blockers, 'titleAr', 'Samsung')).toBe(true);

    const jumia = policyIssues({ platform: 'jumia', draft: { brand: 'Acme', titleEn: 'Nike Running Shoes' } });
    expect(has(jumia.warnings, 'titleEn', 'Nike')).toBe(true);
    expect(has(jumia.blockers, 'titleEn', 'Nike')).toBe(false);

    const bullets = policyIssues({ platform: 'amazon', draft: { brand: 'Acme', bulletsEn: ['Works like Dettol'] } });
    expect(has(bullets.blockers, 'bulletsEn', 'Dettol')).toBe(true);

    const desc = policyIssues({ platform: 'noon', draft: { brand: 'Acme', descriptionEn: 'Compare with Lego bricks' } });
    expect(has(desc.blockers, 'descriptionEn', 'Lego')).toBe(true);

    const oneIssue = policyIssues({ platform: 'amazon', draft: { brand: 'Acme', titleEn: 'Samsung and Nike Charger' } });
    expect(count(oneIssue.blockers, 'titleEn', 'علامة تجارية أخرى')).toBe(1);
  });

  test('compatible-for mentions are warnings on all platforms', () => {
    const samples = [
      'Silicone case compatible with iPhone 15',
      'Charger for Samsung phone',
      'Holder fits Huawei Mate',
      'شاحن متوافق مع ايفون',
      'كفر مناسب ل سامسونج',
      'حافظة يناسب ايفون',
      'غطاء لأجهزة سامسونج',
      'كفر لسامسونج',
    ];
    samples.forEach((title) => {
      ['amazon', 'noon', 'jumia'].forEach((platform) => {
        const res = policyIssues({ platform, draft: { brand: 'Acme', titleEn: title } });
        const brandWarnings = res.warnings.filter((w) => w.field === 'titleEn' && w.message.includes('علامة تجارية'));
        expect(brandWarnings.some((w) => w.message.includes('متوافقة') || w.message.includes('ملحق'))).toBe(true);
        expect(res.blockers.some((b) => b.field === 'titleEn' && b.message.includes('علامة تجارية'))).toBe(false);
      });
    });
  });

  test('a word that only ends with lam before the brand is not a compatibility mention', () => {
    const res = policyIssues({ platform: 'amazon', draft: { brand: 'Acme', titleAr: 'مسحوق غسيل سامسونج' } });
    expect(has(res.blockers, 'titleAr', 'Samsung')).toBe(true);
    const loreal = policyIssues({ platform: 'amazon', draft: { brand: 'Acme', titleEn: "L'Oreal Shampoo" } });
    expect(has(loreal.blockers, 'titleEn', 'L')).toBe(true);
  });

  test('own brand, whole words, hamza and diacritics are handled', () => {
    const samsung = policyIssues({ platform: 'amazon', draft: { brand: 'Samsung', titleEn: 'Samsung Galaxy S24' } });
    expect(has(samsung.blockers, 'titleEn', 'علامة تجارية')).toBe(false);
    const arabicOwn = policyIssues({ platform: 'amazon', draft: { brand: 'سامسونج', titleAr: 'هاتف سامسونج' } });
    expect(has(arabicOwn.blockers, 'titleAr', 'علامة تجارية')).toBe(false);
    const iphoneOwn = policyIssues({ platform: 'noon', draft: { brand: 'iPhone', titleAr: 'غطاء آيفون' } });
    expect(has(iphoneOwn.blockers, 'titleAr', 'علامة تجارية')).toBe(false);

    const substring = policyIssues({ platform: 'amazon', draft: { brand: 'Acme', titleEn: 'SamsungX phone' } });
    expect(has(substring.blockers, 'titleEn', 'علامة تجارية')).toBe(false);

    const diacritics = policyIssues({ platform: 'amazon', draft: { brand: 'Acme', titleAr: 'هاتف سَامْسُونج' } });
    expect(has(diacritics.blockers, 'titleAr', 'Samsung')).toBe(true);

    const arabicWord = policyIssues({ platform: 'amazon', draft: { brand: 'Acme', titleAr: 'جار سامسونج' } });
    expect(has(arabicWord.blockers, 'titleAr', 'Samsung')).toBe(true);
  });

  test('ambiguous words are not treated as brands (false positives)', () => {
    const titles = [
      'Glass set of 6 Drinking Glasses',
      'Fresh Apple Juice Bottle',
      'National Frozen Food Container',
      'Sharp Tulip Anna Design Vase',
      'Galaxy Night Lamp',
    ];
    titles.forEach((titleEn) => {
      const res = policyIssues({ platform: 'noon', draft: { brand: 'Generic', titleEn } });
      expect(res.blockers.some((b) => b.message.includes('علامة تجارية'))).toBe(false);
      expect(res.warnings.some((w) => w.message.includes('علامة تجارية'))).toBe(false);
    });
  });
});

describe('claims guards', () => {
  test('warns on unverifiable claims across title, bullets and description', () => {
    const samples = ['Best quality mouse', 'Number one choice', '#1 seller', '100% satisfaction guaranteed', 'Original design', 'أفضل منتج', 'رقم 1 في السوق', 'أصلي 100', 'مضمون 100%'];
    samples.forEach((titleEn) => {
      ['amazon', 'noon', 'jumia'].forEach((platform) => {
        const res = policyIssues({ platform, draft: { titleEn } });
        expect(has(res.warnings, 'titleEn', 'ادعاء')).toBe(true);
      });
    });
    const bullets = policyIssues({ platform: 'amazon', draft: { bulletsEn: ['best value ever'] } });
    expect(has(bullets.warnings, 'bulletsEn', 'ادعاء')).toBe(true);
    const desc = policyIssues({ platform: 'amazon', draft: { descriptionEn: 'This is the best item' } });
    expect(has(desc.warnings, 'descriptionEn', 'ادعاء')).toBe(true);
  });

  test('100% composition and promo overlap do not warn as claims', () => {
    const cotton = policyIssues({ platform: 'amazon', draft: { descriptionEn: '100% cotton fabric' } });
    expect(has(cotton.warnings, 'descriptionEn', 'ادعاء')).toBe(false);
    const qutn = policyIssues({ platform: 'amazon', draft: { descriptionEn: 'قطن 100% قطن' } });
    expect(has(qutn.warnings, 'descriptionEn', 'ادعاء')).toBe(false);
    const cottonTitle = policyIssues({ platform: 'noon', draft: { titleEn: '100% cotton shirt' } });
    expect(has(cottonTitle.warnings, 'titleEn', 'ادعاء')).toBe(false);

    const promo = policyIssues({ platform: 'amazon', draft: { titleEn: 'Best Seller Mouse' } });
    expect(has(promo.warnings, 'titleEn', 'ترويجية')).toBe(true);
    expect(has(promo.warnings, 'titleEn', 'ادعاء')).toBe(false);
    const promoAr = policyIssues({ platform: 'amazon', draft: { titleAr: 'منتج أفضل سعر' } });
    expect(has(promoAr.warnings, 'titleAr', 'ترويجية')).toBe(true);
    expect(has(promoAr.warnings, 'titleAr', 'ادعاء')).toBe(false);
  });

  test('medical claims warn with their own message', () => {
    ['This cream cures acne', 'treats back pain', 'heals wounds', 'يعالج الصداع', 'يشفي الجروح', 'علاج نهائي للبشرة'].forEach((text) => {
      const res = policyIssues({ platform: 'amazon', draft: { descriptionEn: text } });
      expect(has(res.warnings, 'descriptionEn', 'طبي')).toBe(true);
    });
    const clean = policyIssues({ platform: 'amazon', draft: { descriptionEn: 'Soft towel for daily use' } });
    expect(has(clean.warnings, 'descriptionEn', 'طبي')).toBe(false);
  });
});

describe('amazon title quantity warning', () => {
  test('warns on images when the title mentions more than one piece', () => {
    const samples = ['طقم 12 قطعة', 'طقم 6 قطع', '12 قطعة', 'Glass set of 6', 'Pack of 3 towels', '4 pieces set', '2 pcs cable'];
    samples.forEach((titleEn) => {
      const res = policyIssues({ platform: 'amazon', draft: { titleEn } });
      expect(has(res.warnings, 'images', 'الكمية')).toBe(true);
      expect(has(res.blockers, 'images')).toBe(false);
    });
    ['Set of 1', '1 piece', 'طقم قطعة واحدة', 'Single Glass'].forEach((titleEn) => {
      const res = policyIssues({ platform: 'amazon', draft: { titleEn } });
      expect(has(res.warnings, 'images', 'الكمية')).toBe(false);
    });
    const noon = policyIssues({ platform: 'noon', draft: { titleEn: 'Glass set of 6' } });
    expect(has(noon.warnings, 'images', 'الكمية')).toBe(false);
  });
});

test('noon does not count joining words as repetition', () => {
  const run = (titleEn) => policyIssues({ platform: 'noon', draft: { titleEn }, images: [] })
    .warnings.some((w) => w.message.includes('تكرار'));
  expect(run('Cotton Cover for Chair and Table with Ties for Kids and Adults')).toBe(false);
  expect(run('Gold Beaded Design Table Cover Gold')).toBe(true);
});
