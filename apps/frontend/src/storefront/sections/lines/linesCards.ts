import type { Product } from '../../hooks/useProducts';
import { getPrimaryProductImage } from '../../utils/productImages';
import { LINES_DEMO_PRODUCTS, linesAsset, type LinesDemoProduct } from './linesData';

export interface LinesCard {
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
  product?: Product;
}

export const LINES_IMAGE_FALLBACK = linesAsset('1790172422424470891.webp');

export const resolveProductSwatches = (product: Product): string[] => {
  const variants = product.variants || product.productVariants || [];
  const sizes = new Set<string>();

  variants.forEach((variant) => {
    const attributes =
      variant.attributes && typeof variant.attributes === 'object'
        ? Object.entries(variant.attributes)
        : [];

    attributes.forEach(([key, value]) => {
      if (/size|مقاس/i.test(key) && value) {
        sizes.add(String(value));
      }
    });

    const rawValues = variant.attributeValues;
    if (rawValues && typeof rawValues === 'object' && !Array.isArray(rawValues)) {
      Object.entries(rawValues).forEach(([key, value]) => {
        if (/size|مقاس/i.test(key) && value) {
          sizes.add(String(value));
        }
      });
    }

    if (sizes.size === 0 && variant.name && /^(s|m|l|xl|xxl|xs)\b/i.test(variant.name.trim())) {
      sizes.add(variant.name.trim());
    }
  });

  return Array.from(sizes).slice(0, 4);
};

export const toDemoCard = (
  product: LinesDemoProduct,
  previewHref: (route: string) => string,
): LinesCard => ({
  id: product.id,
  name: product.name,
  price: product.price,
  comparePrice: product.comparePrice,
  image: product.image,
  hoverImage: product.hoverImage,
  badge: product.badge,
  discountPercent: product.discountPercent,
  swatches: product.swatches || [],
  href: previewHref(`/product/${product.slug}`),
});

export const toLiveCard = (
  product: Product,
  previewHref: (route: string) => string,
): LinesCard => {
  const price = Number(product.price) || 0;
  const comparePrice = Number(product.comparePrice) || undefined;
  const discountPercent =
    comparePrice && comparePrice > price
      ? Math.round(100 - (price / comparePrice) * 100)
      : undefined;
  const image = getPrimaryProductImage(product) || LINES_IMAGE_FALLBACK;

  return {
    id: product.id,
    name: product.name,
    price,
    comparePrice,
    image,
    hoverImage: image,
    badge: discountPercent ? `-${discountPercent}%` : undefined,
    discountPercent,
    swatches: resolveProductSwatches(product),
    href: previewHref(`/product/${product.slug}`),
    product,
  };
};

export const demoProductBySlug = (slug: string | undefined) =>
  LINES_DEMO_PRODUCTS.find(
    (product) => product.slug === slug || product.id === slug,
  );
