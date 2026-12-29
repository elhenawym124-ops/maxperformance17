// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import StorefrontFooter from '../../StorefrontFooter';

let mockTheme: any = {
  id: 'default',
  name: 'Default Store',
  direction: 'rtl',
  header: { brandName: 'Default Store' },
  footer: {
    description: 'وصف المتجر التجريبي',
    copyrightText: '© 2026 جميع الحقوق محفوظة',
    navigation: [
      {
        title: 'عن المتجر',
        links: [{ label: 'من نحن', to: '/about' }],
      },
    ],
  },
};

let mockSettings: any = {
  company: { id: 'comp_1', name: 'MaxP Company' },
  storefront: { settings: { storeName: 'MaxP Shop' } },
};

vi.mock('../../../../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({
    theme: mockTheme,
  }),
}));

vi.mock('../../../../hooks/useStorefrontSettings', () => ({
  useStorefrontSettings: () => ({
    settings: mockSettings,
  }),
}));

vi.mock('../../../GracefulFooter', () => ({
  default: () => <div data-testid="graceful-footer">Graceful Footer</div>,
}));

vi.mock('../../AutomotiveFooter', () => ({
  default: (props: any) => (
    <div data-testid="automotive-footer">Automotive Footer: {props.displayStoreName}</div>
  ),
}));

describe('StorefrontFooter Modular Suite', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders standard footer with store name and payment badges', async () => {
    mockTheme = {
      id: 'default',
      name: 'Default Store',
      direction: 'rtl',
      footer: {
        description: 'وصف المتجر التجريبي',
        copyrightText: '© 2026 جميع الحقوق محفوظة',
      },
    };

    render(
      <MemoryRouter>
        <StorefrontFooter />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/MaxP Shop/i)).toBeDefined();
    expect(screen.getByTestId('storefront-payment-badges')).toBeDefined();
    expect(screen.getByText(/InstaPay/i)).toBeDefined();
  });

  it('renders GracefulFooter when theme is soft-graceful', async () => {
    mockTheme = {
      id: 'soft-graceful',
      name: 'Soft Graceful',
      direction: 'ltr',
    };

    render(
      <MemoryRouter>
        <StorefrontFooter />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('graceful-footer')).toBeDefined();
  });

  it('renders AutomotiveFooter when theme is redline-auto', async () => {
    mockTheme = {
      id: 'redline-auto',
      name: 'Redline Auto',
      direction: 'rtl',
      footer: {},
    };

    render(
      <MemoryRouter>
        <StorefrontFooter />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('automotive-footer')).toBeDefined();
  });

  it('renders MensGroomingFooter when theme is mens-grooming-pro', async () => {
    mockTheme = {
      id: 'mens-grooming-pro',
      name: 'Mens Grooming Pro',
      direction: 'rtl',
      footer: {
        copyrightText: 'Mens Grooming Pro Copyright',
      },
    };

    render(
      <MemoryRouter>
        <StorefrontFooter />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/MaxP Shop Copyright/i)).toBeDefined();
  });

  it('renders ButcherAtelierFooter when footer variant is butcher-atelier', async () => {
    mockTheme = {
      id: 'butcher-theme',
      name: 'Butcher Shop',
      direction: 'rtl',
      footer: {
        variant: 'butcher-atelier',
        description: 'أجود أنواع اللحوم الطازجة',
      },
    };

    render(
      <MemoryRouter>
        <StorefrontFooter />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Premium butcher shop/i)).toBeDefined();
    expect(screen.getByText(/أجود أنواع اللحوم الطازجة/i)).toBeDefined();
  });

  it('renders PcHubFooter when theme is pc-hub-eg', async () => {
    mockTheme = {
      id: 'pc-hub-eg',
      name: 'PC Hub',
      direction: 'rtl',
      footer: {
        description: 'متجر بي سي هاب المتخصص',
      },
    };

    render(
      <MemoryRouter>
        <StorefrontFooter />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/العودة للأعلى/i)).toBeDefined();
    expect(screen.getByText(/متجر بي سي هاب المتخصص/i)).toBeDefined();
  });

  it('renders custom columns when globalFooter prop is provided', async () => {
    mockTheme = {
      id: 'default',
      name: 'Default Store',
      direction: 'rtl',
      footer: {},
    };

    const globalFooter = {
      columns: [
        {
          title: 'خدماتنا الخاصة',
          links: [{ label: 'شحن سريع', href: '/fast-shipping' }],
        },
      ],
      copyright: 'حقوق مخصصة 2026',
      showPaymentBadges: false,
    };

    render(
      <MemoryRouter>
        <StorefrontFooter globalFooter={globalFooter} />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/خدماتنا الخاصة/i)).toBeDefined();
    expect(screen.getByText(/شحن سريع/i)).toBeDefined();
    expect(screen.getByText(/حقوق مخصصة 2026/i)).toBeDefined();
    expect(screen.queryByTestId('storefront-payment-badges')).toBeNull();
  });

  it('renders SenseHavenFooter when custom theme sets footer variant to sense', async () => {
    mockTheme = {
      id: 'maxrio-atelier-pro',
      name: 'Maxrio Atelier Pro',
      direction: 'rtl',
      header: { brandName: 'MAXRIO', variant: 'sense' },
      footer: {
        variant: 'sense',
        description: 'وصف فوتر سينس لقالب مخصص',
        copyrightText: '© 2026 MAXRIO',
      },
    };

    render(
      <MemoryRouter>
        <StorefrontFooter />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(document.querySelector('footer.sense-footer')).not.toBeNull();
    });
    expect(screen.getByText(/وصف فوتر سينس لقالب مخصص/i)).toBeDefined();
  });
});
