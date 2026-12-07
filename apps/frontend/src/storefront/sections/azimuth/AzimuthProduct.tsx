import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useProduct } from '../../hooks/useProduct';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { useCartStore } from '../../store/useCartStore';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import { AzimuthProductCard, type AzimuthCardModel } from './AzimuthHome';
import {
  AZIMUTH_PRODUCTS,
  azimuthProductBySlug,
  type AzimuthProduct as AzimuthProductData,
} from './azimuthData';
import './azimuth.css';

const ArrowGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
    <path d="M8 5.5 17 12l-9 6.5V5.5Z" fill="currentColor" />
  </svg>
);

const formatDemoPrice = (value: number) => `€${value.toFixed(2).replace('.', ',')}`;

const DEFAULT_SIZES = ['S', 'M', 'L'];

const FEATURE_TAGS = [
  'Sweat-Wicking',
  'Quick-Dry Finish',
  'Breathable',
  'Targeted Mesh Zones',
  'Lightweight',
  '210gsm Fabric',
  '4-Way Stretch',
  '75% Nylon, 25% Elastane',
  'Full Mobility',
  'Gusseted Construction',
  'Squat-Proof',
  'Dense, Opaque Knit',
];

const SPECS = [
  { label: 'Fabric', value: 'Recycled nylon stretch with targeted mesh panels.' },
  { label: 'Fit', value: 'Second-skin fit with a wide, stay-put underband.' },
  { label: 'Support', value: 'Medium support — built for training, yoga and court days.' },
  { label: 'Care', value: 'Machine wash cold, lay flat to dry. Do not tumble dry.' },
];

const FAQ = [
  {
    q: 'How do I choose my size?',
    a: 'Take your usual bra size. If you are between sizes, size up for a softer fit or stay true to size for a compressive feel.',
  },
  {
    q: 'What is the returns window?',
    a: 'Unworn pieces with tags attached can be returned within 14 days of delivery.',
  },
  {
    q: 'When will my order arrive?',
    a: 'Orders placed before 2pm ship the same day. Delivery takes 2–4 working days.',
  },
  {
    q: 'How should I care for my set?',
    a: 'Machine wash cold with like colours, lay flat to dry and avoid fabric softener to keep the stretch and finish.',
  },
  {
    q: 'Is the fabric squat-proof?',
    a: 'Yes. The dense, opaque knit is tested through deep squats, lunges and long holds.',
  },
];

const toCard = (product: AzimuthProductData): AzimuthCardModel => ({
  id: product.id,
  slug: product.slug,
  name: product.name,
  price: product.price,
  comparePrice: product.comparePrice,
  image: product.image,
  hoverImage: product.hoverImage,
  colors: product.colors,
  categoryId: product.categoryId,
});

