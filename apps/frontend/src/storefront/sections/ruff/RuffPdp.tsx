import React from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useStorefrontTheme } from '../../engine/ThemeProvider';
import { useProduct } from '../../hooks/useProduct';
import { useCartStore } from '../../store/useCartStore';
import { buildStorefrontPath } from '../../utils/paths';
import { RUFF_PRODUCT_BY_SLUG, formatRuffPrice, ruffAsset } from './ruffData';
import { CheckIcon, RuffLink, useRuffEnglishLocale, useRuffHref } from './RuffShared';
import './ruff.css';

const PDP_DETAIL_CARDS = [
  {
    image: ruffAsset('01-column.webp'),
    title: 'Made with Care',
    body: 'Every piece is cut, sewn and checked by hand at our Portland studio, in small runs with low waste on every run. Seams are bar-tacked at every pull point, and nothing leaves the table untested.',
  },
  {
    image: ruffAsset('02-column.webp'),
    title: 'Pet Safe Materials',
    body: 'Everything that touches fur, paws or a food bowl is made from people-safe, BPA-free plastics, lead-free brass and OEKO-TEX certified dyes. Nothing toxic, nothing that gets chewed or licked.',
  },
  {
    image: ruffAsset('03-column.webp'),
    title: 'Designed for Real Life',
    body: 'Every design starts with how pets actually play, walk and rest. We test each piece on real dogs and cats for a full month or more, then fix whatever rubs, sticks or wears too soon.',
  },
];

const PDP_FAQ = [
  { q: 'Do you ship internationally?', a: 'Yes. We ship worldwide, and delivery is calculated at checkout based on your address.' },
  { q: 'How do I find the right size?', a: 'Measure the widest part of the chest and the base of the neck, then check our size guide. If your pet is between sizes, size up for comfort.' },
  { q: 'Can I machine wash the gear?', a: 'Most nylon and rope pieces can be hand-washed or machine-washed on a cold, gentle cycle. Air dry away from direct heat.' },
  { q: 'Can I cancel or change my order?', a: 'We can change or cancel an order before it ships. Message us as soon as possible and we will do our best.' },
  {
    q: 'What payment methods do you accept?',
    a: 'We accept all major cards plus Apple Pay and Google Pay. Choose pay-in-instalments at checkout on orders over $80.',
  },
];

const QualityIcon: React.FC<{ type: 'quality' | 'comfort' | 'care' }> = ({ type }) => {
  if (type === 'comfort') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M4 14v4a2 2 0 002 2h12a2 2 0 002-2v-4" />
        <path d="M3 14c1.8 0 1.8-2 3.6-2s1.8 2 3.6 2 1.8-2 3.6-2 1.8 2 3.6 2 1.8-2 3.6-2 1.8 2 3.6 2" />
      </svg>
    );
  }
  if (type === 'care') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M12 20s-7-4.4-7-9.4A4.1 4.1 0 0112 8a4.1 4.1 0 017 2.6c0 5-7 9.4-7 9.4z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M5 10c0-3 2.5-5 7-5s7 2 7 5" />
      <path d="M5 10l1.5 8.5A2.5 2.5 0 009 21h6a2.5 2.5 0 002.5-2.5L19 10" />
      <path d="M9 14h6" />
    </svg>
  );
};

