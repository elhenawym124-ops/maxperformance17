import React from "react";
import { Link } from "react-router-dom";
import { StorefrontHead } from "../../../engine/StorefrontHead";
import LanguageSwitcher from "../../LanguageSwitcher";
import { StorefrontHomeLink } from "../storefrontHeaderHelpers";
import { StorefrontSearchOverlay } from "./StorefrontSearchOverlay";
import type { StorefrontHeaderController } from "../storefrontHeaderTypes";

interface ImpactSoundHeaderProps {
  controller: StorefrontHeaderController;
}

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m16.5 16.5 4 4" />
  </svg>
);

const UserIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
  </svg>
);

const BagIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <path d="M5 8h14l-1 13H6L5 8Z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
  </svg>
);

const MenuIcon = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    {open ? (
      <>
        <path d="m5 5 14 14" />
        <path d="M19 5 5 19" />
      </>
    ) : (
      <>
        <path d="M3 6h18" />
        <path d="M3 12h18" />
        <path d="M3 18h18" />
      </>
    )}
  </svg>
);

export const ImpactSoundHeader: React.FC<ImpactSoundHeaderProps> = ({ controller }) => {
  const {
    theme,
    isMinimal,
    announcementBarElement,
    mobileMenuOpen,
    setMobileMenuOpen,
    brandHomeLinkProps,
    displayLogoUrl,
    displayStoreName,
    navLinks,
    isActive,
    location,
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

  const announcementText = theme.header?.announcementText?.trim();
  const announcementMessages = announcementText
    ? announcementText
        .split("·")
        .map((message) => message.trim())
        .filter(Boolean)
    : [];
  const announcementLinkText = theme.header?.announcementLinkText?.trim();
  const announcementLinkTo = theme.header?.announcementLinkTo?.trim();

  const normalizedPath = location.pathname.replace(/\/+$/, "") || "/";
  const isHome =
    normalizedPath === "/" ||
    normalizedPath.endsWith("/store") ||
    normalizedPath === "/store";
  const isProductPage = normalizedPath.includes("/product/");
  const isLightHeader = !isHome;

  if (isMinimal) {
    return null;
  }

  const announcementTrack = announcementMessages.length ? (
    <div className="impact-announcement" dir={theme.direction}>
      <div className="impact-announcement-track">
        {announcementMessages.map((message, index) => (
          <span className="impact-announcement-item" key={`${message}-${index}`}>
            {message}
            <span className="impact-announcement-dot" aria-hidden="true">
              •
            </span>
          </span>
        ))}
      </div>
      {announcementLinkText && announcementLinkTo ? (
        <Link className="impact-announcement-link" to={announcementLinkTo}>
          {announcementLinkText}
        </Link>
      ) : null}
    </div>
  ) : null;

  return (
    <>
      <StorefrontHead />
      {!isProductPage ? announcementTrack || announcementBarElement : null}
      <header className={`impact-header ${isLightHeader ? "is-light" : ""} ${isProductPage ? "is-product" : ""}`} dir={theme.direction}>
        <div className="impact-header-grid">
          <div className="impact-header-start">
            <button
              type="button"
              className="impact-icon-button impact-menu-button"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label={
                theme.direction === "rtl"
                  ? mobileMenuOpen
                    ? "إغلاق القائمة"
                    : "فتح القائمة"
                  : mobileMenuOpen
                    ? "Close menu"
                    : "Open menu"
              }
              aria-expanded={mobileMenuOpen}
            >
              <MenuIcon open={mobileMenuOpen} />
            </button>

            <nav className="impact-nav" aria-label={theme.direction === "rtl" ? "القائمة الرئيسية" : "Main navigation"}>
              {navLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`impact-nav-link ${isActive(link.to) ? "is-active" : ""}`}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          <StorefrontHomeLink {...brandHomeLinkProps} className="impact-logo">
            {displayLogoUrl ? (
              <img src={displayLogoUrl} alt={displayStoreName} className="impact-logo-image" />
            ) : (
              <span>{displayStoreName}</span>
            )}
          </StorefrontHomeLink>

          <div className="impact-header-end">
            {showSearch ? (
              <button
                type="button"
                className="impact-icon-button"
                onClick={() => setSearchOpen(true)}
                aria-label={theme.direction === "rtl" ? "بحث" : "Search"}
              >
                <SearchIcon />
              </button>
            ) : null}

            <div className="impact-language">
              <LanguageSwitcher />
            </div>

            <Link
              to="/account"
              className="impact-icon-button impact-account-button"
              aria-label={theme.direction === "rtl" ? "حسابي" : "Account"}
            >
              <UserIcon />
            </Link>

            {showCart ? (
              <button
                type="button"
                className="impact-icon-button impact-cart-button"
                onClick={() => setIsOpen(true)}
                aria-label={
                  theme.direction === "rtl"
                    ? `سلة التسوق (${totalItems} منتجات)`
                    : `Shopping cart (${totalItems} items)`
                }
              >
                <BagIcon />
                {totalItems > 0 ? <span className="impact-cart-count">{totalItems}</span> : null}
              </button>
            ) : null}
          </div>
        </div>

        {mobileMenuOpen ? (
          <div className="impact-mobile-menu">
            <nav aria-label={theme.direction === "rtl" ? "قائمة الموبايل" : "Mobile navigation"}>
              {navLinks.map((link) => (
                <Link
                  key={`mobile-${link.to}`}
                  to={link.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`impact-mobile-link ${isActive(link.to) ? "is-active" : ""}`}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
            <div className="impact-mobile-meta">
              <Link to="/account" onClick={() => setMobileMenuOpen(false)}>
                {theme.direction === "rtl" ? "حسابي" : "Account"}
              </Link>
              <Link to="/cart" onClick={() => setMobileMenuOpen(false)}>
                {theme.direction === "rtl" ? `السلة (${totalItems})` : `Cart (${totalItems})`}
              </Link>
            </div>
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
