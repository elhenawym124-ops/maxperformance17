// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

// Bypass persist middleware in jsdom unit tests to eliminate Node 26 experimental localStorage collision
vi.mock('zustand/middleware', async (importOriginal) => {
  const actual = await importOriginal<typeof import('zustand/middleware')>();
  return {
    ...actual,
    persist: (config: any) => (set: any, get: any, api: any) => config(set, get, api),
  };
});

const { mockTheme } = vi.hoisted(() => ({
  mockTheme: {
    current: {
      id: 'modern-minimal',
      defaultLocale: 'ar',
      direction: 'rtl',
      header: {},
      footer: {},
    } as any,
  },
}));

vi.mock('../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({ theme: mockTheme.current }),
}));

vi.mock('../hooks/useStorefrontSettings', () => ({
  useStorefrontSettings: () => ({
    settings: {
      company: { id: 'comp-xyz', currency: 'EGP' },
      storefront: {
        settings: { currency: 'EGP' },
        apps: {
          'conversion-suite': {
            enabled: true,
            settings: {
              modules: { freeShippingBar: true },
              thresholds: { freeShippingAmount: 500 },
              ui: { barPosition: 'top' },
              general: { attachToThemeShell: true },
              copy: {},
            },
          },
        },
      },
    },
    isLoading: false,
  }),
}));

vi.mock('../hooks/useCheckoutShippingQuote', () => ({
  useCheckoutShippingQuote: () => ({
    shippingCost: 0,
    freeShippingDiscount: 0,
    shippingMessage: '',
    isShippingLoading: false,
    trimmedGovernorate: '',
    freeShippingActive: false,
  }),
}));

vi.mock('../hooks/useProducts', () => ({
  useProducts: () => ({ products: [], isLoading: false }),
}));

vi.mock('../utils/appUsageTracking', () => ({
  trackStorefrontAppUsage: vi.fn(async () => undefined),
}));

vi.mock('../../utils/storefrontApi', () => ({
  storefrontApi: new Proxy(
    {},
    {
      get: () => vi.fn().mockResolvedValue({ success: false, data: null }),
    },
  ),
  storefrontFetch: vi.fn().mockResolvedValue({ success: false, data: [] }),
  getStorefrontScope: () => 'test-co',
  getCompanyId: () => 'test-co',
}));

import { useCartStore } from '../store/useCartStore';
import { useCheckoutStore } from '../store/useCheckoutStore';
import OceanwpStoreCart from '../sections/oceanwp-store/OceanwpStoreCart';
import OceanwpStoreCheckout from '../sections/oceanwp-store/OceanwpStoreCheckout';
import { OceanwpStoreHeader } from '../sections/oceanwp-store/OceanwpStoreHeader';
import KadenceCheckout from '../sections/kadence/KadenceCheckout';
import FreeShippingBar from '../components/FreeShippingBar';
import GroceryHeader from '../components/header/subheaders/GroceryHeader';
import PharmacyHeader from '../components/header/subheaders/PharmacyHeader';
import CartUpsellHost from '../components/CartUpsellHost';

const cartItem = {
  id: 'item-1',
  productId: 'prod-1',
  name: 'Item',
  price: 185,
  basePrice: 185,
  quantity: 2,
  attributes: {},
  volumeDiscounts: [
    {
      id: 't',
      minQuantity: 2,
      maxQuantity: null,
      discountType: 'fixed' as const,
      discountValue: 15,
      isActive: true,
    },
  ],
};

const normalizeDigits = (text: string | null | undefined): string =>
  (text || '')
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => {
      const code = digit.charCodeAt(0);
      const offset = code >= 0x06f0 ? 0x06f0 : 0x0660;
      return String(code - offset);
    })
    .replace(/,/g, '');

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });

const renderWithProviders = (ui: React.ReactElement, initialEntries: string[] = ['/']) => {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
};

