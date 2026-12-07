import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useProducts } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import { getPrimaryProductImage } from '../../utils/productImages';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../preview/previewContext';
import { FLORIL_PRODUCTS, florilAsset } from './florilData';
import { FlorilProductCard, type FlorilCard } from './FlorilProductCard';
import FlorilHome from './FlorilHome';
import './floril.css';

const DEMO_CATEGORIES = ['Rose', 'Lavender', 'Canna', 'Colorado Columbine', 'Hydrangea'];
const DEMO_SIZES = ['SMALL', 'BIG'];
const DEMO_COLORS = ['#e62263', '#ff2f92', '#ffb400', '#4ac1e0', '#f4e94b', '#f7f5ea'];

const FilterIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z" />
  </svg>
);

const GridIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" />
    <rect x="14" y="3" width="7" height="7" />
    <rect x="3" y="14" width="7" height="7" />
    <rect x="14" y="14" width="7" height="7" />
  </svg>
);

const ListIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
  </svg>
);

const FlorilShop: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview = Boolean(previewThemeId) && resolvePreviewSource(location.search) === 'marketplace';
  const { products: liveProducts } = useProducts({ limit: 24 }, null, { enabled: !isPreview });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState('');
  const [sort, setSort] = useState('az');
  const [tab, setTab] = useState<'best' | 'new'>('best');
  const [view, setView] = useState<'grid' | 'list'>('grid');

  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || 'USD';
  const scoped = (route: string) => buildStorefrontPath(location.pathname, route, location.search);
  const formatPrice = (value: number) =>
    isPreview ? `$${value.toFixed(2)}` : formatStorefrontCurrency(value, currency);

  const baseCards = useMemo<FlorilCard[]>(() => {
    if (isPreview) {
      return FLORIL_PRODUCTS.map((product) => ({
        ...product,
        href: scoped(`/product/${encodeURIComponent(product.slug)}`),
      }));
    }
    if (liveProducts.length === 0) {
      return FLORIL_PRODUCTS.map((product) => ({
        ...product,
        href: scoped(`/product/${encodeURIComponent(product.slug)}`),
      }));
    }
    return liveProducts.map((product) => ({
      id: product.id,
      slug: product.slug,
      name: product.name,
      price: Number(product.price) || 0,
      image: getPrimaryProductImage(product) || florilAsset('p1.jpg'),
      hoverImage: product.images?.[1] || undefined,
      colors: undefined,
      href: scoped(`/product/${encodeURIComponent(product.slug || product.id)}`),
    }));
  }, [isPreview, liveProducts, location.pathname, location.search]);

  const categories = useMemo(() => {
    if (isPreview) return DEMO_CATEGORIES;
    const names = new Set<string>();
    liveProducts.forEach((product) => {
      const name = product.category?.name;
      if (name) names.add(name);
    });
    return names.size ? [...names] : DEMO_CATEGORIES;
  }, [isPreview, liveProducts]);

  const cards = useMemo(() => {
    let filtered = baseCards;
    if (activeCategory) {
      filtered = filtered.filter((card, index) => {
        if (isPreview) return DEMO_CATEGORIES[index % DEMO_CATEGORIES.length] === activeCategory;
        const product = liveProducts.find((item) => item.id === card.id);
        return product?.category?.name === activeCategory;
      });
    }
    const sorted = [...filtered];
    if (sort === 'az') sorted.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'price-asc') sorted.sort((a, b) => a.price - b.price);
    if (sort === 'price-desc') sorted.sort((a, b) => b.price - a.price);
    if (tab === 'new') sorted.reverse();
    return sorted;
  }, [activeCategory, baseCards, isPreview, liveProducts, sort, tab]);

  const closeFilters = () => setFiltersOpen(false);

  // Marketplace preview links always land on /shop; show the reference home
  // composition there so the preview matches the original Floril landing page.
  if (isPreview) return <FlorilHome />;

  return (
    <div className="floril-theme" dir="ltr" lang="en">
      <section
        className="fl-breadcrumb"
        style={{
          ['--fl-breadcrumb-bg' as string]: `url(${florilAsset('breadcrumb.jpg')})`,
        } as React.CSSProperties}
      >
        <h1>Products</h1>
        <div className="fl-breadcrumb-trail">
          <Link to={scoped('/')}>Home</Link>
          <span>›</span>
          <strong>Products</strong>
        </div>
      </section>

      <section className="fl-shop-page">
        <div className="fl-wrap">
          <div className="fl-shop-toolbar">
            <div className="fl-shop-toolbar-left">
              <button type="button" className="fl-filter-btn" onClick={() => setFiltersOpen((open) => !open)}>
                <FilterIcon />
                Filter
              </button>
              <select className="fl-sort" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort by">
                <option value="az">Alphabetically, A-Z</option>
                <option value="price-asc">Price, low to high</option>
                <option value="price-desc">Price, high to low</option>
              </select>
            </div>
            <div className="fl-shop-toolbar-right">
              <div className="fl-view-toggle">
                <button type="button" aria-label="Grid view" onClick={() => setView('grid')} style={{ opacity: view === 'grid' ? 1 : 0.45 }}>
                  <GridIcon />
                </button>
                <button type="button" aria-label="List view" onClick={() => setView('list')} style={{ opacity: view === 'list' ? 1 : 0.45 }}>
                  <ListIcon />
                </button>
              </div>
              <div className="fl-count-label">
                <span>{cards.length}</span>
              </div>
            </div>
          </div>

          <div className="fl-shop-tabs">
            <button type="button" className={tab === 'best' ? 'is-active' : ''} onClick={() => setTab('best')}>
              Best seller
            </button>
            <button type="button" className={tab === 'new' ? 'is-active' : ''} onClick={() => setTab('new')}>
              New
            </button>
          </div>

          <div className={`fl-shop-layout${filtersOpen ? ' with-filters' : ''}`}>
            {filtersOpen ? (
              <>
                <button type="button" className="fl-overlay" aria-label="Close filters" onClick={closeFilters} />
                <aside className={`fl-filter-panel${filtersOpen ? ' is-open' : ''}`}>
                  <section>
                    <h4>Categories</h4>
                    <ul>
                      <li>
                        <button type="button" className={!activeCategory ? 'is-active' : ''} onClick={() => setActiveCategory('')}>
                          All flowers
                        </button>
                      </li>
                      {categories.map((category) => (
                        <li key={category}>
                          <button
                            type="button"
                            className={activeCategory === category ? 'is-active' : ''}
                            onClick={() => setActiveCategory(category)}
                          >
                            {category}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                  <section>
                    <h4>Brand</h4>
                    <ul>
                      <li><button type="button">Floril</button></li>
                    </ul>
                  </section>
                  <section>
                    <h4>Color option</h4>
                    <div className="fl-swatches" style={{ flexWrap: 'wrap', gap: 10 }}>
                      {DEMO_COLORS.map((color) => (
                        <span key={color} className="fl-swatch" style={{ width: 18, height: 18, backgroundColor: color }} />
                      ))}
                    </div>
                  </section>
                  <section>
                    <h4>Size option</h4>
                    <ul>
                      {DEMO_SIZES.map((size) => (
                        <li key={size}><button type="button">{size}</button></li>
                      ))}
                    </ul>
                  </section>
                </aside>
              </>
            ) : null}

            <div>
              {cards.length ? (
                <div className={`fl-shop-grid${view === 'list' ? ' is-list' : ''}`}>
                  {cards.map((card) => (
                    <FlorilProductCard key={card.id} card={card} formatPrice={formatPrice} />
                  ))}
                </div>
              ) : (
                <p className="fl-empty">No products found in this category.</p>
              )}

              <div className="fl-pagination">
                <button type="button" className="is-active">1</button>
                <button type="button">2</button>
                <button type="button" aria-label="Next page">›</button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default FlorilShop;
