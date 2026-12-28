const { isExchangeOrder, getOriginalOrderNumber } = require('../../utils/exchangeOrder');

describe('exchangeOrder utils', () => {
  describe('isExchangeOrder', () => {
    test('detects exchange requestType on the order or in metadata (case/space insensitive)', () => {
      expect(isExchangeOrder({ requestType: 'exchange' })).toBe(true);
      expect(isExchangeOrder({ requestType: '  EXCHANGED  ' })).toBe(true);
      expect(isExchangeOrder({ metadata: JSON.stringify({ requestType: 'exchange' }) })).toBe(true);
      expect(isExchangeOrder({ metadata: { requestType: 'Exchanged' } })).toBe(true);
    });

    test('return requestType or metadata.isPartialReturn rejects even with exchange markers', () => {
      expect(isExchangeOrder({ requestType: 'return', isExchange: true, originalOrderId: 'orig-1' })).toBe(false);
      expect(isExchangeOrder({ requestType: 'returned', metadata: { isExchange: true, originalOrderId: 'orig-1' } })).toBe(false);
      expect(isExchangeOrder({ metadata: { requestType: 'return', isExchange: true, originalOrderNumber: 'ORD-1' } })).toBe(false);
      expect(isExchangeOrder({ metadata: { isPartialReturn: true, isExchange: true, originalOrderId: 'orig-1' } })).toBe(false);
      expect(isExchangeOrder({ requestType: 'exchange', metadata: { isPartialReturn: true } })).toBe(true);
    });

    test('infers exchange from isExchange / originalOrderId / originalOrderNumber on order or metadata', () => {
      expect(isExchangeOrder({ isExchange: true })).toBe(true);
      expect(isExchangeOrder({ metadata: { isExchange: true } })).toBe(true);
      expect(isExchangeOrder({ originalOrderId: 'orig-1' })).toBe(true);
      expect(isExchangeOrder({ metadata: JSON.stringify({ originalOrderId: 'orig-1' }) })).toBe(true);
      expect(isExchangeOrder({ originalOrderNumber: 'ORD-1' })).toBe(true);
      expect(isExchangeOrder({ metadata: { originalOrderNumber: 'ORD-1' } })).toBe(true);
    });

    test('plain orders and malformed metadata are not exchanges', () => {
      expect(isExchangeOrder({})).toBe(false);
      expect(isExchangeOrder({ requestType: 'delivery', metadata: null })).toBe(false);
      expect(isExchangeOrder({ requestType: 'delivery', metadata: '{bad json' })).toBe(false);
      expect(isExchangeOrder({ requestType: 'delivery', metadata: 'null' })).toBe(false);
      expect(isExchangeOrder({ requestType: 'delivery', isExchange: false, metadata: { isExchange: false } })).toBe(false);
    });
  });

  describe('getOriginalOrderNumber', () => {
    test('reads originalOrderNumber from the order or its metadata in any format', () => {
      expect(getOriginalOrderNumber({ originalOrderNumber: 'ORD-1' })).toBe('ORD-1');
      expect(getOriginalOrderNumber({ metadata: { originalOrderNumber: 'ORD-2' } })).toBe('ORD-2');
      expect(getOriginalOrderNumber({ metadata: JSON.stringify({ originalOrderNumber: 123 }) })).toBe('123');
      expect(getOriginalOrderNumber({ metadata: { originalOrderId: 'orig-1' } })).toBeNull();
      expect(getOriginalOrderNumber({ metadata: '{bad json' })).toBeNull();
      expect(getOriginalOrderNumber({ metadata: null })).toBeNull();
      expect(getOriginalOrderNumber({ metadata: { originalOrderNumber: '  ' } })).toBeNull();
    });
  });
});