const headerController = (overrides: Record<string, any> = {}) =>
  ({
    theme: { id: 'tpl-057-baqala-grocery', defaultLocale: 'ar', header: {}, footer: {} },
    settings: {},
    location: { pathname: '/', search: '', hash: '', state: null, key: 'test' },
    brandName: 'Store',
    displayStoreName: 'Store',
    logoUrl: null,
    logoWidth: 130,
    pathname: '/',
    search: '',
    navigation: [],
    currency: 'EGP',
    announcementText: '',
    totalItems: 2,
    showSearch: false,
    searchOpen: false,
    setSearchOpen: vi.fn(),
    mobileMenuOpen: false,
    setMobileMenuOpen: vi.fn(),
    setQuery: vi.fn(),
    query: '',
    results: [],
    isLoading: false,
    closeSearchOverlay: vi.fn(),
    moreResultsPath: '',
    brandHomeLinkProps: { to: '/' },
    isActive: () => false,
    ...overrides,
  }) as any;

describe('theme cart screens show discounted prices (part B)', () => {
  beforeEach(() => {
    cleanup();
    mockTheme.current = {
      id: 'modern-minimal',
      defaultLocale: 'ar',
      direction: 'rtl',
      header: {},
      footer: {},
    };
    useCartStore.setState({ items: [cartItem as any] as any, isOpen: false });
    useCheckoutStore.setState({
      formData: {
        customerName: '',
        email: '',
        phone: '',
        address: '',
        city: '',
        governorate: '',
      },
      paymentMethod: 'cod',
      appliedCoupon: null,
      pendingCouponCode: null,
      tierProgress: null,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('OceanwpStoreCart shows unit 170 and subtotal 340, never 185/370', () => {
    const { container } = renderWithProviders(<OceanwpStoreCart />, ['/cart']);
    const text = normalizeDigits(container.textContent);
    expect(text).toContain('170');
    expect(text).toContain('340');
    expect(text).not.toContain('185');
    expect(text).not.toContain('370');
  });

  it('OceanwpStoreCheckout shows line total 340, never 370', () => {
    const { container } = renderWithProviders(<OceanwpStoreCheckout />, ['/checkout']);
    const text = normalizeDigits(container.textContent);
    expect(text).toContain('340');
    expect(text).not.toContain('370');
  });

  it('OceanwpStoreHeader shows mini-cart unit 170 and subtotal 340, never 185/370', () => {
    const { container } = renderWithProviders(
      <OceanwpStoreHeader controller={headerController({ theme: { id: 'tpl-124-oceanwp-store', defaultLocale: 'ar', header: {}, footer: {} } })} />,
      ['/'],
    );
    const text = normalizeDigits(container.textContent);
    expect(text).toContain('170');
    expect(text).toContain('340');
    expect(text).not.toContain('185');
    expect(text).not.toContain('370');
  });

  it('KadenceCheckout shows unit 170, never 185/370', () => {
    const { container } = renderWithProviders(<KadenceCheckout />, ['/checkout']);
    const text = normalizeDigits(container.textContent);
    expect(text).toContain('170');
    expect(text).not.toContain('185');
    expect(text).not.toContain('370');
  });

  it('FreeShippingBar uses subtotal 340, never 370', () => {
    const { container } = renderWithProviders(<FreeShippingBar />, ['/']);
    const text = normalizeDigits(container.textContent);
    expect(text).toContain('340');
    expect(text).not.toContain('370');
  });

  it('GroceryHeader shows cart total 340, never 370', () => {
    const { container } = renderWithProviders(<GroceryHeader controller={headerController()} />, ['/']);
    const text = normalizeDigits(container.textContent);
    expect(text).toContain('340');
    expect(text).not.toContain('370');
  });

  it('PharmacyHeader shows cart total 340, never 370', () => {
    const { container } = renderWithProviders(<PharmacyHeader controller={headerController()} />, ['/']);
    const text = normalizeDigits(container.textContent);
    expect(text).toContain('340');
    expect(text).not.toContain('370');
  });

  it('CartUpsellHost shows effective unit price 170, never 185 or 370', async () => {
    mockTheme.current = {
      id: 'khemet-luxe-eg',
      defaultLocale: 'ar',
      direction: 'rtl',
      header: {},
      footer: {},
    };
    useCartStore.setState({ items: [cartItem as any] as any, isOpen: true });

    const { container } = renderWithProviders(<CartUpsellHost open />, ['/product/prod-1']);

    await screen.findByTestId('khemet-cart-conversion-nudges');
    await waitFor(() => {
      expect(normalizeDigits(container.textContent)).toContain('170');
    });
    const text = normalizeDigits(container.textContent);
    expect(text).not.toContain('185');
    expect(text).not.toContain('370');
  });
});
