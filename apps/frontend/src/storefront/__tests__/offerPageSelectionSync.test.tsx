// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import ProductInfo from '../sections/ProductInfo';
import QuantityOffersSection from '../sections/QuantityOffersSection';
import { useCartStore } from '../store/useCartStore';
import { usePdpSelectionStore } from '../store/usePdpSelectionStore';
import { useQuantityOfferSelectionStore } from '../store/useQuantityOfferSelectionStore';

const mockUseProduct = vi.hoisted(() => vi.fn());
const mockUseStorefrontSettings = vi.hoisted(() => vi.fn());
const mockUseStorefrontTheme = vi.hoisted(() => vi.fn());
const mockTrackStorefrontAppUsage = vi.hoisted(() => vi.fn());

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../hooks/useProduct', () => ({
  useProduct: mockUseProduct,
}));

vi.mock('../hooks/useStorefrontSettings', () => ({
  useStorefrontSettings: mockUseStorefrontSettings,
}));

vi.mock('../engine/ThemeProvider', () => ({
  useStorefrontTheme: mockUseStorefrontTheme,
}));

vi.mock('../hooks/useStorefrontFacebookTracking', () => ({
  useStorefrontFacebookTracking: () => ({
    trackAddToCartEvent: vi.fn(),
    trackViewContentEvent: vi.fn(),
  }),
}));

vi.mock('../hooks/useProductReviews', () => ({
  useProductReviews: () => ({
    reviews: [],
    totalReviews: 0,
    averageRating: 0,
    isLoading: false,
    refetch: vi.fn(),
  }),
}));

vi.mock('../sections/PdpQuickOrderPanel', () => ({
  __esModule: true,
  default: () => <div data-testid="pdp-quick-order-panel">Quick order panel</div>,
}));

vi.mock('../utils/appUsageTracking', () => ({
  trackStorefrontAppUsage: (...args: unknown[]) => mockTrackStorefrontAppUsage(...args),
}));

const syncProduct = {
  id: 'sync-product-1',
  name: 'Sync Shoe',
  slug: 'sync-shoe',
  description: '<p>سنيكرز للاختبار.</p>',
  price: 500,
  comparePrice: 500,
  images: ['/sync.png'],
  imageUrl: '/sync.png',
  stock: 10,
  metadata: {
    quantityOffers: [
      {
        id: 'offer-2',
        quantity: 2,
        unitPrice: 450,
        isActive: true,
      },
    ],
  },
  productVariants: [
    {
      id: 'v-black',
      name: 'أسود / M',
      price: 500,
      comparePrice: 500,
      stock: 10,
      attributes: {
        اللون: 'أسود',
        المقاس: 'M',
      },
    },
    {
      id: 'v-red',
      name: 'أحمر / M',
      price: 500,
      comparePrice: 500,
      stock: 10,
      attributes: {
        اللون: 'أحمر',
        المقاس: 'M',
      },
    },
  ],
};

const secondSyncProduct = {
  ...syncProduct,
  id: 'sync-product-2',
  name: 'Second Sync Shoe',
  slug: 'second-sync-shoe',
  metadata: {
    quantityOffers: [
      {
        id: 'offer-b-2',
        quantity: 2,
        unitPrice: 450,
        isActive: true,
      },
    ],
  },
  productVariants: [
    {
      id: 'v-blue',
      name: 'أزرق / M',
      price: 500,
      comparePrice: 500,
      stock: 10,
      attributes: {
        اللون: 'أزرق',
        المقاس: 'M',
      },
    },
    {
      id: 'v-green',
      name: 'أخضر / M',
      price: 500,
      comparePrice: 500,
      stock: 10,
      attributes: {
        اللون: 'أخضر',
        المقاس: 'M',
      },
    },
  ],
};

const storefrontSettings = {
  company: {
    id: 'company123',
    name: 'SYNC STORE',
    slug: 'sync-store',
    currency: 'EGP',
    settings: {},
  },
  storefront: {
    themeId: 'sync-store',
    settings: {
      storeName: 'SYNC STORE',
      currency: 'EGP',
    },
    apps: {
      'conversion-suite': {
        enabled: true,
        settings: {
          modules: {
            soldCounter: true,
            purchaseFomo: true,
            lowStockNotice: true,
            saleCountdown: true,
            estimatedDelivery: true,
          },
        },
      },
      'quantity-offers-pro': {
        enabled: true,
        settings: {
          modules: {
            renderOnProductPage: true,
          },
        },
      },
    },
  },
  storefrontSettings: {
    storeName: 'SYNC STORE',
    currency: 'EGP',
    designTokens: {},
    productPageShowCheckoutForm: true,
  },
};

