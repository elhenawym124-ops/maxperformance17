import React, { useEffect, useState } from 'react';
import { Menu, Search, ShoppingBag, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { StorefrontHeaderController } from '../storefrontHeaderTypes';
import { StorefrontHomeLink } from '../storefrontHeaderHelpers';
import { StorefrontSearchOverlay } from './StorefrontSearchOverlay';

/**
 * Sense housewares header — announcement gradient, centered wordmark, quiet
 * centered navigation under the logo, with search and cart at the edges.
 */
export const SenseHavenHeader: React.FC<{ controller: StorefrontHeaderController }> = ({
  controller,
}) => {
  const {
    theme,
    location,
    displayStoreName,
    displayLogoUrl,
    navLinks,
    showSearch,
    showCart,
    totalItems,
    setIsOpen,
    setSearchOpen,
    brandHomeLinkProps,
    shouldForceDocumentNavigation,
  } = controller;

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.search]);

  const announcementText = String(theme.header?.announcementText || '').trim();

  return (
    <>
      {announcementText ? (
        <div className="sense-announcement" data-testid="storefront-announcement-bar">
          <span>{announcementText}</span>
        </div>
      ) : null}

      <header className="sense-header">
        <div className="sense-container sense-header__inner">
          <div className="sense-header__top">
            <div className="sense-header__start">
              <button
                type="button"
                className="sense-icon-button sense-menu-toggle"
                onClick={() => setMobileMenuOpen(true)}
                aria-label={theme.direction === 'rtl' ? 'فتح القائمة' : 'Open menu'}
                aria-expanded={mobileMenuOpen}
              >
                <Menu size={21} strokeWidth={1.6} aria-hidden="true" />
              </button>
              {showSearch ? (
                <button
                  type="button"
                  className="sense-icon-button"
                  onClick={() => setSearchOpen(true)}
                  aria-label={theme.direction === 'rtl' ? 'بحث' : 'Search'}
                >
                  <Search size={20} strokeWidth={1.6} aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <StorefrontHomeLink
              {...brandHomeLinkProps}
              forceDocumentNavigation={shouldForceDocumentNavigation}
              pathname={location.pathname}
              search={location.search}
              className="sense-logo"
              aria-label={displayStoreName}
            >
              {displayLogoUrl ? (
                <img
                  src={displayLogoUrl}
                  alt={displayStoreName}
                  className="sense-logo__image max-h-[34px] w-auto object-contain"
                />
              ) : (
                displayStoreName
              )}
            </StorefrontHomeLink>

            <div className="sense-header__end">
              {showCart ? (
                <button
                  type="button"
                  className="sense-icon-button sense-cart-button"
                  onClick={() => setIsOpen(true)}
                  aria-label={theme.direction === 'rtl' ? 'السلة' : 'Cart'}
                >
                  <ShoppingBag size={20} strokeWidth={1.6} aria-hidden="true" />
                  {totalItems > 0 ? <span className="sense-cart-count">{totalItems}</span> : null}
                </button>
              ) : null}
            </div>
          </div>

          {navLinks.length > 0 ? (
            <nav className="sense-nav" aria-label={theme.direction === 'rtl' ? 'التنقل' : 'Navigation'}>
              {navLinks.map((link) => (
                <Link key={`${link.to}-${link.label}`} to={link.to} className="sense-nav__link">
                  {link.label}
                </Link>
              ))}
            </nav>
          ) : null}
        </div>
      </header>

      {mobileMenuOpen ? (
        <div className="sense-mobile-menu" role="dialog" aria-modal="true">
          <div className="sense-mobile-menu__bar">
            <span className="sense-logo">{displayStoreName}</span>
            <button
              type="button"
              className="sense-icon-button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label={theme.direction === 'rtl' ? 'إغلاق' : 'Close'}
            >
              <X size={22} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
          <nav className="sense-mobile-menu__nav">
            {navLinks.map((link) => (
              <Link
                key={`mobile-${link.to}-${link.label}`}
                to={link.to}
                className="sense-mobile-menu__link"
                onClick={() => setMobileMenuOpen(false)}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          {showSearch ? (
            <button
              type="button"
              className="sense-mobile-menu__search"
              onClick={() => {
                setMobileMenuOpen(false);
                setSearchOpen(true);
              }}
            >
              <Search size={18} strokeWidth={1.6} aria-hidden="true" />
              {theme.direction === 'rtl' ? 'ابحث عن قطعة' : 'Search products'}
            </button>
          ) : null}
        </div>
      ) : null}

      <StorefrontSearchOverlay ctrl={controller} />
    </>
  );
};

export default SenseHavenHeader;
