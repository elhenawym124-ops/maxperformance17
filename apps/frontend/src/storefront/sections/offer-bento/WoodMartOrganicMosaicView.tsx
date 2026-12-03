import React from 'react';
import { Link } from 'react-router-dom';
import type { Location } from 'react-router-dom';
import { buildStorefrontPath } from '../../utils/paths';
import type { OfferCard } from './types';

interface WoodMartOrganicMosaicViewProps {
  cards: OfferCard[];
  location: Location;
  isRtl: boolean;
}

const PASTEL_SURFACES = ['#DCEFF6', '#DAF0DF', '#F9DCE2', '#FAF0D7'];

const DEFAULT_ORGANIC_TILES: OfferCard[] = [
  {
    title: 'شاي الفواكه الطبيعي',
    subtitle: 'خلطات فواكه وأعشاب مجففة بالشمس',
    link: '/shop?category=fruit-tea',
    image: '/assets/themes/tpl-064-mazra3a-produce/mosaic-fruit-tea.jpg',
  },
  {
    title: 'عصائر طازجة معصورة على البارد',
    subtitle: 'نكهات طبيعية 100% بدون سكر مضاف',
    link: '/shop?category=juice',
    image: '/assets/themes/tpl-064-mazra3a-produce/mosaic-fruit-juice.jpg',
  },
  {
    title: 'توت وفراولة عضوية',
    subtitle: 'قطف الفجر اليومي من المزرعة',
    link: '/shop?category=fruit-jam',
    image: '/assets/themes/tpl-064-mazra3a-produce/mosaic-berries.jpg',
  },
  {
    title: 'شاي الحمضيات والبابونج',
    subtitle: 'انتعاش طبيعي وراحة للهضم',
    link: '/shop?category=fruit-tea',
    image: '/assets/themes/tpl-064-mazra3a-produce/mosaic-citrus-tea.jpg',
  },
];

/**
 * 1:1 WoodMart Organic 4-tile pastel asymmetric promo mosaic:
 * 3 equal columns — Col 1 full height (pastel blue), Col 2 full height (pastel mint),
 * Col 3 stacked two half-height tiles (pastel pink + warm cream).
 */
export const WoodMartOrganicMosaicView: React.FC<WoodMartOrganicMosaicViewProps> = ({
  cards,
  location,
  isRtl,
}) => {
  const isThreeTileLayout = cards.length === 3;
  const indexes = isThreeTileLayout ? [0, 1, 2] : [0, 1, 2, 3];
  const tiles = indexes.map((i) => ({
    ...DEFAULT_ORGANIC_TILES[i]!,
    ...(cards[i] || {}),
    bg: PASTEL_SURFACES[i]!,
  }));

  const scopedHref = (target: string) =>
    buildStorefrontPath(
      location.pathname,
      target.startsWith('/') ? target : `/${target}`,
      location.search,
    );

  const renderPromoTile = (tile: OfferCard & { bg: string }) => {
    const isLightText = tile.tone === 'light';
    return (
      <Link
        to={scopedHref(tile.link || '/shop')}
        style={{ backgroundColor: tile.bg }}
        className="group relative block h-[280px] overflow-hidden md:h-[315px]"
      >
        {tile.image ? (
          <img
            src={tile.image}
            alt={tile.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
          />
        ) : null}
        <div className={`absolute inset-0 z-10 flex flex-col items-start p-6 md:p-8 ${isLightText ? 'text-white' : 'text-[#242424]'}`}>
          {tile.label ? (
            <p className={`text-[11px] font-semibold uppercase tracking-[0.18em] ${isLightText ? 'text-white/85' : 'text-[#333333]/80'}`}>
              {tile.label}
            </p>
          ) : null}
          <h3 className="mt-1 font-heading text-[26px] font-extrabold uppercase leading-[1.05] md:text-[32px]">
            {tile.title}
          </h3>
          {tile.subtitle ? (
            <p className={`mt-2 max-w-[220px] text-[13px] leading-6 ${isLightText ? 'text-white/90' : 'text-[#444444]'}`}>
              {tile.subtitle}
            </p>
          ) : null}
          <span className={`mt-3 border-b pb-0.5 text-[11px] font-bold uppercase tracking-[0.14em] ${isLightText ? 'border-white/80 text-white' : 'border-[#242424] text-[#242424]'}`}>
            {tile.ctaText || 'READ MORE'}
          </span>
        </div>
      </Link>
    );
  };

  const renderTile = (
    tile: OfferCard & { bg: string },
    className: string,
    compact = false,
  ) => (
    <Link
      to={scopedHref(tile.link || '/shop')}
      style={{ backgroundColor: tile.bg }}
      className={`group relative block overflow-hidden rounded-none ${className}`}
    >
      {tile.image ? (
        <img
          src={tile.image}
          alt={tile.title}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
        />
      ) : null}

      <div
        className={`absolute inset-x-0 top-0 z-10 p-6 text-start md:p-7 ${
          compact ? 'max-w-[75%]' : ''
        }`}
      >
        <h3
          className={`font-heading font-extrabold leading-tight text-[#242424] transition-colors group-hover:text-[#83AC2B] ${
            compact ? 'text-xl md:text-2xl' : 'text-2xl md:text-[28px]'
          }`}
        >
          {tile.title}
        </h3>
        {tile.subtitle ? (
          <p className="mt-1.5 text-xs font-medium text-[#555555] sm:text-[13px]">
            {tile.subtitle}
          </p>
        ) : null}
      </div>
    </Link>
  );

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="woodmart-organic-mosaic"
      className={isThreeTileLayout ? 'w-full bg-white' : 'w-full bg-white pb-10 pt-14 md:pb-12 md:pt-16'}
    >
      <div className={isThreeTileLayout ? 'mx-auto max-w-[1425px]' : 'mx-auto max-w-[1222px] px-4 md:px-6'}>
        <div className={isThreeTileLayout ? 'grid grid-cols-1 md:grid-cols-3' : 'grid grid-cols-1 gap-6 md:grid-cols-3 md:gap-7'}>
          {isThreeTileLayout ? (
            tiles.map((tile, index) => (
              <React.Fragment key={`${tile.title}-${index}`}>
                {renderPromoTile(tile)}
              </React.Fragment>
            ))
          ) : (
            <>
              {/* Col 1: Full Height Pastel Blue */}
              {renderTile(tiles[0]!, 'h-[360px] md:h-[500px]')}

              {/* Col 2: Full Height Pastel Mint */}
              {renderTile(tiles[1]!, 'h-[360px] md:h-[500px]')}

              {/* Col 3: 2 Stacked Half-Height Pastel Blush + Warm Cream */}
              <div className="grid grid-rows-2 gap-6 md:h-[500px] md:gap-7">
                {renderTile(tiles[2]!, 'h-[230px] md:h-full', true)}
                {renderTile(tiles[3]!, 'h-[230px] md:h-full', true)}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
