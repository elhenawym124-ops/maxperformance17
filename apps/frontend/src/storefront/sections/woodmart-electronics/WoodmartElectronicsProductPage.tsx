import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useProduct } from '../../hooks/useProduct';
import { useProducts, type Product, type ProductVariant } from '../../hooks/useProducts';
import { useProductReviews } from '../../hooks/useProductReviews';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { useStorefrontTheme } from '../../engine/ThemeProvider';
import { useCartStore } from '../../store/useCartStore';
import { useWishlistStore } from '../../store/useWishlistStore';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { sanitizeStorefrontHtml } from '../../utils/html';
import { getVariantAttributes } from '../../utils/variants';
import { resolveNamedColorSwatch } from '../../components/product-card/productCardHelpers';
import {
  CartIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CompareIcon,
  HeartIcon,
  MinusIcon,
  PlusIcon,
  ReturnIcon,
  ShareIcon,
  ShieldIcon,
  StarIcon,
  TruckIcon,
  ZoomIcon,
} from './icons';
import '../../styles/woodmart-electronics.css';

const FALLBACK_IMAGE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="100%" height="100%" fill="#f5f5f5"/><g fill="none" stroke="#c9c9c9" stroke-width="14" stroke-linecap="round"><rect x="250" y="300" width="300" height="230" rx="40"/><path d="M250 380v-60a60 60 0 0 1 60-60h180a60 60 0 0 1 60 60v60"/></g></svg>',
  );

const money = (value: number, currency: string) =>
  formatStorefrontCurrency(Number.isFinite(value) ? value : 0, currency);

const Stars: React.FC<{ rating: number; size?: number }> = ({ rating, size = 16 }) => (
  <span className="wmp-stars" aria-label={`${rating} من 5`}>
    {[1, 2, 3, 4, 5].map((step) => (
      <StarIcon
        key={step}
        size={size}
        className={`wmp-star ${step <= Math.round(rating) ? 'is-on' : ''}`}
      />
    ))}
  </span>
);

const RelatedCard: React.FC<{
  product: Product;
  currency: string;
  onAdd: (product: Product) => void;
}> = ({ product, currency, onAdd }) => {
  const location = useLocation();
  const href = buildStorefrontPath(
    location.pathname,
    `/product/${product.slug || product.id}`,
    location.search,
  );
  const compare =
    typeof product.comparePrice === 'number' && product.comparePrice > product.price
      ? product.comparePrice
      : null;

  return (
    <div className="wmp-related-card">
      <div className="wmp-related-media">
        <Link to={href} className="wmp-related-link">
          <img src={product.images?.[0] || FALLBACK_IMAGE} alt={product.name} loading="lazy" />
        </Link>
        <button
          type="button"
          className="wmp-related-add"
          aria-label="أضف للسلة"
          onClick={() => onAdd(product)}
        >
          <PlusIcon size={16} />
        </button>
      </div>
      <Link to={href} className="wmp-related-body">
        <h3>{product.name}</h3>
        <p>{product.category?.name || 'إلكترونيات'}</p>
        <span className="wmp-related-price">
          {money(product.price, currency)}
          {compare ? <del>{money(compare, currency)}</del> : null}
        </span>
      </Link>
    </div>
  );
};

const WoodmartElectronicsProductPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { theme } = useStorefrontTheme();
  const { settings } = useStorefrontSettings();
  const { product, isLoading } = useProduct(id);
  const { products: allProducts } = useProducts({ limit: 12 });
  const { reviews, totalCount, averageRating } = useProductReviews(product?.id, {
    enabled: Boolean(product?.id),
  });
  const addItem = useCartStore((state) => state.addItem);
  const wishlistItems = useWishlistStore((state) => state.items);
  const toggleWishlist = useWishlistStore((state) => state.toggleItem);

  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';

  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState(0);
  const [tab, setTab] = useState<'description' | 'specs' | 'reviews'>('description');
  const [zoomOpen, setZoomOpen] = useState(false);
  const [compared, setCompared] = useState(false);
  const tabsRef = useRef<HTMLDivElement | null>(null);

  const images = useMemo(() => {
    const list = (product?.images || []).filter(Boolean);
    return list.length ? list : [FALLBACK_IMAGE];
  }, [product?.images]);

  const variants = useMemo(
    () => ((product?.productVariants || []) as ProductVariant[]),
    [product?.productVariants],
  );

  const attributeOptions = useMemo(() => {
    const map = new Map<string, string[]>();
    variants.forEach((variant) => {
      Object.entries(getVariantAttributes(variant)).forEach(([key, value]) => {
        const values = map.get(key) || [];
        if (!values.includes(value)) values.push(value);
        map.set(key, values);
      });
    });
    return Array.from(map.entries()).map(([key, values]) => ({ key, values }));
  }, [variants]);

  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string>>({});

  useEffect(() => {
    setQuantity(1);
    setActiveImage(0);
    setTab('description');
    setCompared(false);
    setSelectedAttributes(variants[0] ? getVariantAttributes(variants[0]) : {});
    // Reset only when the product changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

  const selectedVariant = useMemo(() => {
    if (!variants.length) return null;
    const match = variants.find((variant) => {
      const attributes = getVariantAttributes(variant);
      return Object.keys(selectedAttributes).every(
        (key) => attributes[key] === selectedAttributes[key],
      );
    });
    return match || variants[0];
  }, [variants, selectedAttributes]);

  const price = Number(selectedVariant?.price ?? product?.price ?? 0);
  const comparePrice = Number(
    selectedVariant?.compareAtPrice ??
      selectedVariant?.comparePrice ??
      product?.comparePrice ??
      0,
  );
  const hasCompare = Number.isFinite(comparePrice) && comparePrice > price;
  const discountPercent = hasCompare
    ? Math.max(1, Math.round((1 - price / comparePrice) * 100))
    : 0;

  const rawStock = selectedVariant?.stock ?? (product as Product | null)?.stock;
  const inStock = rawStock === undefined || rawStock === null ? true : Number(rawStock) > 0;
  const sku = String((product as Product | null)?.sku || product?.id || '');
  const categoryName = product?.category?.name || 'إلكترونيات';
  const categoryId = product?.category?.id || product?.categoryId || '';
  const tags = Array.isArray(product?.tags) ? (product.tags as string[]) : [];
  const wishlisted = product ? wishlistItems.some((item) => item.productId === product.id) : false;

  const scoped = (target: string) =>
    buildStorefrontPath(location.pathname, target, location.search);

  const goImage = (direction: number) => {
    setActiveImage((current) => (current + direction + images.length) % images.length);
  };

  const addToCart = (quantityToAdd = quantity) => {
    if (!product) return;
    addItem(
      {
        productId: product.id,
        variantId: selectedVariant?.id,
        name: product.name,
        price,
        basePrice: price,
        comparePrice: hasCompare ? comparePrice : undefined,
        quantity: quantityToAdd,
        imageUrl: images[activeImage] || images[0],
        attributes: selectedAttributes,
      },
      { openCart: true },
    );
  };

  const openReviews = () => {
    setTab('reviews');
    tabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const shareProduct = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    try {
      const nav = navigator as Navigator & {
        share?: (data: { title?: string; url?: string }) => Promise<void>;
      };
      if (typeof navigator !== 'undefined' && nav.share) {
        await nav.share({ title: product?.name || '', url });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        toast.success('تم نسخ رابط المنتج');
      }
    } catch {
      // User dismissed the share sheet or clipboard is unavailable.
    }
  };

  const descriptionHtml = sanitizeStorefrontHtml(product?.description || '');
  const descriptionFallback =
    'جهاز أصلي بضمان محلي، مع فحص كامل قبل الشحن واستبدال خلال 14 يوم. اطلب الآن والدفع عند الاستلام.';

  const related = useMemo(() => {
    const currentId = product?.id;
    const list = allProducts.filter((item) => item.id !== currentId);
    const sameCategory = list.filter(
      (item) => item.categoryId && item.categoryId === product?.categoryId,
    );
    const others = list.filter((item) => !sameCategory.includes(item));
    return [...sameCategory, ...others].slice(0, 4);
  }, [allProducts, product?.id, product?.categoryId]);

  if (isLoading && !product) {
    return (
      <div className="wmp-page" dir={theme.direction || 'rtl'}>
        <div className="wmp-wrap">
          <div className="wmp-skeleton">
            <div className="wmp-skeleton-media" />
            <div className="wmp-skeleton-summary">
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="wmp-page" dir={theme.direction || 'rtl'}>
        <div className="wmp-wrap">
          <div className="wmp-empty">
            <h1>المنتج غير متاح</h1>
            <p>المنتج اللي بتدور عليه مش موجود أو اتشال من المتجر.</p>
            <Link to={scoped('/shop')} className="wmp-btn">
              رجوع للمتجر
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const specsRows = [
    { label: 'الحالة', value: 'جديد وأصلي' },
    { label: 'الضمان', value: 'سنة ضمان محلي' },
    { label: 'الشحن', value: '24 - 48 ساعة' },
    { label: 'التصنيف', value: categoryName },
    { label: 'SKU', value: sku },
    { label: 'التوفر', value: inStock ? 'متوفر في المخزون' : 'غير متوفر حاليًا' },
  ];

  return (
    <div
      className="wmp-page"
      data-testid="woodmart-electronics-product"
      data-page="product"
      data-product-style="woodmart"
      dir={theme.direction || 'rtl'}
    >
      <div className="wmp-wrap">
        <nav className="wmp-breadcrumb" aria-label="مسار التنقل">
          <Link to={scoped('/')}>الرئيسية</Link>
          <span className="wmp-breadcrumb-sep">/</span>
          <Link to={scoped('/shop')}>المتجر</Link>
          <span className="wmp-breadcrumb-sep">/</span>
          <Link to={scoped(`/shop?category=${encodeURIComponent(categoryId)}`)}>
            {categoryName}
          </Link>
          <span className="wmp-breadcrumb-sep">/</span>
          <span className="wmp-breadcrumb-current">{product.name}</span>
        </nav>

        <div className="wmp-top">
          <div className="wmp-gallery">
            <div className="wmp-thumbs" role="list" aria-label="صور المنتج">
              {images.map((image, index) => (
                <button
                  key={`${image}-${index}`}
                  type="button"
                  role="listitem"
                  className={`wmp-thumb ${index === activeImage ? 'is-active' : ''}`.trim()}
                  aria-label={`صورة ${index + 1}`}
                  onClick={() => setActiveImage(index)}
                >
                  <img src={image} alt="" loading="lazy" />
                </button>
              ))}
            </div>

            <div className="wmp-gallery-main">
              {hasCompare ? (
                <span className="wmp-sale-badge">وفّر {discountPercent}%</span>
              ) : null}
              <img
                src={images[activeImage] || images[0]}
                alt={product.name}
                loading="eager"
              />
              {images.length > 1 ? (
                <>
                  <button
                    type="button"
                    className="wmp-gallery-arrow prev"
                    aria-label="الصورة السابقة"
                    onClick={() => goImage(-1)}
                  >
                    <ChevronRightIcon size={20} />
                  </button>
                  <button
                    type="button"
                    className="wmp-gallery-arrow next"
                    aria-label="الصورة التالية"
                    onClick={() => goImage(1)}
                  >
                    <ChevronLeftIcon size={20} />
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className="wmp-zoom"
                aria-label="تكبير الصورة"
                onClick={() => setZoomOpen(true)}
              >
                <ZoomIcon size={18} />
              </button>
            </div>
          </div>

          <div className="wmp-summary">
            <h1 className="wmp-title">{product.name}</h1>

            <div className="wmp-rating">
              <Stars rating={averageRating} />
              <button type="button" className="wmp-rating-link" onClick={openReviews}>
                {totalCount > 0 ? `(${totalCount} تقييم)` : '(لا توجد تقييمات بعد)'}
              </button>
            </div>

            <div className="wmp-price-row">
              <span className="wmp-price">{money(price, currency)}</span>
              {hasCompare ? (
                <>
                  <del className="wmp-compare">{money(comparePrice, currency)}</del>
                  <span className="wmp-discount">وفّر {discountPercent}%</span>
                </>
              ) : null}
            </div>

            <div className="wmp-short">
              {descriptionHtml ? (
                <div
                  className="wmp-short-html"
                  dangerouslySetInnerHTML={{ __html: descriptionHtml }}
                />
              ) : (
                descriptionFallback
              )}
            </div>

            <div className="wmp-attributes">
              <div className="wmp-attr-row">
                <span>التوفر</span>
                <span className={inStock ? 'wmp-in-stock' : 'wmp-out-stock'}>
                  {inStock ? 'متوفر في المخزون' : 'غير متوفر حاليًا'}
                </span>
              </div>
              <div className="wmp-attr-row">
                <span>الضمان</span>
                <span>سنة ضمان محلي</span>
              </div>
              <div className="wmp-attr-row">
                <span>الشحن</span>
                <span>24 - 48 ساعة</span>
              </div>
              <div className="wmp-attr-row">
                <span>SKU</span>
                <span className="wmp-mono">{sku}</span>
              </div>
            </div>

            {attributeOptions.length > 0 ? (
              <div className="wmp-variants">
                {attributeOptions.map((attribute) => (
                  <div key={attribute.key} className="wmp-variant">
                    <span className="wmp-variant-label">{attribute.key}</span>
                    <div className="wmp-variant-options">
                      {attribute.values.map((value) => {
                        const active = selectedAttributes[attribute.key] === value;
                        const isColor = attribute.key.toLowerCase().includes('color');
                        return (
                          <button
                            key={value}
                            type="button"
                            className={`wmp-variant-option ${active ? 'is-active' : ''} ${
                              isColor ? 'is-color' : ''
                            }`.trim()}
                            title={value}
                            aria-pressed={active}
                            onClick={() =>
                              setSelectedAttributes((current) => ({
                                ...current,
                                [attribute.key]: value,
                              }))
                            }
                          >
                            {isColor ? (
                              <span
                                className="wmp-color-dot"
                                style={{ backgroundColor: resolveNamedColorSwatch(value) }}
                              />
                            ) : null}
                            <span>{value}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="wmp-buy-row">
              <div className="wmp-qty">
                <button
                  type="button"
                  aria-label="تقليل الكمية"
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                >
                  <MinusIcon size={16} />
                </button>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(event) =>
                    setQuantity(Math.max(1, Number(event.target.value) || 1))
                  }
                  aria-label="الكمية"
                />
                <button
                  type="button"
                  aria-label="زيادة الكمية"
                  onClick={() => setQuantity((value) => value + 1)}
                >
                  <PlusIcon size={16} />
                </button>
              </div>
              <button
                type="button"
                className="wmp-add"
                disabled={!inStock}
                onClick={() => addToCart()}
              >
                <CartIcon size={19} />
                أضف للسلة
              </button>
            </div>

            <div className="wmp-actions">
              <button
                type="button"
                className={`wmp-action ${compared ? 'is-active' : ''}`.trim()}
                onClick={() => setCompared((value) => !value)}
              >
                <CompareIcon size={17} />
                {compared ? 'تمت المقارنة' : 'أضف للمقارنة'}
              </button>
              <button
                type="button"
                className={`wmp-action ${wishlisted ? 'is-active' : ''}`.trim()}
                onClick={() => toggleWishlist(product.id)}
              >
                <HeartIcon size={17} />
                {wishlisted ? 'في المفضلة' : 'أضف للمفضلة'}
              </button>
              <Link to={scoped('/returns')} className="wmp-action">
                <ReturnIcon size={17} />
                الشحن والاستبدال
              </Link>
            </div>

            <div className="wmp-meta">
              <span>
                <strong>SKU:</strong> <span className="wmp-mono">{sku}</span>
              </span>
              <span>
                <strong>التصنيف:</strong> {categoryName}
              </span>
              {tags.length > 0 ? (
                <span>
                  <strong>الوسوم:</strong> {tags.slice(0, 4).join('، ')}
                </span>
              ) : null}
              <button type="button" className="wmp-share" onClick={shareProduct}>
                <ShareIcon size={16} />
                مشاركة المنتج
              </button>
            </div>

            <div className="wmp-trust">
              <div>
                <TruckIcon size={22} />
                <span>شحن سريع ومؤمّن</span>
              </div>
              <div>
                <ShieldIcon size={22} />
                <span>ضمان محلي سنة</span>
              </div>
              <div>
                <ReturnIcon size={22} />
                <span>استبدال خلال 14 يوم</span>
              </div>
            </div>
          </div>
        </div>

        <div className="wmp-tabs" ref={tabsRef}>
          <div className="wmp-tab-head" role="tablist" aria-label="تفاصيل المنتج">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'description'}
              className={`wmp-tab ${tab === 'description' ? 'is-active' : ''}`.trim()}
              onClick={() => setTab('description')}
            >
              الوصف
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'specs'}
              className={`wmp-tab ${tab === 'specs' ? 'is-active' : ''}`.trim()}
              onClick={() => setTab('specs')}
            >
              معلومات إضافية
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'reviews'}
              className={`wmp-tab ${tab === 'reviews' ? 'is-active' : ''}`.trim()}
              onClick={() => setTab('reviews')}
            >
              التقييمات ({totalCount})
            </button>
          </div>

          {tab === 'description' ? (
            <div className="wmp-tab-panel" role="tabpanel">
              {descriptionHtml ? (
                <div
                  className="wmp-description"
                  dangerouslySetInnerHTML={{ __html: descriptionHtml }}
                />
              ) : (
                <div className="wmp-description">
                  <p>{descriptionFallback}</p>
                  <ul>
                    <li>منتج أصلي بضمان محلي معتمد.</li>
                    <li>فحص كامل للجهاز والسيريال قبل الشحن.</li>
                    <li>إمكانية الاستبدال خلال 14 يوم من الاستلام.</li>
                  </ul>
                </div>
              )}
            </div>
          ) : null}

          {tab === 'specs' ? (
            <div className="wmp-tab-panel" role="tabpanel">
              <div className="wmp-specs">
                {specsRows.map((row) => (
                  <div key={row.label} className="wmp-spec-row">
                    <span>{row.label}</span>
                    <span>{row.value}</span>
                  </div>
                ))}
                {Object.entries(selectedAttributes).map(([key, value]) => (
                  <div key={key} className="wmp-spec-row">
                    <span>{key}</span>
                    <span>{value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {tab === 'reviews' ? (
            <div className="wmp-tab-panel" role="tabpanel">
              <div className="wmp-reviews">
                <div className="wmp-reviews-summary">
                  <strong>{averageRating ? averageRating.toFixed(1) : '0.0'}</strong>
                  <Stars rating={averageRating} size={18} />
                  <span>{totalCount} تقييم</span>
                </div>
                {reviews.length > 0 ? (
                  <div className="wmp-review-list">
                    {reviews.slice(0, 6).map((review) => (
                      <article key={review.id} className="wmp-review">
                        <div className="wmp-review-head">
                          <strong>{review.author}</strong>
                          <Stars rating={Number(review.rating) || 0} size={14} />
                          <span className="wmp-review-date">{review.date}</span>
                        </div>
                        {review.title ? <h3>{review.title}</h3> : null}
                        <p>{review.comment}</p>
                        {review.verified ? (
                          <span className="wmp-verified">
                            <CheckIcon size={14} /> شراء موثّق
                          </span>
                        ) : null}
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="wmp-no-reviews">
                    <p>لسه مفيش تقييمات لهذا المنتج.</p>
                    <span>كن أول من يشارك تجربته بعد الشراء.</span>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {related.length > 0 ? (
          <div className="wmp-related">
            <div className="wmp-related-head">
              <h2>منتجات ذات صلة</h2>
            </div>
            <div className="wmp-related-grid">
              {related.map((item) => (
                <RelatedCard
                  key={item.id}
                  product={item}
                  currency={currency}
                  onAdd={(value) =>
                    addItem(
                      {
                        productId: value.id,
                        name: value.name,
                        price: value.price,
                        basePrice: value.price,
                        comparePrice: value.comparePrice,
                        quantity: 1,
                        imageUrl: value.images?.[0],
                      },
                      { openCart: true },
                    )
                  }
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {zoomOpen ? (
        <div
          className="wmp-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="تكبير صورة المنتج"
          onClick={() => setZoomOpen(false)}
        >
          <button
            type="button"
            className="wmp-lightbox-close"
            aria-label="إغلاق"
            onClick={() => setZoomOpen(false)}
          >
            <CloseIcon size={22} />
          </button>
          <img
            src={images[activeImage] || images[0]}
            alt={product.name}
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      ) : null}
    </div>
  );
};

export default WoodmartElectronicsProductPage;
export { WoodmartElectronicsProductPage };
