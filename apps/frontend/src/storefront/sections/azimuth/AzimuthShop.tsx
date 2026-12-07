import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useProducts } from '../../hooks/useProducts';
import { useCategories } from '../../hooks/useCategories';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import { AzimuthProductCard, type AzimuthCardModel } from './AzimuthHome';
import {
  AZIMUTH_CATEGORIES,
  AZIMUTH_PRODUCTS,
  AZIMUTH_SHOP_ORDER,
  type AzimuthProduct,
} from './azimuthData';
import './azimuth.css';

const PAGE_SIZE = 12;

const formatDemoPrice = (value: number) => `€${value.toFixed(2).replace('.', ',')}`;

const SORT_OPTIONS = [
  { value: 'featured', label: 'Featured' },
  { value: 'best-selling', label: 'Best selling' },
  { value: 'az', label: 'Alphabetically, A-Z' },
  { value: 'za', label: 'Alphabetically, Z-A' },
  { value: 'price-asc', label: 'Price, low to high' },
  { value: 'price-desc', label: 'Price, high to low' },
  { value: 'new', label: 'Date, new to old' },
];

const toCard = (product: AzimuthProduct): AzimuthCardModel => ({
  id: product.id,
  slug: product.slug,
  name: product.name,
  price: product.price,
  comparePrice: product.comparePrice,
  image: product.image,
  hoverImage: product.hoverImage,
  colors: product.colors,
  categoryId: product.categoryId,
});

