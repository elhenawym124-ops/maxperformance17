import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { StorefrontSearchResults as SearchResults } from "../../components/StorefrontSearchResults";
import { StorefrontHomeLink } from "../../components/header/storefrontHeaderHelpers";
import type { StorefrontHeaderController } from "../../components/header/storefrontHeaderTypes";
import { buildStorefrontPath } from "../../utils/paths";
import { getPrimaryProductImage } from "../../utils/productImages";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { LUXURY_FASHION_PREVIEW_PRODUCTS } from "../../preview/luxuryFashionPreviewData";
import {
  LF_ANNOUNCEMENT,
  LF_LOGO,
} from "./luxuryFashionData";
import "./luxury-fashion.css";

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <circle cx="11" cy="11" r="7.2" />
    <path d="m16.4 16.4 4.2 4.2" strokeLinecap="round" />
  </svg>
);
const BagIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="M5 8.5h14l-1.2 11.2a1.4 1.4 0 0 1-1.4 1.3H7.6a1.4 1.4 0 0 1-1.4-1.3L5 8.5Z" />
    <path d="M9 9V6.8a3 3 0 0 1 6 0V9" strokeLinecap="round" />
  </svg>
);
const MenuIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
    <path d="M3 7h18M3 17h18" strokeLinecap="round" />
  </svg>
);
const CloseIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
  </svg>
);

const DEFAULT_NAV = [
  { label: "Home", to: "/" },
  { label: "Shop Women", to: "/shop?category=women" },
  { label: "Shop Men", to: "/shop?category=men" },
  { label: "Shipping Policy", to: "/shipping" },
  { label: "Refund Policy", to: "/returns" },
];

