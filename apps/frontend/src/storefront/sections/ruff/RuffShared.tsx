import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStorefrontTheme } from '../../engine/ThemeProvider';
import { buildStorefrontPath } from '../../utils/paths';
import type { RuffProduct } from './ruffData';
import { formatRuffPrice } from './ruffData';

export const useRuffEnglishLocale = () => {
  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    try {
      window.localStorage.setItem('maxp_storefront_lang', 'en');
    } catch {
      // Ignore storage errors.
    }

    const apply = () => {
      if (document.documentElement.lang !== 'en') document.documentElement.lang = 'en';
      if (document.documentElement.dir !== 'ltr') document.documentElement.dir = 'ltr';
      if (document.body?.getAttribute('dir') !== 'ltr') document.body?.setAttribute('dir', 'ltr');
      document
        .querySelectorAll('.storefront-shell[dir="rtl"]')
        .forEach((shell) => shell.setAttribute('dir', 'ltr'));
    };

    apply();
    const timer = window.setTimeout(apply, 0);
    window.dispatchEvent(
      new CustomEvent('storefront:locale-change', { detail: { locale: 'en', direction: 'ltr' } }),
    );

    const observer = new MutationObserver(apply);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['dir', 'lang'] });
    if (document.body) {
      observer.observe(document.body, { attributes: true, attributeFilter: ['dir'], subtree: true });
    }

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, []);
};

export const useRuffBrandName = () => {
  const { theme } = useStorefrontTheme();
  const raw = (theme.header?.brandName || 'RAFIQ').trim();
  return raw ? `${raw.charAt(0).toUpperCase()}${raw.slice(1).toLowerCase()}` : 'Rafiq';
};

export const useRuffHref = () => {
  const location = useLocation();
  return React.useCallback(
    (to: string) => buildStorefrontPath(location.pathname, to, location.search),
    [location.pathname, location.search],
  );
};

export const RuffLink: React.FC<{
  to: string;
  className?: string;
  children: React.ReactNode;
  ariaLabel?: string;
  onClick?: () => void;
}> = ({ to, className, children, ariaLabel, onClick }) => {
  const href = useRuffHref();
  return (
    <Link to={href(to)} className={className} aria-label={ariaLabel} onClick={onClick}>
      {children}
    </Link>
  );
};

export const StarIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 20 20" className={className} aria-hidden="true" fill="currentColor">
    <path d="M10 1.5l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.11l-4.94 2.6.94-5.5-4-3.9 5.53-.8L10 1.5z" />
  </svg>
);

export const ArrowIcon: React.FC<{ dir?: 'left' | 'right'; className?: string }> = ({ dir = 'right', className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
    {dir === 'left' ? (
      <>
        <path d="M20 12H4" />
        <path d="M10 6l-6 6 6 6" />
      </>
    ) : (
      <>
        <path d="M4 12h16" />
        <path d="M14 6l6 6-6 6" />
      </>
    )}
  </svg>
);

export const CheckIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 20 20" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="M5 10.5l3.1 3.1L15.5 6" />
  </svg>
);

export const CloseIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 20 20" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="M5 5l10 10M15 5L5 15" />
  </svg>
);

export const SearchIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.5 15.5L21 21" />
  </svg>
);

export const BagIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M5 7.5h14l-1.2 12.5H6.2L5 7.5z" />
    <path d="M9 7.5V6a3 3 0 016 0v1.5" />
  </svg>
);

export const MenuIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M3 7h18M3 12h18M3 17h18" />
  </svg>
);

export const UserIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20c.7-3.5 3.8-5.5 7.5-5.5s6.8 2 7.5 5.5" />
  </svg>
);

export const PlayPauseIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 20 20" className={className} aria-hidden="true" fill="currentColor">
    <rect x="4" y="3" width="4" height="14" rx="0.5" />
    <rect x="12" y="3" width="4" height="14" rx="0.5" />
  </svg>
);

export const VolumeIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 20 20" className={className} aria-hidden="true" fill="currentColor">
    <path d="M3 7.5h3L10 4v12L6 12.5H3v-5z" />
    <path d="M12.5 6.5a5 5 0 010 7" fill="none" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);

export const RuffProductCard: React.FC<{
  product: RuffProduct;
  className?: string;
  compact?: boolean;
  onQuickView?: (product: RuffProduct) => void;
}> = ({ product, className = '', compact = false, onQuickView }) => {
  const hasSecond = Boolean(product.hoverImage && product.images[0] !== product.hoverImage);
  return (
    <article className={`ruff-card ${compact ? 'ruff-card--compact' : ''} ${className}`}>
      <div className="ruff-card__media">
        <RuffLink to={`/product/${product.slug}`} className="ruff-card__media-link" ariaLabel={product.name}>
          <img src={product.images[0]} alt={product.name} loading="lazy" className="ruff-card__img" />
          {hasSecond ? <img src={product.hoverImage} alt="" loading="lazy" className="ruff-card__img ruff-card__img--hover" /> : null}
        </RuffLink>
        {product.badges?.length ? (
          <div className="ruff-card__badges">
            {product.badges.map((badge) => (
              <span key={badge.label} className={`ruff-badge ruff-badge--${badge.tone}`}>
                {badge.label}
              </span>
            ))}
          </div>
        ) : null}
        <button type="button" className="ruff-card__quick" onClick={() => onQuickView?.(product)}>
          Quick View
        </button>
      </div>
      <div className="ruff-card__info">
        <h3 className="ruff-card__name">
          <RuffLink to={`/product/${product.slug}`}>{product.name}</RuffLink>
        </h3>
        <p className="ruff-card__tags">{product.tags}</p>
        <p className="ruff-card__price">
          {product.comparePrice ? (
            <>
              <span className="ruff-card__price-current">{formatRuffPrice(product.price)}</span>
              <span className="ruff-card__price-old">{formatRuffPrice(product.comparePrice)}</span>
            </>
          ) : (
            <span className="ruff-card__price-current">{formatRuffPrice(product.price)}</span>
          )}
        </p>
      </div>
    </article>
  );
};

export const RuffSectionHeading: React.FC<{
  children: React.ReactNode;
  accent?: string;
  accentTone?: 'pink' | 'blue';
  as?: 'h1' | 'h2' | 'h3';
  className?: string;
}> = ({ children, accent, accentTone = 'pink', as = 'h2', className = '' }) => {
  const Tag = as;
  return (
    <Tag className={`ruff-heading ${className}`}>
      {children}
      {accent ? <span className={`ruff-mark ruff-mark--${accentTone}`}>{accent}</span> : null}
    </Tag>
  );
};
