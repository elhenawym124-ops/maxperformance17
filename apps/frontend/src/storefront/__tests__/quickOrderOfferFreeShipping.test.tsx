// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { storefrontApi } from '../../utils/storefrontApi';
import { useQuickOrderFormSubmit } from '../sections/pdp-quick-order/hooks/useQuickOrderFormSubmit';
import { useQuickOrderPricing } from '../sections/pdp-quick-order/hooks/useQuickOrderPricing';
import type { PdpQuantityOfferSelection } from '../store/useQuantityOfferSelectionStore';

vi.mock('../hooks/useMinimumOrderSettings', () => ({
  useMinimumOrderSettings: () => ({ blocked: false, message: '' }),
}));

const offer = (
  overrides: Partial<PdpQuantityOfferSelection>,
): PdpQuantityOfferSelection => ({
  productId: 'prod-1',
  offerId: 'offer-3',
  offerLabel: '3 قطع',
  offerQuantity: 3,
  offerTotal: 2100,
  unitPrice: 700,
  savings: 0,
  freeShipping: true,
  selections: [{}, {}, {}],
  isReady: true,
  ...overrides,
});

const price = (quantityOfferSelection: PdpQuantityOfferSelection | null) =>
  renderHook(() =>
    useQuickOrderPricing({
      product: { id: 'prod-1', name: 'منتج', price: 800, hasVariants: false } as any,
      selection: null,
      quantity: 1,
      quantityOfferSelection,
      storefrontSettings: {},
      shippingCost: 70,
      paymentMethod: 'cod',
      walletPaymentSettings: {},
      walletEnabled: false,
      prefersArabicCopy: true,
    }),
  ).result.current;

describe('quick order shipping with quantity offers', () => {
  it('charges no shipping for an offer marked free shipping', () => {
    const pricing = price(offer({}));
    expect(pricing.isFreeShippingEligible).toBe(true);
    expect(pricing.effectiveShippingCost).toBe(0);
    expect(pricing.total).toBe(2100);
  });

  it('keeps the shipping price for an offer without free shipping', () => {
    const pricing = price(
      offer({ offerId: 'offer-2', offerQuantity: 2, offerTotal: 1500, freeShipping: false }),
    );
    expect(pricing.isFreeShippingEligible).toBe(false);
    expect(pricing.effectiveShippingCost).toBe(70);
    expect(pricing.total).toBe(1570);
  });

  it('ignores a free-shipping offer saved for another product', () => {
    expect(price(offer({ productId: 'other' })).effectiveShippingCost).toBe(70);
  });
});

describe('quick order payload for a one-piece offer', () => {
  const submittedItem = async (freeShipping: boolean) => {
    const createOrder = vi
      .spyOn(storefrontApi, 'createOrder')
      .mockResolvedValue({ success: false, message: 'stop' } as any);
    const field = { enabled: true, required: true };
    const { result } = renderHook(
      () =>
        useQuickOrderFormSubmit({
          product: { id: 'prod-1', name: 'منتج', price: 800 },
          activeQuantityOffer: offer({
            offerId: 'offer-1',
            offerQuantity: 1,
            offerTotal: 800,
            unitPrice: 800,
            selections: [{}],
            freeShipping,
          }),
          customAttributeValues: {},
          customAttributes: [],
          isSelectionReady: true,
          effectiveFullNameField: field,
          effectivePhoneField: field,
          effectiveAlternatePhoneField: { enabled: false, required: false },
          effectiveGovernorateField: field,
          effectiveAddressField: field,
          resolvedFullName: 'اختبار',
          resolvedPhone: '01000000000',
          contactPhone: '01000000000',
          resolvedGovernorate: 'القاهرة',
          resolvedAddress: 'شارع الاختبار 1',
          resolvedAlternatePhone: '',
          attributeSummary: '',
          customAttributesSummary: '',
          walletTransferRef: '',
          effectiveShippingCost: 0,
          resolvedSubtotal: 800,
          total: 800,
          minimumOrder: { blocked: false },
          paymentMethod: 'cod',
          companyId: 'company-1',
          trackInitiateCheckoutEvent: () => undefined,
        } as any),
      { wrapper: MemoryRouter },
    );
    await act(() => result.current.handleSubmit());
    return (createOrder.mock.lastCall?.[0] as any).items[0];
  };

  it('tells the server about the offer when it is marked free shipping', async () => {
    expect((await submittedItem(true)).quantityOffer?.offerId).toBe('offer-1');
  });

  it('stays a plain product line when it is not', async () => {
    expect((await submittedItem(false)).quantityOffer).toBeFalsy();
  });
});
