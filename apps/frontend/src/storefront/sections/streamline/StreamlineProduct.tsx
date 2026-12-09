import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useProduct } from '../../hooks/useProduct';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { useCartStore } from '../../store/useCartStore';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import { StreamlineRail, type StreamlineCardModel } from './StreamlineCard';
import { StreamlineCountdown } from './StreamlineCountdown';
import { StreamlinePromo } from './StreamlinePromo';
import {
  STREAMLINE_RELATED,
  streamlineMedia,
  streamlineProductBySlug,
} from './streamlineData';
import './streamline.css';

const GlobeIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.6 2.4 3.9 5.5 3.9 9s-1.3 6.6-3.9 9c-2.6-2.4-3.9-5.5-3.9-9S9.4 5.4 12 3Z" />
  </svg>
);

const FacebookIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M14 8.5h3V5h-3c-2.5 0-4.5 2-4.5 4.5V12H7v3.5h2.5V22H13v-6.5h3l.7-3.5H13V9.5c0-.6.4-1 1-1Z"
      fill="currentColor"
    />
  </svg>
);

const XIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M17.7 3h3.1l-6.8 7.8L22 21h-6.3l-4.9-6.4L5.2 21H2l7.3-8.4L2.3 3h6.4l4.4 5.9L17.7 3Zm-1.1 16.1h1.7L7.4 4.8H5.6l11 14.3Z"
      fill="currentColor"
    />
  </svg>
);

const PinterestIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M12 3a9 9 0 0 0-3.3 17.4c-.1-.7-.2-1.9 0-2.7l1.1-4.8s-.3-.6-.3-1.4c0-1.4.8-2.4 1.8-2.4.8 0 1.2.6 1.2 1.4 0 .8-.5 2.1-.8 3.2-.2 1 .5 1.8 1.5 1.8 1.7 0 3.1-1.8 3.1-4.5 0-2.3-1.7-4-4.1-4-2.8 0-4.4 2.1-4.4 4.3 0 .8.3 1.7.7 2.2.1.1.1.2.1.3l-.3 1.1c0 .2-.1.2-.3.1-1.2-.6-2-2.4-2-3.8 0-3.1 2.3-6 6.5-6 3.4 0 6.1 2.4 6.1 5.7 0 3.4-2.1 6.1-5.1 6.1-1 0-1.9-.5-2.3-1.1l-.6 2.4c-.2.9-.8 1.9-1.2 2.6A9 9 0 1 0 12 3Z"
      fill="currentColor"
    />
  </svg>
);

const Arrow: React.FC<{ direction: 'left' | 'right' }> = ({ direction }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
    {direction === 'left' ? <path d="M15 5 8 12l7 7" /> : <path d="m9 5 7 7-7 7" />}
  </svg>
);

