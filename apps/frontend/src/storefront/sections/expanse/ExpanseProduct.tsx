import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useProduct } from '../../hooks/useProduct';
import { useProducts, type Product, type ProductVariant } from '../../hooks/useProducts';
import { useCartStore } from '../../store/useCartStore';
import { useStorefrontLocale } from '../../i18n/useStorefrontLocale';
import { buildStorefrontPath, getStorefrontProductRouteKey } from '../../utils/paths';
import {
  ExpanseIcon,
  ExpansePrice,
  ExpanseProductCard,
  getExpanseVendor,
  pickProductsBySlug,
} from './ExpanseShared';
import {
  EXPANSE_COFFEE_SLUGS,
  EXPANSE_SECTION_COPY,
  expanseCopy,
} from './expanseContent';
import './expanse.css';

const REVIEWS = [
  {
    stars: 5,
    quote: {
      ar: 'منتج رائع! هشتريه تاني أكيد.',
      en: 'Great Product! I will definitely buy again!',
    },
    author: 'Sarah E.',
    note: 'Los Angeles, CA',
  },
  {
    stars: 5,
    quote: {
      ar: 'جيبته لأختي وهي حبته جداً! شكراً على خدمة العملاء والتوصيل في الوقت.',
      en: 'I bought it for my sister and she absolutely loves it! Thank you for great customer service and delivery on time!',
    },
    author: 'Diana K.',
    note: 'Atlanta, GA',
  },
  {
    stars: 5,
    quote: {
      ar: 'أحسن خدمة عملاء! طلبت لون مخصص ووصل أحلى من اللي تخيلته.',
      en: 'The best customer service! I chose a custom colour and the order arrived even nicer than I could imagine.',
    },
    author: 'Gene H.',
    note: 'Charlotte, NC',
  },
  {
    stars: 4,
    quote: {
      ar: 'أنماط جميلة وجودة ممتازة.',
      en: 'Lovely patterns and quality.',
    },
    author: 'Kathrine S.',
    note: 'Reno, CA',
  },
];

const COLOR_MAP: Record<string, string> = {
  red: '#b3261e',
  black: '#111111',
  white: '#f5f5f5',
  silver: '#b8b8b8',
  steel: '#9ca3af',
  green: '#4d6a4a',
  blue: '#2f466b',
  beige: '#d8c8b0',
  cream: '#efe7d8',
  grey: '#8a8a8a',
  gray: '#8a8a8a',
  'stainless steel': '#b8b8b8',
  'أسود': '#111111',
  'أحمر': '#b3261e',
  'أبيض': '#f5f5f5',
  'فضي': '#b8b8b8',
};

const ARABIC_OPTION_LABELS: Record<string, string> = {
  Size: 'المقاس',
  Color: 'اللون',
  Colour: 'اللون',
  Finish: 'التشطيب',
};

const ARABIC_OPTION_VALUES: Record<string, string> = {
  Red: 'أحمر',
  Black: 'أسود',
  White: 'أبيض',
  Silver: 'فضي',
  '1 cup': 'كوب واحد',
  '3 cup': '3 أكواب',
  '6 cup': '6 أكواب',
};

const getVariantAttributes = (variant?: ProductVariant | null): Record<string, string> => {
  if (!variant) return {};
  if (variant.attributes && typeof variant.attributes === 'object') {
    return variant.attributes;
  }
  if (variant.attributeValues && typeof variant.attributeValues === 'object') {
    return variant.attributeValues as Record<string, string>;
  }
  return {};
};