const AzimuthProduct: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);

  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';

  const previewHref = React.useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';

  const priceLabel = React.useCallback(
    (value: number) =>
      isPreview ? formatDemoPrice(value) : formatStorefrontCurrency(value, currency),
    [currency, isPreview],
  );

  const demoProduct = isPreview ? azimuthProductBySlug(id) : undefined;
  const { product: liveProduct } = useProduct(id, {
    enabled: Boolean(id) && !demoProduct,
  });

  const { products: liveProducts } = useProducts({ limit: 8 }, null, {
    enabled: !isPreview,
  });

  const images = useMemo(() => {
    if (demoProduct) {
      return [
        demoProduct.image,
        ...(demoProduct.hoverImage ? [demoProduct.hoverImage] : []),
        ...(demoProduct.colors?.map((color) => color.swatch) || []),
      ].filter((image, index, list) => image && list.indexOf(image) === index);
    }
    if (liveProduct) {
      const primary = getPrimaryProductImage(liveProduct);
      return [primary, ...(liveProduct.images || [])].filter(
        (image, index, list): image is string => Boolean(image) && list.indexOf(image) === index,
      );
    }
    return [];
  }, [demoProduct, liveProduct]);

  const liveSizes = useMemo(() => {
    const sizes = new Set<string>();
    (liveProduct?.variants || liveProduct?.productVariants || []).forEach((variant) => {
      const attrs = variant.attributes || {};
      Object.entries(attrs).forEach(([key, value]) => {
        if (value && /size|مقاس/i.test(key)) sizes.add(String(value));
      });
      const values = variant.attributeValues;
      if (values && typeof values === 'object' && !Array.isArray(values)) {
        Object.entries(values).forEach(([key, value]) => {
          if (value && /size|مقاس/i.test(key)) sizes.add(String(value));
        });
      }
    });
    return Array.from(sizes);
  }, [liveProduct]);

  const sizes = isPreview ? DEFAULT_SIZES : liveSizes.length ? liveSizes : DEFAULT_SIZES;
  const [selectedSize, setSelectedSize] = useState(sizes[0] || 'S');
  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState(0);
  const [activeColor, setActiveColor] = useState(0);
  const [openSection, setOpenSection] = useState('details');
  const [countdown, setCountdown] = useState(2 * 86400 + 2 * 3600 + 58 * 60 + 59);

  useEffect(() => {
    setSelectedSize(sizes[0] || 'S');
  }, [sizes]);

  useEffect(() => {
    setActiveImage(0);
    setActiveColor(0);
  }, [id]);



  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown((current) => (current > 0 ? current - 1 : 3 * 86400));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const name = demoProduct?.name || liveProduct?.name || 'Product';
  const description =
    demoProduct?.description ||
    liveProduct?.description ||
    'Second-skin activewear made from recycled stretch fabric, tested by women who train daily.';
  const price = demoProduct?.price ?? (Number(liveProduct?.price) || 0);
  const comparePrice =
    demoProduct?.comparePrice ?? (Number(liveProduct?.comparePrice) || undefined);
  useEffect(() => {
    if (name) {
      document.title = `${name} – Azimuth Workout`;
    }
  }, [name]);

  const colors = demoProduct?.colors || [];
  const currentImage = images[activeImage] || images[0] || '';
  const days = Math.floor(countdown / 86400);
  const hours = Math.floor((countdown % 86400) / 3600);
  const minutes = Math.floor((countdown % 3600) / 60);
  const seconds = countdown % 60;

  const related = useMemo<AzimuthCardModel[]>(() => {
    if (isPreview) {
      return AZIMUTH_PRODUCTS.filter((item) => item.id !== demoProduct?.id)
        .filter((item) => item.categoryId === demoProduct?.categoryId)
        .slice(0, 4)
        .map(toCard);
    }
    return liveProducts
      .filter((item) => item.id !== liveProduct?.id)
      .slice(0, 4)
      .map((item) => ({
        id: item.id,
        slug: item.slug || item.id,
        name: item.name,
        price: Number(item.price) || 0,
        comparePrice: Number(item.comparePrice) || undefined,
        image: getPrimaryProductImage(item) || '',
        hoverImage: getPrimaryProductImage(item) || undefined,
        categoryId: item.categoryId || item.category?.id,
      }));
  }, [demoProduct, isPreview, liveProduct, liveProducts]);

  const buildCartItem = () => ({
    productId: demoProduct?.id || liveProduct?.id || id || name,
    variantId: liveProduct?.variants?.[0]?.id,
    name,
    price,
    comparePrice,
    imageUrl: currentImage,
    quantity,
    attributes: { Size: selectedSize },
  });

  const addToCart = () => addItem(buildCartItem(), { openCart: true });

  const toggleSection = (key: string) =>
    setOpenSection((current) => (current === key ? '' : key));

  return (
    <div className="azm-root" dir="ltr" lang="en">
      <div className="azp-top">
        <div className="azp-gallery">
          <div className="azp-gallery__grid">
            <div className="azp-gallery__panel">
              {currentImage ? <img src={currentImage} alt={name} /> : null}
            </div>
            <div className="azp-gallery__panel azp-gallery__panel--model">
              <img src={images[1] || currentImage} alt={`${name} worn`} />
            </div>
          </div>
        </div>

        <div className="azp-info">
          <span className="azp-stock">In Stock</span>
          <h1 className="azp-title">{name}</h1>
          <div className="azp-price">
            <span>{priceLabel(price)}</span>
            {comparePrice ? <span className="azp-compare">{priceLabel(comparePrice)}</span> : null}
          </div>
          <p className="azp-description">{description}</p>

          <div className="azp-countdown">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
              <path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="azp-countdown__label">Sale ends in:</span>
            <span className="azp-countdown__time">
              {String(days).padStart(2, '0')} d : {String(hours).padStart(2, '0')} hrs :{' '}
              {String(minutes).padStart(2, '0')} min : {String(seconds).padStart(2, '0')} sec
            </span>
          </div>

            {colors.length ? (
              <div className="azp-option">
                <span className="azp-option__label">Color: {colors[activeColor]?.name}</span>
                <div className="azp-swatches">
                  {colors.map((color, index) => (
                    <button
                      key={color.name}
                      type="button"
                      className={`azp-swatch${index === activeColor ? ' is-active' : ''}`}
                      onClick={() => {
                        setActiveColor(index);
                        const imageIndex = images.indexOf(color.swatch);
                        if (imageIndex >= 0) setActiveImage(imageIndex);
                      }}
                      aria-label={color.name}
                    >
                      <img src={color.swatch} alt="" />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="azp-option">
              <span className="azp-option__label">Size:</span>
              <div className="azp-sizes">
                {sizes.map((size) => (
                  <button
                    key={size}
                    type="button"
                    className={`azp-size${size === selectedSize ? ' is-active' : ''}`}
                    onClick={() => setSelectedSize(size)}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>

            <div className="azp-buy">
              <div className="azp-qty">
                <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">
                  −
                </button>
                <span>{quantity}</span>
                <button type="button" onClick={() => setQuantity((q) => q + 1)} aria-label="Increase quantity">
                  +
                </button>
              </div>
              <button type="button" className="azm-btn azm-btn--dark azp-add" onClick={addToCart}>
                Add to Cart
              </button>
            </div>

            <div className="azp-pickup">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
                <path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                <path d="m4 7.5 8 4.5 8-4.5M12 12v9" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
              </svg>
              <div>
                <strong>Pickup available at Shop location</strong>
                <span>Usually ready in 24 hours</span>
                <Link to={previewHref('/contact')}>Check Details</Link>
              </div>
            </div>

            <div className="azp-tags">
              {FEATURE_TAGS.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>

            {related.length ? (
              <div className="azp-pairs">
                <div className="azp-pairs__head">
                  <span>Pairs Well With</span>
                  <Link to={previewHref('/shop')}>Shop all</Link>
                </div>
                <div className="azp-pairs__grid">
                  {related.slice(0, 3).map((item) => (
                    <Link key={item.id} to={previewHref(`/product/${item.slug}`)} className="azp-pair">
                      <img src={item.image} alt={item.name} loading="lazy" />
                      <span>{item.name}</span>
                      <small>{priceLabel(item.price)}</small>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="azp-accordions">
              {[
                { key: 'delivery', title: 'Delivery and Returns', body: 'Free shipping over €200. Delivery in 2–4 working days. Returns accepted within 14 days.' },
                { key: 'custom', title: 'Customization', body: 'Need a different size or a team order? Contact us and we will help.' },
                { key: 'details', title: 'Details', body: description },
              ].map((item) => (
                <div key={item.key} className="azp-accordion">
                  <button
                    type="button"
                    className="azp-accordion__head"
                    aria-expanded={openSection === item.key}
                    onClick={() => toggleSection(item.key)}
                  >
                    <span>{item.title}</span>
                    <span aria-hidden="true">{openSection === item.key ? '−' : '+'}</span>
                  </button>
                  {openSection === item.key ? <p className="azp-accordion__body">{item.body}</p> : null}
                </div>
              ))}
            </div>
          </div>
        </div>

      <section className="azp-media-banner" aria-label="Campaign">
        <img src="/theme-assets/tpl-077-azimuth/demo-02-slider-02.webp" alt="" />
      </section>

      <section className="azp-multicolumn">
        <div className="azm-container azp-multicolumn__inner">
          <div className="azp-multicolumn__head">
            <span className="azm-eyebrow">Made to move</span>
            <h2 className="azm-title">Built for Every Session</h2>
          </div>
          <div className="azp-feature__grid">
            <div>
              <h3>Featherlight Feel</h3>
              <p>Light, soft-touch fabric you'll barely notice, so your focus stays on the workout.</p>
            </div>
            <div>
              <h3>Quick-Dry Fabric</h3>
              <p>Sweat moves off your skin and dries fast, from warmup to cooldown.</p>
            </div>
            <div>
              <h3>Four-Way Stretch</h3>
              <p>Stretches and recovers in every direction, through squats, lunges and long holds.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="azm-container azp-hotspots" aria-label="Inside the rib set">
        <div className="azp-hotspots__head">
          <span className="azm-eyebrow">Inside the rib set</span>
          <h2 className="azm-title">A closer look at the details</h2>
          <p className="azm-copy">
            A soft ribbed knit, double straps and flat contrast seams, each chosen to support you
            through long sessions and everyday wear.
          </p>
        </div>
        <div className="azp-hotspots__stage">
          <img src="/theme-assets/tpl-077-azimuth/demo-02-hotspots-01.webp" alt="" loading="lazy" />
          <span className="azp-hotspot" style={{ left: '38%', top: '46%' }}><i>+</i></span>
          <span className="azp-hotspot" style={{ left: '62%', top: '56%' }}><i>+</i></span>
        </div>
      </section>

      <section className="azp-showcase">
        <div className="azp-showcase__media">
          <img src="/theme-assets/tpl-077-azimuth/demo-02-advantages-02.webp" alt="" loading="lazy" />
        </div>
        <div className="azp-showcase__body">
          <span className="azm-eyebrow">Made for the long run</span>
          <h2 className="azm-title">Tested by women who train daily</h2>
          <p className="azm-copy">
            Every Azimuth piece starts with recycled stretch fabric and is finished with flat seams,
            so it feels as good in the last rep as the first.
          </p>
          <Link className="azm-btn azm-btn--secondary" to={previewHref('/shop')}>
            <span>Shop the Collection</span>
            <ArrowGlyph />
          </Link>
        </div>
      </section>

      <section className="azm-container azp-details" aria-label="Every detail up close">
        <div className="azp-details__head">
          <span className="azm-eyebrow">Every detail, up close</span>
          <h2 className="azm-title">The small details that make it work</h2>
        </div>
        <div className="azp-details__list">
          {[
            ['Flatlock seams', 'Smooth, chafe-free seams sit flat against the skin under leggings and layers.'],
            ['Supportive underband', 'A wide, firm underband keeps everything steady through sprints and jumps.'],
            ['Recycled stretch', 'Soft, quick-dry yarns with four-way stretch that recovers after every wash.'],
          ].map(([title, body], index) => (
            <div key={title} className="azp-details__item">
              <span>0{index + 1}</span>
              <div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="azp-social-strip" aria-label="Follow us">
        <div className="azm-container azp-social-strip__grid">
          <div>
            <span className="azm-eyebrow">Follow, tag, train together</span>
            <h2 className="azm-title">Move with the Azimuth community</h2>
            <p>Follow us for new drops, real training ideas and styling notes from women who move in Azimuth.</p>
          </div>
          <div className="azp-social-strip__images">
            <img src="/theme-assets/tpl-077-azimuth/demo-02-social-media-01.webp" alt="" loading="lazy" />
            <img src="/theme-assets/tpl-077-azimuth/demo-02-social-media-02.webp" alt="" loading="lazy" />
          </div>
        </div>
      </section>

      <section className="azp-compare">
        <div className="azm-container">
          <div className="azp-compare__head">
            <span className="azm-eyebrow">Find your one-piece</span>
            <h2 className="azm-title">Compare the fits</h2>
            <p className="azm-copy">
              Three silhouettes made for different sessions. Compare stretch, weight, support and
              airflow side by side.
            </p>
          </div>
          <div className="azp-compare__grid">
            {related.slice(0, 3).map((item) => (
              <article key={item.id} className="azp-compare__card">
                <Link to={previewHref(`/product/${item.slug}`)}>
                  <img src={item.image} alt={item.name} loading="lazy" />
                  <h3>{item.name}</h3>
                  <span className="azp-compare__price">{priceLabel(item.price)}</span>
                </Link>
                <dl>
                  <div><dt>Fabric</dt><dd>Recycled stretch</dd></div>
                  <div><dt>Support</dt><dd>Medium</dd></div>
                  <div><dt>Stretch</dt><dd>Four-way</dd></div>
                  <div><dt>Best for</dt><dd>Studio & gym</dd></div>
                  <div><dt>Airflow</dt><dd>Breathable panels</dd></div>
                </dl>
                <Link className="azm-btn azm-btn--secondary" to={previewHref(`/product/${item.slug}`)}>
                  <span>View Product</span>
                  <ArrowGlyph />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="azp-stats">
        <div className="azm-container">
          <div className="azp-stats__head">
            <span className="azm-eyebrow">Our results in numbers</span>
            <h2 className="azm-title">Built to keep up</h2>
          </div>
          <div className="azp-stats__grid">
            <div><strong>100+</strong><span>Wash cycles every fabric is tested through</span></div>
            <div><strong>24H</strong><span>Dispatch on in-stock orders</span></div>
            <div><strong>99%</strong><span>Would recommend to a friend</span></div>
            <div><strong>10K</strong><span>Women training in Azimuth</span></div>
          </div>
        </div>
      </section>

      <section className="azm-container azm-section-gap azp-specs">
        <h2 className="azm-title azp-specs__title">Specifications</h2>
        <div className="azp-specs__table">
          {SPECS.map((row) => (
            <div key={row.label} className="azp-specs__row">
              <span>{row.label}</span>
              <p>{row.value}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="azm-container azm-section-gap azp-faq">
        <div className="azp-faq__intro">
          <span className="azm-eyebrow">Need a hand?</span>
          <h2 className="azm-title">FAQ</h2>
          <p className="azm-copy">Everything you need to know about fit, delivery and care.</p>
        </div>
        <div className="azp-faq__list">
          {FAQ.map((item) => (
            <div key={item.q}>
              <h3>{item.q}</h3>
              <p>{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      {related.length ? (
        <section className="azm-container azm-section-gap" aria-label="You may also like">
          <div className="azm-head">
            <h2 className="azm-title azm-head__title">You May Also Like</h2>
            <Link className="azm-btn azm-btn--secondary" to={previewHref('/shop')}>
              <span>Shop All</span>
              <ArrowGlyph />
            </Link>
          </div>
          <div className="azm-rail">
            {related.map((card) => (
              <AzimuthProductCard
                key={card.id}
                card={card}
                href={previewHref(`/product/${card.slug}`)}
                priceLabel={priceLabel}
              />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
};

export default AzimuthProduct;
