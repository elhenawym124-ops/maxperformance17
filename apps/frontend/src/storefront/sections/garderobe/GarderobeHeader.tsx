import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { StorefrontSearchResults as SearchResults } from "../../components/StorefrontSearchResults";
import { StorefrontHomeLink } from "../../components/header/storefrontHeaderHelpers";
import { LanguageSwitcher } from "../../components/LanguageSwitcher";
import type { StorefrontHeaderController } from "../../components/header/storefrontHeaderTypes";
import { buildStorefrontPath } from "../../utils/paths";
import { getPrimaryProductImage } from "../../utils/productImages";
import { getStorefrontLocale } from "../../i18n";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { GARDEROBE_PREVIEW_PRODUCTS, getGarderobeCopy } from "./garderobeData";
import "./garderobe.css";

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4-4" />
  </svg>
);
const AccountIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 21c.4-4 3.6-6 7.5-6s7.1 2 7.5 6" />
  </svg>
);
const CartIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5.5 8.5h13l1 12h-15l1-12Z" />
    <path d="M9 8.5v-2a3 3 0 0 1 6 0v2" />
  </svg>
);
const MenuIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 6.5h18M3 12h18M3 17.5h18" />
  </svg>
);
const CloseIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 5l14 14M19 5 5 19" />
  </svg>
);
const Chevron = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

const SocialIcon: React.FC<{ name: "facebook" | "x" | "instagram" | "mail" | "phone" }> = ({
  name,
}) => {
  if (name === "facebook") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14 8.5h3V5.2h-3c-2.6 0-4.4 1.8-4.4 4.5v2.4H7v3.3h2.6V22h3.5v-6.6h3l.5-3.3h-3.5v-1.9c0-.9.4-1.7.9-1.7Z" />
      </svg>
    );
  }
  if (name === "x") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3.4 3.5h4.7l4.5 6.1 5-6.1h2.9l-6.7 8.1 7 9.4h-4.6l-4.9-6.6-5.4 6.6H3l7.2-8.8L3.4 3.5Zm2.2 1.7 11.7 15.7h1.5L7.1 5.2H5.6Z" />
      </svg>
    );
  }
  if (name === "instagram") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.2" cy="6.8" r="1" />
      </svg>
    );
  }
  if (name === "mail") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 5.5h18c.6 0 1 .4 1 1v11c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1v-11c0-.6.4-1 1-1Zm1.4 1.8 7.6 5.4 7.6-5.4H4.4Zm15.1 1.4-6.9 4.9c-.4.3-.9.3-1.3 0l-6.9-4.9v7.8h15.1v-7.8Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7.6 3.3c.3-.1.7 0 .9.3l2 2.9c.2.3.2.7 0 1L9.2 10c.7 1.5 1.9 2.7 3.4 3.4l2.5-1.3c.3-.2.7-.2 1 0l2.9 2c.3.2.4.6.3.9-.4 1.5-1.8 2.5-3.4 2.4-7.3-.5-13.1-6.3-13.6-13.6-.1-1.6.9-3 2.4-3.4l.9 2.9Z" />
    </svg>
  );
};

