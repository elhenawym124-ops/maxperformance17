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
  const isOceanwpClone = ctrl.theme?.id === 'tpl-074-sabah-cafe';

  if (!items.length) {
    return null;
  }

  return (
    <section
      id="about-restaurant"
      className={`bg-white ${isOceanwpClone ? 'py-20 md:py-[96px]' : 'py-16 md:py-24'}`}
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="mx-auto w-full max-w-5xl px-4 md:px-6">
        {title ? (
          <div className="text-center">
            <h2
              className={`font-heading font-normal tracking-tight text-primary ${
                isOceanwpClone ? 'text-[46px] md:text-[70px]' : 'text-3xl font-bold md:text-4xl'
              }`}
            >
              {title}
            </h2>
            <div className="mx-auto mt-4 h-px w-14 bg-border" />
          </div>
        ) : null}

        <div className={`grid grid-cols-1 gap-10 md:grid-cols-3 ${isOceanwpClone ? 'mt-14 md:gap-12' : 'mt-12'}`}>
          {items.map((card) => (
            <Link
              key={card.id}
              to={card.href || '/shop'}
              className="group flex flex-col items-center text-center"
            >
              <span
                className={`relative block overflow-hidden rounded-full bg-muted shadow-[0_12px_30px_-12px_rgba(0,0,0,0.28)] ${
                  isOceanwpClone ? 'h-52 w-52 md:h-[220px] md:w-[220px]' : 'h-44 w-44'
                }`}
              >
                {card.image ? (
                  <img
                    src={card.image}
                    alt={card.name}
                    loading={isOceanwpClone ? 'eager' : 'lazy'}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                ) : null}
              </span>
              <h3
                className={`mt-6 font-body font-bold text-foreground ${
                  isOceanwpClone ? 'text-lg' : 'font-heading text-xl'
                }`}
              >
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
