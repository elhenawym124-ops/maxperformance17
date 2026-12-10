import React from 'react';
import './layanApp.css';

/**
 * Layan Beauty — immersive storefront shell.
 *
 * The theme ships the pixel-accurate Layan reference snapshot as its page body
 * (`/clones/layan/*`) so the marketplace preview keeps every section, slider and
 * drawer of the original demo. Header/footer chrome from the MaxP shell is
 * suppressed for this variant (see StorefrontLayout) because the snapshot has
 * its own sticky header and footer.
 */

const LAYAN_BASE = '/clones/layan/';
const LAYAN_ASSET_VERSION = '20261210';

const LAYAN_PAGES = {
  home: 'index.html',
  shop: 'shop.html',
  categories: 'categories.html',
  product: 'product.html',
  'product-bundle': 'product-bundle.html',
  'product-perfume': 'product-perfume.html',
  cart: 'cart.html',
  faqs: 'faqs.html',
  shipping: 'shipping.html',
} as const;

export interface LayanAppSettings {
  page?: keyof typeof LAYAN_PAGES | string;
  height?: string;
}

const resolvePage = (value?: string): string => {
  if (!value) return LAYAN_PAGES.home;
  if (value in LAYAN_PAGES) return LAYAN_PAGES[value as keyof typeof LAYAN_PAGES];
  if (/^[a-z0-9-]+\.html$/i.test(value)) return value;
  return LAYAN_PAGES.home;
};

const LayanApp: React.FC<{ settings?: LayanAppSettings }> = ({ settings }) => {
  const page = resolvePage(settings?.page);
  const autoHeight = settings?.height === 'auto';

  return (
    <section className="layan-app-section" data-layan-page={page}>
      <iframe
        className="layan-app-section__frame"
        src={`${LAYAN_BASE}${page}?v=${LAYAN_ASSET_VERSION}`}
        title="Layan Beauty storefront"
        loading="eager"
        allow="payment *; clipboard-write"
        style={autoHeight ? { height: '1200px', minHeight: '100dvh' } : undefined}
      />
    </section>
  );
};

export default LayanApp;
