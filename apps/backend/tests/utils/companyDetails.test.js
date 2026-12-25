const { findCompanyDetails, replaceLines } = require('../../utils/companyDetails');

const company = { name: 'Swan', slug: 'swan-store', customDomain: 'swan.shop', website: null };

test.each([
  'أهلًا بيك في Swan',
  'اطلب من SWAN.SHOP',
  'التيشيرت بـ 250 جنيه',
  'السعر ٤٥٠ ج.م شامل الشحن',
  'Delivery is 60 EGP',
  'كلمنا على 0100 000 0000',
  'واتساب wa.me/20100',
])('finds «%s»', (line) => {
  expect(findCompanyDetails([`سطر عادي\n${line}\nسطر تاني`], company)).toEqual([line]);
});

test('leaves general instructions alone', () => {
  expect(findCompanyDetails(['رد في أقل من 3 جمل\nاسأل عن المقاس واللون\nاعرض 2 أو 3 منتجات بس', null, undefined], company)).toEqual([]);
});

test('names each line once', () => {
  expect(findCompanyDetails(['  Swan', 'Swan\nSwan'], company)).toEqual(['Swan']);
});

test('rewords lines where they stand, takes out the emptied ones, and leaves the rest as written', () => {
  const edits = new Map([['السعر 250', 'السعر من الكتالوج $&'], ['موقعنا swan.shop', '']]);
  expect(replaceLines('أهلًا\n  السعر 250\n\nموقعنا swan.shop\nالسعر 250 بس', edits)).toBe('أهلًا\n  السعر من الكتالوج $&\n\nالسعر 250 بس');
  expect(replaceLines(undefined, edits)).toBe('');
});
