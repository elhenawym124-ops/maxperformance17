import React, { useEffect } from 'react';
import { getStorefrontLocale } from '../../i18n/storefrontLocale';
import './sparkApp.css';

/**
 * SPARK — quiet-luxury immersive storefront.
 *
 * The marketplace preview is a faithful local snapshot of the Spark Shopify
 * theme (home, shop, product, cart, checkout and editorial pages) served from
 * `/clones/spark/*`. Header/footer chrome from the MaxP shell is suppressed for
 * this theme because the snapshot carries its own Spark header and footer.
 */
const SPARK_BASE = '/assets/clones/spark/';

const SPARK_PAGES = {
  home: 'index.html',
  shop: 'shop.html',
  pdp: 'product-alba-top-black.html',
  cart: 'cart.html',
  checkout: 'checkout.html',
  about: 'about.html',
  contact: 'contact.html',
  lookbook: 'lookbook.html',
  shipping: 'shipping.html',
} as const;

export interface SparkAppSettings {
  page?: keyof typeof SPARK_PAGES | string;
  height?: string;
}

const resolvePage = (value?: string): string => {
  if (!value) return SPARK_PAGES.home;
  if (value in SPARK_PAGES) return SPARK_PAGES[value as keyof typeof SPARK_PAGES];
  if (/^[a-z0-9-]+\.html$/i.test(value)) return value;
  return SPARK_PAGES.home;
};

const SparkApp: React.FC<{ settings?: SparkAppSettings }> = ({ settings }) => {
  const page = resolvePage(settings?.page);
  const locale = getStorefrontLocale();
  const autoHeight = settings?.height === 'auto';
  const src = `${SPARK_BASE}${page}?lang=${locale}&v=20261210a${autoHeight ? '&embed=1' : ''}`;

  useEffect(() => {
    document.body.classList.add('spark-embedded-storefront');
    return () => document.body.classList.remove('spark-embedded-storefront');
  }, []);

  return (
    <section className="spark-app-section" data-spark-page={page}>
      <iframe
        className="spark-app-section__frame"
        src={src}
        title="SPARK storefront"
        loading="eager"
        allow="autoplay; payment *; clipboard-write"
        style={autoHeight ? { height: '1200px', minHeight: '100dvh' } : undefined}
      />
    </section>
  );
};

export default SparkApp;
