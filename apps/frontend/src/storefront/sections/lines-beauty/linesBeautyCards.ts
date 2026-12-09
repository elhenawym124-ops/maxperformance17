import type { Product } from '../../hooks/useProducts';
import { getPrimaryProductImage } from '../../utils/productImages';
import {
  BEAUTY_DEMO_PRODUCTS,
  beautyAsset,
  type BeautyDemoProduct,
} from './linesBeautyData';

export interface BeautyCard {
  id: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  badge?: string;
  discountPercent?: number;
  swatches: string[];
  href: string;
  group: 'cream' | 'lip' | 'eye';
  product?: Product;
}

export const BEAUTY_IMAGE_FALLBACK = beautyAsset('cream-1.webp');

export const toBeautyDemoCard = (
  product: BeautyDemoProduct,
  previewHref: (route: string) => string,
): BeautyCard => ({
  id: product.id,
  name: product.name,
  price: product.price,
  comparePrice: product.comparePrice,
  image: product.image,
  hoverImage: product.hoverImage,
  badge: product.badge,
  discountPercent: product.discountPercent,
  swatches: product.styles.slice(0, 3).map((style) => style.image),
  href: previewHref(`/product/${product.slug}`),
  group: product.group,
});

export const toBeautyLiveCard = (
  product: Product,
  previewHref: (route: string) => string,
  group: BeautyCard['group'],
): BeautyCard => {
  const price = Number(product.price) || 0;
  const comparePrice = Number(product.comparePrice) || undefined;
  const discountPercent =
    comparePrice && comparePrice > price
      ? Math.round(100 - (price / comparePrice) * 100)
      : undefined;
  const image = getPrimaryProductImage(product) || BEAUTY_IMAGE_FALLBACK;
  const gallery = (product.images || []).filter(Boolean);

  return {
    id: product.id,
    name: product.name,
    price,
    comparePrice,
    image,
    hoverImage: gallery.find((candidate) => candidate !== image) || image,
    badge: discountPercent ? `-${discountPercent}%` : undefined,
    discountPercent,
    swatches: gallery.slice(0, 3),
    href: previewHref(`/product/${product.slug}`),
    group,
    product,
  };
};

export const beautyDemoProductBySlug = (slug: string | undefined) =>
  BEAUTY_DEMO_PRODUCTS.find(
    (product) => product.slug === slug || product.id === slug,
  );
