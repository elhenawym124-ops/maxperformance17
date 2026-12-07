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

const MEGA_PROMO = '/theme-assets/tpl-077-azimuth/demo-02-categories-alternative-03.webp';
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
  const [megaOpen, setMegaOpen] = useState(false);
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

  const megaGroups = headerTheme.dropdowns?.length
    ? headerTheme.dropdowns
    : [
        {
          label: 'Bottoms',
          to: '/shop?category=legging',
          items: [
            { label: 'Flatlock Legging', to: '/shop?category=legging' },
            { label: 'Cinch Waist Legging', to: '/shop?category=legging' },
            { label: 'Rib Pocket Legging', to: '/shop?category=legging' },
          ],
        },
        {
          label: 'Tops',
          to: '/shop?category=bra',
          items: [
            { label: 'Anchor Racer Bra', to: '/shop?category=bra' },
            { label: 'Vent V Bra', to: '/shop?category=bra' },
            { label: 'Mesh Sleeve Crop', to: '/shop?category=top' },
          ],
        },
        {
          label: 'Jumpsuits & Dresses',
          to: '/shop?category=jumpsuit',
          items: [
            { label: 'Zip Raglan Unitard', to: '/shop?category=unitard' },
            { label: 'Piped Twist Jumpsuit', to: '/shop?category=jumpsuit' },
            { label: 'Vent Racer Dress', to: '/shop?category=dress' },
          ],
        },
      ];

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

        <div
          className="azh-shell"
          onMouseLeave={() => setMegaOpen(false)}
          onMouseEnter={() => setMegaOpen(false)}
        >
          <div className="azh-bar">
            <div className="azh-left">
              <button
                type="button"
                className="azh-icon-btn azh-menu-icon"
                aria-label="Open menu"
                onClick={() => setMobileMenuOpen(true)}
              >
                <MenuDotsGlyph />
              </button>

              <nav className="azh-nav" aria-label="Main menu">
                {navLinks.map((link) => {
                  const isProducts = link.label.toLowerCase() === 'products';
                  return (
                    <Link
                      key={`${link.label}-${link.to}`}
                      to={link.to}
                      className="azh-nav__link"
                      onMouseEnter={() => setMegaOpen(isProducts)}
                      onFocus={() => setMegaOpen(isProducts)}
                    >
                      {link.label}
                      {isProducts ? <CaretGlyph /> : null}
                    </Link>
                  );
                })}
              </nav>
            </div>

            <Link className="azh-logo" to={brandHomeLinkProps.to || '/'} aria-label={theme.header?.brandName || 'Home'}>
              <img className="azh-logo__light" src={LOGO_LIGHT} alt={theme.header?.brandName || 'Home'} />
              <img className="azh-logo__dark" src={LOGO_DARK} alt={theme.header?.brandName || 'Home'} />
            </Link>

            <div className="azh-right">
              {showSearch ? (
                <button
                  type="button"
                  className="azh-icon-btn"
                  aria-label="Search"
                  onClick={() => {
                    setSearchOpen(!searchOpen);
                    setMobileMenuOpen(false);
                  }}
                >
                  <SearchGlyph />
                </button>
              ) : null}

              <Link to={previewHref('/auth/login')} className="azh-icon-btn" aria-label="Account">
                <AccountGlyph />
              </Link>

              {showCart ? (
                <span className="azh-cart-wrap">
                  <button
                    type="button"
                    className="azh-icon-btn"
                    aria-label={`Cart, ${totalItems} items`}
                    onClick={() => setIsOpen(true)}
                  >
                    <BagGlyph />
                  </button>
                  {totalItems > 0 ? <span className="azh-count">{totalItems}</span> : null}
                </span>
              ) : null}
            </div>
          </div>

          <div className={`azh-mega${megaOpen ? ' is-open' : ''}`}>
            <div className="azh-mega__inner">
              {megaGroups.map((group) => (
                <div className="azh-mega__col" key={group.label}>
                  <h4>{group.label}</h4>
                  <ul>
                    {(group.items || []).map((item) => (
                      <li key={`${item.label}-${item.to}`}>
                        <Link to={buildStorefrontPath(location.pathname, item.to, location.search)}>
                          {item.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <Link className="azh-mega__promo" to={previewHref('/shop')}>
                <img src={MEGA_PROMO} alt="" />
              </Link>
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
