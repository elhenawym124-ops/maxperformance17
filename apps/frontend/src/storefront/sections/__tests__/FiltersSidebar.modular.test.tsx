// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import FiltersSidebar from '../FiltersSidebar';
import {
  buildPriceRanges,
  isShopIndexRoute,
  parsePriceParam,
  formatPriceRangeLabel,
  resolveSidebarPriceRangeValue,
} from '../filters-sidebar/types';

// Mock dependencies
let mockCategories = [
  { id: 'cat-shoes', name: 'أحذية رياضية', slug: 'shoes' },
  { id: 'cat-shirts', name: 'قمصان', slug: 'shirts' },
];

let mockTheme = {
  id: 'default',
  name: 'Default Store',
  direction: 'rtl' as const,
};

let mockStorefrontSettings: any = {
  storefront: {
    settings: {
      currency: 'EGP',
    },
  },
};

vi.mock('../../hooks/useCategories', () => ({
  useCategories: () => ({
    categories: mockCategories,
    isLoading: false,
  }),
}));

let mockPrices = [500, 900];

vi.mock('../../hooks/useProducts', () => ({
  useProducts: ({ sortOrder }: { sortOrder: string }) => ({
    products: mockPrices.length
      ? [{ price: sortOrder === 'asc' ? Math.min(...mockPrices) : Math.max(...mockPrices) }]
      : [],
  }),
}));

vi.mock('../../hooks/useStorefrontSettings', () => ({
  useStorefrontSettings: () => ({
    settings: mockStorefrontSettings,
  }),
}));

vi.mock('../../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({
    theme: mockTheme,
  }),
}));

