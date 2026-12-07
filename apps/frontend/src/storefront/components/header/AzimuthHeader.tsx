import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { StorefrontHeaderController } from './storefrontHeaderTypes';
import { StorefrontSearchResults as SearchResults } from '../StorefrontSearchResults';
import { buildStorefrontPath } from '../../utils/paths';
import { AZIMUTH_ANNOUNCEMENT } from '../../sections/azimuth/azimuthData';
import '../../sections/azimuth/azimuth.css';

const SearchGlyph = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.5" />
    <path d="m16.5 16.5 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const AccountGlyph = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="8" r="3.4" stroke="currentColor" strokeWidth="1.5" />
    <path d="M5.5 20c.7-3.4 3.3-5.4 6.5-5.4s5.8 2 6.5 5.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const BagGlyph = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5.5 8.5h13l-1 11h-11l-1-11Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M9 9V7a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const MenuDotsGlyph = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="9" cy="9" r="1.4" fill="currentColor" />
    <circle cx="15" cy="9" r="1.4" fill="currentColor" />
    <circle cx="9" cy="15" r="1.4" fill="currentColor" />
    <circle cx="15" cy="15" r="1.4" fill="currentColor" />
  </svg>
);

const CloseGlyph = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const CaretGlyph = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
    <path d="m7 10 5 5 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const LOGO_LIGHT = '/theme-assets/tpl-077-azimuth/2type_type2.svg';
const LOGO_DARK = '/theme-assets/tpl-077-azimuth/type_type2.svg';

interface AzimuthHeaderProps {
  controller: StorefrontHeaderController;
}

export const AzimuthHeader: React.FC<AzimuthHeaderProps> = ({ controller }) => {
  const {
    theme,
    location,
    navLinks,
    brandHomeLinkProps,
    totalItems,
    setIsOpen,
    showSearch,
    searchOpen,
    setSearchOpen,
    query,
    setQuery,
    results,
    isLoading,
    moreResultsPath,
    closeSearchOverlay,
    mobileMenuOpen,
    setMobileMenuOpen,
    showCart,
  } = controller;

  const [floating, setFloating] = useState(false);
  const lastScrollY = useRef(0);

  const isHome = location.pathname === '/' || location.pathname === '';
  const headerTheme = theme.header as typeof theme.header & {
    dropdowns?: Array<{
      label: string;
      to: string;
      items?: Array<{ label: string; to: string }>;
    }>;
  };

  const previewHref = React.useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  useEffect(() => {
    const onScroll = () => {
      const currentY = window.scrollY;
      const goingUp = currentY < lastScrollY.current;
      setFloating(currentY > 160 && goingUp);
      lastScrollY.current = currentY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (floating) {
      setMobileMenuOpen(false);
    }
  }, [floating, setMobileMenuOpen]);

  const announcementItems = useMemo(
    () => Array.from({ length: 8 }, (_, index) => ({
      key: index,
      text: AZIMUTH_ANNOUNCEMENT,
      duplicate: index > 3,
    })),
    [],
  );

  return (
    <>
      <div className={`azh-root${isHome ? '' : ' azh-root--static'}${floating ? ' azh-floating' : ''}`}>
        <div className="azh-announcement">
          <div className="azh-announcement__track">
            {announcementItems.map((item) => (
              <span
                key={item.key}
                className="azh-announcement__item"
                aria-hidden={item.duplicate || undefined}
              >
                {item.text}
              </span>
            ))}
          </div>
        </div>

        <div className="azh-shell">
          <div className="azh-bar">
            <div className="azh-left">
              <button
                type="button"
                className="azh-menu-button"
                aria-label="Open menu"
                onClick={() => setMobileMenuOpen(true)}
              >
                <MenuDotsGlyph />
                <span>Menu</span>
              </button>
            </div>

            <Link className="azh-logo" to={brandHomeLinkProps.to || '/'} aria-label={theme.header?.brandName || 'Home'}>
              <img className="azh-logo__light" src={LOGO_LIGHT} alt={theme.header?.brandName || 'Home'} />
              <img className="azh-logo__dark" src={LOGO_DARK} alt={theme.header?.brandName || 'Home'} />
            </Link>

            <div className="azh-right">
              <button type="button" className="azh-action azh-region" aria-label="Region">
                <MenuDotsGlyph />
                <span>Region</span>
              </button>

              {showSearch ? (
                <button
                  type="button"
                  className="azh-action"
                  aria-label="Search"
                  onClick={() => {
                    setSearchOpen(!searchOpen);
                    setMobileMenuOpen(false);
                  }}
                >
                  <SearchGlyph />
                  <span>Search</span>
                </button>
              ) : null}

              <Link to={previewHref('/auth/login')} className="azh-action" aria-label="Account">
                <AccountGlyph />
                <span>Account</span>
              </Link>

              {showCart ? (
                <button
                  type="button"
                  className="azh-action azh-cart-action"
                  aria-label={`Cart, ${totalItems} items`}
                  onClick={() => setIsOpen(true)}
                >
                  <BagGlyph />
                  <span className="azh-cart-label">Cart</span>
                  <span className="azh-count">{totalItems}</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div
        className={`azh-overlay${mobileMenuOpen ? ' is-open' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
      />
      <aside className={`azh-drawer${mobileMenuOpen ? ' is-open' : ''}`} aria-hidden={!mobileMenuOpen}>
        <div className="azh-drawer__head">
          <span className="azm-eyebrow">Menu</span>
          <button
            type="button"
            className="azh-icon-btn"
            aria-label="Close menu"
            onClick={() => setMobileMenuOpen(false)}
          >
            <CloseGlyph />
          </button>
        </div>
        <div className="azh-drawer__body">
          {navLinks.map((link) => (
            <React.Fragment key={`drawer-${link.label}`}>
              <Link
                to={link.to}
                className="azh-drawer__link"
                onClick={() => setMobileMenuOpen(false)}
              >
                {link.label}
                <CaretGlyph />
              </Link>
              {link.label.toLowerCase() === 'products' && headerTheme.dropdowns?.length ? (
                <div className="azh-drawer__sub">
                  {headerTheme.dropdowns.flatMap((group) => group.items || []).map((item) => (
                    <Link
                      key={`drawer-sub-${item.label}`}
                      to={buildStorefrontPath(location.pathname, item.to, location.search)}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              ) : null}
            </React.Fragment>
          ))}
        </div>
      </aside>

      {searchOpen ? (
        <div className="azh-search">
          <div className="azh-search__form">
            <SearchGlyph />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search products"
              autoFocus
              aria-label="Search products"
            />
            <button
              type="button"
              className="azh-icon-btn"
              aria-label="Close search"
              onClick={closeSearchOverlay}
            >
              <CloseGlyph />
            </button>
          </div>
          {query.trim().length > 2 ? (
            <div className="azh-search__results">
              <SearchResults results={results} isLoading={isLoading} close={closeSearchOverlay} />
              <Link to={moreResultsPath} onClick={closeSearchOverlay} className="underlined-link">
                More results
              </Link>
            </div>
          ) : (
            <p className="azh-search__hint">Type at least 3 characters to start searching.</p>
          )}
        </div>
      ) : null}
    </>
  );
};

export default AzimuthHeader;
