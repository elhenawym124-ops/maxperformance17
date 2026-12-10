import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { StorefrontHead } from '../../../engine/StorefrontHead';
import { buildStorefrontPath } from '../../../utils/paths';
import { persistStorefrontLocale } from '../../../i18n';
import { useStorefrontLocale } from '../../../i18n/useStorefrontLocale';
import { StorefrontSearchOverlay } from './StorefrontSearchOverlay';
import type { StorefrontHeaderController } from '../storefrontHeaderTypes';
import { expanseCopy, EXPANSE_SECTION_COPY } from '../../../sections/expanse/expanseContent';
import { ExpanseIcon } from '../../../sections/expanse/ExpanseShared';
import '../../../sections/expanse/expanse.css';

interface ExpanseHeaderProps {
  controller: StorefrontHeaderController;
}

export const ExpanseHeader: React.FC<ExpanseHeaderProps> = ({ controller }) => {
  const {
    theme,
    isMinimal,
    displayStoreName,
    displayLogoUrl,
    totalItems,
    setIsOpen,
    showCart,
    navLinks,
    setSearchOpen,
  } = controller;
  const location = useLocation();
  const navigate = useNavigate();
  const { locale, isRtl } = useStorefrontLocale(theme.defaultLocale);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState('');

  const copy = (key: keyof typeof EXPANSE_SECTION_COPY) =>
    expanseCopy(EXPANSE_SECTION_COPY[key], locale);

  const announcement = theme.header?.announcementText
    ? theme.header.announcementText
    : copy('returns');

  const dropdowns = useMemo(
    () => theme.header?.dropdowns || [],
    [theme.header?.dropdowns],
  );

  const switchLocale = (next: 'ar' | 'en') => {
    if (next === locale) return;
    persistStorefrontLocale(next);
    const params = new URLSearchParams(location.search);
    params.set('lang', next);
    navigate(
      { pathname: location.pathname, search: params.toString() },
      { replace: true },
    );
    try {
      window.dispatchEvent(
        new CustomEvent('storefront:locale-change', {
          detail: { locale: next, direction: next === 'en' ? 'ltr' : 'rtl' },
        }),
      );
    } catch {
      // ignore
    }
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchOpen(true);
      return;
    }
    const target = buildStorefrontPath(
      location.pathname,
      `/shop?search=${encodeURIComponent(trimmed)}`,
      location.search,
    );
    navigate(target);
    setQuery('');
    setSearchOpen(false);
  };

  if (isMinimal) {
    return (
      <>
        <StorefrontHead />
        <div className="expanse-theme ex-header-host is-minimal" dir={isRtl ? 'rtl' : 'ltr'}>
          <div className="ex-main-header">
            <div className="ex-main-header-inner">
              <Link
                to={buildStorefrontPath(location.pathname, '/', location.search)}
                className="ex-logo-link"
                aria-label={displayStoreName}
              >
                <span className="ex-logo-text">{displayStoreName || 'EXPANSE'}</span>
              </Link>
              <span className="ex-minimal-note">
                <ExpanseIcon name="lock" size={15} />
                {locale === 'en' ? 'Secure checkout' : 'دفع آمن'}
              </span>
              {showCart ? (
                <button
                  type="button"
                  className="ex-header-action"
                  onClick={() => setIsOpen(true)}
                  aria-label={copy('cart')}
                >
                  <span className="ex-cart-wrap">
                    <ExpanseIcon name="cart" size={21} />
                    {totalItems > 0 ? <span className="ex-cart-count">{totalItems}</span> : null}
                  </span>
                  <span>{copy('cart')}</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <StorefrontHead />
      <div className="expanse-theme ex-header-host" dir={isRtl ? 'rtl' : 'ltr'}>
        <div className="ex-announcement">
          <div className="ex-announcement-inner">
            <span className="ex-announcement-message">{announcement}</span>
            <span className="ex-announcement-side">
              <button
                type="button"
                className="ex-language-toggle"
                onClick={() => switchLocale(locale === 'ar' ? 'en' : 'ar')}
                aria-label={locale === 'en' ? 'التبديل إلى العربية' : 'Switch to English'}
              >
                <span className={locale === 'ar' ? 'is-active' : ''}>ع</span>
                <span>/</span>
                <span className={locale === 'en' ? 'is-active' : ''}>EN</span>
              </button>
              <span aria-hidden="true">|</span>
              <span>EGP</span>
            </span>
          </div>
        </div>

        <div className="ex-main-header">
          <div className="ex-main-header-inner">
            <button
              type="button"
              className="ex-mobile-menu-button"
              onClick={() => setMobileOpen((open) => !open)}
              aria-label={mobileOpen ? copy('close') : copy('menu')}
            >
              <ExpanseIcon name={mobileOpen ? 'close' : 'menu'} size={22} />
            </button>

            <Link
              to={buildStorefrontPath(location.pathname, '/', location.search)}
              className="ex-logo-link"
              aria-label={displayStoreName}
            >
              {displayLogoUrl ? (
                <img src={displayLogoUrl} alt={displayStoreName} />
              ) : (
                <span className="ex-logo-text">{displayStoreName || 'EXPANSE'}</span>
              )}
            </Link>

            <form className="ex-search-form" onSubmit={handleSearchSubmit} role="search">
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={copy('searchPlaceholder')}
                aria-label={copy('searchPlaceholder')}
              />
              <button type="submit" className="ex-search-submit" aria-label={copy('searchPlaceholder')}>
                <ExpanseIcon name="search" size={20} />
              </button>
            </form>

            <div className="ex-header-actions">
              <Link
                to={buildStorefrontPath(location.pathname, '/account', location.search)}
                className="ex-header-action"
              >
                <ExpanseIcon name="user" size={21} />
                <span>{copy('account')}</span>
              </Link>
              {showCart ? (
                <button
                  type="button"
                  className="ex-header-action"
                  onClick={() => setIsOpen(true)}
                  aria-label={copy('cart')}
                >
                  <span className="ex-cart-wrap">
                    <ExpanseIcon name="cart" size={21} />
                    {totalItems > 0 ? <span className="ex-cart-count">{totalItems}</span> : null}
                  </span>
                  <span>{copy('cart')}</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="ex-nav-row">
          <nav className="ex-nav-inner" aria-label={locale === 'en' ? 'Primary' : 'القائمة الرئيسية'}>
            {navLinks.map((link, index) => {
              const dropdown = dropdowns[index];
              return (
                <div className="ex-nav-item" key={`${link.to}-${link.label}`} style={{ position: 'relative' }}>
                  <Link className="ex-nav-link" to={link.to}>
                    {link.label}
                    {dropdown?.items?.length ? <ExpanseIcon name="chevron" size={11} /> : null}
                  </Link>
                  {dropdown?.items?.length ? (
                    <div className="ex-nav-dropdown">
                      {dropdown.items.map((item) => (
                        <Link
                          key={`${item.to}-${item.label}`}
                          to={buildStorefrontPath(location.pathname, item.to, location.search)}
                        >
                          {item.label}
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </nav>
        </div>

        <div className={`ex-mobile-menu ${mobileOpen ? 'is-open' : ''}`}>
          {navLinks.map((link) => (
            <Link
              key={`${link.to}-mobile`}
              to={link.to}
              onClick={() => setMobileOpen(false)}
            >
              {link.label}
            </Link>
          ))}
          <div style={{ paddingTop: 14 }}>
            <button
              type="button"
              className="ex-language-toggle"
              onClick={() => switchLocale(locale === 'ar' ? 'en' : 'ar')}
            >
              <span className={locale === 'ar' ? 'is-active' : ''}>ع</span>
              <span>/</span>
              <span className={locale === 'en' ? 'is-active' : ''}>EN</span>
            </button>
          </div>
        </div>
      </div>
      <StorefrontSearchOverlay ctrl={controller} />
    </>
  );
};

export default ExpanseHeader;