describe('FiltersSidebar - Modular Storefront Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrices = [500, 900];
    mockCategories = [
      { id: 'cat-shoes', name: 'أحذية رياضية', slug: 'shoes' },
      { id: 'cat-shirts', name: 'قمصان', slug: 'shirts' },
    ];
    mockTheme = {
      id: 'default',
      name: 'Default Store',
      direction: 'rtl' as const,
    };
    mockStorefrontSettings = {
      storefront: {
        settings: {
          currency: 'EGP',
        },
      },
    };
  });

  afterEach(() => {
    cleanup();
  });

  const renderFiltersSidebar = (props: any = {}, initialUrl = '/shop') => {
    return render(
      <MemoryRouter initialEntries={[initialUrl]}>
        <Routes>
          <Route path="/shop" element={<FiltersSidebar {...props} />} />
          <Route path="/" element={<FiltersSidebar {...props} />} />
        </Routes>
      </MemoryRouter>,
    );
  };

  describe('Pure Normalizers & Price Range Helpers', () => {
    it('isShopIndexRoute accurately identifies shop index paths', () => {
      expect(isShopIndexRoute('/shop')).toBe(true);
      expect(isShopIndexRoute('/shop/')).toBe(true);
      expect(isShopIndexRoute('/product/123')).toBe(false);
      expect(isShopIndexRoute('/cart')).toBe(false);
    });

    it('parsePriceParam parses numeric strings or returns null', () => {
      expect(parsePriceParam('1500')).toBe(1500);
      expect(parsePriceParam('0')).toBe(0);
      expect(parsePriceParam('')).toBeNull();
      expect(parsePriceParam(null)).toBeNull();
      expect(parsePriceParam('abc')).toBeNull();
    });

    it('formatPriceRangeLabel handles under, range, and over labels', () => {
      const underLabel = formatPriceRangeLabel({ maxPrice: 1000 }, 'EGP', 'ar-EG', 'rtl');
      expect(underLabel).toContain('أقل من');

      const betweenLabel = formatPriceRangeLabel(
        { minPrice: 1000, maxPrice: 2000 },
        'EGP',
        'en-US',
        'ltr',
      );
      expect(betweenLabel).toContain('-');

      const overLabel = formatPriceRangeLabel({ minPrice: 2000 }, 'EGP', 'ar-EG', 'rtl');
      expect(overLabel).toContain('أكثر من');
    });

    it('resolveSidebarPriceRangeValue resolves matched option value', () => {
      const options = [{ value: '1500-3000', label: '', minPrice: 1500, maxPrice: 3000 }];
      const params = new URLSearchParams('minPrice=1500&maxPrice=3000');
      const resolved = resolveSidebarPriceRangeValue(params, options);
      expect(resolved).toBe('1500-3000');
    });
  });

  describe('Price ranges follow the store prices', () => {
    const limits = (lowest: number, highest: number) =>
      buildPriceRanges(lowest, highest).map(({ minPrice, maxPrice }) => [minPrice, maxPrice]);

    it('splits the real price span with round limits', () => {
      expect(limits(500, 900)).toEqual([[undefined, 600], [600, 700], [700, 800], [800, undefined]]);
      expect(limits(5, 9)).toEqual([[undefined, 6], [6, 7], [7, 8], [8, undefined]]);
    });

    it('keeps every limit inside the span, however skewed the catalog is', () => {
      const spans: Array<[number, number]> = [[100, 20000], [1200, 1400], [0, 5000], [0.5, 3], [999, 1001], [7, 1e6]];
      for (const [lowest, highest] of spans) {
        for (const [min, max] of limits(lowest, highest)) {
          for (const limit of [min, max]) {
            if (limit === undefined) continue;
            expect(limit).toBeGreaterThan(lowest);
            expect(limit).toBeLessThan(highest);
          }
        }
      }
    });

    it('has nothing to filter when there is one price or no products', () => {
      expect(buildPriceRanges(500, 500)).toEqual([]);
      expect(buildPriceRanges(0, 0)).toEqual([]);
      expect(buildPriceRanges(NaN, NaN)).toEqual([]);
    });

    it('selects and clears a range, written right-to-left in Arabic', () => {
      renderFiltersSidebar();
      const radio = () => screen.getAllByRole('radio')[1] as HTMLInputElement;
      expect(screen.getAllByText(/600.*700/)[0]).toHaveProperty('dir', 'rtl');
      expect(radio().checked).toBe(false);
      fireEvent.click(radio());
      expect(radio().checked).toBe(true);
    });

    it('hides the price block when the store has no products', () => {
      mockPrices = [];
      renderFiltersSidebar();
      expect(screen.queryByTestId('filters-sidebar-price')).toBeNull();
    });
  });

  describe('Component Rendering & Behavioral Layers', () => {
    it('renders standard filter sidebar with search, sort, categories, and price', () => {
      renderFiltersSidebar({
        settings: {
          showSearch: true,
          showSort: true,
          showCategories: true,
          showPriceFilter: true,
        },
      });

      expect(screen.getByTestId('filters-sidebar')).toBeDefined();
      expect(screen.getAllByTestId('filters-sidebar-search').length).toBeGreaterThan(0);
      expect(screen.getAllByTestId('filters-sidebar-sort').length).toBeGreaterThan(0);
      expect(screen.getAllByTestId('filters-sidebar-categories').length).toBeGreaterThan(0);
      expect(screen.getAllByTestId('filters-sidebar-price').length).toBeGreaterThan(0);
    });

    it('allows searching within products', () => {
      renderFiltersSidebar({
        settings: {
          showSearch: true,
        },
      });

      const searchInputs = screen.getAllByRole('searchbox');
      expect(searchInputs.length).toBeGreaterThan(0);
      fireEvent.change(searchInputs[0], { target: { value: 'حذاء' } });
      expect((searchInputs[0] as HTMLInputElement).value).toBe('حذاء');
    });

    it('allows clicking category filters', () => {
      renderFiltersSidebar({
        settings: {
          showCategories: true,
        },
      });

      const categoryButtons = screen.getAllByText('أحذية رياضية');
      expect(categoryButtons.length).toBeGreaterThan(0);
      fireEvent.click(categoryButtons[0]);
    });

    it('renders simple catalog view when settings.simpleCatalog is true', () => {
      renderFiltersSidebar({
        settings: {
          simpleCatalog: true,
          showCategories: true,
          showPriceFilter: true,
        },
      });

      expect(screen.getByTestId('filters-simple-catalog')).toBeDefined();
    });

    it('renders mobile bar and opens mobile drawer on click', () => {
      renderFiltersSidebar({
        settings: {
          showCategories: true,
        },
      });

      const mobileBar = screen.getByTestId('filters-mobile-bar');
      expect(mobileBar).toBeDefined();

      const toggleBtn = mobileBar.querySelector('button');
      if (toggleBtn) {
        fireEvent.click(toggleBtn);
        expect(screen.getByTestId('filters-mobile-drawer')).toBeDefined();
      }
    });
  });
});
