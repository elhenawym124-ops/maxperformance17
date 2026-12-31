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

  it('opens the 2026 chromeless studio zoom dialog with keyboard nav and click zoom', () => {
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
    const srcBeforeZoom = activeZoomedImg.getAttribute('src');
    expect(srcBeforeZoom).toContain('dress-back.jpg');
    fireEvent.click(activeZoomedImg);
    expect(screen.getByText('رجوع')).toBeTruthy();
    expect(screen.getByText('2.5×')).toBeTruthy();
    // Zooming in must NOT swap img src mid-animation
    expect(activeZoomedImg.getAttribute('src')).toBe(srcBeforeZoom);

    // Native non-passive wheel listener cancels default page scroll when zoomed
    const stageEl = activeZoomedImg.parentElement?.parentElement;
    expect(stageEl).toBeTruthy();
    const wheelEvent = new WheelEvent('wheel', {
      deltaY: -120,
      bubbles: true,
      cancelable: true,
    });
    stageEl!.dispatchEvent(wheelEvent);
    expect(wheelEvent.defaultPrevented).toBe(true);

    // Escape exits zoom first without closing the studio
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('رجوع')).toBeNull();
    expect(screen.getByText('02 / 02')).toBeTruthy();
  });

  it('tracks pointer 1:1 on reticle without lag and restores cursor outside image', () => {
    const origMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(pointer: fine)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      render(
        <MemoryRouter>
          <ProductGallery section={{ variant: 'elessi-showroom' }} />
        </MemoryRouter>,
      );

      fireEvent.click(screen.getByLabelText('افتحي تكبير الصورة'));
      const zoomedImg = screen.getByAltText('فستان صيفي أنيق zoomed view');
      const stageEl = zoomedImg.parentElement!.parentElement as HTMLDivElement;

      vi.spyOn(stageEl, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        right: 1200,
        bottom: 800,
        width: 1200,
        height: 800,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      vi.spyOn(zoomedImg, 'getBoundingClientRect').mockReturnValue({
        left: 360,
        top: 80,
        right: 840,
        bottom: 720,
        width: 480,
        height: 640,
        x: 360,
        y: 80,
        toJSON: () => ({}),
      });

      // Inside image at 1x: hides native cursor and places reticle 1:1 at (500-23, 300-23)
      fireEvent.mouseMove(stageEl, { clientX: 500, clientY: 300 });
      expect(stageEl.style.cursor).toBe('none');
      const reticle = document.querySelector('[data-zoom-reticle="true"]') as HTMLDivElement;
      expect(reticle).toBeTruthy();
      expect(reticle.style.opacity).toBe('1');
      expect(reticle.style.transform).toContain('translate3d(477.0px, 277.0px, 0)');

      // Outside image at 1x: hides reticle and restores native cursor immediately (zero double cursor)
      fireEvent.mouseMove(stageEl, { clientX: 100, clientY: 300 });
      expect(stageEl.style.cursor).toBe('');
      expect(reticle.style.opacity).toBe('0');

      // Click to zoom, then drag > 6px should NOT accidentally unzoom on click
      fireEvent.mouseDown(stageEl, { clientX: 500, clientY: 300 });
      fireEvent.click(stageEl, { clientX: 500, clientY: 300 });
      expect(screen.getByText('رجوع')).toBeTruthy();

      fireEvent.mouseDown(stageEl, { clientX: 500, clientY: 300 });
      fireEvent.click(stageEl, { clientX: 540, clientY: 300 });
      expect(screen.getByText('رجوع')).toBeTruthy();

      // Clean click without drag unzooms
      fireEvent.mouseDown(stageEl, { clientX: 500, clientY: 300 });
      fireEvent.click(stageEl, { clientX: 500, clientY: 300 });
      expect(screen.queryByText('رجوع')).toBeNull();
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });
});
