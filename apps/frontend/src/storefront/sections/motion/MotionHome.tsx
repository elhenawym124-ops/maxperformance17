import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import { MotionProductCard, toDemoCard, type MotionCardModel } from './MotionCard';
import {
  MOTION_BENTO,
  MOTION_CALLOUT_IMAGES,
  MOTION_FADING_IMAGES,
  MOTION_HERO_SLIDES,
  MOTION_PRODUCTS,
  MOTION_TESTIMONIALS,
  MOTION_TEXT_COLUMNS,
  motionAsset,
} from './motionData';
import './motion.css';

const ArrowLeft = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="M15 5 8 12l7 7" />
  </svg>
);

const ArrowRight = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="m9 5 7 7-7 7" />
  </svg>
);

const PlayGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M8 5.5 17 12l-9 6.5V5.5Z" />
  </svg>
);

const BlockIcon: React.FC<{ name: 'plant' | 'clock' | 'truck' }> = ({ name }) => {
  if (name === 'plant') {
    return (
      <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2">
        <path d="M15.33 86.58h69.34s-30.67-40.37-69.34 0Z" />
        <path d="M43.15 46.69s9 8.83 9.27 22m29.64-55.26s-27.38-1.32-25.37 25.16c0 0 23 5.54 25.37-25.16Zm0 0L56.69 38.59m6.5-6.42 13.16-.45m-6.3-6.37 9.7-.34m-16.56 7.16.45-13.07m6.41 6.25.34-9.91" />
        <path d="M50.64 59.11a32.68 32.68 0 0 1 6-20.52M18 21.31S16.67 48.7 43.15 46.69c0 0 5.54-23-25.15-25.38Zm-.01 0 25.16 25.38m-6.42-6.5-.45-13.16m-6.37 6.3-.34-9.7m7.16 16.56-13.08-.45m6.26-6.41L20 32.99" />
      </svg>
    );
  }
  if (name === 'clock') {
    return (
      <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2">
        <circle cx="50" cy="55" r="30" />
        <path d="M50 38v17l12 8M38 15h24M50 15v10M20 55H8m8-12-9-9" />
        <path d="M68 36c4-5 9-7 15-6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2">
      <path d="M8 62h52V32H22L8 48v14Zm52 0h10l8-16h8v16h6" />
      <circle cx="31" cy="68" r="8" />
      <circle cx="72" cy="68" r="8" />
      <path d="M15 38h26M15 45h20M60 34h16M66 26h10" />
    </svg>
  );
};

const MotionHome: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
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
      isPreview ? `€${value.toFixed(2).replace('.', ',')}` : formatStorefrontCurrency(value, currency),
    [currency, isPreview],
  );

  const { products: liveProducts } = useProducts({ limit: 24 }, null, { enabled: !isPreview });

  const cards = useMemo<MotionCardModel[]>(() => {
    if (isPreview) return MOTION_PRODUCTS.map(toDemoCard);
    return liveProducts.map((product) => ({
      id: product.id,
      slug: product.slug || product.id,
      name: product.name,
      price: Number(product.price) || 0,
      comparePrice: Number(product.comparePrice) || undefined,
      image: getPrimaryProductImage(product) || motionAsset('hero-1.jpg'),
      hoverImage: product.images?.[1] || undefined,
    }));
  }, [isPreview, liveProducts]);

  const wearCards = isPreview
    ? cards.filter((card) => MOTION_PRODUCTS.find((p) => p.id === card.id)?.category !== 'carry')
    : cards.slice(0, 8);
  const carryCards = isPreview
    ? cards.filter((card) => MOTION_PRODUCTS.find((p) => p.id === card.id)?.category === 'carry')
    : cards.slice(8, 16);

  const productHref = (card: MotionCardModel) => previewHref(`/product/${card.slug}`);

  return (
    <div className="motion-theme motion-home" dir="ltr" lang="en">
      <MotionHero />
      <MotionDuo
        cards={cards.slice(0, 2)}
        priceLabel={priceLabel}
        href={(card) => productHref(card)}
        viewAllHref={previewHref('/shop')}
      />
      <MotionMarquee />
      <MotionSwitcher
        wear={wearCards}
        carry={carryCards}
        priceLabel={priceLabel}
        href={productHref}
        viewAllHref={previewHref('/shop')}
      />
      <MotionVideo />
      <MotionCountdown shopHref={previewHref('/shop')} />
      <MotionBento shopHref={previewHref('/shop')} />
      <MotionCallout shopHref={previewHref('/shop')} />
      <MotionFading />
      <MotionFieldNotes readHref={previewHref('/shop')} />
      <MotionTestimonials />
      <MotionLongWay />
      <MotionTextColumns />
    </div>
  );
};

