import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { StorefrontSearchResults as SearchResults } from '../../StorefrontSearchResults';
import { StorefrontHomeLink } from '../storefrontHeaderHelpers';
import type { StorefrontHeaderController } from '../storefrontHeaderTypes';
import { useWishlistStore } from '../../../store/useWishlistStore';
import { buildStorefrontPath } from '../../../utils/paths';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../../preview/previewContext';
import '../../../sections/lines/lines.css';
import '../../../sections/lines-beauty/linesBeauty.css';

interface LinesBeautyHeaderProps {
  controller: StorefrontHeaderController;
}

const HEART_PATH =
  'M17.4693 1.46278C16.4831 0.52335 15.178 0 13.8216 0C12.4652 0 11.1601 0.52335 10.1739 1.46278L9.5 2.11096L8.8261 1.46278C7.84238 0.51698 6.53343 -0.00720742 5.17448 0.000442952C3.81807 -0.00598466 2.512 0.518175 1.53069 1.46278C1.04762 1.9183 0.662488 2.46909 0.399178 3.08097C0.135869 3.69285 0 4.35278 0 5.01983C0 5.68687 0.135869 6.3468 0.399178 6.95868C0.662488 7.57057 1.04762 8.12135 1.53069 8.57687L8.96715 15.7858C9.04006 15.8502 9.12189 15.9034 9.21006 15.9439C9.39624 16.0187 9.60376 16.0187 9.78994 15.9439C9.87811 15.9034 9.95994 15.8502 10.0329 15.7858L17.4693 8.57687C17.9524 8.12135 18.3375 7.57057 18.6008 6.95868C18.8641 6.3468 19 5.68687 19 5.01983C19 4.35278 18.8641 3.69285 18.6008 3.08097C18.3375 2.46909 17.9524 1.9183 17.4693 1.46278ZM17.4693 5.00402C17.4715 5.47163 17.3796 5.93483 17.1991 6.36555C17.0186 6.79627 16.7533 7.18553 16.4193 7.50976L9.5 14.2286L2.58856 7.50976C2.24936 7.18822 1.97903 6.80001 1.79425 6.36906C1.60946 5.93811 1.51413 5.47355 1.51413 5.00402C1.51413 4.53448 1.60946 4.06992 1.79425 3.63897C1.97903 3.20802 2.24936 2.81981 2.58856 2.49828C3.28454 1.82749 4.21191 1.45613 5.17448 1.46278C6.14183 1.45534 7.07438 1.82652 7.77606 2.49828L8.96715 3.66025C9.04006 3.72459 9.12189 3.77785 9.21006 3.81834C9.39624 3.89313 9.60376 3.89313 9.78994 3.81834C9.87811 3.77785 9.95994 3.72459 10.0329 3.66025L11.2318 2.49828C11.9277 1.82749 12.8551 1.45613 13.8177 1.46278C14.785 1.45534 15.7176 1.82652 16.4193 2.49828C16.7562 2.82115 17.0244 3.20981 17.2076 3.64059C17.3908 4.07137 17.4852 4.53526 17.485 5.00402H17.4693Z';

