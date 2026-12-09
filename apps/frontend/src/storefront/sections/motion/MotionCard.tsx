import React from 'react';
import { Link } from 'react-router-dom';
import type { MotionColor, MotionDemoProduct } from './motionData';

export interface MotionCardModel {
  id: string;
  slug: string;
  name: string;
  price: number;
  comparePrice?: number;
  image: string;
  hoverImage?: string;
  colors?: MotionColor[];
}

export const toDemoCard = (product: MotionDemoProduct): MotionCardModel => ({
  id: product.id,
  slug: product.slug,
  name: product.name,
  price: product.price,
  comparePrice: product.comparePrice,
  image: product.image,
  hoverImage: product.hoverImage,
  colors: product.colors,
});

export const MotionProductCard: React.FC<{
  card: MotionCardModel;
  href: string;
  priceLabel: (value: number) => string;
  ratio?: 'portrait' | 'square';
  showQuickView?: boolean;
}> = ({ card, href, priceLabel, ratio = 'portrait', showQuickView = true }) => (
  <article className={`m-card m-card--${ratio}`}>
    <Link to={href} className="m-card__link" aria-label={card.name}>
      <div className="m-card__media">
        <img className="m-card__img m-card__img--base" src={card.image} alt={card.name} loading="lazy" />
        {card.hoverImage ? (
          <img className="m-card__img m-card__img--hover" src={card.hoverImage} alt="" loading="lazy" />
        ) : null}
        {showQuickView ? (
          <span className="m-card__quick">Quick view</span>
        ) : null}
      </div>
      <div className="m-card__meta">
        <h3 className="m-card__name">{card.name}</h3>
        <div className="m-card__price">
          {card.comparePrice ? <span className="m-card__compare">{priceLabel(card.comparePrice)}</span> : null}
          <span>{priceLabel(card.price)}</span>
        </div>
        {card.colors?.length ? (
          <div className="m-card__swatches" aria-hidden="true">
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
    </Link>
  </article>
);

export default MotionProductCard;