const MotionHero: React.FC = () => {
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (MOTION_HERO_SLIDES.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % MOTION_HERO_SLIDES.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section className="m-hero" aria-label="New season campaign">
      {MOTION_HERO_SLIDES.map((slide, index) => (
        <div
          key={slide.image}
          className={`m-hero__slide m-hero__slide--${slide.align}${active === index ? ' is-active' : ''}`}
          aria-hidden={active !== index}
        >
          <img className="m-hero__img" src={slide.image} alt="" loading={index === 0 ? 'eager' : 'lazy'} />
          <div className="m-hero__overlay" />
          <div className="m-page-width m-hero__content">
            <h1 className="m-hero__title">{slide.title}</h1>
            <p className="m-hero__subtitle">{slide.subtitle}</p>
          </div>
        </div>
      ))}
    </section>
  );
};

const MotionDuo: React.FC<{
  cards: MotionCardModel[];
  priceLabel: (value: number) => string;
  href: (card: MotionCardModel) => string;
  viewAllHref: string;
}> = ({ cards, priceLabel, href, viewAllHref }) => (
  <section className="m-section m-duo">
    <div className="m-page-width">
      <h2 className="m-section-title m-duo__title">Built for what’s next</h2>
      <div className="m-duo__grid">
        {cards.map((card) => (
          <article key={card.id} className="m-duo__card">
            <Link to={href(card)} className="m-duo__media" aria-label={card.name}>
              <img className="m-duo__img m-duo__img--base" src={card.image} alt={card.name} loading="lazy" />
              {card.hoverImage ? (
                <img className="m-duo__img m-duo__img--hover" src={card.hoverImage} alt="" loading="lazy" />
              ) : null}
              <span className="m-card__quick">Quick view</span>
            </Link>
            <div className="m-duo__meta">
              <h3 className="m-duo__name">
                <Link to={href(card)}>{card.name}</Link>
              </h3>
              <div className="m-duo__price">{priceLabel(card.price)}</div>
              {card.colors?.length ? (
                <div className="m-card__swatches">
                  {card.colors.map((color) => (
                    <span
                      key={color.name}
                      className="m-card__swatch"
                      style={{ backgroundColor: color.hex }}
                      title={color.name}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          </article>
        ))}
      </div>
      <div className="m-center">
        <Link to={viewAllHref} className="m-btn">
          View all
        </Link>
      </div>
    </div>
  </section>
);

const MotionMarquee: React.FC = () => (
  <div className="m-marquee" aria-hidden="true">
    <div className="m-marquee__track">
      {Array.from({ length: 8 }).map((_, index) => (
        <React.Fragment key={index}>
          <span>Free shipping and returns</span>
        </React.Fragment>
      ))}
    </div>
  </div>
);

const MotionSwitcher: React.FC<{
  wear: MotionCardModel[];
  carry: MotionCardModel[];
  priceLabel: (value: number) => string;
  href: (card: MotionCardModel) => string;
  viewAllHref: string;
}> = ({ wear, carry, priceLabel, href, viewAllHref }) => {
  const [tab, setTab] = useState<'wear' | 'carry'>('wear');
  const railRef = useRef<HTMLDivElement | null>(null);
  const list = tab === 'wear' ? wear : carry;

  const scroll = (direction: number) => {
    railRef.current?.scrollBy({ left: direction * 330, behavior: 'smooth' });
  };

  return (
    <section className="m-section m-switcher">
      <div className="m-page-width">
        <div className="m-switcher__head">
          <p className="m-eyebrow">Start with the essentials</p>
          <div className="m-switcher__tabs" role="tablist" aria-label="Collections">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'wear'}
              className={tab === 'wear' ? 'is-active' : ''}
              onClick={() => setTab('wear')}
            >
              Wear
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'carry'}
              className={tab === 'carry' ? 'is-active' : ''}
              onClick={() => setTab('carry')}
            >
              Carry
            </button>
          </div>
        </div>
        <div className="m-switcher__rail-wrap">
          <div className="m-switcher__rail" ref={railRef}>
            {list.slice(0, 8).map((card) => (
              <div key={card.id} className="m-switcher__item">
                <MotionProductCard card={card} href={href(card)} priceLabel={priceLabel} />
              </div>
            ))}
          </div>
          <button
            type="button"
            className="m-rail-arrow m-rail-arrow--next"
            aria-label="Next products"
            onClick={() => scroll(1)}
          >
            <ArrowRight />
          </button>
          <button
            type="button"
            className="m-rail-arrow m-rail-arrow--prev"
            aria-label="Previous products"
            onClick={() => scroll(-1)}
          >
            <ArrowLeft />
          </button>
        </div>
        <div className="m-center">
          <Link to={viewAllHref} className="m-btn">
            View all
          </Link>
        </div>
      </div>
    </section>
  );
};

const MotionVideo: React.FC = () => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <section className="m-video">
      <img className="m-video__img" src={motionAsset('video-poster.jpg')} alt="" loading="lazy" />
      <div className="m-video__overlay" />
      <div className="m-page-width m-video__content">
        <h2 className="m-video__title">Into the wild</h2>
        <p className="m-video__subtitle">A season of movement, changing light, and new ground ahead</p>
        <button type="button" className="m-btn m-btn--ghost m-video__play" onClick={() => setOpen(true)}>
          <PlayGlyph />
          <span>Watch now</span>
        </button>
      </div>
      {open ? (
        <div className="m-modal" role="dialog" aria-modal="true" aria-label="Motion campaign film" onClick={() => setOpen(false)}>
          <div className="m-modal__frame" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="m-modal__close" aria-label="Close video" onClick={() => setOpen(false)}>
              ×
            </button>
            <iframe
              src="https://www.youtube.com/embed/V2vwFS8ae2I?autoplay=1&mute=1&rel=0&playsinline=1"
              title="Into the wild"
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
          </div>
        </div>
      ) : null}
    </section>
  );
};

const pad = (value: number) => String(Math.max(0, value)).padStart(2, '0');

const MotionCountdown: React.FC<{ shopHref: string }> = ({ shopHref }) => {
  const target = useRef(Date.now() + (1 * 24 * 3600 + 23 * 3600 + 58 * 60 + 34) * 1000);
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.floor((target.current - Date.now()) / 1000)));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemaining(Math.max(0, Math.floor((target.current - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const days = Math.floor(remaining / 86400);
  const hours = Math.floor((remaining % 86400) / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const seconds = remaining % 60;

  return (
    <section className="m-countdown">
      <img className="m-countdown__bg" src={motionAsset('countdown-bg.jpg')} alt="" loading="lazy" />
      <div className="m-countdown__shade" />
      <div className="m-page-width m-countdown__inner">
        <div className="m-countdown__copy">
          <h2>Buy 1 get 1 free</h2>
          <p>Limited quantities and sizes available.</p>
        </div>
        <div className="m-countdown__clock" aria-label="Offer countdown">
          {[
            { value: days, label: 'Days', pad: false },
            { value: hours, label: 'Hours', pad: true },
            { value: minutes, label: 'Minutes', pad: true },
            { value: seconds, label: 'Seconds', pad: true },
          ].map((part, index) => (
            <div key={part.label} className="m-countdown__part">
              {index > 0 ? <span className="m-countdown__divider" aria-hidden="true" /> : null}
              <span className="m-countdown__value">{part.pad ? pad(part.value) : part.value}</span>
              <span className="m-countdown__label">{part.label}</span>
            </div>
          ))}
        </div>
        <Link to={shopHref} className="m-btn m-countdown__cta">
          Shop collection
        </Link>
      </div>
    </section>
  );
};

const MotionBento: React.FC<{ shopHref: string }> = ({ shopHref }) => (
  <section className="m-section m-bento">
    <div className="m-page-width">
      <div className="m-bento__grid">
        {MOTION_BENTO.map((tile) => (
          <Link key={tile.label} to={shopHref} className={`m-bento__tile ${tile.className}`}>
            <img src={tile.image} alt="" loading="lazy" />
            <span className="m-bento__label">{tile.label}</span>
          </Link>
        ))}
      </div>
    </div>
  </section>
);

const MotionCallout: React.FC<{ shopHref: string }> = ({ shopHref }) => (
  <section className="m-section m-callout">
    <div className="m-page-width m-callout__grid">
      <div className="m-callout__collage" aria-hidden="true">
        {MOTION_CALLOUT_IMAGES.map((image) => (
          <div key={image.className} className={`m-callout__img ${image.className}`}>
            <img src={image.src} alt="" loading="lazy" />
          </div>
        ))}
      </div>
      <div className="m-callout__copy">
        <p className="m-eyebrow">Hike collection</p>
        <h2 className="m-callout__title">Go farther, carry less</h2>
        <p className="m-callout__text">
          Lightweight layers, easy movement, and trail-ready essentials for longer days outside
        </p>
        <div className="m-callout__actions">
          <Link to={shopHref} className="m-btn">
            Shop hike
          </Link>
          <Link to={shopHref} className="m-btn">
            View all gear
          </Link>
        </div>
      </div>
    </div>
  </section>
);

const MotionFading: React.FC = () => (
  <section className="m-fading" aria-label="Motion campaign">
    {MOTION_FADING_IMAGES.map((image, index) => (
      <img
        key={image}
        className="m-fading__img"
        style={{ animationDelay: `${index * 5}s` }}
        src={image}
        alt=""
        loading="lazy"
      />
    ))}
  </section>
);

const MotionFieldNotes: React.FC<{ readHref: string }> = ({ readHref }) => (
  <section className="m-section m-field">
    <div className="m-page-width m-field__grid">
      <div className="m-field__copy">
        <p className="m-eyebrow">Field notes</p>
        <h2 className="m-field__title">More than the miles</h2>
        <p className="m-field__text">
          Explore trail guides, route ideas, gear notes, and stories shaped by movement, terrain, and time
          spent outside. The journal is where Motion goes beyond the product and into the rhythms, routines,
          and places that keep us moving.
        </p>
        <Link to={readHref} className="m-btn">
          Read more
        </Link>
      </div>
      <div className="m-field__art" aria-hidden="true">
        <div className="m-field__art-small">
          <img src={motionAsset('hero-2.jpg')} alt="" loading="lazy" />
        </div>
        <div className="m-field__art-main">
          <img src={motionAsset('field-collage.gif')} alt="" loading="lazy" />
        </div>
      </div>
    </div>
  </section>
);

const MotionTestimonials: React.FC = () => {
  const railRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [active, setActive] = useState(0);

  const goTo = (index: number) => {
    setActive(index);
    const rail = railRef.current;
    const card = cardRefs.current[index];
    if (rail && card) {
      rail.scrollTo({ left: card.offsetLeft - rail.offsetLeft, behavior: 'smooth' });
    }
  };

  return (
    <section className="m-testimonials">
      <div className="m-page-width">
        <h2 className="m-testimonials__title">Don’t take our word for it</h2>
      </div>
      <div className="m-testimonials__viewport" ref={railRef}>
        <div className="m-testimonials__track">
          {MOTION_TESTIMONIALS.map((testimonial, index) => (
            <div
              key={testimonial.name}
              className="m-testimonials__card"
              ref={(node) => {
                cardRefs.current[index] = node;
              }}
            >
              <div className="m-stars" aria-label="5 out of 5 stars">
                {Array.from({ length: 5 }).map((_, star) => (
                  <span key={star}>★</span>
                ))}
              </div>
              <p className="m-testimonials__quote">{testimonial.quote}</p>
              <div className="m-testimonials__author">{testimonial.name}</div>
              <div className="m-testimonials__place">{testimonial.place}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="m-testimonials__dots" role="tablist" aria-label="Testimonials">
        {MOTION_TESTIMONIALS.map((testimonial, index) => (
          <button
            key={testimonial.name}
            type="button"
            aria-label={`Show review ${index + 1}`}
            aria-selected={index === active}
            className={index === active ? 'is-active' : ''}
            onClick={() => goTo(index)}
          />
        ))}
      </div>
    </section>
  );
};

const MotionLongWay: React.FC = () => (
  <section className="m-longway">
    <img className="m-longway__bg" src={motionAsset('bg-long-way.jpg')} alt="" loading="lazy" />
    <div className="m-page-width m-longway__inner">
      <div className="m-longway__card">
        <h2>The long way round</h2>
        <p>
          Motion is built for the kind of days that begin with a plan and end somewhere better than
          expected.
        </p>
      </div>
    </div>
  </section>
);

const MotionTextColumns: React.FC = () => (
  <section className="m-section m-columns">
    <div className="m-page-width m-columns__grid">
      {MOTION_TEXT_COLUMNS.map((column) => (
        <div key={column.title} className="m-columns__item">
          <div className="m-columns__icon">
            <BlockIcon name={column.icon} />
          </div>
          <h3>{column.title}</h3>
          <p>{column.body}</p>
        </div>
      ))}
    </div>
  </section>
);

export default MotionHome;