const ExpanseProduct: React.FC = () => {
  const location = useLocation();
  const { locale } = useStorefrontLocale();
  const slug = getStorefrontProductRouteKey(location.pathname) || undefined;
  const { product } = useProduct(slug);
  const { products } = useProducts({ limit: 24 });
  const addItem = useCartStore((state) => state.addItem);
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string>>({});

  const copy = (key: keyof typeof EXPANSE_SECTION_COPY) =>
    expanseCopy(EXPANSE_SECTION_COPY[key], locale);

  const linkTo = (href: string) =>
    buildStorefrontPath(location.pathname, href, location.search);

  const variants = useMemo(
    () => (product?.variants || product?.productVariants || []) as ProductVariant[],
    [product],
  );

  const optionGroups = useMemo(() => {
    if (!variants.length) return [] as Array<{ key: string; values: string[] }>;
    const groups = new Map<string, Set<string>>();
    variants.forEach((variant) => {
      const attrs = getVariantAttributes(variant);
      Object.entries(attrs).forEach(([key, value]) => {
        if (!value) return;
        if (!groups.has(key)) groups.set(key, new Set());
        groups.get(key)?.add(String(value));
      });
    });
    return [...groups.entries()].map(([key, values]) => ({
      key,
      values: [...values],
    }));
  }, [variants]);

  useEffect(() => {
    if (!variants.length) {
      setSelectedAttributes({});
      return;
    }
    const available = variants.find((variant) => variant.available !== false) || variants[0];
    setSelectedAttributes(getVariantAttributes(available));
    setQuantity(1);
    setActiveImage(0);
  }, [variants, product?.id]);

  const selectedVariant = useMemo(() => {
    if (!variants.length) return null;
    const match = variants.find((variant) => {
      const attrs = getVariantAttributes(variant);
      return Object.entries(selectedAttributes).every(
        ([key, value]) => String(attrs[key] || '') === String(value || ''),
      );
    });
    return match || null;
  }, [variants, selectedAttributes]);

  const price = Number(selectedVariant?.price || product?.price || 0);
  const comparePrice = Number(selectedVariant?.comparePrice || product?.comparePrice || 0);
  const images = useMemo(() => {
    const list = (product?.images || []).filter(Boolean);
    return list.length ? list : product?.mainImage ? [product.mainImage] : [];
  }, [product]);
  const stock = Number(
    (selectedVariant as Record<string, unknown> | null)?.stock
      ?? (product as Record<string, unknown> | null)?.stock
      ?? 6,
  );
  const soldOut =
    (selectedVariant as Record<string, unknown> | null)?.available === false
    || (product as Record<string, unknown> | null)?.available === false
    || stock === 0;

  const related = useMemo(() => {
    if (!product) return [];
    const sameCategory = products.filter(
      (item) => item.id !== product.id && item.categoryId && item.categoryId === product.categoryId,
    );
    const pool = sameCategory.length >= 4 ? sameCategory : products.filter((item) => item.id !== product.id);
    return pickProductsBySlug(pool, EXPANSE_COFFEE_SLUGS, 4).slice(0, 4);
  }, [products, product]);

  const handleAddToCart = () => {
    if (!product) return;
    const attrs = getVariantAttributes(selectedVariant);
    const attributeLabel = Object.values(attrs).filter(Boolean).join(' / ');
    const cartAttributes = Object.fromEntries(
      Object.entries(attrs).map(([key, value]) => [
        locale === 'ar' ? ARABIC_OPTION_LABELS[key] || key : key,
        locale === 'ar' ? ARABIC_OPTION_VALUES[value] || value : value,
      ]),
    );
    addItem(
      {
        productId: product.id,
        productSlug: product.slug,
        variantId: selectedVariant?.id || null,
        name: attributeLabel ? `${product.name} - ${attributeLabel}` : product.name,
        price,
        comparePrice: comparePrice || undefined,
        quantity,
        imageUrl: (selectedVariant as Record<string, unknown> | null)?.image as string
          || images[0],
        attributes: cartAttributes,
        productColor: attrs.Color || attrs['اللون'] || attrs.color || undefined,
        productSize: attrs.Size || attrs['المقاس'] || attrs.size || undefined,
      },
      { openCart: true },
    );
  };

  if (!product) {
    return (
      <div className="expanse-theme ex-pdp">
        <div className="ex-container">
          <div style={{ minHeight: '55vh', display: 'grid', placeItems: 'center' }}>
            <div style={{ textAlign: 'center', color: '#7d7b78' }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  border: '2px solid #e7e3e2',
                  borderTopColor: '#272831',
                  borderRadius: '50%',
                  margin: '0 auto 14px',
                  animation: 'ex-spin 0.8s linear infinite',
                }}
              />
              {locale === 'en' ? 'Loading product…' : 'جاري تحميل المنتج…'}
            </div>
          </div>
        </div>
        <style>{'@keyframes ex-spin{to{transform:rotate(360deg)}}'}</style>
      </div>
    );
  }

  const categoryName = (product.category as Record<string, unknown> | undefined)?.nameEn && locale === 'en'
    ? String((product.category as Record<string, unknown>).nameEn)
    : product.category?.name || '';
  const categoryId = product.categoryId || '';
  const vendor = getExpanseVendor(product);

  return (
    <div className="expanse-theme ex-pdp">
      <div className="ex-container">
        <nav className="ex-pdp-breadcrumb" aria-label="Breadcrumb">
          <Link to={linkTo('/')}>{locale === 'en' ? 'Home' : 'الرئيسية'}</Link>
          <span>/</span>
          {categoryName ? (
            <>
              <Link to={linkTo(`/shop?category=${encodeURIComponent(categoryId || categoryName)}`)}>
                {categoryName}
              </Link>
              <span>/</span>
            </>
          ) : null}
          <span>{product.name}</span>
        </nav>

        <div className="ex-pdp-grid">
          <div className="ex-pdp-gallery">
            <div className="ex-pdp-thumbs">
              {images.map((image, index) => (
                <button
                  type="button"
                  key={`${image}-${index}`}
                  className={`ex-pdp-thumb ${index === activeImage ? 'is-active' : ''}`}
                  onClick={() => setActiveImage(index)}
                  aria-label={`${product.name} ${index + 1}`}
                >
                  <img src={image} alt="" loading="lazy" />
                </button>
              ))}
            </div>
            <div className="ex-pdp-main-image">
              {images[activeImage] ? (
                <img src={images[activeImage]} alt={product.name} />
              ) : null}
            </div>
          </div>

          <div className="ex-pdp-info">
            <h1 className="ex-pdp-title">{product.name}</h1>
            {vendor ? <div className="ex-pdp-vendor">{vendor}</div> : null}

            {optionGroups.map((group) => {
              const isColor = /color|colour|لون/i.test(group.key);
              return (
                <div className="ex-pdp-option" key={group.key}>
                  <div className="ex-pdp-option-label">
                    {locale === 'ar'
                      ? ARABIC_OPTION_LABELS[group.key] || group.key
                      : group.key}
                    {selectedAttributes[group.key]
                      ? ` — ${
                          locale === 'ar'
                            ? ARABIC_OPTION_VALUES[selectedAttributes[group.key]] || selectedAttributes[group.key]
                            : selectedAttributes[group.key]
                        }`
                      : ''}
                  </div>
                  <div className="ex-pdp-option-values">
                    {group.values.map((value) => {
                      const isActive = selectedAttributes[group.key] === value;
                      if (isColor) {
                        const color = COLOR_MAP[value.toLowerCase()] || '#d8d4d0';
                        return (
                          <button
                            type="button"
                            key={value}
                            className={`ex-pdp-swatch ${isActive ? 'is-active' : ''}`}
                            onClick={() =>
                              setSelectedAttributes((current) => ({ ...current, [group.key]: value }))
                            }
                            aria-label={value}
                            title={value}
                          >
                            <span style={{ background: color }} />
                          </button>
                        );
                      }
                      return (
                        <button
                          type="button"
                          key={value}
                          className={`ex-pdp-option-value ${isActive ? 'is-active' : ''}`}
                          onClick={() =>
                            setSelectedAttributes((current) => ({ ...current, [group.key]: value }))
                          }
                        >
                          {locale === 'ar' ? ARABIC_OPTION_VALUES[value] || value : value}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div className="ex-pdp-price">
              <ExpansePrice value={price} compareValue={comparePrice} locale={locale} />
            </div>

            <div className="ex-pdp-trust">
              <div className="ex-pdp-trust-row">
                <ExpanseIcon name="globe" size={18} />
                <span>{locale === 'en' ? 'Free worldwide shipping' : 'شحن مجاني لجميع المحافظات'}</span>
              </div>
              <div className="ex-pdp-trust-row">
                <ExpanseIcon name="returns" size={18} />
                <span>{locale === 'en' ? 'Free returns' : 'استرجاع مجاني'}</span>
              </div>
              <div className="ex-pdp-trust-row">
                <ExpanseIcon name="leaf" size={18} />
                <span>{locale === 'en' ? 'Carbon neutral' : 'تغليف صديق للبيئة'}</span>
              </div>
              <div className="ex-pdp-trust-row">
                <ExpanseIcon name="lock" size={18} />
                <span>{locale === 'en' ? 'Secure payments' : 'دفع آمن'}</span>
              </div>
            </div>

            {!soldOut ? (
              <div className="ex-pdp-stock">
                <span className="ex-pdp-stock-dot" />
                <span>
                  {locale === 'en'
                    ? `Low stock - ${stock} item${stock === 1 ? '' : 's'} left`
                    : `المتبقي ${stock} قطعة فقط`}
                </span>
              </div>
            ) : null}

            <div className="ex-pdp-buy-row">
              <div className="ex-qty">
                <button
                  type="button"
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                  aria-label={locale === 'en' ? 'Decrease quantity' : 'تقليل الكمية'}
                >
                  −
                </button>
                <span>{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((value) => Math.min(99, value + 1))}
                  aria-label={locale === 'en' ? 'Increase quantity' : 'زيادة الكمية'}
                >
                  +
                </button>
              </div>
              <button
                type="button"
                className="ex-pdp-add"
                onClick={handleAddToCart}
                disabled={soldOut}
              >
                {soldOut
                  ? copy('soldOut')
                  : copy('addToCart')}
              </button>
            </div>

            <div className="ex-pdp-pickup">
              <ExpanseIcon name="box" size={18} />
              <span>
                {locale === 'en'
                  ? 'Pickup available at Cairo warehouse. Usually ready in 2-4 days.'
                  : 'الاستلام متاح من مخزن القاهرة. جاهز عادة خلال 2-4 أيام.'}
              </span>
            </div>

            <div className="ex-pdp-accordions">
              <details className="ex-pdp-accordion" open>
                <summary>
                  <span>{locale === 'en' ? 'Description' : 'التفاصيل'}</span>
                  <ExpanseIcon name="chevron" size={14} />
                </summary>
                <div className="ex-pdp-accordion-body">
                  {locale === 'ar'
                    ? (product as Record<string, unknown>).descriptionAr as string || product.description
                    : product.description}
                </div>
              </details>
              <details className="ex-pdp-accordion">
                <summary>
                  <span>{locale === 'en' ? 'Shipping information' : 'الشحن والتوصيل'}</span>
                  <ExpanseIcon name="chevron" size={14} />
                </summary>
                <div className="ex-pdp-accordion-body">
                  {locale === 'en'
                    ? 'We ship across Egypt within 2-4 business days. Free returns within 14 days on unused items.'
                    : 'بنشحن لكل المحافظات خلال 2-4 أيام عمل. استرجاع مجاني خلال 14 يوم للمنتجات غير المستخدمة.'}
                </div>
              </details>
              <details className="ex-pdp-accordion">
                <summary>
                  <span>{locale === 'en' ? 'Ask a question' : 'اسأل عن المنتج'}</span>
                  <ExpanseIcon name="chevron" size={14} />
                </summary>
                <div className="ex-pdp-accordion-body">
                  <Link to={linkTo('/contact')}>
                    {locale === 'en' ? 'Contact our team' : 'كلم فريقنا'}
                  </Link>
                </div>
              </details>
            </div>
          </div>
        </div>

        {related.length ? (
          <div className="ex-pdp-related">
            <div className="ex-section-head">
              <h2 className="ex-section-title">{locale === 'en' ? 'You may also like' : 'ممكن يعجبك كمان'}</h2>
            </div>
            <div className="ex-product-rail">
              {related.map((item) => (
                <ExpanseProductCard
                  key={item.id}
                  product={item}
                  locale={locale}
                  soldOutLabel={copy('soldOut')}
                />
              ))}
            </div>
          </div>
        ) : null}

        <div className="ex-pdp-reviews">
          <h2 className="ex-pdp-reviews-title">{locale === 'en' ? 'From our customers' : 'من عملائنا'}</h2>
          <div className="ex-pdp-review-grid">
            {REVIEWS.map((review) => (
              <div className="ex-pdp-review" key={review.author}>
                <div className="ex-pdp-stars">{'★'.repeat(review.stars)}{'☆'.repeat(5 - review.stars)}</div>
                <p style={{ margin: 0 }}>{expanseCopy(review.quote, locale)}</p>
                <div className="ex-pdp-review-author">
                  {review.author} — {review.note}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExpanseProduct;
