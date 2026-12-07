import React from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { buildStorefrontPath } from '../../utils/paths';
import { useProductGridController } from '../product-grid/useProductGridController';
import { useShopCommandBarController } from '../shop-command-bar/useShopCommandBarController';
import type { Product } from '../../hooks/useProducts';
import { RUFF_SHOP_CATEGORIES, formatRuffPrice } from './ruffData';
import { RuffLink, RuffProductCard, useRuffHref } from './RuffShared';
import type { RuffProduct } from './ruffData';
import './ruff.css';

const toRuffProduct = (product: Product): RuffProduct => {
  const tagsValue = Array.isArray((product as any).tags)
    ? (product as any).tags.join(' + ')
    : typeof (product as any).tags === 'string'
      ? (product as any).tags
      : product.category?.name || '';
  const images = Array.isArray(product.images) && product.images.length > 0
    ? product.images
    : ['/assets/themes/tpl-078-rafiq-pets/ruff/product-outdoor-dog-harness-1.webp'];
  return {
    id: product.id,
    slug: product.slug || product.id,
    name: product.name,
    description: product.description || '',
    price: Number(product.price) || 0,
    comparePrice: product.comparePrice ? Number(product.comparePrice) : undefined,
    images,
    hoverImage: images[1] || images[0],
    type: product.category?.name || '',
    tags: tagsValue,
    badges: product.comparePrice ? [{ label: 'SALE', tone: 'sale' }] : undefined,
  };
};

export const RuffCollectionHero: React.FC<{
  section?: { variant?: string; settings?: Record<string, unknown> };
  settings?: Record<string, unknown>;
}> = ({ section, settings }) => {
  const merged = { ...(section?.settings || {}), ...(settings || {}) } as Record<string, any>;
  const title = String(merged.title || 'Products');
  const count = Number(merged.count ?? 18);
  const [params] = useSearchParams();
  const active = params.get('category') || '';
  const href = useRuffHref();
  const location = useLocation();
  const navigate = useNavigate();

  // The marketplace public demo starts at /shop. For this replica the reference
  // landing page is the homepage, so only the bare marketplace URL redirects.
  React.useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    if (searchParams.get('previewSource') !== 'marketplace') return;
    if (searchParams.get('catalog') === '1') return;
    const hasNonPreviewParam = [...searchParams.keys()].some((key) => !key.startsWith('preview'));
    if (hasNonPreviewParam) return;
    const homePath = location.pathname.replace(/\/shop\/?$/, '') || '/';
    navigate({ pathname: homePath || '/', search: location.search }, { replace: true });
  }, [location.pathname, location.search, navigate]);

  return (
    <section className="ruff-collection-hero">
      <div className="ruff-container">
        <h1 className="ruff-collection-hero__title">
          {title}
          <sup>{count}</sup>
        </h1>
        <nav className="ruff-collection-hero__nav" aria-label="Product types">
          {RUFF_SHOP_CATEGORIES.map((item) => {
            const target = item.category ? `/shop?category=${item.category}` : '/shop?catalog=1';
            const isActive = (item.category || '') === active;
            return (
              <a
                key={item.label}
                href={href(target)}
                className={isActive ? 'is-active' : ''}
              >
                {item.label}
              </a>
            );
          })}
        </nav>
      </div>
    </section>
  );
};

export const RuffShopToolbar: React.FC<{
  section?: { variant?: string; settings?: Record<string, unknown> };
  settings?: Record<string, unknown>;
}> = ({ section, settings }) => {
  const ctrl = useShopCommandBarController(section as any, settings as any);
  const [open, setOpen] = React.useState(false);
  const [params] = useSearchParams();
  const active = params.get('category') || '';
  const total = ctrl.pagination?.total ?? 0;
  const selectedSort = ctrl.selectedSort;

  return (
    <section className="ruff-shop-toolbar">
      <div className="ruff-container">
        <div className="ruff-shop-toolbar__bar">
          <div className="ruff-shop-toolbar__left">
            <button type="button" className="ruff-shop-toolbar__filter" onClick={() => setOpen((value) => !value)}>
              <svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
                <path d="M3 5h14M6 10h8M8 15h4" />
              </svg>
              Filter &amp; Sort
            </button>
            <span className="ruff-shop-toolbar__count">{total} of {total} items</span>
          </div>
          <div className="ruff-shop-toolbar__right">
            <span className="ruff-shop-toolbar__grid-label">Grid</span>
            <span className="ruff-shop-toolbar__grid-icons" aria-hidden="true">
              <span className="is-active">{Array.from({ length: 4 }).map((_, i) => <i key={i} />)}</span>
              <span>{Array.from({ length: 4 }).map((_, i) => <i key={i} />)}</span>
            </span>
          </div>
        </div>

        {open ? (
          <div className="ruff-shop-toolbar__panel">
            <div className="ruff-shop-toolbar__group">
              <p>Category</p>
              <button
                type="button"
                className={!active ? 'is-active' : ''}
                onClick={() => {
                  const next = new URLSearchParams(ctrl.searchParams);
                  next.delete('category');
                  next.set('catalog', '1');
                  ctrl.setSearchParams(next);
                  setOpen(false);
                }}
              >
                Shop All
              </button>
              {RUFF_SHOP_CATEGORIES.filter((item) => item.category).map((item) => (
                <button
                  type="button"
                  key={item.category}
                  className={active === item.category ? 'is-active' : ''}
                  onClick={() => { ctrl.handleCategorySelect(item.category); setOpen(false); }}
                >
                  {item.label.charAt(0) + item.label.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
            <div className="ruff-shop-toolbar__group">
              <p>Sort</p>
              {ctrl.sortOptions.map((option) => (
                <button
                  type="button"
                  key={option.value}
                  className={selectedSort === option.value ? 'is-active' : ''}
                  onClick={() => { ctrl.handleSortChange(option.value); setOpen(false); }}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
};

export const RuffShopGrid: React.FC<{
  section?: { variant?: string; settings?: Record<string, unknown> };
  settings?: Record<string, unknown>;
}> = (props) => {
  const controller = useProductGridController(props as any);
  const products = controller.filteredProducts || [];
  const pagination = controller.pagination;
  const location = useLocation();
  const nextHref = buildStorefrontPath(
    location.pathname,
    `/shop?page=${(pagination?.page || 1) + 1}`,
    location.search,
  );

  if (controller.isLoading) {
    return (
      <section className="ruff-shop-grid">
        <div className="ruff-container">
          <div className="ruff-shop-grid__grid">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="ruff-shop-grid__skeleton" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="ruff-shop-grid">
      <div className="ruff-container">
        <div className="ruff-shop-grid__grid">
          {products.map((product: Product) => (
            <RuffProductCard key={product.id} product={toRuffProduct(product)} />
          ))}
        </div>
        {pagination && pagination.total > products.length ? (
          <div className="ruff-shop-grid__more">
            <p>
              Showing {products.length} of {pagination.total} products
            </p>
            <RuffLink to={nextHref} className="ruff-button ruff-button--primary">
              Load more
            </RuffLink>
          </div>
        ) : null}
      </div>
    </section>
  );
};

export const formatCartPrice = formatRuffPrice;
