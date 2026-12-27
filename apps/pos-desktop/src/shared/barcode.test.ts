import { barcodePath, barcodeSvg, code128 } from './barcode';

/** Reads the symbols back the way a scanner does. */
function read(symbols: number[]): string {
  const body = symbols.slice(0, -2);
  expect(body.reduce((sum, symbol, index) => sum + symbol * Math.max(1, index), 0) % 103).toBe(symbols[symbols.length - 2]);
  let pairs = body[0] === 105;
  return body.slice(1).map((symbol) => {
    if (symbol === 99 && !pairs) return (pairs = true) && '';
    if (symbol === 100 && pairs) return (pairs = false) || '';
    return pairs ? String(symbol).padStart(2, '0') : String.fromCharCode(symbol + 32);
  }).join('');
}

test('every kind of receipt number reads back as it was', () => {
  for (const text of ['K1-261227-193045', 'POS-20261227-123456789', 'BRANCH12-261227-000000', '123456', '12345', 'A', '1234567']) {
    expect(read(code128(text))).toBe(text);
  }
});

test('it fits both papers, or is left out', () => {
  expect(barcodePath('K1-261227-193045').width * 0.25).toBeLessThan(48);
  expect(barcodeSvg('K1-261227-193045', 48)).toContain('<svg');
  expect(barcodeSvg('X'.repeat(40), 48)).toBe('');
  expect(barcodeSvg('فاتورة', 72)).toBe('');
});