export const LinesBeautyHeader: React.FC<LinesBeautyHeaderProps> = ({ controller }) => {
  const {
    theme,
    settings,
    mobileMenuOpen,
    setMobileMenuOpen,
    showSearch,
    setSearchOpen,
    searchOpen,
    brandHomeLinkProps,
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
    location,
  } = controller;

  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === 'marketplace';
  const wishlistCount = useWishlistStore((state) => state.items.length);

  useEffect(() => {
    if (!mobileMenuOpen || typeof document === 'undefined') return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.search, setMobileMenuOpen]);

  const headerTheme = theme.header as typeof theme.header & {
    phoneText?: string;
    emailText?: string;
  };

  const storeSettingsLogo =
    settings?.storefront?.settings?.logoUrl ||
    settings?.storefrontSettings?.logoUrl ||
    settings?.company?.logo ||
    '';

  const logoSrc = isPreview ? theme.header?.logoUrl || '' : storeSettingsLogo;

  const phone = isPreview
    ? headerTheme?.phoneText || ''
    : String(settings?.company?.phone || headerTheme?.phoneText || '');
  const email = isPreview
    ? headerTheme?.emailText || ''
    : String(settings?.company?.email || headerTheme?.emailText || '');

  const wishlistPath = buildStorefrontPath(location.pathname, '/wishlist', location.search);
  const brandName = isPreview
    ? String(theme.header?.brandName || displayStoreName || '')
    : String(displayStoreName || theme.header?.brandName || '');

  return (
    <div className="lines-theme lines-beauty storefront-lines-beauty-header" dir="rtl" lang="ar">
      <div
        className="ab-theme ps-theme"
        data-ps-gf-families="Jost"
        data-ps-ff-primary="Jost"
        data-ps-ff-display="Jost"
        data-ps-ff-arabic="IBM Plex Sans Arabic"
      >
        <div className="ab-header-scroll-region">
          <header className="ab-header">
            <div className="ab-header-top">
              <div className="ab-header-inner">
                <div className="lb-header-start">
                  <button
                    type="button"
                    className="ab-hamburger"
                    aria-label="القائمة"
                    onClick={() => setMobileMenuOpen((open) => !open)}
                  >
                    <svg width="22" height="14" viewBox="0 0 22 14" fill="currentColor" aria-hidden="true">
                      <path d="M2 8H20C20.2812 8 20.5156 7.90625 20.7031 7.71875C20.9062 7.51562 21.0078 7.27344 21.0078 6.99219C21.0078 6.72656 20.9062 6.5 20.7031 6.3125C20.5156 6.10938 20.2812 6.00781 20 6.00781H2C1.71875 6.00781 1.47656 6.10938 1.27344 6.3125C1.08594 6.5 0.992188 6.72656 0.992188 6.99219C0.992188 7.27344 1.08594 7.51562 1.27344 7.71875C1.47656 7.90625 1.71875 8 2 8ZM2 2H20C20.2812 2 20.5156 1.90625 20.7031 1.71875C20.9062 1.51563 21.0078 1.27344 21.0078 0.992188C21.0078 0.726562 20.9062 0.5 20.7031 0.3125C20.5156 0.109375 20.2812 0.0078125 20 0.0078125H2C1.71875 0.0078125 1.47656 0.109375 1.27344 0.3125C1.08594 0.5 0.992188 0.726562 0.992188 0.992188C0.992188 1.27344 1.08594 1.51563 1.27344 1.71875C1.47656 1.90625 1.71875 2 2 2ZM2 14H20C20.2812 14 20.5156 13.9062 20.7031 13.7188C20.9062 13.5156 21.0078 13.2734 21.0078 12.9922C21.0078 12.7266 20.9062 12.5 20.7031 12.3125C20.5156 12.1094 20.2812 12.0078 20 12.0078H2C1.71875 12.0078 1.47656 12.1094 1.27344 12.3125C1.08594 12.5 0.992188 12.7266 0.992188 12.9922C0.992188 13.2734 1.08594 13.5156 1.27344 13.7188C1.47656 13.9062 1.71875 14 2 14Z" />
                    </svg>
                  </button>

                  {(phone || email) && (
                    <div className="ab-header-top-contact">
                      {phone ? <a href={`tel:${phone.replace(/\s+/g, '')}`}>{phone}</a> : null}
                      {email ? <a href={`mailto:${email}`}>{email}</a> : null}
                    </div>
                  )}
                </div>

                <div>
                  <StorefrontHomeLink
                    {...brandHomeLinkProps}
                    pathname={brandHomeLinkProps.pathname || location.pathname}
                    search={brandHomeLinkProps.search || location.search}
                    className="ab-logo lb-logo-link"
                  >
                    {logoSrc ? (
                      <img src={logoSrc} alt={brandName} width={150} height={50} />
                    ) : (
                      <>
                        <span className="lb-wordmark">{brandName || 'ritual cod'}</span>
                        <span className="lb-wordmark-sub">BEAUTY RITUAL</span>
                      </>
                    )}
                  </StorefrontHomeLink>
                </div>

                <div className="ab-right">
                  {showSearch ? (
                    <button
                      type="button"
                      className="ab-icon-btn search-btn"
                      aria-label="بحث"
                      onClick={() => {
                        setSearchOpen(!searchOpen);
                        setMobileMenuOpen(false);
                      }}
                    >
                      <svg viewBox="0 0 17 17" fill="none" aria-hidden="true">
                        <path d="M11.9 11.731C11.3 12.3275 10.7 12.7251 9.9 13.0234C9.2 13.3216 8.4 13.4211 7.6 13.4211C6.8 13.4211 6 13.2222 5.3 12.924C4.6 12.6257 4 12.2281 3.4 11.6316C2.9 11.1345 2.4 10.4386 2.1 9.74269C1.8 9.1462 1.7 8.45029 1.7 7.65497C1.7 6.85965 1.9 6.06433 2.2 5.36842C2.5 4.5731 2.9 3.97661 3.4 3.38012C4 2.88304 4.6 2.48538 5.3 2.18713C6 1.88889 6.8 1.69006 7.6 1.69006C8.4 1.69006 9.2 1.88889 9.9 2.18713C10.6 2.48538 11.3 2.88304 11.8 3.47953C12.3 3.97661 12.7 4.67251 13.1 5.36842C13.4 6.06433 13.6 6.76023 13.6 7.65497C13.6 8.45029 13.4 9.24561 13.1 9.94152C12.8 10.538 12.4 11.1345 11.9 11.731ZM16.7 15.4094L13.6 12.3275C14.1 11.6316 14.5 10.9357 14.8 10.1404C15.1 9.34503 15.2 8.45029 15.2 7.55556C15.2 6.46199 15 5.46784 14.6 4.5731C14.2 3.67836 13.7 2.88304 13 2.18713C12.3 1.49123 11.5 0.994152 10.6 0.596491C9.7 0.19883 8.7 0 7.6 0C6.6 0 5.6 0.19883 4.6 0.596491C3.7 0.994152 2.9 1.49123 2.2 2.18713C1.5 2.88304 1 3.67836 0.6 4.67251C0.2 5.56725 0 6.5614 0 7.65497C0 8.64912 0.2 9.64327 0.6 10.6374C1 11.5322 1.6 12.3275 2.3 13.0234C3 13.7193 3.8 14.2164 4.7 14.7134C5.6 15.0117 6.6 15.2105 7.6 15.2105C8.5 15.2105 9.4 15.1111 10.2 14.8129C11 14.5146 11.8 14.117 12.4 13.6199L15.5 16.7018C15.7 16.9006 15.9 17 16.1 17C16.3 17 16.5 16.9006 16.7 16.7018C16.9 16.5029 17 16.3041 17 16.1053C17 15.807 16.9 15.6082 16.7 15.4094Z" fill="currentColor" />
                      </svg>
                    </button>
                  ) : null}

                  {showCart ? (
                    <button
                      type="button"
                      className="ab-icon-btn cart-btn"
                      aria-label="السلة"
                      onClick={() => setIsOpen(true)}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                        <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                        <path d="M3 6h18" />
                        <path d="M16 10a4 4 0 0 1-8 0" />
                      </svg>
                      {totalItems > 0 ? <span className="ab-cart-count">{totalItems}</span> : null}
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
            <nav className="ab-nav lb-nav">
              {navLinks.map((link) => (
                <Link key={`desktop-${link.label}-${link.to}`} to={link.to}>
                  {link.label}
                </Link>
              ))}
            </nav>
          </header>
        </div>

        {searchOpen ? (
          <div className="lines-search-panel">
            <div className="lines-search-form">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="ابحثي عن منتج"
                className="lines-search-input"
              />
              <button type="button" className="lines-search-close" onClick={closeSearchOverlay}>
                إغلاق
              </button>
            </div>

            {query.length > 2 ? (
              <div className="lines-search-results">
                <SearchResults results={results} isLoading={isLoading} close={closeSearchOverlay} />
                <Link to={moreResultsPath} onClick={closeSearchOverlay} className="lines-search-more">
                  كل النتائج
                </Link>
              </div>
            ) : (
              <p className="lines-search-hint">اكتبي 3 حروف على الأقل لبدء البحث.</p>
            )}
          </div>
        ) : null}

        <div
          className={`ab-mobile-overlay${mobileMenuOpen ? ' ab-open' : ''}`}
          onClick={() => setMobileMenuOpen(false)}
        />

        <div className={`ab-mobile-menu${mobileMenuOpen ? ' ab-open' : ''}`}>
          <div className="ab-mobile-menu-header">
            <div className="ab-mobile-menu-heading">
              <span className="ab-mobile-menu-title">القائمة</span>
            </div>
            <button
              type="button"
              className="ab-mobile-close"
              aria-label="إغلاق"
              onClick={() => setMobileMenuOpen(false)}
            />
          </div>
          <div className="ab-mobile-menu-body">
            <nav className="ab-mobile-nav ab-mobile-panel ab-mobile-panel--root">
              {navLinks.map((link) => (
                <Link
                  key={`mobile-${link.label}-${link.to}`}
                  to={link.to}
                  className="ab-mobile-nav-item"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <span>{link.label}</span>
                </Link>
              ))}

              <Link
                to={wishlistPath}
                className="ab-mobile-nav-item wishlist-btn"
                onClick={() => setMobileMenuOpen(false)}
              >
                <svg width="19" height="16" viewBox="0 0 19 16" fill="none" aria-hidden="true">
                  <path d={HEART_PATH} fill="currentColor" />
                </svg>
                <span>المفضلة {wishlistCount > 0 ? `(${wishlistCount})` : ''}</span>
              </Link>
            </nav>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LinesBeautyHeader;
