import React from 'react';
import { Link } from 'react-router-dom';
import { FeaturedCollectionsController } from '../useFeaturedCollectionsController';

/**
 * OceanWP Restaurant style "About Our Restaurant" 3-column circular image grid:
 * centered burgundy heading + thin divider, circular cropped photos, bold title,
 * and short description without pill badges, index numbers, or extra links.
 */
export const OceanWpAboutCirclesVariant: React.FC<{
  ctrl: FeaturedCollectionsController;
}> = ({ ctrl }) => {
  const { collectionCards, title, isRtl } = ctrl;
  const items = collectionCards.slice(0, 3);

  if (!items.length) {
    return null;
  }

  return (
    <section
      id="about-restaurant"
      className="bg-white py-16 md:py-24"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="mx-auto w-full max-w-5xl px-4 md:px-6">
        {title ? (
          <div className="text-center">
            <h2 className="font-heading text-3xl font-bold tracking-tight text-primary md:text-4xl">
              {title}
            </h2>
            <div className="mx-auto mt-4 h-px w-14 bg-border" />
          </div>
        ) : null}

        <div className="mt-12 grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-12">
          {items.map((card) => (
            <Link
              key={card.id}
              to={card.href || '/shop'}
              className="group flex flex-col items-center text-center"
            >
              <span className="relative block h-44 w-44 overflow-hidden rounded-full bg-muted shadow-[0_12px_30px_-12px_rgba(0,0,0,0.28)]">
                {card.image ? (
                  <img
                    src={card.image}
                    alt={card.name}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                ) : null}
              </span>
              <h3 className="mt-6 font-heading text-xl font-bold text-foreground">
                {card.name}
              </h3>
              {card.description ? (
                <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted-foreground">
                  {card.description}
                </p>
              ) : null}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
};
