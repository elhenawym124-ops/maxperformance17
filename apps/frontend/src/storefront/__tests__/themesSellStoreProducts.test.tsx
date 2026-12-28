// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { cleanup, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import StorefrontShell from '../StorefrontShell';
import { normalizeStorefrontThemeCommercePages } from '../themes/themeNormalization';
import { resolveStorefrontThemeFromPreset } from '../engine/themeResolverCore';
import { useCartStore } from '../store/useCartStore';
import type { StorefrontSectionConfig, StorefrontTheme } from '../types/theme.types';

/**
 * A theme can look finished and still sell nothing: three themes shipped as static
 * snapshots with demo products and their own cart. So every section a theme relies on
 * to list, sell or hold products is opened here against a store with one product.
 * A theme whose page has none of these sections fails the first group.
 */
const SELLING_SECTIONS = {
  shop: [
    'product-grid',
    'shop-product-grid',
    'featured-products',
    'ruff-product-grid',
    'azimuth-shop',
    'beyours-shop',
    'chantilly-shop',
    'dawn-shop',
    'expanse-shop',
    'floril-shop',
    'garderobe-shop',
    'kadence-shop',
    'luxury-fashion-shop',
    'motion-shop',
    'oceanwp-store-shop',
    'streamline-shop',
  ],
  pdp: [
    'product-info',
    'ruff-pdp',
    'azimuth-product',
    'chantilly-product',
    'dawn-product',
    'expanse-product',
    'floril-product',
    'garderobe-product',
    'kadence-product',
    'layali-product',
    'lines-beauty-product',
    'lines-product',
    'luxury-fashion-product',
    'motion-product',
    'oceanwp-store-product',
    'streamline-product',
    'woodmart-electronics-product',
  ],
  cart: ['cart-items', 'beyours-cart', 'chantilly-cart', 'expanse-cart', 'oceanwp-store-cart', 'ruff-cart'],
} as const;
type Page = keyof typeof SELLING_SECTIONS;
const PAGES = Object.keys(SELLING_SECTIONS) as Page[];

// Pages that do not sell the store's products today. Do not add a new theme here: fix its page.
const KNOWN_GAPS = [
  // zid-elegant-product is a static page of a demo laptop.
  'pdp tpl-049-oakline-furniture',
  // beyours-product takes the name and texts from its demo catalogue, also in the cart.
  'pdp tpl-033-skincare-derme-editorial',
  // No product list on these two shop pages, and a cart page with only the summary.
  'shop creative-portfolio',
  'shop dental-lab-elite',
  'cart fitting-room-studio',
];

const REBUILT = ['tpl-041-chroma-drop-mobiles', 'tpl-051-sadou-furniture', 'tpl-122-layan-beauty'];

const themes = Object.values(
  import.meta.glob<StorefrontTheme>('../themes/*.json', { eager: true, import: 'default' }),
).filter((theme) => theme?.pages?.home);
const themeById = (id: string) => themes.find((theme) => theme.id === id)!;

const pageTypes = new Map<string, string[]>();
for (const theme of themes) {
  const { pages } = resolveStorefrontThemeFromPreset({ themeId: theme.id }, structuredClone(theme), {
    normalizeTheme: normalizeStorefrontThemeCommercePages,
  });
  for (const page of PAGES) {
    const sections = (pages[page]?.sections || []) as Array<string | StorefrontSectionConfig>;
    pageTypes.set(
      `${page} ${theme.id}`,
      sections.map((section) => (typeof section === 'string' ? section : section.type)),
    );
  }
}
const sellingTypes = (page: Page, themeId: string) =>
  pageTypes
    .get(`${page} ${themeId}`)!
    .filter((type) => (SELLING_SECTIONS[page] as readonly string[]).includes(type));

describe('every theme sells from the store', () => {
  it.each(PAGES)('has a section on the %s page that uses the store', (page) => {
    const missing = themes
      .filter((theme) => sellingTypes(page, theme.id).length === 0)
      .map((theme) => `${page} ${theme.id}`);
    expect(missing.sort()).toEqual(KNOWN_GAPS.filter((gap) => gap.startsWith(`${page} `)).sort());
  });
});