// StandardBuybox only renders inline offers when replaceSelectors is on or for Ahmed Gad.
// ElessiMainBuybox (variant elessi-buybox) renders both the top selector and inline offers for a normal store.
const syncTheme = {
  id: 'sync-store',
  name: 'SYNC STORE',
  direction: 'rtl',
  tokens: {
    colors: {},
    typography: { direction: 'rtl' },
    shape: {},
  },
  header: { navigation: [], showSearch: true, showCart: true },
  footer: { navigation: [], socialLinks: {} },
  pages: {
    pdp: {
      sections: [
        { type: 'product-info', variant: 'elessi-buybox' },
        {
          type: 'quantity-offers',
          variant: 'stacked-cards',
          settings: {
            placement: 'inline-buybox',
          },
        },
        {
          type: 'pdp-checkout',
          settings: {
            placement: 'before-description',
            surfaceMode: 'merged-buybox',
          },
        },
      ],
    },
  },
};

const renderStorefrontTree = () => (
  <MemoryRouter initialEntries={['/store/products/sync-shoe?companyId=company123']}>
    <Routes>
      <Route path="/store/products/:id" element={<ProductInfo section={{ variant: 'elessi-buybox' }} />} />
    </Routes>
  </MemoryRouter>
);

const renderStorefront = () => render(renderStorefrontTree());

const getTopSelector = () => {
  const container = document.getElementById('storefront-buy-actions');
  if (!container) {
    throw new Error('Top variant selector not found');
  }
  return container;
};

const getOffersPanel = () => {
  const heading = screen.getByRole('heading', { level: 2, name: 'عروض الكميات' });
  const panel = heading.closest('section');
  if (!panel) {
    throw new Error('Quantity offers panel not found');
  }
  return panel;
};

const getSelectedColorLabel = (root: HTMLElement) => {
  const labels = Array.from(root.querySelectorAll('label'));
  const colorLabel = labels.find((label) => (label.textContent || '').includes('اللون'));
  return colorLabel?.textContent || '';
};

const colorOf = (selection?: Record<string, string> | null) =>
  selection?.['Color'] ??
  selection?.['اللون'] ??
  selection?.['color'] ??
  selection?.['لون'];

const offerSelectionColorAt = (index: number) => {
  const selection = useQuantityOfferSelectionStore.getState().selection;
  return colorOf(selection?.selections[index]);
};

const waitForInitialPageSelection = async () => {
  await waitFor(() => {
    expect(usePdpSelectionStore.getState().selection?.productId).toBe(syncProduct.id);
    expect(usePdpSelectionStore.getState().selection?.variantId).toBe('v-black');
    expect(document.getElementById('storefront-buy-actions')).toBeTruthy();
  });
};

const chooseTwoPieceOffer = async (user: ReturnType<typeof userEvent.setup>) => {
  const panel = getOffersPanel();
  await user.click(within(panel).getByRole('button', { name: /اشتري 2/ }));
  await waitFor(() => {
    const selection = useQuantityOfferSelectionStore.getState().selection;
    expect(selection?.offerId).toBe('offer-2');
    expect(selection?.offerQuantity).toBe(2);
    expect(selection?.selections).toHaveLength(2);
  });
};

