import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { StorefrontSearchResults as SearchResults } from '../../StorefrontSearchResults';
import { StorefrontHomeLink } from '../storefrontHeaderHelpers';
import type { StorefrontHeaderController } from '../storefrontHeaderTypes';
import { buildStorefrontPath } from '../../../utils/paths';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../../preview/previewContext';
import '../../../sections/streamline/streamline.css';

const SearchIcon = () => (
  <svg className="icon icon-search" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4">
    <path d="M47.16 28.58A18.58 18.58 0 1 1 28.58 10a18.58 18.58 0 0 1 18.58 18.58ZM54 54 41.94 42" />
  </svg>
);

const UserIcon = () => (
  <svg className="icon icon-user" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4">
    <path d="M35 39.84v-2.53c3.3-1.91 6-6.66 6-11.41 0-7.63 0-13.82-9-13.82s-9 6.19-9 13.82c0 4.75 2.7 9.51 6 11.41v2.53c-10.18.85-18 6-18 12.16h42c0-6.19-7.82-11.31-18-12.16Z" />
  </svg>
);

const BagIcon = () => (
  <svg className="icon icon-bag" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M25 26c0-15.79 3.57-20 8-20s8 4.21 8 20" />
    <path d="M14.74 18h36.51l3.59 36.73h-43.7z" />
  </svg>
);

const MenuIcon = () => (
  <svg className="icon icon-hamburger" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4">
    <path d="M7 15h51M7 32h43M7 49h51" />
  </svg>
);

const CloseIcon = () => (
  <svg className="icon icon-close" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4">
    <path d="m19 17.61 27.12 27.13m0-27.12L19 44.74" />
  </svg>
);

const Chevron = () => (
  <svg className="icon icon--wide icon-chevron-down" viewBox="0 0 28 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="m1.57 1.59 12.76 12.77L27.1 1.59" />
  </svg>
);

interface StreamlineHeaderProps {
  controller: StorefrontHeaderController;
}