export const RuffPdp: React.FC = () => {
  useRuffEnglishLocale();
  const { id } = useParams<{ id: string }>();
  const { theme } = useStorefrontTheme();
  const brandName = (theme.header?.brandName || 'RAFIQ').trim();
  const { product, isLoading } = useProduct(id);
  const addItem = useCartStore((state) => state.addItem);
  const location = useLocation();
  const href = useRuffHref();
  const fallback = id ? RUFF_PRODUCT_BY_SLUG[id] : undefined;
  const sizes = fallback?.sizes || ['S', 'M', 'L'];
  const [size, setSize] = React.useState(sizes[0] || 'S');
  const [quantity, setQuantity] = React.useState(1);
  const [openFaq, setOpenFaq] = React.useState<number | null>(PDP_FAQ.length - 1);
  const [openDetail, setOpenDetail] = React.useState<number | null>(0);

  const name = product?.name || fallback?.name || 'Product';
  const price = Number(product?.price ?? fallback?.price ?? 0);
  const comparePrice = Number(product?.comparePrice ?? fallback?.comparePrice ?? 0);
  const description = product?.description || fallback?.description || '';
  const images = (product?.images?.length ? product.images : fallback?.images) || [];
  const gallery = images.length > 1 ? images.slice(0, 2) : [images[0] || ruffAsset('product-outdoor-dog-harness-1.webp')];
  const pairs = ['waterproof-leash', 'waterproof-dog-collar', 'rubber-dog-ball']
    .map((slug) => RUFF_PRODUCT_BY_SLUG[slug])
    .filter(Boolean);

  const addToCart = (openCart = true) => {
    addItem(
      {
        productId: product?.id || fallback?.id || name,
        variantId: size,
        name,
        price,
        comparePrice: comparePrice || undefined,
        quantity,
        imageUrl: images[0],
        attributes: sizes.length ? { Size: size } : undefined,
      },
      { openCart },
    );
  };

  const buyNow = () => {
    addToCart(false);
    window.location.assign(buildStorefrontPath(location.pathname, '/cart', location.search));
  };

  if (isLoading) {
    return (
      <section className="ruff-pdp">
        <div className="ruff-container ruff-pdp__loading">Loading product…</div>
      </section>
    );
  }

  return (
    <div className="ruff-pdp">
      <section className="ruff-pdp__main ruff-container">
        <div className="ruff-pdp__gallery">
          {gallery.map((image, index) => (
            <div className="ruff-pdp__gallery-frame" key={`${image}-${index}`}>
              <img src={image} alt={index === 0 ? name : ''} loading={index === 0 ? 'eager' : 'lazy'} />
            </div>
          ))}
        </div>

        <div className="ruff-pdp__info">
          <p className="ruff-pdp__vendor">{brandName}</p>
          <h1 className="ruff-pdp__title">{name}</h1>
          <p className="ruff-pdp__price">
            {comparePrice ? (
              <>
                <span>{formatRuffPrice(price)}</span>
                <span className="ruff-pdp__price-old">{formatRuffPrice(comparePrice)}</span>
              </>
            ) : (
              <span>{formatRuffPrice(price)}</span>
            )}
          </p>
          <p className="ruff-pdp__taxes">Taxes included.</p>
          <p className="ruff-pdp__description">{description}</p>

          <div className="ruff-pdp__qualities">
            <span><QualityIcon type="quality" />Quality</span>
            <i>+</i>
            <span><QualityIcon type="comfort" />Comfort</span>
            <i>+</i>
            <span><QualityIcon type="care" />Care</span>
          </div>

          <div className="ruff-pdp__divider" />

          <div className="ruff-pdp__size-head">
            <span>Size: {size}</span>
            <button type="button">Size Guide</button>
          </div>
          <div className="ruff-pdp__sizes">
            {sizes.map((item) => (
              <button
                key={item}
                type="button"
                className={item === size ? 'is-active' : ''}
                onClick={() => setSize(item)}
              >
                {item}
              </button>
            ))}
          </div>

          <p className="ruff-pdp__stock">
            <CheckIcon className="ruff-pdp__stock-icon" /> 20 in Stock
          </p>

          <div className="ruff-pdp__buy-row">
            <div className="ruff-pdp__qty">
              <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label="Decrease quantity">−</button>
              <span>{quantity}</span>
              <button type="button" onClick={() => setQuantity((value) => value + 1)} aria-label="Increase quantity">+</button>
            </div>
            <button type="button" className="ruff-pdp__add" onClick={() => addToCart(true)}>Add to Cart</button>
          </div>
          <button type="button" className="ruff-pdp__buy-now" onClick={buyNow}>Buy it now</button>

          <div className="ruff-pdp__benefits">
            <span>Buy any 3 products and save 20%</span>
            <span>Free Shipping on All Orders Over $300</span>
            <span>Buy any 3 products and save 20%</span>
          </div>

          <div className="ruff-pdp__accordions">
            {[
              {
                title: 'PRODUCT DETAILS',
                body: 'Reflective trim, four points of adjustment and two leash rings for front or back clipping. Finished with solid brass hardware.',
              },
              {
                title: 'MATERIALS',
                body: 'Recycled nylon webbing, soft neoprene padding, solid brass D-rings and acetal side-release buckles.',
              },
              {
                title: 'CARE & FIT',
                body: 'Hand-wash in cold water and air dry. Measure the widest part of the chest; if between sizes, size up.',
              },
            ].map((item, index) => (
              <div className={`ruff-pdp__acc ${openDetail === index ? 'is-open' : ''}`} key={item.title}>
                <button type="button" onClick={() => setOpenDetail(openDetail === index ? null : index)}>
                  <span>{item.title}</span>
                  <span className="ruff-pdp__acc-icon">{openDetail === index ? '−' : '+'}</span>
                </button>
                {openDetail === index ? <p>{item.body}</p> : null}
              </div>
            ))}
          </div>

          <div className="ruff-pdp__pairs">
            <h2>Pairs Well With</h2>
            {pairs.map((pair) => (
              <div className="ruff-pdp__pair" key={pair.id}>
                <RuffLink to={`/product/${pair.slug}`} className="ruff-pdp__pair-media">
                  <img src={pair.images[0]} alt={pair.name} loading="lazy" />
                </RuffLink>
                <div className="ruff-pdp__pair-info">
                  <RuffLink to={`/product/${pair.slug}`}>{pair.name}</RuffLink>
                  <span>{formatRuffPrice(pair.price)}</span>
                </div>
                <button
                  type="button"
                  aria-label={`Add ${pair.name} to cart`}
                  onClick={() =>
                    addItem({
                      productId: pair.id,
                      name: pair.name,
                      price: pair.price,
                      quantity: 1,
                      imageUrl: pair.images[0],
                    })
                  }
                >
                  +
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <nav className="ruff-container ruff-pdp__breadcrumb" aria-label="Breadcrumb">
        <a href={href('/')}>Home</a>
        <span>/</span>
        <a href={href('/shop?category=harness')}>Dogs</a>
        <span>/</span>
        <span>{name}</span>
      </nav>

      <section className="ruff-section ruff-pdp__details">
        <div className="ruff-container">
          <p className="ruff-pdp__eyebrow">The {brandName} Standard</p>
          <h2 className="ruff-heading ruff-pdp__details-title">
            <span className="ruff-mark ruff-mark--pink">Details</span> That Matter
          </h2>
          <div className="ruff-pdp__details-grid">
            {PDP_DETAIL_CARDS.map((card) => (
              <article key={card.title}>
                <img src={card.image} alt="" loading="lazy" />
                <h3>{card.title}</h3>
                <p>{card.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="ruff-pdp__faq">
        <div className="ruff-pdp__faq-image">
          <img src={ruffAsset('Little_dog.webp')} alt="A small dog wearing a pink harness" loading="lazy" />
        </div>
        <div className="ruff-pdp__faq-panel">
          <h2><span className="ruff-mark ruff-mark--cream">FAQ</span></h2>
          <div className="ruff-pdp__faq-list">
            {PDP_FAQ.map((item, index) => (
              <div className={`ruff-pdp__faq-item ${openFaq === index ? 'is-open' : ''}`} key={item.q}>
                <button type="button" onClick={() => setOpenFaq(openFaq === index ? null : index)}>
                  <span>{item.q}</span>
                  <span>{openFaq === index ? '−' : '+'}</span>
                </button>
                {openFaq === index ? <p>{item.a}</p> : null}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default RuffPdp;
