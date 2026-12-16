const { formatPhoneNumber } = require('../../utils/phoneFormat');

describe('formatPhoneNumber', () => {
  test('formats standard Egyptian local and international numbers', () => {
    expect(formatPhoneNumber('01012345678')).toBe('201012345678');
    expect(formatPhoneNumber('+201151150831')).toBe('201151150831');
    expect(formatPhoneNumber('00201012345678')).toBe('201012345678');
    expect(formatPhoneNumber('966501234567')).toBe('966501234567');
  });

  test('extracts the first valid phone when multiple numbers are separated or concatenated', () => {
    expect(formatPhoneNumber('01118474595 / 01026004980')).toBe('201118474595');
    expect(formatPhoneNumber('0111847459501026004980')).toBe('201118474595');
    expect(formatPhoneNumber('20155282363001069')).toBe('201552823630');
  });

  test('converts Eastern Arabic and Persian digits to Egyptian international format', () => {
    expect(formatPhoneNumber('٠١٠١٢٣٤٥٦٧٨')).toBe('201012345678');
    expect(formatPhoneNumber('٠٠٢٠١١١٢٣٤٥٦٧٨')).toBe('201112345678');
    expect(formatPhoneNumber('۰۱۲۳۴۵۶۷۸۹۰')).toBe('201234567890');
  });

  test('picks the first segment containing digits when prefixed by non-numeric labels', () => {
    expect(formatPhoneNumber('موبايل / 01098765432')).toBe('201098765432');
    expect(formatPhoneNumber('واتس / ٠١٥٥٥٥٥٥٥٥٥')).toBe('201555555555');
  });

  test('returns null for empty or non-numeric strings', () => {
    expect(formatPhoneNumber('')).toBeNull();
    expect(formatPhoneNumber('   ')).toBeNull();
    expect(formatPhoneNumber('لا يوجد رقم')).toBeNull();
    expect(formatPhoneNumber(null)).toBeNull();
  });
});