const StreamlineProduct: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';

  const demoProduct = isPreview ? streamlineProductBySlug(id) : undefined;
  const { product, isLoading } = useProduct(id, { enabled: Boolean(id) && !demoProduct });
  const { products: liveProducts } = useProducts({ limit: 14 }, null, { enabled: !isPreview });

  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';
  const priceLabel = React.useCallback(
    (value: number) =>
      isPreview ? `$${Math.round(value)}` : formatStorefrontCurrency(value, currency),
    [currency, isPreview],
  );

  const href = React.useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const name = demoProduct?.name || product?.name || '';
  const price = demoProduct?.price ?? (Number(product?.price) || 0);
  const comparePrice = demoProduct
    ? demoProduct.comparePrice
    : Number(product?.comparePrice) || undefined;
  const description =
    demoProduct?.description ||
    product?.description ||
    'High coverage, removable pads, and no-dig straps make this a stylish choice for almost any activity. True to size.';
  const sizes = useMemo(
    () => (demoProduct?.sizes?.length ? demoProduct.sizes : ['XS', 'S', 'M', 'L']),
    [demoProduct?.sizes],
  );

  const gallery = useMemo(() => {
    if (demoProduct?.gallery?.length) return demoProduct.gallery;
    if (demoProduct?.image) return [demoProduct.image];
    if (product?.images?.length) return product.images;
    if (product) return [getPrimaryProductImage(product) || streamlineMedia.look];
    return [streamlineMedia.look];
  }, [demoProduct?.gallery, demoProduct?.image, product]);

  const related = useMemo<StreamlineCardModel[]>(() => {
    if (isPreview) {
      return STREAMLINE_RELATED.map((item) => ({
        id: item.id,
        slug: item.slug,
        name: item.name,
        price: item.price,
        comparePrice: item.comparePrice,
        image: item.image,
        hoverImage: item.hoverImage,
        badge: item.badge,
        colors: item.colors,
      }));
    }
    return liveProducts
      .filter((item) => item.id !== product?.id)
      .slice(0, 14)
      .map((item) => ({
        id: item.id,
        slug: item.slug || item.id,
        name: item.name,
        price: Number(item.price) || 0,
        comparePrice: Number(item.comparePrice) || undefined,
        image: getPrimaryProductImage(item) || streamlineMedia.look,
        hoverImage: item.images?.[1] || undefined,
      }));
  }, [isPreview, liveProducts, product?.id]);

  const [activeImage, setActiveImage] = useState(0);
  const [selectedSize, setSelectedSize] = useState(sizes[0]);
  const [openTab, setOpenTab] = useState<string | null>(null);
  const [comparePosition, setComparePosition] = useState(50);
  const compareRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveImage(0);
    setSelectedSize(sizes[0]);
  }, [id, sizes]);

  const addToCart = (openCart: boolean) => {
    addItem(
      {
        productId: demoProduct?.id || product?.id || String(id),
        name,
        price,
        comparePrice,
        imageUrl: gallery[0],
        quantity: 1,
      },
      { openCart },
    );
  };

  const updateComparePosition = (clientX: number) => {
    const rect = compareRef.current?.getBoundingClientRect();
    if (!rect) return;
    const next = ((clientX - rect.left) / rect.width) * 100;
    setComparePosition(Math.min(96, Math.max(4, next)));
  };

  if (isLoading && !demoProduct) {
    return (
      <div className="streamline-scope sl-pdp" data-animate_images="false" dir="ltr" lang="en">
        <div className="page-width" style={{ padding: '80px 40px' }}>
          Loading…
        </div>
      </div>
    );
  }

  if (!demoProduct && !product) {
    return (
      <div className="streamline-scope sl-pdp" data-animate_images="false" dir="ltr" lang="en">
        <div className="page-width" style={{ padding: '120px 40px', textAlign: 'center' }}>
          <h1 className="h1">Product not found</h1>
          <p style={{ marginTop: 20 }}>
            <Link className="btn" to={href('/shop')}>
              Shop all
            </Link>
          </p>
        </div>
      </div>
    );
  }

  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';

  return (
    <div className="streamline-scope sl-pdp" data-animate_images="false" dir="ltr" lang="en">
      <div className="product-section">
        <div className="page-content">
          <div className="page-width">
            <div className="grid">
              <div className="grid__item medium-up--three-fifths">
                <div className="product__photos product__photos--beside">
                  <div className="product__thumbs product__thumbs--beside small--hide">
                    <div className="product__thumbs--scroller">
                      {gallery.map((image, index) => (
                        <div key={`${image}-${index}`} className="product__thumb-item">
                          <button
                            type="button"
                            className={`image-wrap product__thumb${activeImage === index ? ' is-active' : ''}`}
                            style={{ height: 0, paddingBottom: '150%' }}
                            onClick={() => setActiveImage(index)}
                            aria-label={`View image ${index + 1}`}
                          >
                            <img alt="" className="image-element" src={image} loading="lazy" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="product__main-photos">
                    <div className="product__main-photos-wrapper">
                      <div className="product-slideshow">
                        <div className="product-main-slide starting-slide">
                          <div className="product-image-main">
                            <div className="image-wrap" style={{ height: 0, paddingBottom: '150%' }}>
                              <img alt={name} className="photoswipe__image image-element" src={gallery[activeImage]} />
                            </div>
                            <button
                              type="button"
                              className="sl-pdp__zoom"
                              aria-label="Zoom image"
                              onClick={() => setActiveImage((current) => (current + 1) % gallery.length)}
                            >
                              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
                                <circle cx="10.5" cy="10.5" r="6.5" />
                                <path d="m15.5 15.5 5 5" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="sl-pdp__dots">
                  {gallery.map((image, index) => (
                    <button
                      key={`dot-${image}-${index}`}
                      type="button"
                      className={activeImage === index ? 'is-active' : ''}
                      aria-label={`View image ${index + 1}`}
                      onClick={() => setActiveImage(index)}
                    />
                  ))}
                </div>
              </div>

              <div className="grid__item medium-up--two-fifths">
                <div className="product-single__meta">
                  <div className="product-block product-block--header product-single__header small--text-center">
                    <h1 className="h1 product-single__title">{name}</h1>
                  </div>

                  <div className="product-block product-block--price small--text-center">
                    <div className="product-single__prices">
                      <span className="visually-hidden">Regular price</span>
                      <span className="product__price">
                        {comparePrice && comparePrice > price ? (
                          <s className="sl-card__strike">{priceLabel(comparePrice)}</s>
                        ) : null}
                        {priceLabel(price)}
                      </span>
                    </div>
                  </div>

                  <div className="product-block">
                    <div className="variant-wrapper small--text-center">
                      <div className="variant__label">Size</div>
                      <fieldset className="variant-input-wrap">
                        <legend className="hide">Size</legend>
                        {sizes.map((size) => (
                          <div key={size} className="variant-input">
                            <input
                              className="variant__input"
                              type="radio"
                              id={`streamline-size-${size}`}
                              name="size"
                              value={size}
                              checked={selectedSize === size}
                              onChange={() => setSelectedSize(size)}
                            />
                            <label htmlFor={`streamline-size-${size}`} tabIndex={0}>
                              {size}
                            </label>
                          </div>
                        ))}
                      </fieldset>
                    </div>
                  </div>

                  <div className="product-block product-block--sales-point">
                    <ul className="sales-points">
                      <li className="sales-point">
                        <span className="icon-and-text">
                          <span className="sl-sales-icon">
                            <GlobeIcon />
                          </span>
                          <span>Free worldwide shipping</span>
                        </span>
                      </li>
                    </ul>
                  </div>

                  <div className="product-block product-block--sales-point">
                    <ul className="sales-points">
                      <li className="sales-point">
                        <span className="icon-and-text">
                          <span className="sl-stock-dot" />
                          <span>Low stock - 1 item left</span>
                        </span>
                      </li>
                    </ul>
                  </div>

                  <div className="product-block">
                    <div className="payment-buttons">
                      <button type="button" className="sl-add" onClick={() => addToCart(false)}>
                        Add to cart
                      </button>
                      <button type="button" className="sl-buy" onClick={() => addToCart(true)}>
                        Buy it now
                      </button>
                    </div>
                  </div>

                  <div className="product-block">
                    <div className="rte sl-description">
                      <p>
                        <em>
                          This is a demonstration store. Products are for purchase from{' '}
                          <a href="https://urbansavage.com/" rel="noopener noreferrer" target="_blank">
                            Urban Savage
                          </a>
                        </em>
                      </p>
                      <p>{description}</p>
                      <p>64% Polyester, 13% Nylon, 23% Spandex.</p>
                    </div>
                  </div>

                  {[
                    {
                      key: 'size-chart',
                      title: 'Size chart',
                      body: (
                        <table width="100%">
                          <tbody>
                            <tr><td>Size</td><td colSpan={2}>Measurements</td></tr>
                            <tr><td>S</td><td>84-86.5cm</td><td>33-34&quot;</td></tr>
                            <tr><td>M</td><td>89-91cm</td><td>35-36&quot;</td></tr>
                            <tr><td>L</td><td>94-96.5cm</td><td>37-38&quot;</td></tr>
                            <tr><td>XL</td><td>100.5-104cm</td><td>39.5-41&quot;</td></tr>
                          </tbody>
                        </table>
                      ),
                    },
                    {
                      key: 'shipping',
                      title: 'Shipping information',
                      body: (
                        <>
                          <p>Use collapsible tabs for more detailed information that will help customers make a purchasing decision.</p>
                          <p>Ex: Shipping and return policies, size guides, and other common questions.</p>
                        </>
                      ),
                    },
                    {
                      key: 'question',
                      title: 'Ask a question',
                      body: (
                        <form className="contact-form" onSubmit={(event) => event.preventDefault()}>
                          <div className="grid grid--small">
                            <div className="grid__item medium-up--one-half">
                              <label htmlFor="sl-contact-name">Name</label>
                              <input className="input-full" id="sl-contact-name" type="text" />
                            </div>
                            <div className="grid__item medium-up--one-half">
                              <label htmlFor="sl-contact-email">Email</label>
                              <input className="input-full" id="sl-contact-email" type="email" />
                            </div>
                          </div>
                          <label htmlFor="sl-contact-message">Message</label>
                          <textarea className="input-full" id="sl-contact-message" rows={4} />
                          <button className="btn" type="submit">Send</button>
                        </form>
                      ),
                    },
                  ].map((tab) => {
                    const open = openTab === tab.key;
                    return (
                      <div key={tab.key} className="product-block product-block--tab">
                        <div className="collapsibles-wrapper collapsibles-wrapper--border-bottom">
                          <button
                            type="button"
                            className="label collapsible-trigger collapsible-trigger-btn collapsible-trigger-btn--borders collapsible--auto-height"
                            aria-expanded={open}
                            onClick={() => setOpenTab(open ? null : tab.key)}
                          >
                            {tab.title}
                            <span className="collapsible-trigger__icon collapsible-trigger__icon--open" role="presentation" />
                          </button>
                          <div className={`collapsible-content collapsible-content--all${open ? ' is-open' : ''}`}>
                            <div className="collapsible-content__inner rte">{tab.body}</div>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <div className="product-block">
                    <div className="sl-share">
                      <a href={`https://www.facebook.com/sharer.php?u=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noopener noreferrer">
                        <FacebookIcon /> Share
                      </a>
                      <a href={`https://twitter.com/share?url=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noopener noreferrer">
                        <XIcon /> Share
                      </a>
                      <a href={`https://pinterest.com/pin/create/button/?url=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noopener noreferrer">
                        <PinterestIcon /> Pin it
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="index-section">
        <StreamlineCountdown
          title="Countdown"
          text="Use this timer to create urgency and boost sales."
          buttonText="Shop Collection"
          buttonHref={href('/shop')}
          backgroundImage={streamlineMedia.countdown}
          background="#30312c"
          overlay="rgba(39, 39, 39, 0.86)"
          blocks={3}
          pageWidth
        />
      </div>

      <div className="index-section">
        <div className="page-width sl-why">
          <header className="section-header">
            <h2 className="section-header__title">Why Asana?</h2>
          </header>
          <div className="text-column__grid text-center">
            {[
              {
                image: streamlineMedia.icons.shipping,
                title: 'Free shipping',
                text: 'Not sure if this will fit? No problem, send it back for free until you get the right size. Return within 30 days without hassle.',
              },
              {
                image: streamlineMedia.icons.price,
                title: 'Direct pricing',
                text: "We're able to keep quality high and costs low by selling direct to you and avoiding traditional retailing fees.",
              },
              {
                image: streamlineMedia.icons.eco,
                title: 'Free shipping',
                text: 'Made in Canada using 100% ethically-sourced and sustainable materials. We believe in the long term.',
              },
            ].map((item) => (
              <div key={item.title}>
                <div style={{ maxWidth: 70, margin: '0 auto' }}>
                  <div className="image-wrap" style={{ height: 0, paddingBottom: '96%' }}>
                    <img className="image-element" src={item.image} alt="" loading="lazy" />
                  </div>
                </div>
                <div className="h2">{item.title}</div>
                <div className="rte-setting">{item.text}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="index-section--flush">
        <div className="scrolling-text sl-marquee sl-marquee--small">
          <div className="scrolling-text__inner scrolling-text__inner--left" style={{ gap: '40px' }} aria-hidden="true">
            {Array.from({ length: 12 }).map((_, index) => (
              <span key={index}>Free shipping and returns</span>
            ))}
          </div>
        </div>
      </div>

      <StreamlinePromo
        variant="summer"
        title={
          <>
            Our brand new
            <br />
            summer lineup.
          </>
        }
        buttonText="Shop leggings"
        buttonHref={href('/shop?category=leggings')}
        video={streamlineMedia.summerVideo}
        align="center"
      />

      <StreamlineRail
        title="You may also like"
        cards={related}
        hrefFor={(card) => href(`/product/${card.slug}`)}
        priceLabel={priceLabel}
        size="small"
      />

      <div className="index-section">
        <div
          ref={compareRef}
          className="sl-comparison"
          style={{ '--position': `${comparePosition}%` } as React.CSSProperties}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            updateComparePosition(event.clientX);
          }}
          onPointerMove={(event) => {
            if (event.buttons === 1) updateComparePosition(event.clientX);
          }}
        >
          <img src={streamlineMedia.compare[0]} alt="" loading="lazy" />
          <img className="sl-comparison__after" src={streamlineMedia.compare[1]} alt="" loading="lazy" />
          <div className="sl-comparison__line" />
          <button type="button" className="sl-comparison__handle" aria-label="Compare images">
            <Arrow direction="left" />
            <Arrow direction="right" />
          </button>
        </div>
      </div>

      <div className="index-section">
        <div className="page-width sl-editorial">
          <div className="text-column__grid text-center">
            <div>
              <div style={{ maxWidth: 650, margin: '0 auto' }}>
                <div className="image-wrap" style={{ height: 0, paddingBottom: '165.83%' }}>
                  <img className="image-element" src={streamlineMedia.editorial[0]} alt="" loading="lazy" />
                </div>
              </div>
            </div>
            <div>
              <div style={{ maxWidth: 280, margin: '0 auto' }}>
                <div className="image-wrap" style={{ height: 0, paddingBottom: '149.98%' }}>
                  <img className="image-element" src={streamlineMedia.editorial[1]} alt="" loading="lazy" />
                </div>
              </div>
              <div className="h2">Buy a legging and get the matching bra for 1/2 price!</div>
              <div className="rte-setting">
                <p>
                  When you purchase a SET, you can be guaranteed that you&apos;re going to be the best-dressed person at
                  the gym, on the track, in the studio, or wherever you&apos;re wearing your amazing new gear. Slightly
                  high-waisted means the waist hits just below the belly button.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StreamlineProduct;
