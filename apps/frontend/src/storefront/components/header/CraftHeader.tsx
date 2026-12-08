import React from "react";
import { Link } from "react-router-dom";
import { StorefrontHead } from "../../engine/StorefrontHead";
import { StorefrontHomeLink } from "./storefrontHeaderHelpers";
import { StorefrontSearchOverlay } from "./subheaders/StorefrontSearchOverlay";
import type { StorefrontHeaderController } from "./storefrontHeaderTypes";
import "../../sections/craft/craft.css";

interface CraftHeaderProps {
  controller: StorefrontHeaderController;
}

const SearchIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4.2-4.2" strokeLinecap="round" />
  </svg>
);

const CartIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="M4 7h16l-1.3 12.1a2 2 0 0 1-2 1.9H7.3a2 2 0 0 1-2-1.9L4 7z" strokeLinejoin="round" />
    <path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10" strokeLinecap="round" />
  </svg>
);

const MenuIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
  </svg>
);

const CloseIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
  </svg>
);

const ChevronIcon: React.FC = () => (
  <svg viewBox="0 0 10 6" fill="none" aria-hidden="true">
    <path d="m1 1 4 4 4-4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const ArrowIcon: React.FC = () => (
  <svg viewBox="0 0 14 10" fill="none" aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M8.537.808a.5.5 0 01.817-.162l4 4a.5.5 0 010 .708l-4 4a.5.5 0 11-.708-.708L11.793 5.5H1a.5.5 0 010-1h10.793L8.646 1.354a.5.5 0 01-.109-.546z"
      fill="currentColor"
    />
  </svg>
);

const CraftMark: React.FC = () => (
  <svg
    className="craft-header__mark"
    viewBox="0 0 100 100"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.1"
    aria-hidden="true"
  >
    <path d="M50 4c3 16 10 25 25 31-15 6-22 15-25 31-3-16-10-25-25-31 15-6 22-15 25-31z" />
    <path d="M50 24c2 10 6 15 15 19-9 4-13 9-15 19-2-10-6-15-15-19 9-4 13-9 15-19z" />
    <path d="M50 4v66M27 20l46 34M73 20 27 54" strokeWidth="0.7" opacity="0.85" />
    <path d="M50 96c-3-16-10-25-25-31 15-6 22-15 25-31 3 16 10 25 25 31-15 6-22 15-25 31z" opacity="0.5" />
  </svg>
);

export const CraftHeader: React.FC<CraftHeaderProps> = ({ controller }) => {
  const {
    theme,
    isMinimal,
    announcementBarElement,
    mobileMenuOpen,
    setMobileMenuOpen,
    brandHomeLinkProps,
    displayStoreName,
    navLinks,
    isActive,
    headerActions,
    showSearch,
    setSearchOpen,
    showCart,
    setIsOpen,
    totalItems,
    searchOpen,
    query,
    setQuery,
    closeSearchOverlay,
    results,
    isLoading,
    moreResultsPath,
  } = controller;

  const dropdowns = Array.isArray(theme.header?.dropdowns) ? theme.header.dropdowns : [];
  const announcementText =
    theme.header?.announcementText?.trim() ||
    (theme.id === "marketplace-avenue-ar" ? "اكتشف أحدث العروض المجمّعة" : "");
  const announcementHref = theme.header?.announcementLinkTo || "/collections/offers";

  const navContent = navLinks.map((link) => {
    const dropdown = dropdowns.find((item) => item.label === link.label);
    if (!dropdown || !Array.isArray(dropdown.items) || dropdown.items.length === 0) {
      return (
        <Link
          key={`${link.label}-${link.to}`}
          to={link.to}
          className="craft-nav__link"
          aria-current={isActive(link.to) ? "page" : undefined}
        >
          {link.label}
        </Link>
      );
    }

    return (
      <div key={`${link.label}-${link.to}`} className="craft-nav__dropdown">
        <Link
          to={link.to}
          className="craft-nav__link"
          aria-current={isActive(link.to) ? "page" : undefined}
        >
          {link.label}
          <ChevronIcon />
        </Link>
        <div className="craft-nav__menu">
          {dropdown.items.map((item) => (
            <Link key={`${item.label}-${item.to}`} to={item.to || "#"}>
              {item.label || ""}
            </Link>
          ))}
        </div>
      </div>
    );
  });

  return (
    <>
      <StorefrontHead />
      {announcementBarElement}
      <header dir={theme.direction} className="craft-header">
        {!announcementBarElement && announcementText ? (
          <Link to={announcementHref} className="craft-announcement">
            <span>{announcementText}</span>
            <ArrowIcon />
          </Link>
        ) : null}

        <div className="craft-header__bar">
          <button
            type="button"
            className="craft-header__icon craft-mobile-toggle"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? "إغلاق القائمة" : "فتح القائمة"}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <CloseIcon /> : <MenuIcon />}
          </button>

          <button
            type="button"
            className="craft-header__icon craft-header__search"
            onClick={() => setSearchOpen(true)}
            aria-label="بحث"
          >
            <SearchIcon />
          </button>

          <StorefrontHomeLink {...brandHomeLinkProps} className="craft-header__brand">
            <CraftMark />
            <span className="craft-header__brand-name">{displayStoreName}</span>
          </StorefrontHomeLink>

          {!isMinimal && showCart ? (
            <button
              type="button"
              className="craft-header__icon craft-header__cart"
              onClick={() => setIsOpen(true)}
              aria-label={`سلة التسوق (${totalItems})`}
            >
              <CartIcon />
              {totalItems > 0 ? (
                <span className="craft-header__cart-badge">{totalItems}</span>
              ) : null}
            </button>
          ) : (
            <span />
          )}
        </div>

        <nav className="craft-nav" aria-label="التنقل الرئيسي">
          {navContent}
        </nav>

        {mobileMenuOpen ? (
          <div className="craft-mobile-menu">
            {navLinks.map((link) => (
              <Link
                key={`mobile-${link.label}-${link.to}`}
                to={link.to}
                onClick={() => setMobileMenuOpen(false)}
              >
                {link.label}
              </Link>
            ))}
            {headerActions.map((action) => (
              <Link
                key={`mobile-action-${action.label}`}
                to={action.href}
                onClick={() => setMobileMenuOpen(false)}
              >
                {action.label}
              </Link>
            ))}
            {showSearch ? (
              <button
                type="button"
                className="craft-mobile-menu__search"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSearchOpen(true);
                }}
              >
                <SearchIcon />
                <span>بحث</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </header>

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

export default CraftHeader;
