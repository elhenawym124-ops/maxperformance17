// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import CartUpsellHost from '../components/CartUpsellHost';
import { useCartStore } from '../store/useCartStore';

// What a store that never edited these texts has saved.
const copy = {
  cartUpsellBadge: 'Upsell',
  cartUpsellTitle: 'Continue building your order',
  cartUpsellDescription:
    'These storefront suggestions are powered by the conversion app inside the cart drawer.',
  crossSellTitle: 'Cross Sell',
};
const saved = vi.hoisted(() => ({ copy: {} as Record<string, string> }));

vi.mock('../../utils/storefrontApi', () => ({
  storefrontFetch: vi.fn(async () => ({ data: [{ id: 'p2', name: 'Prayer Dress', slug: 'p2', price: 500, images: [] }] })),
}));
vi.mock('../utils/appUsageTracking', () => ({ trackStorefrontAppUsage: vi.fn(async () => undefined) }));
vi.mock('../hooks/useStorefrontSettings', () => ({
  useStorefrontSettings: () => ({
    settings: {
      company: { currency: 'EGP' },
      storefront: {
        settings: { currency: 'EGP' },
        apps: {
          'conversion-suite': { enabled: true, isActive: true, settings: { modules: { crossSell: true }, copy: saved.copy } },
        },
      },
    },
  }),
}));
vi.mock('../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({ theme: { id: 'hayah-modest-eg', direction: 'ltr' } }),
}));
vi.mock('../i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n')>()),
  useStorefrontLocale: () => ({ locale: 'en', direction: 'ltr' }),
}));

const renderCart = (texts: Record<string, string>) => {
  saved.copy = texts;
  return render(
    <MemoryRouter>
      <CartUpsellHost open layout="inline" />
    </MemoryRouter>,
  );
};

describe('cart suggestions in English', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    useCartStore.setState({ items: [{ id: 'p1', productId: 'p1', name: 'Aisha Abaya', price: 800, quantity: 1 }] });
  });

  it('shows shopper copy instead of the old app defaults', async () => {
    const { container } = renderCart(copy);

    expect(await screen.findByText('Prayer Dress')).toBeInTheDocument();
    expect(screen.getByText('Picked for you')).toBeInTheDocument();
    expect(screen.getByText('Add a few extra picks before checkout.')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/upsell|cross sell|conversion app/i);
  });

  it('keeps the texts the merchant wrote', async () => {
    renderCart({ ...copy, cartUpsellDescription: 'Free shipping from 3 pieces.' });

    expect(await screen.findByText('Free shipping from 3 pieces.')).toBeInTheDocument();
  });
});
