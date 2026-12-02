import React from 'react';
import { Link } from 'react-router-dom';
import type { FeaturedCollectionsController } from '../useFeaturedCollectionsController';

/**
 * OceanWP Restaurant "House Specialties": three static dish cards with image,
 * title, short description, price, and a centered outlined menu button.
 */
export const OceanwpSpecialtiesVariant: React.FC<{
  ctrl: FeaturedCollectionsController;
}> = ({ ctrl }) => {
  const items = ctrl.collectionCards.slice(0, 3);

  if (!items.length) {
    return null;
  }

  return (
    <section id="specialties" className="bg-white py-20 md:py-[96px]" dir={ctrl.isRtl ? 'rtl' : 'ltr'}>
      <div className="mx-auto w-full max-w-6xl px-4 md:px-6">
        <div className="text-center">
          <h2 className="font-heading text-[46px] font-normal tracking-tight text-primary md:text-[70px]">
            {ctrl.title}
          </h2>
          <div className="mx-auto mt-4 h-px w-20 bg-border" />
        </div>

        <div className="mt-14 grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-12">
          {items.map((item) => (
            <article key={item.id} className="text-center">
              <div className="overflow-hidden">
                {item.image ? (
                  <img
                    src={item.image}
                    alt={item.name}
                    loading="eager"
                    className="aspect-[4/3] w-full object-cover"
                  />
                ) : null}
              </div>
              <h3 className="mt-6 font-body text-lg font-bold text-foreground">{item.name}</h3>
              <p className="mx-auto mt-3 max-w-xs text-sm leading-7 text-muted-foreground">
                {item.description}
              </p>
              {item.price ? (
                <p className="mt-4 font-body text-lg font-bold text-primary">{item.price}</p>
              ) : null}
            </article>
          ))}
        </div>

        {ctrl.ctaText && ctrl.ctaHref ? (
          <div className="mt-14 text-center">
            <Link
              to={ctrl.ctaHref}
              className="inline-flex h-[43px] items-center justify-center border border-primary px-8 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary transition hover:bg-primary hover:text-primary-foreground"
            >
              {ctrl.ctaText}
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
};
