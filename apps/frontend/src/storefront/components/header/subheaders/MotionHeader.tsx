import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { StorefrontSearchResults as SearchResults } from '../../StorefrontSearchResults';
import { StorefrontHomeLink } from '../storefrontHeaderHelpers';
import type { StorefrontHeaderController } from '../storefrontHeaderTypes';
import { buildStorefrontPath } from '../../../utils/paths';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../../preview/previewContext';
import { motionAsset } from '../../../sections/motion/motionData';
import '../../../sections/motion/motion.css';

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
    <circle cx="10.5" cy="10.5" r="7" />
    <path d="m16 16 5 5" />
  </svg>
);

const BagIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="M5.2 7.5h13.6l-1 13.5H6.2L5.2 7.5Z" />
    <path d="M8.6 7.5V6a3.4 3.4 0 0 1 6.8 0v1.5" />
  </svg>
);

const MenuIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

const CloseIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
    <path d="m5 5 14 14M19 5 5 19" />
  </svg>
);

const Chevron = () => (
  <svg viewBox="0 0 28 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="m1.57 1.59 12.76 12.77L27.1 1.59" />
  </svg>
);

interface MotionHeaderProps {
  controller: StorefrontHeaderController;
}

export const MotionHeader: React.FC<MotionHeaderProps> = ({ controller }) => {
  const {
    theme,
    location,
    mobileMenuOpen,
    setMobileMenuOpen,
    showSearch,
    setSearchOpen,
    searchOpen,
    closeSearchOverlay,
    query,
    setQuery,
    results,
    isLoading,
    moreResultsPath,
    brandHomeLinkProps,
    displayStoreName,
    displayLogoUrl,
    showCart,
    setIsOpen,
    totalItems,
    navLinks,
  } = controller;

  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === 'marketplace';

  const [stuck, setStuck] = useState(false);
  const [openMega, setOpenMega] = useState<string | null>(null);

  const headerTheme = theme.header as typeof theme.header & {
    announcementLinkLabel?: string;
    logoInvertedUrl?: string;
  };

  const homePath = location.pathname.replace(/\/+$/, '');
  const isHome = homePath === '' || homePath === '/store' || homePath === '/home';
  const overlay = isHome && theme.header?.transparentOnHome !== false;
  const isTransparent = overlay && !stuck;

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > (overlay ? 40 : 33));
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [overlay]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setOpenMega(null);
    setStuck(false);
  }, [location.pathname, location.search, setMobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileMenuOpen]);

  const navigation = useMemo(() => {
    const configured = (theme.header?.navigation || []).filter((item) => item?.label && item?.to);
    if (configured.length > 0) {
      return configured.map((item) => ({ label: item.label, to: item.to }));
    }
    return (navLinks || []).map((item) => ({ label: item.label, to: item.to }));
  }, [navLinks, theme.header?.navigation]);

  const dropdowns = theme.header?.dropdowns || [];
  const dropdownFor = (label: string) =>
    dropdowns.find((dropdown) => String(dropdown.label || '').toLowerCase() === label.toLowerCase());

  const linkFor = (to: string) => buildStorefrontPath(location.pathname, to, location.search);

  const logoUrl = isPreview
    ? theme.header?.logoUrl
    : displayLogoUrl || theme.header?.logoUrl;

  const announcementText = theme.header?.announcementText || '';
  const announcementLinkLabel = headerTheme?.announcementLinkLabel;

  return (
    <div
      className={`motion-chrome${overlay ? ' has-overlay' : ''}${stuck ? ' is-stuck' : ''}${mobileMenuOpen ? ' is-menu-open' : ''}`}
      data-overlay={overlay ? 'true' : 'false'}
      dir="ltr"
    >
      {announcementText ? (
        <div className="m-announcement">
          <div className="m-announcement__inner">
            <span>{announcementText}</span>
            {theme.header?.announcementLinkTo && announcementLinkLabel ? (
              <Link to={linkFor(theme.header.announcementLinkTo)}>{announcementLinkLabel}</Link>
            ) : null}
          </div>
        </div>
      ) : null}

      <header className={`m-header${isTransparent ? ' is-transparent' : ''}`}>
        <div className="m-page-width m-header__inner">
          <button
            type="button"
            className="m-header__menu"
            aria-label="Open menu"
            aria-expanded={mobileMenuOpen}
            onClick={() => {
              setMobileMenuOpen(true);
              setSearchOpen(false);
            }}
          >
            <MenuIcon />
          </button>

          <StorefrontHomeLink {...brandHomeLinkProps} className="m-header__logo">
            {logoUrl ? (
              <img src={logoUrl} alt={displayStoreName || 'Motion'} />
            ) : (
              <span>{displayStoreName || 'MOTION'}</span>
            )}
          </StorefrontHomeLink>

          <nav className="m-nav" aria-label="Primary">
            {navigation.map((item) => {
              const dropdown = dropdownFor(item.label);
              return (
                <div
                  key={`${item.label}-${item.to}`}
                  className={`m-nav__item${dropdown ? ' has-mega' : ''}`}
                  onMouseEnter={() => dropdown && setOpenMega(item.label)}
                  onMouseLeave={() => dropdown && setOpenMega(null)}
                >
                  <Link to={linkFor(item.to)} className="m-nav__link">
                    {item.label}
                    {dropdown ? <Chevron /> : null}
                  </Link>
                  {dropdown ? (
                    <div className={`m-mega${openMega === item.label ? ' is-open' : ''}`}>
                      <div className="m-page-width m-mega__inner">
                        <div className="m-mega__cols">
                          {(dropdown.items || []).map((entry, index) => (
                            <Link key={`${entry.label}-${index}`} to={linkFor(entry.to || item.to)} className="m-mega__link">
                              {entry.label}
                            </Link>
                          ))}
                        </div>
                        <Link to={linkFor(item.to)} className="m-mega__promo">
                          <img src={motionAsset('bento-trail.jpg')} alt="" loading="lazy" />
                          <span>Shop {item.label}</span>
                        </Link>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </nav>

          <div className="m-header__icons">
            {showSearch ? (
              <button
                type="button"
                className="m-icon-btn"
                aria-label="Search"
                onClick={() => {
                  setSearchOpen(!searchOpen);
                  setMobileMenuOpen(false);
                }}
              >
                <SearchIcon />
              </button>
            ) : null}
            {showCart ? (
              <button type="button" className="m-icon-btn m-icon-btn--cart" aria-label="Cart" onClick={() => setIsOpen(true)}>
                <BagIcon />
                {!isPreview && totalItems > 0 ? <span className="m-header__count">{totalItems}</span> : null}
              </button>
            ) : null}
          </div>
        </div>

        {searchOpen ? (
          <div className="m-search">
            <div className="m-page-width">
              <div className="m-search__form">
                <SearchIcon />
                <input
                  autoFocus
                  type="search"
                  value={query}
                  placeholder="Search the collection"
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') closeSearchOverlay();
                  }}
                />
                <button type="button" className="m-search__close" aria-label="Close search" onClick={closeSearchOverlay}>
                  <CloseIcon />
                </button>
              </div>
              {query.length > 2 ? (
                <div className="m-search__results">
                  <SearchResults results={results} isLoading={isLoading} close={closeSearchOverlay} />
                  <Link to={moreResultsPath} onClick={closeSearchOverlay} className="m-search__more">
                    More results
                  </Link>
                </div>
              ) : (
                <p className="m-search__hint">Type at least 3 characters to start searching.</p>
              )}
            </div>
          </div>
        ) : null}

        {mobileMenuOpen ? (
          <div className="m-mobile-menu" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="m-mobile-menu__top">
              <span className="m-mobile-menu__brand">{displayStoreName || 'MOTION'}</span>
              <button type="button" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)}>
                <CloseIcon />
              </button>
            </div>
            <nav className="m-mobile-menu__nav" aria-label="Mobile">
              {navigation.map((item) => (
                <div key={`${item.label}-${item.to}`}>
                  <Link to={linkFor(item.to)} onClick={() => setMobileMenuOpen(false)}>
                    {item.label}
                  </Link>
                  {dropdownFor(item.label)?.items?.length ? (
                    <div className="m-mobile-menu__sub">
                      {dropdownFor(item.label)?.items?.map((entry, index) => (
                        <Link
                          key={`${entry.label}-${index}`}
                          to={linkFor(entry.to || item.to)}
                          onClick={() => setMobileMenuOpen(false)}
                        >
                          {entry.label}
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </nav>
            <div className="m-mobile-menu__foot">
              <button type="button" onClick={() => { setMobileMenuOpen(false); setSearchOpen(true); }}>
                Search
              </button>
              <button type="button" onClick={() => { setMobileMenuOpen(false); setIsOpen(true); }}>
                Cart{!isPreview && totalItems > 0 ? ` (${totalItems})` : ''}
              </button>
            </div>
          </div>
        ) : null}
      </header>
      {!overlay && stuck ? <div className="m-header-spacer" aria-hidden="true" /> : null}
    </div>
  );
};

export default MotionHeader;
