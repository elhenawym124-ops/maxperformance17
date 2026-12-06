import React from 'react';
import { useProducts } from '../hooks/useProducts';
import { useStorefrontSettings } from '../hooks/useStorefrontSettings';
import { BabyShopHero, BabyShopCategories, BabyShopServices } from './babyshop/BabyShopSections';
import { BabyShopBlog, BabyShopNewsletter, BabyShopTabs } from './babyshop/BabyShopCommerce';
import { BabyShopBrands, BabyShopMarquee, BabyShopTestimonials } from './babyshop/BabyShopSocial';

export const BabyShopHome: React.FC<{ section?: Record<string, unknown> }> = () => {
  const { products, isLoading } = useProducts({ limit: 24 });
  const { settings } = useStorefrontSettings();
  const currency =
    settings?.storefront?.settings?.currency ||
    settings?.company?.currency ||
    'EGP';

  return (
    <div className="baby-shop-home w-full bg-white" dir="rtl">
      <h1 className="sr-only">SmartBaby — مستلزمات وأجهزة البيبي</h1>
      <BabyShopHero />
      <BabyShopServices />
      <BabyShopCategories />
      <BabyShopTabs products={products} isLoading={isLoading} currency={currency} />
      <BabyShopBlog />
      <BabyShopNewsletter />
      <BabyShopMarquee />
      <BabyShopTestimonials />
      <BabyShopBrands />
    </div>
  );
};

export default BabyShopHome;
