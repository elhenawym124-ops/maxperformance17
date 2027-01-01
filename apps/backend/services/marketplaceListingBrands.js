// Curated list of unambiguous famous brands (EN + AR). No ambiguous dictionary words here.

const BRANDS = [
  { name: 'Samsung', aliases: ['Samsung', 'سامسونج'] },
  { name: 'Xiaomi', aliases: ['Xiaomi', 'شاومي'] },
  { name: 'Huawei', aliases: ['Huawei', 'هواوي'] },
  { name: 'iPhone', aliases: ['iPhone', 'ايفون', 'آيفون'] },
  { name: 'Adidas', aliases: ['Adidas', 'اديداس'] },
  { name: 'Nike', aliases: ['Nike', 'نايك'] },
  { name: 'Ikea', aliases: ['Ikea', 'ايكيا', 'إيكيا'] },
  { name: 'Tefal', aliases: ['Tefal', 'تيفال'] },
  { name: 'Moulinex', aliases: ['Moulinex', 'مولينكس'] },
  { name: 'Kenwood', aliases: ['Kenwood', 'كينوود'] },
  { name: 'Philips', aliases: ['Philips', 'فيليبس'] },
  { name: 'Panasonic', aliases: ['Panasonic', 'باناسونيك'] },
  { name: 'Toshiba', aliases: ['Toshiba', 'توشيبا'] },
  { name: 'Delonghi', aliases: ['Delonghi', 'ديلونجي'] },
  { name: 'Nespresso', aliases: ['Nespresso', 'نسبرسو'] },
  { name: 'Starbucks', aliases: ['Starbucks', 'ستاربكس'] },
  { name: "L'Oréal", aliases: ["L'Oréal", "L'Oreal", 'Loreal', 'لوريال'] },
  { name: 'Garnier', aliases: ['Garnier', 'غارنييه'] },
  { name: 'Vaseline', aliases: ['Vaseline', 'فازلين'] },
  { name: 'Dettol', aliases: ['Dettol', 'ديتول'] },
  { name: 'Pampers', aliases: ['Pampers', 'بامبرز'] },
  { name: 'Lego', aliases: ['Lego', 'ليجو'] },
  { name: 'Barbie', aliases: ['Barbie', 'باربي'] },
  { name: 'Hot Wheels', aliases: ['Hot Wheels', 'هوت ويلز'] },
  { name: 'Disney', aliases: ['Disney', 'ديزني'] },
  { name: 'Marvel', aliases: ['Marvel', 'مارفل'] },
  { name: 'Pokemon', aliases: ['Pokemon', 'بوكيمون'] },
  { name: 'Hello Kitty', aliases: ['Hello Kitty', 'هالو كيتي'] },
  { name: 'Spiderman', aliases: ['Spiderman', 'Spider-Man', 'سبايدرمان'] },
  { name: 'Batman', aliases: ['Batman', 'باتمان'] },
  { name: 'Mickey Mouse', aliases: ['Mickey Mouse', 'ميكي ماوس'] },
  { name: 'Silver Crest', aliases: ['Silver Crest', 'سيلفر كريست'] },
  { name: 'Black+Decker', aliases: ['Black+Decker', 'Black & Decker', 'بلاك اند ديكر'] },
  { name: 'Lamborghini', aliases: ['Lamborghini'] },
  { name: 'Ferrari', aliases: ['Ferrari', 'فيراري'] },
  { name: 'Nestlé', aliases: ['Nestlé', 'Nestle', 'نستله'] },
  { name: 'Coca-Cola', aliases: ['Coca-Cola', 'Coca Cola', 'كوكاكولا'] },
  { name: 'Pepsi', aliases: ['Pepsi', 'بيبسي'] },
  { name: 'Lindt', aliases: ['Lindt', 'ليندت'] },
  { name: 'Shein', aliases: ['Shein'] },
];

const COMPAT_PREFIX = /(?:^|[^\p{L}\p{N}])(?:compatible\s+with|fits|for)\s*$/u;
const AR_COMPAT_PREFIX = /(?:متوافق\s+مع|مناسب\s+ل|يناسب|لاجهزة|(?:^|[^\p{L}\p{N}])ل)\s*$/u;

function normalize(text) {
  return String(text === undefined || text === null ? '' : text)
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[\u2018\u2019`]/g, "'")
    .toLowerCase();
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function aliasesOf(brand) {
  const key = normalize(String(brand || '').trim());
  if (!key) return null;
  return BRANDS.find((entry) => entry.aliases.some((alias) => normalize(alias) === key)) || null;
}

function findMention(text, brandEntry) {
  const haystack = normalize(text);
  for (const alias of brandEntry.aliases) {
    const needle = escapeRegex(normalize(alias)).replace(/\s+/g, '\\s+');
    const re = new RegExp(`(^|[^\\p{L}\\p{N}]|ل)${needle}(?=$|[^\\p{L}\\p{N}])`, 'giu');
    let match;
    let accessoryHit = null;
    while ((match = re.exec(haystack)) !== null) {
      const boundary = match[1] || '';
      const start = match.index + boundary.length;
      const before = haystack.slice(0, start);
      const accessory = boundary === 'ل'
        || COMPAT_PREFIX.test(before)
        || AR_COMPAT_PREFIX.test(before);
      const hit = { brand: brandEntry.name, alias: match[0].slice(boundary.length), accessory };
      if (!accessory) return hit;
      if (!accessoryHit) accessoryHit = hit;
    }
    if (accessoryHit) return accessoryHit;
  }
  return null;
}

/**
 * Scans texts for a famous brand other than `brand`. Returns { brand, alias, accessory } or null.
 * A brand that equals draft.brand (any alias) is not foreign.
 */
function findForeignBrand(texts, brand) {
  const owned = aliasesOf(brand);
  const list = Array.isArray(texts) ? texts : [texts];
  let accessoryHit = null;
  for (const text of list) {
    if (text === undefined || text === null || String(text).trim() === '') continue;
    for (const entry of BRANDS) {
      if (owned && owned.name === entry.name) continue;
      const hit = findMention(text, entry);
      if (!hit) continue;
      if (!hit.accessory) return hit;
      if (!accessoryHit) accessoryHit = hit;
    }
  }
  return accessoryHit;
}

module.exports = { findForeignBrand, BRANDS };