const GarderobeHeader: React.FC<{ controller: StorefrontHeaderController }> = ({ controller }) => {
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

  const locale = getStorefrontLocale(location.search);
  const copy = getGarderobeCopy(locale);
  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === "marketplace";
  const [scrolled, setScrolled] = useState(false);
  const [topOffset, setTopOffset] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 56);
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
    setMoreOpen(false);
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
    return configured.length ? configured : copy.nav;
  }, [copy.nav, theme.header?.navigation]);

  const linkFor = (to: string) => buildStorefrontPath(location.pathname, to, location.search);
  const localResults = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!isPreview || !needle) return [];
    return GARDEROBE_PREVIEW_PRODUCTS.filter((item) =>
      `${item.name} ${item.nameAr} ${item.category} ${item.categoryAr}`
        .toLowerCase()
        .includes(needle),
    ).slice(0, 6);
  }, [isPreview, query]);

  const storeSettings = (controller as { settings?: Record<string, any> }).settings;
  const storeEnglishBrand =
    storeSettings?.storefront?.designTokens?.header?.i18n?.en?.brandName ||
    storeSettings?.designTokens?.header?.i18n?.en?.brandName;
  const localizedStoreName =
    locale === "en"
      ? String(
          storeEnglishBrand ||
            theme.header?.i18n?.en?.brandName ||
            displayStoreName ||
            theme.header?.brandName ||
            "",
        )
      : displayStoreName || theme.header?.brandName || "";
  const brandName = isPreview ? "Garderobe" : localizedStoreName || "Garderobe";
  const brandMark = (brandName || "G").trim().charAt(0).toUpperCase();
  const logoUrl = displayLogoUrl || theme.header?.logoUrl || "";
  const announcement = theme.header?.announcementText || copy.announcement;
  const socials = theme.footer?.socialLinks || {};

  return (
    <div
      className="garderobe-scope garderobe-header"
      ref={wrapRef}
      style={{ ["--garderobe-top" as string]: `${topOffset}px` } as React.CSSProperties}
    >
      <div className="topbar">
        <div className="container topbar__inner">
          <p className="topbar__promo">
            {announcement}{" "}
            <Link to={linkFor("/sale")}>{copy.announcementLink}</Link>
          </p>
          <div className="socials" aria-label="Social links">
            {socials.facebook ? (
              <a href={socials.facebook} target="_blank" rel="noreferrer" aria-label="Facebook">
                <SocialIcon name="facebook" />
              </a>
            ) : null}
            {socials.twitter ? (
              <a href={socials.twitter} target="_blank" rel="noreferrer" aria-label="X">
                <SocialIcon name="x" />
              </a>
            ) : null}
            {socials.instagram ? (
              <a href={socials.instagram} target="_blank" rel="noreferrer" aria-label="Instagram">
                <SocialIcon name="instagram" />
              </a>
            ) : null}
            {theme.footer?.emailText ? (
              <a href={`mailto:${theme.footer.emailText}`} aria-label="Email">
                <SocialIcon name="mail" />
              </a>
            ) : null}
            {theme.footer?.phoneText ? (
              <a href={`tel:${theme.footer.phoneText}`} aria-label="Phone">
                <SocialIcon name="phone" />
              </a>
            ) : null}
          </div>
        </div>
      </div>

      <header className={`site-header${scrolled ? " is-stuck" : ""}`}>
        <div className="container header__inner">
          <StorefrontHomeLink {...brandHomeLinkProps} className="brand">
            {logoUrl ? (
              <img className="brand__logo" src={logoUrl} alt={brandName} />
            ) : (
              <>
                <span className="brand__mark" aria-hidden="true">
                  {brandMark}
                </span>
                <span className="brand__word">{brandName}</span>
              </>
            )}
          </StorefrontHomeLink>

          <nav className="main-nav" aria-label="Primary">
            <ul className="main-nav__list">
              {navigation.slice(0, 3).map((item) => (
                <li key={`${item.label}-${item.to}`}>
                  <Link className="main-nav__link" to={linkFor(item.to)}>
                    {item.label}
                  </Link>
                </li>
              ))}
              <li className={`has-sub${moreOpen ? " is-open" : ""}`}>
                <button
                  className="main-nav__link main-nav__link--button"
                  type="button"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen((value) => !value)}
                >
                  {copy.more}
                  <Chevron />
                </button>
                <ul className="submenu">
                  {copy.moreItems.map((item) => (
                    <li key={`${item.label}-${item.to}`}>
                      <Link to={linkFor(item.to)}>{item.label}</Link>
                    </li>
                  ))}
                </ul>
              </li>
            </ul>
          </nav>

          <div className="header__actions">
            <LanguageSwitcher className="garderobe-lang" />
            {showSearch ? (
              <button className="icon-btn" type="button" aria-label={copy.search} onClick={() => setSearchOpen(true)}>
                <SearchIcon />
              </button>
            ) : null}
            <Link className="icon-btn icon-btn--account" to={linkFor("/account")} aria-label={copy.account}>
              <AccountIcon />
            </Link>
            <button className="icon-btn icon-btn--cart" type="button" aria-label={copy.cart} onClick={() => setIsOpen(true)}>
              <CartIcon />
              <span className="cart-count" aria-hidden="true">
                {totalItems}
              </span>
            </button>
            <button
              className="icon-btn icon-btn--menu"
              type="button"
              aria-label={copy.menu}
              aria-controls="garderobe-menu-panel"
              onClick={() => setMobileMenuOpen(true)}
            >
              <MenuIcon />
            </button>
          </div>
        </div>
      </header>

      <div
        className={`overlay overlay--menu${mobileMenuOpen ? " is-open" : ""}`}
        aria-hidden={!mobileMenuOpen}
      >
        <button className="overlay__scrim" type="button" aria-label={copy.close} onClick={() => setMobileMenuOpen(false)} />
        <aside className="drawer drawer--dark" id="garderobe-menu-panel" role="dialog" aria-modal="true" aria-label={copy.menu}>
          <div className="drawer__head">
            <span className="brand brand--light">
              <span className="brand__mark" aria-hidden="true">{brandMark}</span>
              <span className="brand__word">{brandName}</span>
            </span>
            <button className="overlay__close overlay__close--inline" type="button" aria-label={copy.close} onClick={() => setMobileMenuOpen(false)}>
              <CloseIcon />
            </button>
          </div>
          <nav className="mobile-nav" aria-label="Mobile">
            {navigation.map((item) => (
              <Link key={`m-${item.label}-${item.to}`} to={linkFor(item.to)} onClick={() => setMobileMenuOpen(false)}>
                {item.label}
              </Link>
            ))}
            {copy.moreItems.map((item) => (
              <Link key={`m2-${item.label}-${item.to}`} to={linkFor(item.to)} onClick={() => setMobileMenuOpen(false)}>
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="drawer__foot">
            <p className="drawer__promo">
              {announcement} <Link to={linkFor("/sale")} onClick={() => setMobileMenuOpen(false)}>{copy.announcementLink}</Link>
            </p>
            <div className="socials socials--light" aria-label="Social links">
              {socials.facebook ? (
                <a href={socials.facebook} target="_blank" rel="noreferrer" aria-label="Facebook">
                  <SocialIcon name="facebook" />
                </a>
              ) : null}
              {socials.instagram ? (
                <a href={socials.instagram} target="_blank" rel="noreferrer" aria-label="Instagram">
                  <SocialIcon name="instagram" />
                </a>
              ) : null}
            </div>
          </div>
        </aside>
      </div>

      {searchOpen ? (
        <div className="overlay overlay--search is-open" role="dialog" aria-modal="true" aria-label={copy.search}>
          <button className="overlay__scrim" type="button" aria-label={copy.close} onClick={closeSearchOverlay} />
          <div className="search-modal">
            <button className="overlay__close" type="button" aria-label={copy.close} onClick={closeSearchOverlay}>
              <CloseIcon />
            </button>
            <p className="eyebrow">{copy.search}</p>
            <h2 className="search-modal__title">{copy.searchPlaceholder}</h2>
            <form className="search-form" role="search" onSubmit={(event) => event.preventDefault()}>
              <label className="sr-only" htmlFor="garderobe-search-input">
                {copy.search}
              </label>
              <input
                id="garderobe-search-input"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={copy.searchPlaceholder}
                autoComplete="off"
                autoFocus
              />
              <Link className="btn btn--primary" to={moreResultsPath} onClick={closeSearchOverlay}>
                {copy.search}
              </Link>
            </form>
            <div className="search-results">
              {query ? (
                isPreview ? (
                  localResults.length ? (
                    localResults.map((item) => (
                      <Link
                        className="search-result"
                        key={item.id}
                        to={linkFor(`/product/${encodeURIComponent(item.slug || item.id)}`)}
                        onClick={closeSearchOverlay}
                      >
                        <img src={item.image} alt={locale === "ar" ? item.nameAr : item.name} />
                        <span>
                          <strong>{locale === "ar" ? item.nameAr : item.name}</strong>
                          <small>{locale === "ar" ? item.categoryAr : item.category}</small>
                        </span>
                      </Link>
                    ))
                  ) : (
                    <p className="search-empty">{copy.noProducts}</p>
                  )
                ) : (
                  <SearchResults results={results} isLoading={isLoading} close={closeSearchOverlay} />
                )
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export { GarderobeHeader };
