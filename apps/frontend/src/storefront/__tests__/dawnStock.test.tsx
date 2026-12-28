// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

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

const mockState = vi.hoisted(() => ({
  products: [] as any[],
  product: null as any,
}));

vi.mock('../hooks/useProducts', () => ({
  useProducts: () => ({ products: mockState.products, isLoading: false }),
}));

vi.mock('../hooks/useProduct', () => ({
  useProduct: () => ({ product: mockState.product, isLoading: false }),
}));

import { DawnProductCard } from '../sections/dawn/DawnProductCard';
import { DawnShop } from '../sections/dawn/DawnShop';
import { DawnProduct } from '../sections/dawn/DawnProduct';
import { useCartStore } from '../store/useCartStore';

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });

const renderWithProviders = (
  ui: React.ReactElement,
  options: { initialEntries?: string[] } = {},
) => {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={options.initialEntries || ['/']}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
};

const product = (overrides: Record<string, any> = {}) => ({
  id: 'p1',
  name: 'منتج',
  description: '',
  price: 100,
  images: [],
  slug: 'p1',
  stock: 0,
  ...overrides,
});

const variant = (overrides: Record<string, any> = {}) => ({
  id: 'v1',
  price: 100,
  stock: 0,
  attributes: { Color: 'أحمر', Size: 'M' },
  ...overrides,
});

const renderDawnProduct = (current: any) => {
  mockState.product = current;
  mockState.products = [];
  return renderWithProviders(
    <Routes>
      <Route path="/product/:id" element={<DawnProduct />} />
    </Routes>,
    { initialEntries: ['/product/p1'] },
  );
};

describe('Dawn stock availability rule', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.products = [];
    mockState.product = null;
    useCartStore.setState({ items: [], isOpen: false });
    window.localStorage.setItem('maxp_storefront_lang', 'ar');
  });

  afterEach(() => {
    cleanup();
  });

  it('card: zero stock with trackInventory false is not sold out', () => {
    renderWithProviders(
      <DawnProductCard product={product({ stock: 0, trackInventory: false }) as any} />,
    );
    expect(screen.queryByText('نفدت الكمية')).toBeNull();
  });

  it('card: zero stock with allowBackorders true is not sold out', () => {
    renderWithProviders(
      <DawnProductCard product={product({ stock: 0, trackInventory: true, allowBackorders: true }) as any} />,
    );
    expect(screen.queryByText('نفدت الكمية')).toBeNull();
  });

  it('card: zero stock on an open pre-order is not sold out', () => {
    renderWithProviders(
      <DawnProductCard
        product={product({ stock: 0, trackInventory: true, isPreOrder: true }) as any}
      />,
    );
    expect(screen.queryByText('نفدت الكمية')).toBeNull();
  });

  it('card: tracked zero stock without backorder shows the sold-out badge', () => {
    renderWithProviders(
      <DawnProductCard product={product({ stock: 0, trackInventory: true }) as any} />,
    );
    expect(screen.getByText('نفدت الكمية')).toBeInTheDocument();
  });

  it('card: demoBadge sold-out stays sold out even when inventory is untracked', () => {
    renderWithProviders(
      <DawnProductCard
        product={product({ stock: 5, trackInventory: false, demoBadge: 'sold-out' }) as any}
      />,
    );
    expect(screen.getByText('نفدت الكمية')).toBeInTheDocument();
  });

  it('card: product stock 0 with variants stocked 0 and 5 is not sold out', () => {
    renderWithProviders(
      <DawnProductCard
        product={
          product({
            stock: 0,
            trackInventory: true,
            productVariants: [
              variant({ id: 'v1', stock: 0 }),
              variant({ id: 'v2', stock: 5, attributes: { Color: 'أزرق', Size: 'L' } }),
            ],
          }) as any
        }
      />,
    );
    expect(screen.queryByText('نفدت الكمية')).toBeNull();
  });

  it('card: product stock 0 with every variant at stock 0 is sold out', () => {
    renderWithProviders(
      <DawnProductCard
        product={
          product({
            stock: 0,
            trackInventory: true,
            productVariants: [
              variant({ id: 'v1', stock: 0 }),
              variant({ id: 'v2', stock: 0, attributes: { Color: 'أزرق', Size: 'L' } }),
            ],
          }) as any
        }
      />,
    );
    expect(screen.getByText('نفدت الكمية')).toBeInTheDocument();
  });

  it('card: every variant at stock 0 but one untracked variant is not sold out', () => {
    renderWithProviders(
      <DawnProductCard
        product={
          product({
            stock: 0,
            trackInventory: true,
            productVariants: [
              variant({ id: 'v1', stock: 0, trackInventory: false }),
              variant({ id: 'v2', stock: 0, attributes: { Color: 'أزرق', Size: 'L' } }),
            ],
          }) as any
        }
      />,
    );
    expect(screen.queryByText('نفدت الكمية')).toBeNull();
  });

  it('shop: in-stock filter keeps the untracked zero-stock product and hides the tracked zero-stock one', () => {
    mockState.products = [
      product({
        id: 'untracked',
        name: 'منتج غير متتبع',
        slug: 'untracked',
        stock: 0,
        trackInventory: false,
      }),
      product({
        id: 'tracked',
        name: 'منتج متتبع',
        slug: 'tracked',
        stock: 0,
        trackInventory: true,
      }),
    ];
    renderWithProviders(<DawnShop />);
    fireEvent.click(screen.getByText('متوفر', { selector: 'button' }));
    expect(screen.getByText('منتج غير متتبع')).toBeInTheDocument();
    expect(screen.queryByText('منتج متتبع')).toBeNull();
  });

  it('product: untracked zero-stock product can be added to the cart', () => {
    renderDawnProduct(product({ id: 'p1', stock: 0, trackInventory: false }));
    const addButton = screen.getByRole('button', { name: 'أضف للسلة' });
    expect(addButton).toBeEnabled();
    fireEvent.click(addButton);
    expect(useCartStore.getState().items).toHaveLength(1);
  });

  it('product: tracked zero-stock product shows a disabled sold-out button', () => {
    renderDawnProduct(product({ id: 'p1', stock: 0, trackInventory: true }));
    const soldOutButton = screen.getByRole('button', { name: 'نفدت الكمية' });
    expect(soldOutButton).toBeDisabled();
  });

  it('product: zero-stock variant that allows backorders stays enabled', () => {
    renderDawnProduct(
      product({
        id: 'p1',
        stock: 0,
        trackInventory: true,
        productVariants: [variant({ id: 'v1', stock: 0, allowBackorders: true })],
      }),
    );
    expect(screen.getByRole('button', { name: 'أضف للسلة' })).toBeEnabled();
  });

  it('product: colour/size combination no variant has stays disabled', () => {
    renderDawnProduct(
      product({
        id: 'p1',
        stock: 5,
        trackInventory: true,
        productVariants: [
          variant({ id: 'v1', stock: 5, attributes: { Color: 'أحمر', Size: 'M' } }),
          variant({
            id: 'v2',
            stock: 5,
            attributes: { Color: 'أزرق', Size: 'L' },
          }),
        ],
      }),
    );
    fireEvent.click(screen.getByText('L', { selector: 'button' }));
    expect(screen.getByRole('button', { name: 'نفدت الكمية' })).toBeDisabled();
  });
});
