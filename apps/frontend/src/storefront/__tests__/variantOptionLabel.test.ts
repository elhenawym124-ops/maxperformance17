import { describe, expect, it } from 'vitest';
import { getVariantOptionLabel } from '../utils/variants';
import { getDisplayAttributes } from '../utils/cartQuantityOffers';

describe('getVariantOptionLabel', () => {
  it.each([
    ['اسود', 'Black'],
    ['أبيض', 'White'],
    ['الزيتي', 'Olive'],
    ['اخضر غامق', 'Dark green'],
    ['رصاصي فاتح', 'Light grey'],
    ['مينت جرين', 'Mint green'],
    ['مقاس 1: من 50 لـ 85 كجم', 'Size 1: 50 to 85 kg'],
    ['مقاس موحد حتى 140 كجم', 'One size, up to 140 kg'],
  ])('shows %s as %s in English', (option, label) => {
    expect(getVariantOptionLabel(option)).toBe(label);
    expect(getVariantOptionLabel(option, true)).toBe(option);
  });

  it('keeps options it does not know, and Latin ones, as they are', () => {
    expect(getVariantOptionLabel('قطيفة')).toBe('قطيفة');
    expect(getVariantOptionLabel('XL')).toBe('XL');
  });

  it('labels cart attributes without touching the stored values', () => {
    const attributes = { اللون: 'نبيتي' };
    expect(getDisplayAttributes(attributes, false)[0]?.[1]).toBe('Burgundy');
    expect(getDisplayAttributes(attributes, true)[0]?.[1]).toBe('نبيتي');
    expect(attributes).toEqual({ اللون: 'نبيتي' });
  });
});
