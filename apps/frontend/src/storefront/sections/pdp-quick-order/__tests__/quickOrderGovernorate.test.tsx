/** @vitest-environment jsdom */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PdpQuickOrderForm from '../../PdpQuickOrderForm';
import { useCheckoutStore } from '../../../store/useCheckoutStore';
import { storefrontApi } from '../../../../utils/storefrontApi';

vi.mock('../../../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({ theme: { id: 'default', direction: 'rtl', tokens: { colors: {} } } }),
}));

vi.mock('../../../hooks/useStorefrontSettings', () => ({
  useStorefrontSettings: () => ({
    settings: {
      company: { id: 'comp-123', currency: 'EGP' },
      storefront: { settings: { currency: 'EGP', designTokens: {} } },
    },
  }),
}));

vi.mock('../../../hooks/useStorefrontFacebookTracking', () => ({
  useStorefrontFacebookTracking: () => ({
    trackAddToCartEvent: vi.fn(),
    trackInitiateCheckoutEvent: vi.fn(),
  }),
}));

vi.mock('../../../hooks/useIpGovernorateDetection', () => ({
  useIpGovernorateDetection: () => undefined,
}));

const product = { id: 'prod-1', name: 'تيشيرت', price: 450, stock: 20, hasVariants: false };

const field = (name: string) =>
  document.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)!;
const fill = (name: string, value: string) =>
  fireEvent.change(field(name), { target: { name, value } });

describe('quick order governorate', () => {
  let calculateShipping: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    sessionStorage.clear();
    useCheckoutStore.getState().resetCheckout();
    calculateShipping = vi
      .spyOn(storefrontApi, 'calculateShipping')
      .mockResolvedValue({ success: true, data: { price: 65 } } as never);
    render(
      <MemoryRouter>
        <PdpQuickOrderForm product={product as never} />
      </MemoryRouter>,
    );
    act(() => useCheckoutStore.getState().prefillFromIp('Alexandria', 'الإسكندرية'));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('keeps the IP guess while the address names no governorate', () => {
    fill('address', 'شارع النصر عمارة 5');
    expect(field('governorate').value).toBe('Alexandria');
  });

  // No wait: the order can be sent right after the address, the last field.
  it('uses the governorate in the typed address at once, for the order and its shipping price', async () => {
    fill('address', 'محافظة الغربية زفتى');
    expect(field('governorate').value).toBe('Gharbia');
    await waitFor(() =>
      expect(calculateShipping).toHaveBeenLastCalledWith('Gharbia', 'comp-123', expect.anything()),
    );
  });

  it('follows the address while it is still being typed', () => {
    fill('address', 'قنا');
    expect(field('governorate').value).toBe('Qena');
    fill('address', 'قناة السويس شارع 5');
    fill('address', 'المنصورة شارع قناة السويس');
    expect(field('governorate').value).toBe('Dakahlia');
  });

  it('never replaces the governorate the customer picked', () => {
    fill('governorate', 'Giza');
    fill('address', 'محافظة الغربية زفتى');
    expect(field('governorate').value).toBe('Giza');

    fill('governorate', 'Alexandria');
    expect(field('governorate').value).toBe('Alexandria');
  });

  it('shows a governorate the checkout saved in its own spelling', () => {
    act(() => useCheckoutStore.getState().updateFormData({ governorate: 'Menofia' }));
    expect(field('governorate').value).toBe('Monufia');
  });
});
