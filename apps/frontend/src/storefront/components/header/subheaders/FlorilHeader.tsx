import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildStorefrontPath } from '../../../utils/paths';
import { StorefrontSearchResults as SearchResults } from '../../StorefrontSearchResults';
import { StorefrontHomeLink } from '../storefrontHeaderHelpers';
import type { StorefrontHeaderController } from '../storefrontHeaderTypes';
import '../../../sections/floril/floril.css';

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m16.5 16.5 4 4" />
  </svg>
);

const UserIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20c.6-4 3.2-6.2 7.5-6.2s6.9 2.2 7.5 6.2" />
  </svg>
);

const CartIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M3 4h2.2l2.1 10.4a1.5 1.5 0 0 0 1.5 1.2h8.7a1.5 1.5 0 0 0 1.5-1.2L20.5 8H6" />
    <circle cx="9" cy="20" r="1.4" />
    <circle cx="18" cy="20" r="1.4" />
  </svg>
);

const CloseIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="20" height="20" aria-hidden="true">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

export const FlorilHeader: React.FC<{ controller: StorefrontHeaderController }> = ({ controller }) => {
  const {
    theme,
    location,
    navLinks,
    displayLogoUrl,
    displayStoreName,
    showSearch,
    showCart,
    totalItems,
    setIsOpen,
    searchOpen,
    setSearchOpen,
    closeSearchOverlay,
    query,
    setQuery,
    results,
    isLoading,
    mobileMenuOpen,
    setMobileMenuOpen,
    brandHomeLinkProps,
  } = controller;
  const [draft, setDraft] = useState(query);
  const [previewOffset, setPreviewOffset] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [headerInFlow, setHeaderInFlow] = useState(!theme.header?.transparentOnHome);
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => setDraft(query), [query]);
  useEffect(() => {
    const update = () => {
      const banner = document.querySelector('.storefront-shell > div[class*="border-amber-200"]');
      setPreviewOffset(banner ? banner.getBoundingClientRect().height : 0);
    };
    update();
    const shell = document.querySelector('.storefront-shell');
    const observer =
      shell && typeof MutationObserver !== 'undefined'
        ? new MutationObserver(update)
        : null;
    observer?.observe(shell as Node, { childList: true });
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [location.pathname, location.search]);
  useEffect(() => {
    const update = () => {
      setScrolled(window.scrollY > 20);
      setHeaderHeight(headerRef.current?.offsetHeight || 0);
      setHeaderInFlow(!absolute || window.innerWidth < 1200);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [location.pathname, theme.header?.transparentOnHome]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileMenuOpen]);

  const scopedHref = (route: string) =>
    buildStorefrontPath(location.pathname, route, location.search);
  const primaryNav = theme.header?.navigation?.length ? theme.header.navigation : navLinks;
  const isHome = location.pathname === '/' || location.pathname === '';
  const absolute = isHome && Boolean(theme.header?.transparentOnHome);
  const logoSrc = displayLogoUrl || '/assets/themes/tpl-079-hadiya-gifts/floril/logo.png';

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setQuery(draft);
  };

  return (
    <div className="floril-theme">
      <header
        ref={headerRef}
        className={`fl-header${absolute && !scrolled ? ' is-absolute' : ''}${scrolled ? ' is-fixed' : ''}`}
        dir="ltr"
        lang="en"
        style={absolute && !scrolled ? { top: previewOffset } : undefined}
      >
        <div className="fl-header-inner">
          <div className="fl-nav">
            {primaryNav.slice(0, 5).map((link, index) => (
              <Link key={`${link.to}-${link.label}`} to={scopedHref(link.to)}>
                {link.label}
                {index === 1 ? <span className="fl-nav-badge">HOT</span> : null}
                {index === 2 ? <span className="fl-nav-badge is-new">new</span> : null}
              </Link>
            ))}
          </div>

          <button
            type="button"
            className="fl-burger"
            aria-label="Open menu"
            onClick={() => setMobileMenuOpen(true)}
          >
            <span />
            <span />
            <span />
          </button>

          <StorefrontHomeLink {...brandHomeLinkProps} className="fl-logo">
            <img src={logoSrc} alt={displayStoreName || 'FLORIL'} />
          </StorefrontHomeLink>

          <div className="fl-actions">
            {showSearch ? (
              <button
                type="button"
                className="fl-action"
                aria-label="Search"
                onClick={() => setSearchOpen(!searchOpen)}
              >
                <SearchIcon />
              </button>
            ) : null}
            <a className="fl-action fl-account" href={scopedHref('/account')} aria-label="Account">
              <UserIcon />
            </a>
            {showCart ? (
              <button type="button" className="fl-action" aria-label="Cart" onClick={() => setIsOpen(true)}>
                <CartIcon />
                <span className="fl-count">{totalItems}</span>
              </button>
            ) : null}
          </div>
        </div>

        {searchOpen ? (
          <div className="fl-search-panel">
            <form className="fl-search-form" onSubmit={submitSearch}>
              <input
                autoFocus
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Search our store"
                aria-label="Search our store"
              />
              <button type="submit" className="fl-hero-cta" style={{ marginTop: 0, padding: '0 22px' }}>
                Search
              </button>
              <button
                type="button"
                className="fl-action"
                aria-label="Close search"
                onClick={closeSearchOverlay}
              >
                <CloseIcon />
              </button>
            </form>
            {query ? (
              <div className="fl-search-results">
                <SearchResults results={results} isLoading={isLoading} close={closeSearchOverlay} />
              </div>
            ) : null}
          </div>
        ) : null}
      </header>
      {scrolled && headerInFlow ? <div aria-hidden="true" style={{ height: headerHeight }} /> : null}

      {mobileMenuOpen ? (
        <>
          <button
            type="button"
            className="fl-overlay"
            aria-label="Close menu"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fl-mobile-menu">
            <div className="fl-mobile-menu-head">
              <img src={logoSrc} alt={displayStoreName || 'FLORIL'} />
              <button type="button" className="fl-action" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)}>
                <CloseIcon />
              </button>
            </div>
            {primaryNav.map((link) => (
              <Link key={`${link.to}-${link.label}`} to={scopedHref(link.to)} onClick={() => setMobileMenuOpen(false)}>
                {link.label}
              </Link>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
};

export default FlorilHeader;
