/** @vitest-environment jsdom */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProductGallery } from '../../ProductGallery';

// Mock Storefront Product Hook
vi.mock('../../../hooks/useProduct', () => ({
  useProduct: () => ({
    product: {
      id: 'prod-123',
      name: 'فستان صيفي أنيق',
      price: 850,
      comparePrice: 1100,
      images: [
        'https://example.com/dress-front.jpg',
        'https://example.com/dress-back.jpg',
      ],
      category: { name: 'فساتين' },
    },
    isLoading: false,
  }),
}));

// Mock Storefront Theme
vi.mock('../../../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({
    theme: {
      id: 'default',
      direction: 'rtl',
      tokens: { colors: { primary: '220 90% 50%' } },
    },
  }),
}));

// Mock Storefront Settings
vi.mock('../../../hooks/useStorefrontSettings', () => ({
  useStorefrontSettings: () => ({
    settings: {
      storefront: {
        settings: { currency: 'EGP' },
        storefrontFeatures: { wishlistEnabled: true, comparisonEnabled: true },
      },
    },
  }),
}));

afterEach(() => {
  cleanup();
});

describe('ProductGallery Modular Component (Batch 640)', () => {
  it('renders standard product gallery with thumbnails and main view', () => {
    render(
      <MemoryRouter>
        <ProductGallery section={{ variant: 'standard' }} />
      </MemoryRouter>,
    );

    expect(screen.getByAltText('فستان صيفي أنيق main view')).toBeTruthy();
    expect(screen.getByAltText('فستان صيفي أنيق thumbnail 1')).toBeTruthy();
    expect(screen.getByAltText('فستان صيفي أنيق thumbnail 2')).toBeTruthy();
  });

  it('renders boutique portrait stage gallery variant', () => {
    render(
      <MemoryRouter>
        <ProductGallery section={{ variant: 'boutique-portrait-stage' }} />
      </MemoryRouter>,
    );

    expect(screen.getByText('فساتين')).toBeTruthy();
    expect(screen.getByText('اختيار روزا')).toBeTruthy();
    expect(screen.getByAltText('فستان صيفي أنيق portrait view')).toBeTruthy();
  });

  it('renders cyber showcase gallery variant', () => {
    render(
      <MemoryRouter>
        <ProductGallery section={{ variant: 'neon-showcase' }} />
      </MemoryRouter>,
    );

    expect(screen.getByText('اختيار Cyber')).toBeTruthy();
    expect(screen.getByAltText('فستان صيفي أنيق main view')).toBeTruthy();
  });

  it('switches active thumbnail on thumbnail click in standard gallery', () => {
    render(
      <MemoryRouter>
        <ProductGallery section={{ variant: 'standard' }} />
      </MemoryRouter>,
    );

    const thumb2 = screen.getByLabelText('عرض الصورة 2');
    expect(thumb2).toBeTruthy();
    fireEvent.click(thumb2);
  });

  it('opens the 2026 chromeless studio zoom dialog with keyboard nav, click zoom, and lookbook mode', () => {
    render(
      <MemoryRouter>
        <ProductGallery section={{ variant: 'elessi-showroom' }} />
      </MemoryRouter>,
    );

    const openTrigger = screen.getByLabelText('افتحي تكبير الصورة');
    fireEvent.click(openTrigger);

    // Chromeless studio opens with counter and zoomed image
    expect(screen.getByText('01 / 02')).toBeTruthy();
    const zoomedImg = screen.getByAltText('فستان صيفي أنيق zoomed view');
    expect(zoomedImg).toBeTruthy();

    // RTL keyboard ArrowLeft advances to image 2
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText('02 / 02')).toBeTruthy();

    // Clicking the stage zooms in and reveals the reset pill
    const activeZoomedImg = screen.getByAltText('فستان صيفي أنيق zoomed view');
    expect(activeZoomedImg.getAttribute('src')).toContain('dress-back.jpg');
    fireEvent.click(activeZoomedImg);
    expect(screen.getByText('رجوع')).toBeTruthy();

    // Escape exits zoom first without closing the studio
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('رجوع')).toBeNull();
    expect(screen.getByText('02 / 02')).toBeTruthy();

    // Switching to Zara-style vertical editorial lookbook mode renders all images
    const lookbookTab = screen.getByRole('tab', { name: 'تصفّح طولي' });
    fireEvent.click(lookbookTab);
    expect(screen.getByAltText('فستان صيفي أنيق view 1')).toBeTruthy();
    expect(screen.getByAltText('فستان صيفي أنيق view 2')).toBeTruthy();
  });
});
