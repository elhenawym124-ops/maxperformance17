/**
 * Unit tests — apps/backend/utils/messagePreviewUtils.js
 * النص بيتخزن في jsonb: أي surrogate ناقص أو escape مقطوع بيفشل الحفظ.
 */

const { decodeEscapedUnicode, safePreviewText } = require('../../utils/messagePreviewUtils');

const BS = '\\'; // literal backslash, to build escaped text explicitly
const hasLoneSurrogate = (s) => /(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(s);

describe('decodeEscapedUnicode', () => {
  it('keeps plain Arabic and English text unchanged', () => {
    expect(decodeEscapedUnicode('مرحبا، عايز أطلب منتج')).toBe('مرحبا، عايز أطلب منتج');
    expect(decodeEscapedUnicode('Hello, I want to order')).toBe('Hello, I want to order');
  });

  it('decodes an escaped surrogate pair into the real emoji', () => {
    expect(decodeEscapedUnicode(`${BS}ud83d${BS}ude00`)).toBe('😀');
    expect(decodeEscapedUnicode(`hi ${BS}uD83D${BS}uDE00!`)).toBe('hi 😀!');
  });

  it('decodes escaped Arabic letters', () => {
    expect(decodeEscapedUnicode(`${BS}u0645${BS}u0631${BS}u062d${BS}u0628${BS}u0627`)).toBe('مرحبا');
  });

  it('removes truncated escapes', () => {
    expect(decodeEscapedUnicode(`abc${BS}ud8`)).toBe('abc');
    expect(decodeEscapedUnicode(`abc${BS}u`)).toBe('abc');
    expect(decodeEscapedUnicode(`a${BS}u06 b`)).toBe('a b');
  });

  it('removes unpaired surrogates, escaped or raw, and keeps real emoji', () => {
    expect(decodeEscapedUnicode(`a${BS}ud83db`)).toBe('ab');
    expect(decodeEscapedUnicode('a\uD83Db')).toBe('ab');
    expect(decodeEscapedUnicode('a\uDE00b')).toBe('ab');
    expect(decodeEscapedUnicode('تمام 😀👍')).toBe('تمام 😀👍');
  });

  it('removes NUL, escaped or raw, since PostgreSQL rejects it', () => {
    expect(decodeEscapedUnicode(`a${BS}u0000b`)).toBe('ab');
    expect(decodeEscapedUnicode('a\u0000b')).toBe('ab');
  });

  it('keeps new lines and tabs', () => {
    expect(decodeEscapedUnicode('a\nb\tc')).toBe('a\nb\tc');
    expect(decodeEscapedUnicode(`a${BS}u000ab${BS}u0009c`)).toBe('a\nb\tc');
  });

  it('returns non-strings as they are', () => {
    expect(decodeEscapedUnicode(null)).toBe(null);
    expect(decodeEscapedUnicode(undefined)).toBe(undefined);
    expect(decodeEscapedUnicode(5)).toBe(5);
  });
});

describe('safePreviewText', () => {
  it('keeps plain text unchanged when under the limit', () => {
    expect(safePreviewText('أهلا بيك', 50)).toBe('أهلا بيك');
    expect(safePreviewText('Hello there', 50)).toBe('Hello there');
    expect(safePreviewText('Hello', 5)).toBe('Hello');
  });

  it('decodes escaped emoji and Arabic before returning', () => {
    expect(safePreviewText(`${BS}ud83d${BS}ude00 ${BS}u0645${BS}u0631${BS}u062d${BS}u0628${BS}u0627`, 50)).toBe('😀 مرحبا');
  });

  it('removes truncated escapes and unpaired surrogates, keeps real emoji', () => {
    expect(safePreviewText(`ok${BS}ud8`, 50)).toBe('ok');
    expect(safePreviewText('x\uD83D', 50)).toBe('x');
    expect(safePreviewText('x😀y', 50)).toBe('x😀y');
  });

  it('truncates and appends "..."', () => {
    expect(safePreviewText('abcdefghij', 4)).toBe('abcd...');
  });

  it('decodes before cutting (escape text length does not count)', () => {
    // 5 escaped letters = 5 real chars, fits in maxLength 5
    expect(safePreviewText(`${BS}u0645${BS}u0631${BS}u062d${BS}u0628${BS}u0627`, 5)).toBe('مرحبا');
  });

  it('leaves no half emoji when the cut lands inside an emoji', () => {
    const out = safePreviewText('ab😀cd', 3); // cut between the two halves of 😀
    expect(hasLoneSurrogate(out)).toBe(false);
    expect(out).toBe('ab...');
  });

  it('keeps a whole emoji when the cut lands right after it', () => {
    expect(safePreviewText('ab😀cd', 4)).toBe('ab😀...');
  });

  it('handles null, undefined, number, empty string', () => {
    expect(safePreviewText(null, 10)).toBe('');
    expect(safePreviewText(undefined, 10)).toBe('');
    expect(safePreviewText(12345, 10)).toBe('12345');
    expect(safePreviewText('', 10)).toBe('');
  });

  it('removes NUL, escaped or raw, and keeps new line and tab', () => {
    expect(safePreviewText(`a${BS}u0000b`, 50)).toBe('ab');
    expect(safePreviewText('a\u0000b', 50)).toBe('ab');
    expect(safePreviewText('a\nb\tc', 50)).toBe('a\nb\tc');
  });

  it('does not truncate when maxLength is missing', () => {
    const long = 'a'.repeat(500);
    expect(safePreviewText(long)).toBe(long);
    expect(safePreviewText(long, undefined)).toBe(long);
  });
});
