import React from 'react';
import { Link } from 'react-router-dom';
import type { FlorilProduct } from './florilData';

export interface FlorilCard extends FlorilProduct {
  href: string;
}

export const FlorilProductCard: React.FC<{
  card: FlorilCard;
  formatPrice: (value: number) => string;
}> = ({ card, formatPrice }) => (
  <article className="fl-product-card">
    <div className="fl-product-media">
      <Link to={card.href} aria-label={card.name}>
        <img src={card.image} alt={card.name} loading="lazy" />
        {card.hoverImage ? <img className="fl-hover-img" src={card.hoverImage} alt="" loading="lazy" /> : null}
      </Link>
      <div className="fl-product-icons">
        <Link to={card.href} aria-label="Add to wishlist">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
          </svg>
        </Link>
        <Link to={card.href} aria-label="Quick view">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m16.5 16.5 4 4" />
          </svg>
        </Link>
      </div>
    </div>
    <div className="fl-product-info">
      <h3>
        <Link to={card.href}>{card.name}</Link>
      </h3>
      <p className="fl-price">{formatPrice(card.price)}</p>
      {card.colors?.length ? (
        <div className="fl-swatches">
          {card.colors.map((color) => (
            <span key={color} className="fl-swatch" style={{ backgroundColor: color }} />
          ))}
        </div>
      ) : null}
    </div>
  </article>
);

export default FlorilProductCard;