const AzimuthShop: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview =
    Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';

  const initialParams = new URLSearchParams(location.search);
  const initialCategory = initialParams.get('category')?.trim() || 'all';
  const [activeCategory, setActiveCategory] = useState(initialCategory);
  const [sort, setSort] = useState<string>(initialParams.get('sort') || 'featured');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setActiveCategory(params.get('category')?.trim() || 'all');
    setSort(params.get('sort') || 'featured');
    setPage(1);
  }, [location.search]);

  const previewHref = React.useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || 'EGP';

  const priceLabel = React.useCallback(
    (value: number) =>
      isPreview ? formatDemoPrice(value) : formatStorefrontCurrency(value, currency),
    [currency, isPreview],
  );

  const { products: liveProducts } = useProducts({ limit: 60 }, null, {
    enabled: !isPreview,
  });

  const { categories: liveCategories } = useCategories(null, { enabled: !isPreview });

  const categories = useMemo(() => {
    if (isPreview) return AZIMUTH_CATEGORIES;
    return liveCategories.map((category) => ({
      id: category.id,
      name: category.nameEn || category.name,
      slug: category.slug,
      description: category.description,
      image: category.image,
    }));
  }, [isPreview, liveCategories]);

  const cards = useMemo<AzimuthCardModel[]>(() => {
    if (isPreview) return AZIMUTH_PRODUCTS.map((product) => toCard(product));
    return liveProducts.map((product) => ({
      id: product.id,
      slug: product.slug || product.id,
      name: product.name,
      price: Number(product.price) || 0,
      comparePrice: Number(product.comparePrice) || undefined,
      image: getPrimaryProductImage(product) || AZIMUTH_PRODUCTS[0]!.image,
      hoverImage: getPrimaryProductImage(product) || undefined,
      categoryId: product.categoryId || product.category?.id,
    }));
  }, [isPreview, liveProducts]);

  const filtered = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const saleOnly = params.get('sale') === 'true';
    const categoryCards =
      activeCategory === 'all'
        ? cards
        : cards.filter((card) => {
            const category = categories.find(
              (item) => item.id === activeCategory || item.slug === activeCategory,
            );
            return (
              card.categoryId === activeCategory ||
              card.categoryId === category?.id ||
              card.categoryId === category?.slug
            );
          });
    const base = saleOnly
      ? categoryCards.filter((card) => Boolean(card.comparePrice))
      : categoryCards;

    const sorted = [...base];
    if (sort === 'featured') {
      const order = new Map(AZIMUTH_SHOP_ORDER.map((slug, index) => [slug, index]));
      sorted.sort(
        (a, b) =>
          (order.get(a.slug) ?? Number.MAX_SAFE_INTEGER) -
          (order.get(b.slug) ?? Number.MAX_SAFE_INTEGER),
      );
    }
    if (sort === 'az') sorted.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'za') sorted.sort((a, b) => b.name.localeCompare(a.name));
    if (sort === 'price-asc') sorted.sort((a, b) => a.price - b.price);
    if (sort === 'price-desc') sorted.sort((a, b) => b.price - a.price);
    if (sort === 'new') sorted.reverse();
    if (sort === 'best-selling') {
      const best = ['arc-mesh-bike-short', 'frame-rib-bra', 'wrap-crop-top'];
      sorted.sort(
        (a, b) =>
          Number(best.includes(b.slug)) - Number(best.includes(a.slug)),
      );
    }
    return sorted;
  }, [activeCategory, cards, categories, location.search, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const goToPage = (nextPage: number) => {
    setPage(Math.min(Math.max(1, nextPage), pageCount));
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="azm-root" dir="ltr" lang="en">
      <section className="azm-container azm-shop">
        <div className="azm-shop__head">
          <h1 className="azm-shop__title">Products</h1>
          <p className="azm-shop__description">
            Sports bras, leggings, shorts, jackets and one-pieces made from recycled stretch
            fabric for running, lifting, yoga and court days.
          </p>
        </div>

        <div className="azm-shop__toolbar">
          <div className="azm-shop__pills" role="list">
            <button
              type="button"
              className={`azm-shop__pill${activeCategory === 'all' ? ' is-active' : ''}`}
              onClick={() => {
                setActiveCategory('all');
                setPage(1);
              }}
            >
              All Products
            </button>
            {categories.map((category) => (
              <button
                key={category.id}
                type="button"
                className={`azm-shop__pill${activeCategory === category.id || activeCategory === category.slug ? ' is-active' : ''}`}
                onClick={() => {
                  setActiveCategory(category.id);
                  setPage(1);
                }}
              >
                {category.name}
              </button>
            ))}
          </div>

          <div className="azm-shop__actions">
            <span className="azm-shop__count">{filtered.length} products</span>
            <button type="button" className="azm-shop__filter">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
                <path d="M4 7h16M7 12h10M10 17h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              Filter
            </button>
            <label className="azm-shop__sort">
              <span>Sort by:</span>
              <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort products">
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {pageItems.length ? (
          <div className="azm-shop__grid">
            {pageItems.map((card) => (
              <AzimuthProductCard
                key={card.id}
                card={card}
                href={previewHref(`/product/${card.slug}`)}
                priceLabel={priceLabel}
              />
            ))}
          </div>
        ) : (
          <p className="azm-shop__empty">No products found in this collection.</p>
        )}

        {pageCount > 1 ? (
          <nav className="azm-shop__pagination" aria-label="Pagination">
            <button
              type="button"
              className="azm-shop__page azm-shop__page--arrow"
              aria-label="Previous page"
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage === 1}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
                <path d="M15 5 8 12l7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {Array.from({ length: pageCount }, (_, index) => index + 1).map((pageNumber) => (
              <button
                key={pageNumber}
                type="button"
                className={`azm-shop__page${pageNumber === currentPage ? ' is-active' : ''}`}
                onClick={() => goToPage(pageNumber)}
                aria-label={`Page ${pageNumber}`}
                aria-current={pageNumber === currentPage ? 'page' : undefined}
              >
                {pageNumber}
              </button>
            ))}
            <button
              type="button"
              className="azm-shop__page azm-shop__page--arrow"
              aria-label="Next page"
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage === pageCount}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
                <path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </nav>
        ) : null}
      </section>
    </div>
  );
};

export default AzimuthShop;
