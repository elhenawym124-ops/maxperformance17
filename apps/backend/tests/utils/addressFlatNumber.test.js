const { stripTechnicalCodesFromAddress } = require('../../utils/turbo/addressParser');

describe('stripTechnicalCodesFromAddress', () => {
  it.each([
    ['شارع التحرير, عمارة 12, 5', 'شارع التحرير, عمارة 12, 5'],
    ['شارع التحرير, 5, 4219:رسلان, 2', 'شارع التحرير, 5'],
    ['شارع التحرير, 3958:ترسا هرم, 2', 'شارع التحرير'],
    ['شارع التحرير, 4219:رسلان', 'شارع التحرير'],
  ])('%s', (raw, expected) => {
    expect(stripTechnicalCodesFromAddress(raw)).toBe(expected);
  });
});
