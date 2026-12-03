import React from 'react';
import { Link } from 'react-router-dom';
import { buildStorefrontPath } from '../utils/paths';
import StorefrontProductImage from '../components/StorefrontProductImage';
import {
  BoutiqueDuoView,
  BundleMatrixView,
  CampaignStackView,
  DistrictMarketView,
  EditorialColumnsView,
  StandardBentoView,
  WoodMartOrganicMosaicView,
  useOfferBentoController,
  VelaFashionMosaicView,
  type OfferBentoProps,
} from './offer-bento';

export type { OfferBentoProps };

export const OfferBento: React.FC<OfferBentoProps> = (props) => {
  const ctrl = useOfferBentoController(props);

  if (ctrl.variant === 'woodmart-organic-mosaic') {
    return (
      <WoodMartOrganicMosaicView
        cards={ctrl.cards}
        location={ctrl.location}
        isRtl={ctrl.theme.direction === 'rtl'}
      />
    );
  }

  const bgToken = ctrl.theme.tokens?.colors?.background || '';
  const isLight = Boolean(
    bgToken.includes('100%') ||
      bgToken.includes('98%') ||
      bgToken.includes('95%') ||
      bgToken === '0 0% 100%',
  );
  const isOrganicButchery = isLight && ctrl.theme.id === 'tpl-065-qassab-noir';
  const isDarkButcher =
    !isLight &&
    Boolean(
      ctrl.theme.id?.startsWith('tpl-06') ||
        ctrl.theme.header?.variant === 'butcher-atelier',
    );

  if (isOrganicButchery) {
    const isRtl = ctrl.theme.direction === 'rtl';
    return (
      <section className="relative w-full bg-white py-[52px] text-[#1c1c1c]">
        <div className="mx-auto max-w-[1328px] px-4 md:px-6">
          <div className="mx-auto mb-10 max-w-2xl space-y-2 text-center md:mb-[72px]">
            {ctrl.title ? (
              <h2 className="font-heading text-3xl font-semibold leading-[1.08] tracking-tight text-[#1c1c1c] md:text-[40px]" style={{ fontWeight: 600 }}>
                {ctrl.title}
              </h2>
            ) : null}
            {ctrl.subtitle && !ctrl.hideSubtitle ? (
              <p className="text-sm text-[#524e48] md:text-base">{ctrl.subtitle}</p>
            ) : null}
          </div>

          <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-7 md:grid-cols-3">
            {ctrl.cards.map((card, index) => {
              const href = buildStorefrontPath(
                ctrl.location.pathname,
                card.link.startsWith('/') ? card.link : `/${card.link}`,
                ctrl.location.search,
              );
              const boxPrice = card.price || ['645 ج.م', '1,290 ج.م', '1,850 ج.م'][index % 3];
              const boxCompare = card.comparePrice || ['795 ج.م', '1,580 ج.م', '2,250 ج.م'][index % 3];
              const boxSave = card.saveBadge || card.stat || ['وفر 150 ج.م', 'وفر 290 ج.م', 'وفر 400 ج.م'][index % 3];

              return (
                <article
                  key={`${card.title}-${index}`}
                  className="group flex min-h-[788px] flex-col overflow-hidden rounded-none border border-[#e6e1d6] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] transition-shadow duration-300 hover:shadow-md"
                >
                  <Link to={href} className="relative aspect-square w-full overflow-hidden bg-[#f4f1ea]">
                    {card.image ? (
                      <StorefrontProductImage
                        candidates={[card.image]}
                        alt={card.title}
                        loading="lazy"
                        requestedWidth={560}
                        imageQuality={82}
                        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                    ) : null}
                  </Link>

                  <div className="flex flex-1 flex-col justify-between gap-5 p-6 text-start">
                    <div className="space-y-2.5">
                      {/* Title + Optional Black Save Pill matching The Organic Butchery */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-heading text-lg font-bold leading-snug text-[#1c1c1c] sm:text-xl">
                          {card.title}
                        </h3>
                        {card.topSaveBadge ? (
                          <span className="rounded-[2px] bg-[#1c1c1c] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                            {card.topSaveBadge}
                          </span>
                        ) : null}
                      </div>

                      {/* Boxed Gold Trustpilot Stars */}
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-[2px]" aria-label="5 out of 5 stars">
                          {[0, 1, 2, 3, 4].map((starIdx) => (
                            <span
                              key={starIdx}
                              className="inline-flex h-[15px] w-[15px] items-center justify-center rounded-[1px] bg-[#b5a25b] text-[10px] leading-none text-white"
                            >
                              ★
                            </span>
                          ))}
                        </span>
                        <span className="text-[11px] font-medium text-[#524e48]">
                          {card.reviewsCount || (isRtl ? `${18 + index * 14} تقييم ▾` : `${18 + index * 14} reviews ▾`)}
                        </span>
                      </div>

                      {/* Box Description */}
                      <p className="text-xs leading-relaxed text-[#524e48] line-clamp-3">
                        {card.subtitle}
                      </p>

                      {/* Underlined Contents Link */}
                      {card.includesText ? (
                        <p className="text-xs font-semibold text-[#1c1c1c] underline decoration-[#b5a25b] underline-offset-4">
                          + {card.includesText}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-2.5 border-t border-[#ece8df] pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-lg font-bold text-[#1c1c1c] tabular-nums">
                          {boxPrice}
                        </span>
                        <span className="text-xs text-[#9a948a] line-through tabular-nums">
                          {boxCompare}
                        </span>
                        <span className="rounded-[2px] bg-[#7c222a] px-2 py-0.5 text-[10px] font-bold text-white">
                          {boxSave}
                        </span>
                      </div>

                      {card.servingNote ? (
                        <p className="text-[11px] font-medium text-[#6e6a64]">
                          {card.servingNote}
                        </p>
                      ) : null}

                      <Link
                        to={href}
                        className="mt-1 flex h-12 w-full items-center justify-center rounded-none bg-[#4a5338] px-4 text-[13px] font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#586344]"
                      >
                        {card.ctaText || (isRtl ? 'أضف البوكس للسلة' : 'ADD TO CART')}
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="mt-10 text-center text-xs font-medium text-[#524e48]">
            {isRtl ? 'تفضل اختيار قطعياتك بنفسك؟ ' : 'Prefer to pick your own cuts? '}
            <Link
              to={buildStorefrontPath(ctrl.location.pathname, '/shop', ctrl.location.search)}
              className="inline-flex min-h-[24px] items-center font-bold text-[#1c1c1c] underline underline-offset-4 hover:text-[#4a5338]"
            >
              {isRtl ? 'تصفح كل القطعيات' : 'Shop the full range'}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      className={`relative w-full overflow-hidden py-10 md:py-14 ${
        ctrl.isBiteRush
          ? 'bg-[#fff7f1]'
          : isDarkButcher
            ? 'bg-[#080706]'
            : 'bg-background'
      }`}
    >
      <div className="container px-4 md:px-6">
        {ctrl.variant !== 'boutique-duo' || ctrl.badge || ctrl.title || ctrl.subtitle ? (
          <div
            className={`mb-8 ${
              ctrl.variant === 'boutique-duo'
                ? 'max-w-2xl text-center mx-auto'
                : 'max-w-3xl text-start'
            } space-y-3`}
          >
            {ctrl.badge ? (
              <span
                className={`inline-flex w-fit ${
                  ctrl.isVelaFashionMosaic
                    ? 'font-heading text-[17px] font-normal text-[#0abb45]'
                    : ctrl.isBiteRush
                      ? 'bg-white text-[#dc2626] shadow-md'
                      : ctrl.variant === 'boutique-duo'
                        ? 'rounded-full border border-[#ead8d2] bg-white px-3 py-1 text-[11px] font-black tracking-[0.22em] text-[#b06767]'
                        : isDarkButcher
                          ? 'border border-[#8b6b3e] bg-[#15110f] px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.28em] text-[#d7b674]'
                          : 'rounded-full border border-primary/12 bg-primary/5 px-3 py-1 text-[11px] font-black tracking-[0.22em] text-primary'
                }`}
              >
                {ctrl.badge}
              </span>
            ) : null}
            {ctrl.title ? (
              <h2
                className={`font-heading font-black md:text-4xl ${
                  ctrl.isVelaFashionMosaic
                    ? 'text-2xl font-bold text-[#131316]'
                    : ctrl.isBiteRush
                      ? 'text-4xl uppercase italic text-[#171717]'
                      : ctrl.variant === 'boutique-duo'
                        ? 'text-[2rem] font-semibold text-[#201915]'
                        : isDarkButcher
                          ? 'text-3xl md:text-4xl text-[#fff7e8]'
                          : 'text-3xl text-foreground'
                }`}
              >
                {ctrl.title}
              </h2>
            ) : null}
            {ctrl.subtitle && !ctrl.hideSubtitle ? (
              <p
                className={`text-sm leading-7 md:text-base ${
                  ctrl.isBiteRush
                    ? 'text-[#5f5f5f]'
                    : ctrl.variant === 'boutique-duo'
                      ? 'text-[#7b6d68]'
                      : isDarkButcher
                        ? 'text-[#b7ab9c]'
                        : 'text-muted-foreground'
                }`}
              >
                {ctrl.subtitle}
              </p>
            ) : null}
          </div>
        ) : null}

        {ctrl.variant === 'vela-fashion-mosaic' ? (
          <VelaFashionMosaicView cards={ctrl.cards} location={ctrl.location} />
        ) : ctrl.isDistrictMarket ? (
          <DistrictMarketView
            cards={ctrl.cards}
            location={ctrl.location}
            themeId={ctrl.theme.id}
          />
        ) : ctrl.variant === 'editorial-columns' || ctrl.variant === 'category-promo' ? (
          <EditorialColumnsView
            cards={ctrl.cards}
            location={ctrl.location}
            themeId={ctrl.theme.id}
          />
        ) : ctrl.variant === 'bundle-matrix' || ctrl.variant === 'combo-deals' ? (
          <BundleMatrixView cards={ctrl.cards} location={ctrl.location} />
        ) : ctrl.variant === 'boutique-duo' ? (
          <BoutiqueDuoView
            cards={ctrl.cards}
            location={ctrl.location}
            themeId={ctrl.theme.id}
          />
        ) : ctrl.variant === 'campaign-stack' || ctrl.variant === 'daily-picks' ? (
          <CampaignStackView
            cards={ctrl.cards}
            location={ctrl.location}
            themeId={ctrl.theme.id}
          />
        ) : (
          <StandardBentoView
            cards={ctrl.cards}
            location={ctrl.location}
            variant={ctrl.variant}
            themeId={ctrl.theme.id}
            isBiteRush={ctrl.isBiteRush}
          />
        )}
      </div>
    </section>
  );
};

export default OfferBento;
