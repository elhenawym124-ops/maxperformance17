import { describe, expect, it } from 'vitest';
import { canOrderWithoutStock } from '../stockAvailability';

describe('canOrderWithoutStock', () => {
  it('allows items whose stock is not tracked', () => {
    expect(canOrderWithoutStock({ trackInventory: false }, { trackInventory: true })).toBe(true);
    expect(canOrderWithoutStock({ trackInventory: true }, { trackInventory: false })).toBe(true);
  });

  it('does not crash while the product is loading', () => {
    expect(canOrderWithoutStock(null, null)).toBe(false);
  });

  it('keeps tracked items sold out', () => {
    expect(canOrderWithoutStock({})).toBe(false);
    expect(canOrderWithoutStock({ trackInventory: true }, { trackInventory: true })).toBe(false);
  });

  it('allows backorders and open pre-orders', () => {
    expect(canOrderWithoutStock({ allowBackorders: true })).toBe(true);
    expect(canOrderWithoutStock({}, { allowBackorders: true })).toBe(true);
    expect(canOrderWithoutStock({ isPreOrder: true })).toBe(true);
    expect(canOrderWithoutStock({ isPreOrder: true, preOrderDate: '2999-01-01' })).toBe(true);
    expect(canOrderWithoutStock({ isPreOrder: true, preOrderDate: '2020-01-01' })).toBe(false);
  });
});