describe('offer and page selection sync', () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    useCartStore.setState({ items: [], isOpen: false });
    usePdpSelectionStore.getState().resetSelection();
    useQuantityOfferSelectionStore.getState().resetSelection();

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    mockUseProduct.mockReturnValue({
      product: syncProduct,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
    mockUseStorefrontSettings.mockReturnValue({
      settings: storefrontSettings,
      isLoading: false,
      error: null,
      previewThemeId: null,
    });
    mockUseStorefrontTheme.mockReturnValue({ theme: syncTheme });
  });

  afterEach(() => {
    cleanup();
  });

  it('colour picked in the top selector becomes red in the offers and the page selection', async () => {
    const user = userEvent.setup();
    renderStorefront();
    await waitForInitialPageSelection();

    await user.click(
      within(getTopSelector()).getByRole('button', { name: 'اختر اللون أحمر' }),
    );

    await waitFor(() => {
      expect(offerSelectionColorAt(0)).toBe('أحمر');
    });
    await waitFor(() => {
      expect(usePdpSelectionStore.getState().selection?.variantId).toBe('v-red');
    });
  });

  it('colour picked in piece 1 of the panel updates the top selector, the page, and sticky add to cart', async () => {
    const user = userEvent.setup();
    renderStorefront();
    await waitForInitialPageSelection();

    const panel = getOffersPanel();
    await user.click(
      within(panel).getByRole('button', { name: 'اختر اللون أحمر' }),
    );

    await waitFor(() => {
      expect(getSelectedColorLabel(getTopSelector())).toContain('أحمر');
    });
    await waitFor(() => {
      expect(usePdpSelectionStore.getState().selection?.variantId).toBe('v-red');
    });

    act(() => {
      window.dispatchEvent(
        new CustomEvent('storefront:sticky-add-to-cart', {
          detail: { productId: syncProduct.id },
        }),
      );
    });

    await waitFor(() => {
      expect(useCartStore.getState().items.some((item) => item.variantId === 'v-red')).toBe(true);
    });
  });

  it('keeps piece 2 independent while piece 1 follows the top selector', async () => {
    const user = userEvent.setup();
    renderStorefront();
    await waitForInitialPageSelection();
    await chooseTwoPieceOffer(user);

    const panel = getOffersPanel();
    const panelRedButtons = within(panel).getAllByRole('button', { name: 'اختر اللون أحمر' });
    expect(panelRedButtons).toHaveLength(2);

    await user.click(panelRedButtons[1]!);

    await waitFor(() => {
      expect(offerSelectionColorAt(1)).toBe('أحمر');
    });
    expect(offerSelectionColorAt(0)).toBe('أسود');
    await waitFor(() => {
      expect(usePdpSelectionStore.getState().selection?.variantId).toBe('v-black');
    });

    await user.click(
      within(getTopSelector()).getByRole('button', { name: 'اختر اللون أحمر' }),
    );

    await waitFor(() => {
      expect(offerSelectionColorAt(0)).toBe('أحمر');
    });
    await waitFor(() => {
      expect(usePdpSelectionStore.getState().selection?.variantId).toBe('v-red');
    });
    expect(offerSelectionColorAt(1)).toBe('أحمر');

    await user.click(
      within(getTopSelector()).getByRole('button', { name: 'اختر اللون أسود' }),
    );

    await waitFor(() => {
      expect(offerSelectionColorAt(0)).toBe('أسود');
    });
    await waitFor(() => {
      expect(usePdpSelectionStore.getState().selection?.variantId).toBe('v-black');
    });
    expect(offerSelectionColorAt(1)).toBe('أحمر');
  });

  it('keeps the page unitPrice at 900 for the 2-piece offer after piece 1 colour changes from either selector', async () => {
    const user = userEvent.setup();
    renderStorefront();
    await waitForInitialPageSelection();
    await chooseTwoPieceOffer(user);

    await waitFor(() => {
      expect(usePdpSelectionStore.getState().selection?.unitPrice).toBe(900);
    });

    const panel = getOffersPanel();
    const pieceOneRed = within(panel).getAllByRole('button', { name: 'اختر اللون أحمر' })[0]!;
    await user.click(pieceOneRed);

    await waitFor(() => {
      expect(usePdpSelectionStore.getState().selection?.variantId).toBe('v-red');
    });
    expect(usePdpSelectionStore.getState().selection?.unitPrice).toBe(900);

    await user.click(
      within(getTopSelector()).getByRole('button', { name: 'اختر اللون أسود' }),
    );

    await waitFor(() => {
      expect(usePdpSelectionStore.getState().selection?.variantId).toBe('v-black');
    });
    expect(usePdpSelectionStore.getState().selection?.unitPrice).toBe(900);
  });

  it('starts both selections on the new product first colour after moving to another product', async () => {
    const user = userEvent.setup();
    const view = renderStorefront();
    await waitForInitialPageSelection();

    await user.click(
      within(getTopSelector()).getByRole('button', { name: 'اختر اللون أحمر' }),
    );
    await waitFor(() => {
      expect(usePdpSelectionStore.getState().selection?.variantId).toBe('v-red');
    });

    mockUseProduct.mockReturnValue({
      product: secondSyncProduct,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
    view.rerender(renderStorefrontTree());

    await waitFor(() => {
      expect(usePdpSelectionStore.getState().selection?.productId).toBe(secondSyncProduct.id);
      expect(usePdpSelectionStore.getState().selection?.variantId).toBe('v-blue');
    });
    await waitFor(() => {
      const selection = useQuantityOfferSelectionStore.getState().selection;
      expect(selection?.productId).toBe(secondSyncProduct.id);
      expect(colorOf(selection?.selections[0])).toBe('أزرق');
    });
    await waitFor(() => {
      expect(getSelectedColorLabel(getTopSelector())).toContain('أزرق');
      expect(getSelectedColorLabel(getOffersPanel())).toContain('أزرق');
    });
    expect(getSelectedColorLabel(getTopSelector())).not.toContain('أحمر');
  });

  it('does not crash the offers section while the product is still loading', () => {
    usePdpSelectionStore.getState().resetSelection();
    mockUseProduct.mockReturnValue({
      product: undefined,
      isLoading: true,
      error: null,
      refetch: vi.fn(),
    });

    expect(() =>
      render(
        <MemoryRouter>
          <QuantityOffersSection />
        </MemoryRouter>,
      ),
    ).not.toThrow();
  });
});
