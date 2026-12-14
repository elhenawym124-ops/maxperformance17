import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { StorefrontHead } from "../../engine/StorefrontHead";
import {
  buildStorefrontPath,
} from "../../utils/paths";
import { StorefrontHomeLink } from "./storefrontHeaderHelpers";
import { StorefrontSearchOverlay } from "./subheaders/StorefrontSearchOverlay";
import type { StorefrontHeaderController } from "./storefrontHeaderTypes";
import "../../sections/dawn/dawn.css";

const SearchIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4.2-4.2" strokeLinecap="round" />
  </svg>
);

const AccountIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="12" cy="8.25" r="3.75" />
    <path d="M5 20a7 7 0 0 1 14 0" strokeLinecap="round" />
  </svg>
);

const BagIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="M5.5 8h13l1 13h-15l1-13Z" strokeLinejoin="round" />
    <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" strokeLinecap="round" />
  </svg>
);

const MenuIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
  </svg>
);

const CloseIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
  </svg>
);

const Chevron: React.FC = () => (
  <svg className="dawn-nav__caret" viewBox="0 0 10 6" fill="none" aria-hidden="true">
    <path d="m1 1 4 4 4-4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

interface DawnHeaderProps {
  controller: StorefrontHeaderController;
}

export const DawnHeader: React.FC<DawnHeaderProps> = ({ controller }) => {
  const [logoFailed, setLogoFailed] = useState(false);
  const {
    theme,
    location,
    mobileMenuOpen,
    setMobileMenuOpen,
    brandHomeLinkProps,
    displayStoreName,
    displayLogoUrl,
    navLinks,
    showSearch,
    setSearchOpen,
    searchOpen,
    query,
    setQuery,
    closeSearchOverlay,
    results,
    isLoading,
    moreResultsPath,
    showCart,
    setIsOpen,
    totalItems,
  } = controller;

  useEffect(() => {
    setLogoFailed(false);
  }, [displayLogoUrl]);

  const path = (to: string) => buildStorefrontPath(location.pathname, to, location.search);
  const dropdowns = Array.isArray(theme.header?.dropdowns) ? theme.header.dropdowns : [];
  const announcementText =
    theme.header?.announcementText?.trim() || "شحن مجاني متاح على كل الطلبات!";
  const announcementTo = theme.header?.announcementLinkTo || "/shop";

  return (
    <>
      <StorefrontHead />
      <div className="dawn-header" dir={theme.direction}>
        <div className="dawn-announcement">
          <Link to={path(announcementTo)}>{announcementText}</Link>
        </div>

        <div className="dawn-header__sticky">
          <div className="dawn-header__bar">
            <button
              type="button"
              className="dawn-header__burger"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label={mobileMenuOpen ? "إغلاق القائمة" : "فتح القائمة"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <CloseIcon /> : <MenuIcon />}
            </button>

            <StorefrontHomeLink {...brandHomeLinkProps} className="dawn-header__brand">
              {displayLogoUrl && !logoFailed ? (
                <img
                  className="dawn-header__logo"
                  src={displayLogoUrl}
                  alt={displayStoreName}
                  onError={() => setLogoFailed(true)}
                />
              ) : (
                <span className="dawn-wordmark">{displayStoreName}</span>
              )}
            </StorefrontHomeLink>

            <nav className="dawn-nav" aria-label="التنقل الرئيسي">
              {navLinks.map((link) => {
                const dropdown = dropdowns.find((item) => item.label === link.label);
                const hasDropdown =
                  Array.isArray(dropdown?.items) && dropdown!.items!.length > 0;
                if (!hasDropdown) {
                  return (
                    <div key={`${link.label}-${link.to}`} className="dawn-nav__item">
                      <Link to={link.to} className="dawn-nav__link">
                        {link.label}
                      </Link>
                    </div>
                  );
                }
                return (
                  <div key={`${link.label}-${link.to}`} className="dawn-nav__item">
                    <Link to={link.to} className="dawn-nav__link">
                      {link.label}
                      <Chevron />
                    </Link>
                    <div className="dawn-nav__menu">
                      {dropdown!.items!.map((item) => (
                        <Link key={`${item.label}-${item.to}`} to={item.to || link.to}>
                          {item.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </nav>

            <div className="dawn-header__icons">
              {showSearch ? (
                <button
                  type="button"
                  className="dawn-icon-btn"
                  onClick={() => setSearchOpen(true)}
                  aria-label="بحث"
                >
                  <SearchIcon />
                </button>
              ) : null}
              <Link to={path("/account")} className="dawn-icon-btn" aria-label="الحساب">
                <AccountIcon />
              </Link>
              {showCart ? (
                <button
                  type="button"
                  className="dawn-icon-btn"
                  onClick={() => setIsOpen(true)}
                  aria-label={`سلة التسوق (${totalItems})`}
                >
                  <BagIcon />
                  {totalItems > 0 ? <span className="dawn-cart-count">{totalItems}</span> : null}
                </button>
              ) : null}
            </div>
          </div>

          {mobileMenuOpen ? (
            <div className="dawn-mobile-menu">
              {navLinks.map((link) => {
                const dropdown = dropdowns.find((item) => item.label === link.label);
                if (Array.isArray(dropdown?.items) && dropdown!.items!.length > 0) {
                  return (
                    <details key={`m-${link.label}-${link.to}`}>
                      <summary>
                        <span>{link.label}</span>
                        <Chevron />
                      </summary>
                      <div>
                        {dropdown!.items!.map((item) => (
                          <Link
                            key={`m-${item.label}-${item.to}`}
                            to={item.to || link.to}
                            onClick={() => setMobileMenuOpen(false)}
                          >
                            {item.label}
                          </Link>
                        ))}
                      </div>
                    </details>
                  );
                }
                return (
                  <Link
                    key={`m-${link.label}-${link.to}`}
                    to={link.to}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {link.label}
                  </Link>
                );
              })}
              <Link to={path("/account")} onClick={() => setMobileMenuOpen(false)}>
                الحساب
              </Link>
            </div>
          ) : null}
        </div>
      </div>

      <StorefrontSearchOverlay
        searchOpen={searchOpen}
        themeDirection={theme.direction}
        query={query}
        setQuery={setQuery}
        closeSearchOverlay={closeSearchOverlay}
        results={results}
        isLoading={isLoading}
        moreResultsPath={moreResultsPath}
      />
    </>
  );
};

export default DawnHeader;
