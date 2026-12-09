import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { StorefrontSearchResults as SearchResults } from '../../StorefrontSearchResults';
import type { StorefrontHeaderController } from '../storefrontHeaderTypes';
import { useWishlistStore } from '../../../store/useWishlistStore';
import { buildStorefrontPath } from '../../../utils/paths';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../../preview/previewContext';
import { LAYALI_ANNOUNCEMENTS } from '../../../sections/layali/layaliData';
import '../../../sections/layali/layali.css';

interface LayaliHeaderProps {
  controller: StorefrontHeaderController;
}

const SearchIcon = () => (
  <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M28.333 16.667c0 6.443-5.223 11.666-11.666 11.666C10.223 28.333 5 23.11 5 16.667 5 10.223 10.223 5 16.667 5c6.443 0 11.666 5.223 11.666 11.667z" />
    <path d="M33.333 33.333 25 25" strokeLinecap="square" />
  </svg>
);

const MenuIcon = () => (
  <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
    <path d="M2 7H37" />
    <path d="M2 20H37" />
    <path d="M2 33H37" />
  </svg>
);

const HeartIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
  </svg>
);

const AccountIcon = () => (
  <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M26.667 21.667H13.333a6.667 6.667 0 0 0-6.666 6.666V35h26.666v-6.667a6.667 6.667 0 0 0-6.666-6.666z" />
    <path d="M27.333 10a7.333 7.333 0 1 1-14.666 0 7.333 7.333 0 0 1 14.666 0z" />
  </svg>
);

const CartIcon = () => (
  <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M26.667 23.333v-18a2 2 0 0 0-2-2h-9.334a2 2 0 0 0-2 2v18" />
    <path d="M28.333 35H11.667A6.667 6.667 0 0 1 5 28.333v-15h30v15A6.667 6.667 0 0 1 28.333 35z" />
  </svg>
);

const CloseIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const LayaliHeader: React.FC<LayaliHeaderProps> = ({ controller }) => {
  const {
    theme,
    location,
    mobileMenuOpen,
    setMobileMenuOpen,
    showSearch,
    searchOpen,
    setSearchOpen,
    displayStoreName,
    showCart,
    setIsOpen,
    totalItems,
    navLinks,
    query,
    setQuery,
    closeSearchOverlay,
    results,
    isLoading,
    moreResultsPath,
  } = controller;

  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === 'marketplace';
  const wishlistCount = useWishlistStore((state) => state.items.length);

  const headerTheme = theme.header as typeof theme.header & {
    announcementSlides?: unknown;
  };

  const announcementSlides = useMemo(() => {
    const raw = headerTheme?.announcementSlides;
    if (Array.isArray(raw) && raw.length) {
      return raw
        .map((entry) => {
          if (typeof entry === 'string') return entry;
          if (entry && typeof entry === 'object') {
            const text = (entry as Record<string, unknown>)['text'];
            return typeof text === 'string' ? text : '';
          }
          return '';
        })
        .filter(Boolean);
    }
    if (theme.header?.announcementText) return [theme.header.announcementText];
    return LAYALI_ANNOUNCEMENTS;
  }, [headerTheme?.announcementSlides, theme.header?.announcementText]);

  const [activeAnnouncement, setActiveAnnouncement] = useState(0);
  const [announcementOpen, setAnnouncementOpen] = useState(true);
  const [announcementPaused, setAnnouncementPaused] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (announcementSlides.length < 2 || announcementPaused) return undefined;
    const timer = window.setInterval(() => {
      setActiveAnnouncement((current) => (current + 1) % announcementSlides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [announcementSlides.length, announcementPaused]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 100);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.search, setMobileMenuOpen]);

  const homePath = buildStorefrontPath(location.pathname, '/', location.search);
  const wishlistPath = buildStorefrontPath(location.pathname, '/wishlist', location.search);
  const searchPath = buildStorefrontPath(location.pathname, '/shop', location.search);

  return (
    <div className="layali-theme layali-header-wrap" dir="rtl">
      {announcementOpen && announcementSlides.length ? (
        <div className="layali-announce" role="banner">
          <button
            type="button"
            className="layali-announce__close"
            aria-label="إغلاق الشريط"
            onClick={() => setAnnouncementOpen(false)}
          >
            <CloseIcon />
          </button>
          <span className="layali-announce__text">
            {announcementSlides[activeAnnouncement]}
          </span>
          <button
            type="button"
            className="layali-announce__pause"
            aria-label={announcementPaused ? 'تشغيل الشريط' : 'إيقاف الشريط'}
            onClick={() => setAnnouncementPaused((value) => !value)}
          >
            {announcementPaused ? (
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                <path d="M8 5v14l11-7z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
              </svg>
            )}
          </button>
        </div>
      ) : null}

      <header className={`layali-header${scrolled ? ' is-scrolled' : ''}`}>
        <div className="layali-header__inner">
          <div className="layali-header__left">
            {showCart ? (
              <button
                type="button"
                className="layali-icon-btn layali-icon-btn--cart"
                aria-label={`السلة (${totalItems})`}
                onClick={() => setIsOpen(true)}
              >
                <CartIcon />
                <span className="layali-cart-badge">{totalItems}</span>
              </button>
            ) : null}

            <button
              type="button"
              className="layali-icon-btn layali-icon-btn--account"
              aria-label="الحساب"
            >
              <AccountIcon />
            </button>

            <Link className="layali-icon-btn layali-icon-btn--wishlist" aria-label="المفضلة" to={wishlistPath}>
              <HeartIcon />
              {wishlistCount > 0 ? (
                <span className="layali-cart-badge">{wishlistCount}</span>
              ) : null}
            </Link>

            {showSearch ? (
              <button
                type="button"
                className="layali-icon-btn layali-icon-btn--search"
                aria-label="ابحث"
                onClick={() => {
                  setSearchOpen(!searchOpen);
                  setMobileMenuOpen(false);
                }}
              >
                <SearchIcon />
              </button>
            ) : null}
          </div>

          <Link className="layali-logo" to={homePath}>
            {displayStoreName || 'Luxe'}
          </Link>

          <div className="layali-header__right">
            <button
              type="button"
              className="layali-icon-btn layali-icon-btn--menu"
              aria-label="القائمة"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              <MenuIcon />
            </button>
          </div>
        </div>

        {searchOpen ? (
          <div className="layali-search-panel">
            <div className="layali-search-form">
              <SearchIcon />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="ابحثي في المتجر..."
                aria-label="ابحثي في المتجر"
              />
              <button type="button" className="layali-search-close" onClick={closeSearchOverlay}>
                إغلاق
              </button>
            </div>
            {query.trim().length > 2 ? (
              <div className="layali-search-results">
                <SearchResults results={results} isLoading={isLoading} close={closeSearchOverlay} />
                <Link to={moreResultsPath} onClick={closeSearchOverlay} className="layali-search-more">
                  كل النتائج
                </Link>
              </div>
            ) : (
              <p className="layali-search-hint">اكتبي ٣ حروف على الأقل للبحث</p>
            )}
          </div>
        ) : null}
      </header>

      <div
        className={`layali-menu-overlay${mobileMenuOpen ? ' is-open' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
      />
      <aside className={`layali-menu${mobileMenuOpen ? ' is-open' : ''}`} aria-hidden={!mobileMenuOpen}>
        <div className="layali-menu__head">
          <span className="layali-menu__title">القائمة</span>
          <button
            type="button"
            className="layali-icon-btn"
            aria-label="إغلاق القائمة"
            onClick={() => setMobileMenuOpen(false)}
          >
            <CloseIcon />
          </button>
        </div>
        <nav>
          {navLinks.map((link) => (
            <Link
              key={`menu-${link.label}-${link.to}`}
              to={link.to}
              onClick={() => setMobileMenuOpen(false)}
            >
              {link.label}
            </Link>
          ))}
          <Link to={wishlistPath} onClick={() => setMobileMenuOpen(false)}>
            المفضلة
          </Link>
          {isPreview ? (
            <Link to={searchPath} onClick={() => setMobileMenuOpen(false)}>
              كل المنتجات
            </Link>
          ) : null}
        </nav>
      </aside>
    </div>
  );
};

export default LayaliHeader;
