import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

export interface StreamlineCardModel {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  badge?: string;
  colors?: string[];
}

interface StreamlineCardProps {
  card: StreamlineCardModel;
  href: string;
  priceLabel: (value: number) => string;
  size?: 'small' | 'medium' | 'large';
  className?: string;
  padded?: boolean;
}

export const StreamlineCard: React.FC<StreamlineCardProps> = ({
  card,
  href,
  priceLabel,
  size = 'medium',
  className = '',
  padded = false,
}) => (
  <div
    className={`grid__item grid-product grid-product--${size}${padded ? ' grid-product--padded' : ''}${className ? ` ${className}` : ''}`}
  >
    <div className="grid-product__content">
      <Link className="grid-product__link" to={href} aria-label={card.name}>
        <div className="slideshow-wrapper product-slider sl-card__media">
          <div className="product-slide">
            <div className="image-wrap">
              <div className="grid__image-ratio grid__image-ratio--portrait">
                <img
                  alt={card.name}
                  className="grid-product__image image-element sl-card__img sl-card__img--main"
                  src={card.image}
                  loading="lazy"
                />
                {card.hoverImage ? (
                  <img
                    alt=""
                    aria-hidden="true"
                    className="grid-product__image image-element sl-card__img sl-card__img--hover"
                    src={card.hoverImage}
                    loading="lazy"
                  />
                ) : null}
              </div>
            </div>
          </div>
        </div>
        {card.badge ? <div className="grid-product__tag">{card.badge}</div> : null}
        <div className="grid-product__meta">
          <div className="grid-product__title">{card.name}</div>
          <div className="grid-product__price">
            <span>
              {card.comparePrice && card.comparePrice > card.price ? (
                <s className="sl-card__strike">{priceLabel(card.comparePrice)}</s>
              ) : null}
              {priceLabel(card.price)}
            </span>
          </div>
          {card.colors?.length ? (
            <div className="grid-product__colors">
              {card.colors.map((color) => (
                <span key={color} className="color-swatch" style={{ backgroundColor: color }} />
              ))}
            </div>
          ) : null}
        </div>
      </Link>
    </div>
  </div>
);

interface StreamlineRailProps {
  title: string;
  subtitle?: string;
  cards: StreamlineCardModel[];
  hrefFor: (card: StreamlineCardModel) => string;
  priceLabel: (value: number) => string;
  size?: 'small' | 'medium' | 'large';
  alt?: boolean;
}

const Arrow: React.FC<{ direction: 'left' | 'right' }> = ({ direction }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
    {direction === 'left' ? <path d="M15 5 8 12l7 7" /> : <path d="m9 5 7 7-7 7" />}
  </svg>
);

export const StreamlineRail: React.FC<StreamlineRailProps> = ({
  title,
  subtitle,
  cards,
  hrefFor,
  priceLabel,
  size = 'medium',
  alt = false,
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const sync = () => {
    const el = scrollerRef.current;
    if (!el) return;
    setAtStart(el.scrollLeft <= 4);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  };

  useEffect(() => {
    sync();
    const el = scrollerRef.current;
    if (!el) return undefined;
    el.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    return () => {
      el.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);

  const scroll = (direction: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.min(el.clientWidth * 0.84, 980), behavior: 'smooth' });
  };

  return (
    <div
      className={`index-section index-section--overflow-scroller sl-rail${alt ? ' index-section--alt' : ''}`}
    >
      {title ? (
        <div className="page-width">
          <header className="section-header">
            <h2 className="section-header__title">{title}</h2>
            {subtitle ? (
              <div className="rte section-header__description section-header__description--large">
                {subtitle}
              </div>
            ) : null}
          </header>
        </div>
      ) : null}
      <div className="overflow-scroll-wrap">
        <button
          type="button"
          aria-label="Previous"
          className={`btn btn--tertiary overflow-scroller__arrow overflow-scroller__arrow--left${atStart ? ' overflow-scroller--disable-left' : ''}`}
          onClick={() => scroll(-1)}
        >
          <Arrow direction="left" />
        </button>
        <button
          type="button"
          aria-label="Next"
          className={`btn btn--tertiary overflow-scroller__arrow overflow-scroller__arrow--right${atEnd ? ' overflow-scroller--disable-right' : ''}`}
          onClick={() => scroll(1)}
        >
          <Arrow direction="right" />
        </button>
        <div className="overflow-scroller" ref={scrollerRef}>
          <div className="grid grid--uniform">
            {cards.map((card, index) => (
              <StreamlineCard
                key={`${card.id}-${index}`}
                card={card}
                href={hrefFor(card)}
                priceLabel={priceLabel}
                size={size}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StreamlineCard;
