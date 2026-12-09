import React, { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useProduct } from '../../hooks/useProduct';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { useCartStore } from '../../store/useCartStore';
import { useWishlistStore } from '../../store/useWishlistStore';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { formatStorefrontCurrency } from '../../utils/currency';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import {
  LAYALI_DEMO_PRODUCTS,
  LAYALI_PRODUCT_DETAILS,
  layaliAsset,
  type LayaliProductDetail,
} from './layaliData';
import './layali.css';

const Riyal = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 1124.14 1256.39"
    width="13"
    height="14"
    aria-hidden="true"
    style={{ display: 'inline-block', verticalAlign: '-0.125em' }}
  >
    <path
      fill="currentColor"
      d="M699.62,1113.02c-20.06,44.48-33.32,92.75-38.4,143.37l424.51-90.24c20.06-44.47,33.31-92.75,38.4-143.37l-424.51,90.24Z"
    />
    <path
      fill="currentColor"
      d="M1085.73,895.8c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.33v-135.2l292.27-62.11c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.27V66.13c-50.67,28.45-95.67,66.32-132.25,110.99v403.35l-132.25,28.11V0c-50.67,28.44-95.67,66.32-132.25,110.99v525.69l-295.91,62.88c-20.06,44.47-33.33,92.75-38.42,143.37l334.33-71.05v170.26l-358.3,76.14c-20.06,44.47-33.32,92.75-38.4,143.37l375.04-79.7c30.53-6.35,56.77-24.4,73.83-49.24l68.78-101.97v-.02c7.14-10.55,11.3-23.27,11.3-36.97v-149.98l132.25-28.11v270.4l424.53-90.28Z"
    />
  </svg>
);

const HeartIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
  </svg>
);

const TelegramIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M21 3 3 10.5l7 2.5 2.5 7L21 3Z" />
    <path d="m10 13 5.5-5.5" />
  </svg>
);

const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.3A8.5 8.5 0 1 1 21 11.5Z" />
    <path d="M8.5 9.5c.3 2 2 3.7 4 4l1-1 2 1v1.5c0 .6-.5 1-1 1-3.9-.2-7-3.3-7.2-7.2 0-.5.4-1 1-1H10l1 2-1 1Z" />
  </svg>
);

const DEFAULT_DETAIL: LayaliProductDetail = {
  shortDescription: 'منتج عناية مختار بعناية من مجموعة لوكس',
  sku: 'Z.665711.25076799999952310000',
  weight: '10 g',
  colors: ['افتراضي'],
  description:
    'منتج من مجموعة لوكس للعناية بالبشرة والمكياج، مصنوع بمكونات مختارة بعناية وتركيبة لطيفة تناسب الاستخدام اليومي.',
};

const LayaliProductPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);
  const wishlistItems = useWishlistStore((state) => state.items);
  const toggleWishlist = useWishlistStore((state) => state.toggleItem);

  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === 'marketplace';

  const demoProduct = useMemo(
    () => (isPreview ? LAYALI_DEMO_PRODUCTS.find((item) => item.id === id) : undefined),
    [id, isPreview],
  );
  const detail = useMemo(
    () => (id ? LAYALI_PRODUCT_DETAILS[id] : undefined) || DEFAULT_DETAIL,
    [id],
  );

  const { product } = useProduct(id, {
    enabled: Boolean(id) && !demoProduct,
  });

  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || 'SAR';

  const scoped = (route: string) =>
    buildStorefrontPath(location.pathname, route, location.search);

  const name = demoProduct?.name || product?.name || 'منتج لوكس';
  const price = (demoProduct?.price ?? Number(product?.price)) || 0;
  const comparePrice = demoProduct?.comparePrice ?? (Number(product?.comparePrice) || 0);
  const image =
    demoProduct?.image ||
    (product ? getPrimaryProductImage(product) : '') ||
    layaliAsset('p4.webp');
  const gallery = Array.from(
    new Set([
      image,
      ...(product && Array.isArray(product.images) ? product.images : []),
    ]),
  ).filter(Boolean);
  const mainImage = gallery[0] || image;
  const inStock = demoProduct ? demoProduct.inStock : Number(product?.stock ?? 1) > 0;

  const [selectedColor, setSelectedColor] = useState(detail.colors[0] || 'افتراضي');
  const [quantity, setQuantity] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const isWishlisted = wishlistItems.some((item) => item.productId === (demoProduct?.id || id));

  const priceNode = isPreview ? (
    <span>
      {price.toFixed(2)} <Riyal />
    </span>
  ) : (
    <span>{formatStorefrontCurrency(price, currency)}</span>
  );

  const handleAdd = () => {
    addItem(
      {
        productId: demoProduct?.id || product?.id || String(id),
        name,
        price,
        comparePrice: comparePrice || undefined,
        imageUrl: mainImage,
        quantity,
      },
      { openCart: true },
    );
  };

  const handleWishlist = () => {
    toggleWishlist(demoProduct?.id || product?.id || String(id));
  };

  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
  const shareText = encodeURIComponent(name);
  const encodedUrl = encodeURIComponent(shareUrl);
  const shareLinks: Array<{
    label: string;
    href: string;
    icon?: React.ReactNode;
    text?: string;
  }> = [
    { label: 'Telegram', href: `https://t.me/share/url?url=${encodedUrl}&text=${shareText}`, icon: <TelegramIcon /> },
    { label: 'WhatsApp', href: `https://wa.me/?text=${shareText}%20${encodedUrl}`, icon: <WhatsAppIcon /> },
    { label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`, text: 'in' },
    { label: 'X', href: `https://x.com/intent/tweet?url=${encodedUrl}&text=${shareText}`, text: 'X' },
    { label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`, text: 'f' },
  ];

  const related = LAYALI_DEMO_PRODUCTS.filter((item) => item.id !== id).slice(0, 4);

  return (
    <div className="layali-theme layali-product-page" dir="rtl">
      <section className="layali-product-hero">
        <div className="layali-product-hero__grid">
          <div className="layali-product-hero__media">
            <img src={mainImage} alt={name} loading="eager" />
          </div>

          <div className="layali-product-hero__details">
            <div className="layali-product-head">
              <h1 className="layali-product-title">{name}</h1>
              <button
                type="button"
                className={`layali-product-wish${isWishlisted ? ' is-active' : ''}`}
                aria-label="أضف للمفضلة"
                aria-pressed={isWishlisted}
                onClick={handleWishlist}
              >
                <HeartIcon />
              </button>
            </div>

            <div className="layali-product-price">
              {priceNode}
              {comparePrice > price ? (
                <span className="layali-product-price-old">
                  {isPreview ? (
                    <>
                      {comparePrice.toFixed(2)} <Riyal />
                    </>
                  ) : (
                    formatStorefrontCurrency(comparePrice, currency)
                  )}
                </span>
              ) : null}
            </div>

            <p className="layali-product-short">{detail.shortDescription}</p>

            <div className="layali-product-meta">
              <h4>product sku</h4>
              <div>{detail.sku}</div>
            </div>

            <div className="layali-product-meta">
              <h4>الوزن</h4>
              <div>{detail.weight}</div>
            </div>

            <div className="layali-product-form">
              <label className="layali-product-label" htmlFor="layali-color">اللون</label>
              <select
                id="layali-color"
                className="layali-product-select"
                value={selectedColor}
                onChange={(event) => setSelectedColor(event.target.value)}
              >
                {detail.colors.map((color) => (
                  <option key={color} value={color}>{color}</option>
                ))}
              </select>

              <div className="layali-product-qty">
                <span className="layali-product-label">الكمية</span>
                <div className="layali-product-stepper">
                  <button type="button" aria-label="زيادة" onClick={() => setQuantity((value) => value + 1)}>+</button>
                  <span>{quantity}</span>
                  <button type="button" aria-label="تقليل" onClick={() => setQuantity((value) => Math.max(1, value - 1))}>−</button>
                </div>
              </div>

              <button
                type="button"
                className="layali-product-add"
                onClick={handleAdd}
                disabled={!inStock}
              >
                {inStock ? 'اضف للسلة' : 'نفذت الكمية'}
              </button>
            </div>

            <div className={`layali-product-description${expanded ? ' is-expanded' : ''}`}>
              {detail.description}
            </div>
            <button
              type="button"
              className="layali-product-more"
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? 'عرض أقل' : 'عرض المزيد'}
            </button>

            <div className="layali-product-share">
              <span>شارك المنتج</span>
              <div className="layali-product-share__icons">
                {shareLinks.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noreferrer noopener"
                    aria-label={link.label}
                  >
                    {link.icon || <b>{link.text}</b>}
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="layali-container layali-related">
        <h2 className="layali-related__title">منتجات مشابهة</h2>
        <div className="layali-related__grid">
          {related.map((item) => (
            <Link
              key={item.id}
              to={scoped(`/product/${encodeURIComponent(item.id)}`)}
              className="layali-related__card"
            >
              <div className="layali-related__media">
                <img src={item.image} alt={item.name} loading="lazy" />
              </div>
              <h3>{item.name}</h3>
              <div className="layali-related__price">
                {item.comparePrice ? (
                  <>
                    <s>{item.comparePrice.toFixed(2)} <Riyal /></s>
                    <strong>{item.price.toFixed(2)} <Riyal /></strong>
                  </>
                ) : (
                  <strong>{item.price.toFixed(2)} <Riyal /></strong>
                )}
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
};

export default LayaliProductPage;
