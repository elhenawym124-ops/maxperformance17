import React, { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import { StreamlineCard, type StreamlineCardModel } from './StreamlineCard';
import { StreamlineCountdown } from './StreamlineCountdown';
import { STREAMLINE_ALL, STREAMLINE_LEGGINGS, streamlineMedia } from './streamlineData';
import './streamline.css';

const HERO_BY_CATEGORY: Record<string, { title: string; subtitle: string; image: string }> = {
  leggings: {
    title: 'Leggings',
    subtitle: 'Sculpted fit with 4-way stretch stitching',
    image: streamlineMedia.categories.leggings,
  },
  tops: {
    title: 'Tops',
    subtitle: 'Lightweight, breathable fabric',
    image: streamlineMedia.categories.tops,
  },
  bras: {
    title: 'Bras',
    subtitle: 'Support that moves with you',
    image: streamlineMedia.categories.bras,
  },
  outerwear: {
    title: 'Outerwear',
    subtitle: 'Layers for the way there',
    image: streamlineMedia.categories.leggings,
  },
};

const SORT_OPTIONS = [
  'Featured',
  'Most relevant',
  'Best selling',
  'Alphabetically, A-Z',
  'Alphabetically, Z-A',
  'Price, low to high',
  'Price, high to low',
  'Date, old to new',
  'Date, new to old',
];

const StreamlineShop: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';

  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';
  const priceLabel = React.useCallback(
    (value: number) =>
      isPreview ? `$${Math.round(value)}` : formatStorefrontCurrency(value, currency),
    [currency, isPreview],
  );

  const href = React.useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const params = new URLSearchParams(location.search);
  const category = (params.get('category') || '').toLowerCase();
  const hero = HERO_BY_CATEGORY[category] || HERO_BY_CATEGORY.leggings;

  const { products: liveProducts } = useProducts({ limit: 36 }, null, { enabled: !isPreview });

  const demoCards = useMemo<StreamlineCardModel[]>(() => {
    const source = category
      ? STREAMLINE_ALL.filter((item) => item.category === category)
      : STREAMLINE_LEGGINGS.slice(0, 8);
    return source.map((item) => ({
      id: item.id,
      slug: item.slug,
      name: item.name,
      price: item.price,
      comparePrice: item.comparePrice,
      image: item.image,
      hoverImage: item.hoverImage,
      badge: item.badge,
      colors: item.colors,
    }));
  }, [category]);

  const liveCards = useMemo<StreamlineCardModel[]>(
    () =>
      liveProducts.map((product) => ({
        id: product.id,
        slug: product.slug || product.id,
        name: product.name,
        price: Number(product.price) || 0,
        comparePrice: Number(product.comparePrice) || undefined,
        image: getPrimaryProductImage(product) || streamlineMedia.look,
        hoverImage: product.images?.[1] || undefined,
      })),
    [liveProducts],
  );

  const [sort, setSort] = useState(SORT_OPTIONS[0]);
  const [sizes, setSizes] = useState<string[]>([]);

  const cards = useMemo(() => {
    const base = isPreview ? demoCards : liveCards;
    if (sort === 'Price, low to high') return [...base].sort((a, b) => a.price - b.price);
    if (sort === 'Price, high to low') return [...base].sort((a, b) => b.price - a.price);
    if (sort === 'Alphabetically, A-Z') return [...base].sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'Alphabetically, Z-A') return [...base].sort((a, b) => b.name.localeCompare(a.name));
    return base;
  }, [demoCards, isPreview, liveCards, sort]);

  const toggleSize = (size: string) =>
    setSizes((current) =>
      current.includes(size) ? current.filter((item) => item !== size) : [...current, size],
    );

  return (
    <div className="streamline-scope sl-shop" data-animate_images="false" dir="ltr" lang="en">
      <div className="collection-hero">
        <img alt={hero.title} className="collection-hero__image image-element" src={hero.image} />
        <div className="collection-hero__content">
          <div className="page-width text-center">
            <div className="hero__text-shadow">
              <header className="section-header section-header--hero">
                <h1 className="section-header__title">{hero.title}</h1>
                <div className="rte section-header__description section-header__description--large">
                  {hero.subtitle}
                </div>
              </header>
            </div>
          </div>
        </div>
      </div>

      <div className="collection-filters">
        <div className="collection-filter__wrapper">
          <div className="page-width">
            <ul className="no-bullets tag-list tag-list--active-tags text-center">
              {sizes.map((size) => (
                <li key={size} className="tag">
                  <button type="button" onClick={() => toggleSize(size)}>
                    {size} <span aria-hidden="true">×</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="filter-form collection-filter__scrollable">
            <div className="collection-filter__group collection-filter__group--1">
              <div className="collection-filter__inner">
                <div className="collection-filter__title">Size</div>
                <ul className="no-bullets tag-list">
                  {['XS', 'S', 'M', 'L'].map((size) => (
                    <li key={size} className="tag">
                      <label className="tag__checkbox-wrapper text-label">
                        <input
                          className="tag__input"
                          type="checkbox"
                          checked={sizes.includes(size)}
                          onChange={() => toggleSize(size)}
                        />
                        <span className="tag__checkbox" />
                        <span>
                          <span className="tag__text">{size}</span> (8)
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
        <div className="collection-dropdowns">
          <div className="collection-dropdowns__item">
            <label className="hidden-label" htmlFor="StreamlineSort">
              Sort
            </label>
            <select id="StreamlineSort" value={sort} onChange={(event) => setSort(event.target.value)}>
              {SORT_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="page-width">
        <div className="grid grid--uniform grid--scattered-large-3 grid--scattered-small-1">
          {cards.map((card) => (
            <StreamlineCard
              key={card.id}
              card={card}
              href={href(`/product/${card.slug}`)}
              priceLabel={priceLabel}
              className="medium-up--one-third"
              padded
            />
          ))}
        </div>
      </div>

      <div className="index-section">
        <StreamlineCountdown
          title="Black Friday Sale"
          text="Spend 70$ and get 30% off your entire order!"
          buttonText="Shop Now"
          buttonHref={href('/shop')}
          backgroundImage={streamlineMedia.countdown}
          background="#262c30"
          overlay="rgba(0, 0, 0, 0.62)"
          blocks={2}
          pageWidth
        />
      </div>
    </div>
  );
};

export default StreamlineShop;
