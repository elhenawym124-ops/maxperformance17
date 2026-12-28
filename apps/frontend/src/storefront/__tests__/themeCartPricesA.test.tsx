// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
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

vi.mock('../hooks/useStorefrontSettings', () => ({
  useStorefrontSettings: () => ({
    settings: {
      company: { id: 'comp-xyz', currency: 'EGP' },
      storefront: { settings: { currency: 'EGP' } },
    },
    isLoading: false,
  }),
}));

vi.mock('../hooks/useCheckoutShippingQuote', () => ({
  useCheckoutShippingQuote: () => ({
    shippingCost: 0,
    shippingMessage: '',
    isShippingLoading: false,
    freeShippingActive: false,
    freeShippingDiscount: 0,
    trimmedGovernorate: '',
  }),
}));

vi.mock('../hooks/useMinimumOrderSettings', () => ({
  useMinimumOrderSettings: () => ({
    settings: null,
    isLoading: false,
    enabled: false,
    blocked: false,
    amount: 0,
    remaining: 0,
    progress: 0,
    message: '',
  }),
}));

vi.mock('../hooks/useProducts', () => ({
  useProducts: () => ({ products: [], isLoading: false }),
}));

vi.mock('../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({
    theme: { id: 'chantilly', defaultLocale: 'en', direction: 'ltr', pages: {} },
  }),
}));

vi.mock('../sections/CheckoutForm', () => ({
  default: () => null,
  CheckoutForm: () => null,
}));

vi.mock('../sections/PaymentSection', () => ({
  default: () => null,
  PaymentSection: () => null,
}));

import { BeyoursCart } from '../sections/beyours/BeyoursCart';
import { BeyoursCheckout } from '../sections/beyours/BeyoursCheckout';
import { ChantillyCart } from '../sections/chantilly/ChantillyCart';
import { ChantillyCheckout } from '../sections/chantilly/ChantillyCheckout';
import { ChantillyHeader } from '../sections/chantilly/ChantillyHeader';
import ExpanseCart from '../sections/expanse/ExpanseCart';
import { RuffCart } from '../sections/ruff/RuffCart';
import { useCartStore } from '../store/useCartStore';
import { useCheckoutStore } from '../store/useCheckoutStore';

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });

const renderWithProviders = (ui: React.ReactElement) => {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
};

const CART_ITEM = {
  id: 'item-1',
  productId: 'prod-1',
  name: 'Item',
  price: 185,
  basePrice: 185,
  quantity: 2,
  attributes: {},
  volumeDiscounts: [
    { id: 't', minQuantity: 2, maxQuantity: null, discountType: 'fixed', discountValue: 15, isActive: true },
  ],
};

const normalise = (text: string) =>
  text
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٬,]/g, '')
    .replace(/٫/g, '.');

const expectDiscountedNumbers = (container: HTMLElement) => {
  const text = normalise(container.textContent || '');
  expect(text).toContain('340');
  expect(text).not.toContain('370');
};

const headerController = () => ({
  location: { pathname: '/', search: '', hash: '', state: null, key: 'default' },
  mobileMenuOpen: false,
  setMobileMenuOpen: vi.fn(),
  showSearch: false,
  searchOpen: false,
  setSearchOpen: vi.fn(),
  closeSearchOverlay: vi.fn(),
  query: '',
  setQuery: vi.fn(),
  results: [],
  isLoading: false,
  moreResultsPath: '/shop',
  brandHomeLinkProps: {},
  displayStoreName: 'Test Store',
  displayLogoUrl: null,
  totalItems: 2,
}) as any;

describe('Theme cart screens show discounted prices (part A)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCartStore.setState({ items: [CART_ITEM as any], isOpen: false });
    useCheckoutStore.setState({
      appliedCoupon: null,
      pendingCouponCode: null,
      tierProgress: null,
      paymentMethod: 'cod',
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('BeyoursCart shows the discounted line total and subtotal', () => {
    const { container } = renderWithProviders(<BeyoursCart />);
    expectDiscountedNumbers(container);
  });

  it('BeyoursCheckout shows the discounted unit price, line total and subtotal', () => {
    const { container } = renderWithProviders(<BeyoursCheckout />);
    expectDiscountedNumbers(container);
    expect(normalise(container.textContent || '')).toContain('170');
  });

  it('ChantillyCart shows the discounted unit price, line total and subtotal', () => {
    const { container } = renderWithProviders(<ChantillyCart />);
    expectDiscountedNumbers(container);
    expect(normalise(container.textContent || '')).toContain('170');
  });

  it('ChantillyCheckout shows the discounted line total and subtotal', () => {
    const { container } = renderWithProviders(<ChantillyCheckout />);
    expectDiscountedNumbers(container);
  });

  it('ChantillyHeader cart drawer shows the discounted line total and subtotal', () => {
    const { container } = renderWithProviders(<ChantillyHeader controller={headerController()} />);
    expectDiscountedNumbers(container);
  });

  it('ExpanseCart shows the discounted line total and subtotal', () => {
    const { container } = renderWithProviders(<ExpanseCart />);
    expectDiscountedNumbers(container);
  });

  it('RuffCart shows the discounted unit price and subtotal', () => {
    const { container } = renderWithProviders(<RuffCart />);
    expectDiscountedNumbers(container);
    expect(normalise(container.textContent || '')).toContain('170');
  });
});