describe('store product on the page', { timeout: 60000 }, () => {
  const companyId = 'company123';
  const product = {
    id: 'prod-7741',
    slug: 'store-only-jacket',
    name: 'جاكيت المتجر الوحيد',
    description: 'وصف',
    price: 1350,
    stock: 9,
    trackInventory: true,
    isActive: true,
    images: ['https://example.com/jacket.jpg'],
    category: { id: 'cat-1', name: 'جواكت', slug: 'jackets' },
    variants: [],
  };
  let themeId: string;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('storefront_companyId', companyId);
    useCartStore.setState({ isOpen: false, items: [] });
    // jsdom has no IntersectionObserver: report everything as on screen.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private readonly callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          this.callback(
            [{ isIntersecting: true, target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
        }
        unobserve() {}
        disconnect() {}
      },
    );
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const { pathname } = new URL(url, window.location.origin);
      const json = (payload: unknown) =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      if (pathname.endsWith(`/${themeId}.json`)) return json(themeById(themeId));
      if (pathname.endsWith('/public/storefront/settings')) {
        return json({
          success: true,
          data: {
            company: { id: companyId, name: 'Mock', slug: 'mock', currency: 'EGP', settings: {} },
            storefront: {
              themeId,
              settings: { storeName: 'Mock', currency: 'EGP' },
              storefrontFeatures: {},
            },
          },
        });
      }
      if (/\/products\/(store-only-jacket|prod-7741)$/.test(pathname)) {
        return json({ success: true, data: product });
      }
      if (pathname.endsWith('/products')) {
        return json({
          success: true,
          data: [product],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1, pages: 1 },
        });
      }
      return json({ success: true, data: [] });
    }) as typeof fetch;
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    useCartStore.setState({ items: [], isOpen: false });
  });

  const open = (path: string) =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}
      >
        <MemoryRouter initialEntries={[`/store${path}?companyId=${companyId}`]}>
          <Routes>
            <Route path="/store/*" element={<StorefrontShell />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  const main = () => document.querySelector('main') || document.body;
  const showsProduct = () =>
    waitFor(() => expect(main()).toHaveTextContent(product.name), { timeout: 20000 });

  // One theme per section, plus the three themes that used to be snapshots.
  const casesFor = (page: Page) => [
    ...SELLING_SECTIONS[page].map((type) => {
      const uses = (id: string) => sellingTypes(page, id)[0] === type;
      const theme = [themeById('modern-minimal'), ...themes].find((entry) => uses(entry.id));
      return [type, theme?.id ?? 'no theme uses it'] as const;
    }),
    ...REBUILT.map((id) => [sellingTypes(page, id)[0] ?? 'nothing', id] as const),
  ];

  it.each(casesFor('shop'))('%s lists it on the shop page (%s)', async (_type, id) => {
    themeId = id;
    open('/shop');
    await showsProduct();
  });

  it.each(casesFor('pdp'))('%s puts it in the store cart (%s)', async (_type, id) => {
    themeId = id;
    open(`/product/${product.slug}`);
    await showsProduct();
    const add = await waitFor(
      () => {
        const button = [...main().querySelectorAll('button')].find(
          (entry) =>
            !entry.disabled &&
            /(أضف|إضافة|ضيف|اضف).*(سلة|عربة|حقيبة)|add to (cart|bag)/i.test(
              `${entry.textContent} ${entry.getAttribute('aria-label') || ''}`,
            ),
        );
        expect(button).toBeDefined();
        return button!;
      },
      { timeout: 25000 },
    );
    await userEvent.setup().click(add);
    await waitFor(() =>
      expect(useCartStore.getState().items).toEqual([
        expect.objectContaining({ productId: product.id, name: product.name, quantity: 1 }),
      ]),
    );
  });

  it.each(casesFor('cart'))('%s shows it in the cart page (%s)', async (_type, id) => {
    themeId = id;
    useCartStore.setState({
      items: [
        { id: product.id, productId: product.id, name: product.name, price: 1350, basePrice: 1350, quantity: 1 },
      ],
    });
    open('/cart');
    await showsProduct();
  });
});
