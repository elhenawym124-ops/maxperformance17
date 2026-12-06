import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { StorefrontSearchResults as SearchResults } from '../../StorefrontSearchResults';
import { StorefrontHomeLink } from '../storefrontHeaderHelpers';
import type { StorefrontHeaderController } from '../storefrontHeaderTypes';
import { buildStorefrontPath } from '../../../utils/paths';
import '../../../styles/baby-shop.css';

interface BabyShopHeaderProps {
  controller: StorefrontHeaderController;
}

export const BabyShopHeader: React.FC<BabyShopHeaderProps> = ({ controller }) => {
  const {
    theme,
    mobileMenuOpen,
    setMobileMenuOpen,
    showSearch,
    searchOpen,
    setSearchOpen,
    showCart,
    setIsOpen,
    totalItems,
    navLinks,
    isActive,
    location,
    brandHomeLinkProps,
    displayStoreName,
    displayLogoUrl,
    query,
    setQuery,
    results,
    isLoading,
    moreResultsPath,
    closeSearchOverlay,
  } = controller;

  const isThemePreview =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('previewTheme');
  const navigate = useNavigate();
  const logoUrl = isThemePreview
    ? (typeof theme.header?.logoUrl === 'string' && theme.header.logoUrl.trim()) ||
      displayLogoUrl
    : displayLogoUrl;

  return (
    <header dir={theme.direction} className="baby-shop-header sticky top-0 z-50 w-full">
      <div className="hidden border-b border-[var(--baby-line)] bg-white lg:block">
        <div className="mx-auto flex h-[78px] w-full max-w-[1280px] items-center gap-6 px-6">
          <StorefrontHomeLink
            {...(brandHomeLinkProps as React.ComponentProps<typeof StorefrontHomeLink>)}
            className="flex shrink-0 items-center"
          >
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={displayStoreName || 'SmartBaby'}
                className="h-9 w-auto max-w-[210px] object-contain"
              />
            ) : (
              <span className="baby-shop-display text-2xl text-[var(--baby-mint-deep)]">
                {displayStoreName || 'SmartBaby'}
              </span>
            )}
          </StorefrontHomeLink>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              navigate(moreResultsPath);
            }}
            className="flex min-w-0 flex-1 items-center gap-2"
          >
            <label className="sr-only" htmlFor="baby-shop-category-select">
              الأقسام
            </label>
            <select
              id="baby-shop-category-select"
              value=""
              onChange={(event) => {
                if (event.target.value) navigate(event.target.value);
              }}
              className="h-10 min-w-[150px] border border-[#dddddd] bg-white px-3 text-[12px] text-[var(--baby-ink)] outline-none focus:border-[var(--baby-mint)]"
            >
              <option value={buildStorefrontPath(location.pathname, '/shop', location.search)}>
                كل الأقسام
              </option>
              {navLinks.map((link: { label: string; to: string }) => (
                <option key={`baby-search-cat-${link.label}`} value={link.to}>
                  {link.label}
                </option>
              ))}
            </select>

            <div className="flex h-10 min-w-0 flex-1 items-center border border-[#dddddd] bg-white">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="ابحثي عن منتج..."
                className="h-full min-w-0 flex-1 border-none bg-transparent px-4 text-[13px] text-[var(--baby-ink)] outline-none placeholder:text-[var(--baby-muted)]"
              />
              <button
                type="submit"
                aria-label="بحث"
                className="inline-flex h-full w-12 items-center justify-center bg-[var(--baby-mint)] text-white transition-colors hover:bg-[var(--baby-mint-deep)]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </button>
            </div>
          </form>

          {showCart ? (
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className="relative inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-2 text-[var(--baby-ink)] transition-colors hover:bg-[var(--baby-mint-soft)]"
              aria-label={`السلة (${totalItems})`}
            >
              <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                <path d="M3 6h18" />
                <path d="M16 10a4 4 0 0 1-8 0" />
              </svg>
              <span className="text-xs font-bold tabular-nums">{totalItems}</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="mx-auto flex h-[62px] w-full max-w-[1280px] items-center justify-between gap-3 px-4 md:px-6 lg:hidden">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(!mobileMenuOpen);
              setSearchOpen(false);
            }}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--baby-ink)] transition-colors hover:bg-[var(--baby-mint-soft)]"
            aria-label={mobileMenuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="4" x2="20" y1="7" y2="7" />
                <line x1="4" x2="20" y1="12" y2="12" />
                <line x1="4" x2="20" y1="17" y2="17" />
              </svg>
            )}
          </button>

          {showSearch ? (
            <button
              type="button"
              onClick={() => {
                setSearchOpen(!searchOpen);
                setMobileMenuOpen(false);
              }}
              className="hidden h-10 w-10 items-center justify-center rounded-full text-[var(--baby-ink)] transition-colors hover:bg-[var(--baby-mint-soft)] sm:inline-flex"
              aria-label="ابحث"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </button>
          ) : null}
        </div>

        <StorefrontHomeLink
          {...(brandHomeLinkProps as React.ComponentProps<typeof StorefrontHomeLink>)}
          className="flex min-w-0 justify-center"
          onClick={() => {
            setMobileMenuOpen(false);
            setSearchOpen(false);
          }}
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={displayStoreName || 'SmartBaby'}
              className="h-8 w-auto max-w-[190px] object-contain md:h-9"
            />
          ) : (
            <span className="baby-shop-display text-xl text-[var(--baby-mint-deep)] md:text-2xl">
              {displayStoreName || 'SmartBaby'}
            </span>
          )}
        </StorefrontHomeLink>

        <div className="flex items-center justify-end gap-1">
          {showSearch ? (
            <button
              type="button"
              onClick={() => {
                setSearchOpen(!searchOpen);
                setMobileMenuOpen(false);
              }}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--baby-ink)] transition-colors hover:bg-[var(--baby-mint-soft)] sm:hidden"
              aria-label="ابحث"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </button>
          ) : null}

          {showCart ? (
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className="relative inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-2 text-[var(--baby-ink)] transition-colors hover:bg-[var(--baby-mint-soft)]"
              aria-label={`السلة (${totalItems})`}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                <path d="M3 6h18" />
                <path d="M16 10a4 4 0 0 1-8 0" />
              </svg>
              <span className="text-xs font-bold tabular-nums">{totalItems}</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="hidden border-y border-dashed border-white/70 bg-[var(--baby-mint)] lg:block">
        <nav className="mx-auto flex w-full max-w-[1170px] flex-wrap items-center justify-center gap-x-1 gap-y-1 px-5 py-3.5 md:px-6">
          {navLinks.map((link: { label: string; to: string }, index: number) => (
            <React.Fragment key={`baby-nav-${link.label}-${link.to}`}>
              {index > 0 ? (
                <span aria-hidden="true" className="mx-3 inline-block h-1 w-1 rounded-full bg-white/80" />
              ) : null}
              <Link
                to={link.to}
                onClick={() => setMobileMenuOpen(false)}
                className={`text-[12px] font-bold uppercase tracking-[0.08em] transition-opacity hover:opacity-80 ${
                  isActive(link.to) ? 'text-white' : 'text-white/90'
                }`}
              >
                {link.label}
              </Link>
            </React.Fragment>
          ))}
        </nav>
      </div>

      {mobileMenuOpen ? (
        <div className="baby-shop-header__drawer border-t border-[var(--baby-line)] bg-white shadow-[0_24px_40px_-30px_rgba(62,62,62,0.35)]">
          <nav className="mx-auto w-full max-w-[1280px] px-4 py-3 md:px-6">
            <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-5">
              {navLinks.map((link: { label: string; to: string }) => (
                <li key={`${link.label}-${link.to}`}>
                  <Link
                    to={link.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex min-h-11 items-center justify-between rounded-2xl px-4 text-sm font-semibold transition-colors ${
                      isActive(link.to)
                        ? 'bg-[var(--baby-mint-soft)] text-[var(--baby-mint-deep)]'
                        : 'text-[var(--baby-ink)] hover:bg-[var(--baby-mint-soft)]'
                    }`}
                  >
                    {link.label}
                    <span aria-hidden="true" className="text-[var(--baby-mint)]">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      ) : null}

      {showSearch && searchOpen ? (
        <div className="border-t border-[var(--baby-line)] bg-white shadow-[0_24px_40px_-30px_rgba(62,62,62,0.35)]">
          <div className="mx-auto w-full max-w-[900px] px-4 py-4">
            <form
              onSubmit={(event) => {
                event.preventDefault();
              }}
              className="flex items-center gap-2 rounded-full border border-[var(--baby-line)] bg-[var(--baby-mint-soft)] px-4 py-2"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--baby-mint-deep)]">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="ابحثي عن عربية، زجاجة، كرسي طعام..."
                autoFocus
                className="min-w-0 flex-1 border-none bg-transparent py-2 text-sm text-[var(--baby-ink)] outline-none placeholder:text-[var(--baby-muted)]"
              />
              <Link
                to={moreResultsPath}
                onClick={closeSearchOverlay}
                className="rounded-full bg-[var(--baby-mint)] px-4 py-2 text-xs font-bold text-white"
              >
                بحث
              </Link>
            </form>
            {query.trim() ? (
              <div className="mt-3 max-h-[60vh] overflow-y-auto">
                <SearchResults results={results} isLoading={isLoading} close={() => setSearchOpen(false)} />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </header>
  );
};

export default BabyShopHeader;
