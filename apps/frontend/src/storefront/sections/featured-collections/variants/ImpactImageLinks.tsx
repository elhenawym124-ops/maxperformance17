import React from 'react';
import { Link } from 'react-router-dom';
import type { FeaturedCollectionsController } from '../useFeaturedCollectionsController';

export const ImpactImageLinks: React.FC<{ ctrl: FeaturedCollectionsController }> = ({ ctrl }) => {
  const cards = ctrl.collectionCards.slice(0, 5);
  if (!cards.length) return null;

  return (
    <section className="impact-image-links" dir={ctrl.theme?.direction}>
      <div
        className="impact-image-links-grid"
        style={{ '--impact-count': String(cards.length) } as React.CSSProperties}
      >
        {cards.map((collection, index) => (
          <Link
            key={`${collection.id}-${index}`}
            to={collection.href}
            className="impact-image-link"
          >
            <img
              src={collection.image}
              alt={collection.name}
              loading={index === 0 ? 'eager' : 'lazy'}
              className="impact-image-link-media"
            />
            <span className="impact-image-link-overlay" aria-hidden="true" />
            <span className="impact-image-link-label">{collection.name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
};
