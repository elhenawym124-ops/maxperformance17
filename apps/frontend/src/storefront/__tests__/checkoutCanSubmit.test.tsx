// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import StorefrontShell from '../StorefrontShell';
import { normalizeStorefrontThemeCommercePages } from '../themes/themeNormalization';
import { resolveStorefrontThemeFromPreset } from '../engine/themeResolverCore';
import { useCartStore } from '../store/useCartStore';
import { useCheckoutStore } from '../store/useCheckoutStore';
import type { StorefrontSectionConfig, StorefrontTheme } from '../types/theme.types';

type Section = string | StorefrontSectionConfig;

const themeFiles = import.meta.glob<StorefrontTheme>('../themes/*.json', {
  eager: true,
  import: 'default',
});
const themes = Object.values(themeFiles).filter((theme) => theme?.pages?.home);

// Sections that submit the order. The four full-page ones render PaymentSection themselves.
const SUBMITTING_SECTIONS = [
  'payment',
  'kadence-checkout',
  'beyours-checkout',
  'oceanwp-store-checkout',
  'chantilly-checkout',
];

const typesOf = (sections: Section[] | undefined) =>
  (sections || []).map((section) => (typeof section === 'string' ? section : section.type));

const checkoutTypes = (theme: StorefrontTheme, input?: Record<string, unknown>) =>
  typesOf(
    resolveStorefrontThemeFromPreset({ themeId: theme.id, ...input }, structuredClone(theme), {
      normalizeTheme: normalizeStorefrontThemeCommercePages,
    }).pages.checkout?.sections,
  );

const themeById = (id: string) => themes.find((theme) => theme.id === id)!;

describe('every theme can submit an order from /checkout', () => {
  it('finds the theme files', () => {
    expect(themes.length).toBeGreaterThan(200);
  });

  it.each(
    themes
      .filter((theme) => theme.pages.checkout)
      .map((theme) => [theme.id, theme] as const),
  )('%s has exactly one section that submits', (_id, theme) => {
    const submitting = checkoutTypes(theme).filter((type) => SUBMITTING_SECTIONS.includes(type));
    expect(submitting).toHaveLength(1);
  });

  it('puts the added payment section after the form and before the summary, in the same look', () => {
    const { pages } = normalizeStorefrontThemeCommercePages(
      structuredClone(themeById('women-fashion-bazaar')),
    );
    expect(typesOf(pages.checkout.sections)).toEqual([
      'cart-items',
      'checkout-form',
      'payment',
      'order-summary',
    ]);
    expect(pages.checkout.sections[2]).toMatchObject({ variant: 'market-payment' });
  });

  it.each([
    ['a saved layout without payment', ['checkout-form', 'order-summary']],
    ['a saved empty layout', []],
  ])('covers %s', (_label, sections) => {
    const types = checkoutTypes(themeById('modern-minimal'), {
      designTokens: { pageOverrides: { checkout: { sections } } },
    });
    expect(types).toContain('checkout-form');
    expect(types.filter((type) => type === 'payment')).toHaveLength(1);
  });

  it.each(['spark-app', 'layan-app'])(
    'opens the theme pages for a store that saved the removed %s demo',
    (type) => {
      const theme = themeById('modern-minimal');
      const { pages } = resolveStorefrontThemeFromPreset(
        {
          themeId: theme.id,
          designTokens: {
            pageOverrides: {
              home: { sections: [{ type }, 'hero-banner'] },
              checkout: { sections: [{ type, settings: { page: 'checkout' } }] },
            },
          },
        },
        structuredClone(theme),
        { normalizeTheme: normalizeStorefrontThemeCommercePages },
      );
      expect(typesOf(pages.home.sections)).toEqual(['hero-banner']);
      expect(typesOf(pages.checkout.sections)).toEqual(checkoutTypes(theme));
    },
  );

  it('does not add a second payment section when it is nested in a container', () => {
    const types = checkoutTypes(themeById('modern-minimal'), {
      designTokens: {
        pageOverrides: {
          checkout: {
            sections: [
              { type: 'container', children: [{ type: 'checkout-form' }, { type: 'payment' }] },
            ],
          },
        },
      },
    });
    expect(types).not.toContain('payment');
  });
});

describe('checkout confirm button', () => {
  const companyId = 'company123';
  let orders: Array<Record<string, unknown>>;
  let themeId: string;

  beforeEach(() => {
    orders = [];
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('storefront_companyId', companyId);
    useCheckoutStore.getState().resetCheckout();
    useCartStore.setState({
      isOpen: false,
      items: [
        {
          id: 'tee-001',
          productId: 'tee-001',
          name: 'Atlas Tee',
          price: 1350,
          basePrice: 1350,
          quantity: 1,
        },
      ],
    });

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const requestUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const { pathname } = new URL(requestUrl, window.location.origin);
      const json = (payload: unknown) =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });

      if (pathname.endsWith(`/${themeId}.json`)) {
        return json(themeById(themeId));
      }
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
      if (pathname.endsWith('/public/orders') && init?.method === 'POST') {
        orders.push(JSON.parse(String(init.body)));
        return json({ success: true, data: { id: 'order-1', orderNumber: 'ORD-1' } });
      }
      return json({ success: true, data: [] });
    }) as typeof fetch;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    useCartStore.setState({ items: [], isOpen: false });
    useCheckoutStore.getState().resetCheckout();
  });

  // menswear-maison ships no payment section; cairo-stride ships one plus an order summary.
  // The last three used to be static snapshots whose checkout never reached the store.
  it.each([
    'menswear-maison',
    'cairo-stride',
    'tpl-041-chroma-drop-mobiles',
    'tpl-051-sadou-furniture',
    'tpl-122-layan-beauty',
  ])('%s shows one, and it sends the order', async (id) => {
    themeId = id;
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}
      >
        <MemoryRouter initialEntries={[`/store/checkout?companyId=${companyId}`]}>
          <Routes>
            <Route path="/store/*" element={<StorefrontShell />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // Both sections are lazy: wait for the payment and the summary before counting the buttons.
    await screen.findByText('دفع آمن ومشفّر', {}, { timeout: 20000 });
    await screen.findByText('الإجمالي المتوقع', {}, { timeout: 20000 });
    const confirmButtons = screen.getAllByRole('button', { name: /(تأكيد|إتمام) الطلب/ });
    expect(confirmButtons).toHaveLength(1);
    expect(confirmButtons[0]!.closest('a')).toBeNull();

    act(() => useCheckoutStore.getState().updateFormData({
      customerName: 'عميل تجربة',
      phone: '01012345678',
      address: 'شارع التجربة 1',
      city: 'القاهرة',
      governorate: 'القاهرة',
    }));
    await userEvent.setup().click(confirmButtons[0]!);
    await waitFor(() => expect(orders).toHaveLength(1), { timeout: 10000 });
    expect(orders[0]).toMatchObject({ paymentMethod: 'cod' });
    expect(JSON.stringify(orders[0])).toContain('عميل تجربة');
  });
});