export const StreamlineHeader: React.FC<StreamlineHeaderProps> = ({ controller }) => {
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
    totalItems,
    setIsOpen,
  } = controller;

  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === 'marketplace';

  const [stuck, setStuck] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  const path = location.pathname.replace(/\/+$/, '');
  const isHome = path === '' || path === '/store' || path === '/home';
  const isCollection = path.startsWith('/shop') || path.startsWith('/collections');
  const overlay = (isHome || isCollection) && theme.header?.transparentOnHome !== false;

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 120);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setOpenDropdown(null);
  }, [location.pathname, location.search, setMobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen && !searchOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileMenuOpen, searchOpen]);

  const navigation = useMemo(() => {
    const configured = (theme.header?.navigation || []).filter((item) => item?.label && item?.to);
    return configured.map((item) => ({ label: item.label, to: item.to }));
  }, [theme.header?.navigation]);

  const dropdowns = theme.header?.dropdowns || [];
  const dropdownFor = (label: string) =>
    dropdowns.find((dropdown) => String(dropdown.label || '').toLowerCase() === label.toLowerCase());

  const linkFor = (to: string) => buildStorefrontPath(location.pathname, to, location.search);
  const logoUrl = displayLogoUrl || theme.header?.logoUrl;
  const wordmark = isPreview ? 'noir' : displayStoreName || 'noir';

  return (
    <div
      className={`streamline-scope streamline-chrome${overlay ? ' is-overlay' : ''}${mobileMenuOpen ? ' is-menu-open' : ''}`}
      data-animate_images="false"
      dir="ltr"
      lang="en"
    >
      <div className="announcement">
        <div className="announcement__wrapper">
          <div className="announcement__text">
            {theme.header?.announcementText || 'FREE SHIPPING AND RETURNS'}
          </div>
        </div>
      </div>

      <div className={`header-wrapper${overlay ? ' header-wrapper--overlay is-light' : ''}`}>
        <header className={`site-header${overlay ? ' site-header--overlay' : ''}`}>
          <div className="page-width">
            <div className="header-layout header-layout--right header-layout--mobile-logo-only" data-logo-align="left-right">
              <div className="header-item header-item--logo">
                <div className="h1 site-header__logo">
                  <StorefrontHomeLink {...brandHomeLinkProps} className="site-header__logo-link">
                    {logoUrl ? (
                      <img src={logoUrl} alt={displayStoreName || 'Noir Atelier'} width={80} />
                    ) : (
                      <span className="sl-logo-word">{wordmark}</span>
                    )}
                  </StorefrontHomeLink>
                </div>
              </div>

              <div className="header-item header-item--navigation text-right small--hide" role="navigation" aria-label="Primary">
                <ul className="site-nav site-navigation small--hide">
                  {navigation.map((item) => {
                    const dropdown = dropdownFor(item.label);
                    return (
                      <li
                        key={`${item.label}-${item.to}`}
                        className={`site-nav__item site-nav__expanded-item${dropdown ? ' site-nav--has-dropdown' : ''}`}
                        onMouseEnter={() => dropdown && setOpenDropdown(item.label)}
                        onMouseLeave={() => dropdown && setOpenDropdown(null)}
                      >
                        <Link className="site-nav__link" to={linkFor(item.to)}>
                          {item.label}
                          {dropdown ? <Chevron /> : null}
                        </Link>
                        {dropdown ? (
                          <ul
                            className="site-nav__dropdown text-left"
                            style={{ display: openDropdown === item.label ? 'block' : 'none' }}
                          >
                            {(dropdown.items || []).map((entry, index) => (
                              <li key={`${entry.label}-${index}`}>
                                <Link
                                  className="site-nav__dropdown-link site-nav__dropdown-link--second-level"
                                  to={linkFor(entry.to || item.to)}
                                >
                                  {entry.label}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="header-item header-item--icons small--hide">
                <div className="site-nav site-nav--icons">
                  <div className="site-nav__icons">
                    <Link className="site-nav__link site-nav__link--icon" to={linkFor('/account')} aria-label="Log in">
                      <UserIcon />
                    </Link>
                    {showSearch ? (
                      <button
                        type="button"
                        className="site-nav__link site-nav__link--icon"
                        aria-label="Search"
                        onClick={() => {
                          setSearchOpen(true);
                          setMobileMenuOpen(false);
                        }}
                      >
                        <SearchIcon />
                      </button>
                    ) : null}

                  </div>
                </div>
              </div>
            </div>
          </div>
        </header>
      </div>

      <div className={`site-nav__thumb-menu${stuck ? '' : ' site-nav__thumb-menu--inactive'}`}>
        <button type="button" className="btn site-nav__thumb-button" onClick={() => setMobileMenuOpen(true)}>
          <MenuIcon />
          <span>MENU</span>
        </button>
        {!isPreview && totalItems > 0 ? (
          <button type="button" className="site-nav__thumb-cart" onClick={() => setIsOpen(true)}>
            <BagIcon />
            <span>{totalItems}</span>
          </button>
        ) : null}
      </div>

      {mobileMenuOpen ? (
        <div className="sl-drawer" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="sl-drawer__backdrop" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)} />
          <div className="sl-drawer__panel">
            <div className="sl-drawer__top">
              <span className="sl-drawer__brand">{wordmark}</span>
              <button type="button" className="sl-drawer__close" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)}>
                <CloseIcon />
              </button>
            </div>
            <nav className="sl-drawer__nav" aria-label="Mobile">
              {navigation.map((item) => (
                <div key={`${item.label}-${item.to}`}>
                  <Link to={linkFor(item.to)} onClick={() => setMobileMenuOpen(false)}>
                    {item.label}
                  </Link>
                  {dropdownFor(item.label)?.items?.length ? (
                    <div className="sl-drawer__sub">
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
            <div className="sl-drawer__foot">
              <button type="button" onClick={() => { setMobileMenuOpen(false); setSearchOpen(true); }}>
                Search
              </button>
              <button type="button" onClick={() => { setMobileMenuOpen(false); setIsOpen(true); }}>
                Cart{totalItems > 0 ? ` (${totalItems})` : ''}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {searchOpen ? (
        <div className="sl-search" role="dialog" aria-modal="true" aria-label="Search">
          <div className="sl-search__panel">
            <button type="button" className="sl-search__close" aria-label="Close search" onClick={closeSearchOverlay}>
              <CloseIcon />
            </button>
            <div className="sl-search__form">
              <SearchIcon />
              <input
                autoFocus
                type="search"
                value={query}
                placeholder="Search our store"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') closeSearchOverlay();
                }}
              />
            </div>
            {query.length > 2 ? (
              <div className="sl-search__results">
                <SearchResults results={results} isLoading={isLoading} close={closeSearchOverlay} />
                <Link to={moreResultsPath} onClick={closeSearchOverlay} className="sl-search__more">
                  More results
                </Link>
              </div>
            ) : (
              <p className="sl-search__hint">Type at least 3 characters to start searching.</p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default StreamlineHeader;