const LuxuryFashionHeader: React.FC<{ controller: StorefrontHeaderController }> = ({ controller }) => {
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

  const [scrolled, setScrolled] = useState(false);
  const [topOffset, setTopOffset] = useState(0);
  const wrapRef = React.useRef<HTMLDivElement>(null);

  const isPreview = Boolean(resolvePreviewThemeId(location.search)) && resolvePreviewSource(location.search) === "marketplace";
  const path = location.pathname.replace(/\/+$/, "");
  const isHome = path === "" || path === "/store" || path === "/home";
  const overlay = isHome && theme.header?.transparentOnHome !== false;

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 2);
      if (wrapRef.current) {
        setTopOffset(Math.max(0, Math.round(wrapRef.current.getBoundingClientRect().top)));
      }
    };
    onScroll();
    const raf = window.requestAnimationFrame(onScroll);
    const timer = window.setTimeout(onScroll, 300);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onScroll) : null;
    if (observer) observer.observe(document.body);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.search, setMobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen && !searchOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileMenuOpen, searchOpen]);

  const navigation = useMemo(() => {
    const configured = (theme.header?.navigation || []).filter((item) => item?.label && item?.to);
    return configured.length ? configured : DEFAULT_NAV;
  }, [theme.header?.navigation]);

  const linkFor = (to: string) => buildStorefrontPath(location.pathname, to, location.search);
  const localResults = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!isPreview || !needle) return [];
    return LUXURY_FASHION_PREVIEW_PRODUCTS.filter((product) =>
      `${product.name} ${product.description}`.toLowerCase().includes(needle)
    ).slice(0, 6);
  }, [isPreview, query]);
  const logoUrl = displayLogoUrl || theme.header?.logoUrl || LF_LOGO;
  const announcement = theme.header?.announcementText || LF_ANNOUNCEMENT;
  const marqueeItems = Array.from({ length: 8 }, () => announcement);

  return (
    <div
      className="lf-theme"
      ref={wrapRef}
      style={{ ["--lf-top" as string]: `${topOffset}px` } as React.CSSProperties}
    >
      <div className={`ab-theme${isHome ? " is-homepage" : ""}${scrolled ? " scrolled" : ""}`}>
        <div className="ab-announce">
          <div className="ab-ann-marquee">
            <div className="ab-ann-marquee-track ab-running" style={{ ["--marquee-dur" as string]: "36s", ["--marquee-offset" as string]: "-50%" }}>
              {marqueeItems.map((text, index) => (
                <React.Fragment key={`${text}-${index}`}>
                  <span className="ab-ann-marquee-item">{text}</span>
                  <span className="ab-ann-marquee-sep">✦</span>
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>

        <header id="eo-header" className="ab-header">
          <div className="ab-header-inner">
            <div className="header-col-left">
              <button
                id="eo-menu-btn"
                className="ab-hamburger"
                type="button"
                aria-label="Menu"
                onClick={() => setMobileMenuOpen(true)}
              >
                <MenuIcon />
              </button>
              <nav className="ab-nav ab-nav--ready" aria-label="Primary">
                {navigation.map((item) => (
                  <Link key={`${item.label}-${item.to}`} to={linkFor(item.to)}>
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>

            <div className="header-col-center">
              <StorefrontHomeLink {...brandHomeLinkProps} className="ab-logo">
                <img src={logoUrl} alt={displayStoreName || "Luxury Fashion"} />
              </StorefrontHomeLink>
            </div>

            <div className="header-col-right">
              {showSearch ? (
                <button className="ab-icon-btn search-btn" type="button" aria-label="Search" onClick={() => setSearchOpen(true)}>
                  <SearchIcon />
                </button>
              ) : null}

              <button className="ab-icon-btn cart-btn" type="button" aria-label="Cart" onClick={() => setIsOpen(true)}>
                <BagIcon />
                {totalItems > 0 ? <span className="ab-cart-count">{totalItems}</span> : null}
              </button>
            </div>
          </div>
        </header>

        <div className="ab-flow-spacer" />

        <div
          className={`ab-mobile-overlay${mobileMenuOpen ? " ab-open" : ""}`}
          onClick={() => setMobileMenuOpen(false)}
        />
        <div className={`ab-mobile-menu${mobileMenuOpen ? " ab-open" : ""}`} aria-hidden={!mobileMenuOpen}>
          <div className="ab-mobile-menu-header">
            <button className="ab-mobile-close" type="button" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)}>
              <CloseIcon />
            </button>
            <StorefrontHomeLink {...brandHomeLinkProps} className="ab-logo">
              <img src={logoUrl} alt={displayStoreName || "Luxury Fashion"} />
            </StorefrontHomeLink>
          </div>
          <nav className="ab-mobile-nav">
            {navigation.map((item) => (
              <Link key={`m-${item.label}-${item.to}`} to={linkFor(item.to)} onClick={() => setMobileMenuOpen(false)}>
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>
        </div>

        {searchOpen ? (
          <div className="lf-search-overlay" role="dialog" aria-modal="true" aria-label="Search">
            <div className="lf-search-panel">
              <button type="button" className="lf-search-close" aria-label="Close search" onClick={closeSearchOverlay}>
                <CloseIcon />
              </button>
              <p className="lf-search-eyebrow">Search the collection</p>
              <div className="lf-search-field">
                <input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search for a piece…"
                  aria-label="Search"
                />
                {query ? (
                  <Link to={moreResultsPath} onClick={closeSearchOverlay}>
                    View all
                  </Link>
                ) : null}
              </div>
              <div className="lf-search-results">
                {query ? (
                  isPreview ? (
                    <div className="lf-search-local">
                      {localResults.length ? localResults.map((product) => (
                        <Link key={product.id} to={linkFor(`/product/${encodeURIComponent(product.slug || product.id)}`)} onClick={closeSearchOverlay} className="lf-search-local-item">
                          <img src={getPrimaryProductImage(product) || ""} alt={product.name} />
                          <span className="lf-search-local-name">{product.name}</span>
                          <span className="lf-search-local-price">{Number(product.price).toLocaleString("en-US")} EGP</span>
                        </Link>
                      )) : <p className="lf-search-empty">No products found.</p>}
                    </div>
                  ) : (
                    <SearchResults results={results} isLoading={isLoading} close={closeSearchOverlay} />
                  )
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export { LuxuryFashionHeader };
