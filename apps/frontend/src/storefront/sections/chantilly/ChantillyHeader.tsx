import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { StorefrontHeaderController } from "../../components/header/storefrontHeaderTypes";
import { StorefrontHomeLink } from "../../components/header/storefrontHeaderHelpers";
import { persistStorefrontLocale } from "../../i18n/storefrontLocale";
import { useCartStore } from "../../store/useCartStore";
import { buildStorefrontPath } from "../../utils/paths";
import { getCartItemPricing } from "../../utils/cartQuantityOffers";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { CHANTILLY_PREVIEW_PRODUCTS } from "../../preview/chantillyPreviewData";
import { CH_MEDIA, CH_NAV, CH_MEGA_MENU, CH_THEME_ID, chPick } from "./chantillyData";
import { chLocalizedProductName, formatChantillyAttributes, useChantillyCatalog, useChantillyCountdown } from "./chantillyHelpers";
import "./chantilly.css";

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <circle cx="11" cy="11" r="7.2" />
    <path d="m16.4 16.4 4.2 4.2" strokeLinecap="round" />
  </svg>
);
const AccountIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20c.6-3.7 3.6-6 7.5-6s6.9 2.3 7.5 6" strokeLinecap="round" />
  </svg>
);
const BagIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="M5.2 8.1h13.6l1 12H4.2l1-12Z" />
    <path d="M9 8V5.8a3 3 0 0 1 6 0V8" strokeLinecap="round" />
  </svg>
);
const MenuIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="M3 7h18M3 12h18M3 17h18" strokeLinecap="round" />
  </svg>
);
const CloseIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
  </svg>
);
const Chevron = () => (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
    <path d="m2 4 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Countdown: React.FC<{ compact?: boolean; showDays?: boolean; locale?: "en" | "ar" }> = ({ compact, showDays, locale = "en" }) => {
  const { days, hours, minutes, seconds } = useChantillyCountdown();
  const pad = (value: number) => String(value).padStart(2, "0");
  const labels = locale === "ar"
    ? { day: "يوم", hour: "ساعة", min: "دقيقة", sec: "ثانية", d: "ي", h: "س", m: "د", s: "ث" }
    : { day: "DAY", hour: "HOUR", min: "MIN", sec: "SEC", d: "D", h: "H", m: "M", s: "S" };
  return (
    <span className={`ch-countdown${compact ? " ch-countdown--compact" : ""}`} role="timer" aria-live="off">
      {showDays && days > 0 ? (
        <span className="ch-countdown__unit">
          <b>{pad(days)}</b>
          <small>{compact ? labels.d : labels.day}</small>
        </span>
      ) : null}
      <span className="ch-countdown__unit"><b>{pad(hours)}</b><small>{compact ? labels.h : labels.hour}</small></span>
      <span className="ch-countdown__unit"><b>{pad(minutes)}</b><small>{compact ? labels.m : labels.min}</small></span>
      <span className="ch-countdown__unit"><b>{pad(seconds)}</b><small>{compact ? labels.s : labels.sec}</small></span>
    </span>
  );
};

export const ChantillyHeader: React.FC<{ controller: StorefrontHeaderController }> = ({ controller }) => {
  const {
    location,
    mobileMenuOpen,
    setMobileMenuOpen,
    showSearch,
    searchOpen,
    setSearchOpen,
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
  } = controller;

  const { locale, currency, price } = useChantillyCatalog();
  const { items, isOpen: cartOpen, setIsOpen: setCartOpen, updateQuantity, removeItem, getSubtotal } = useCartStore();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [mega, setMega] = useState<string | null>(null);
  const closeTimer = useRef<number | null>(null);

  const isPreview =
    resolvePreviewThemeId(location.search) === CH_THEME_ID &&
    resolvePreviewSource(location.search) === "marketplace";
  const isHome = ["", "/", "/store", "/home"].includes(location.pathname.replace(/\/+$/, "")) ||
    location.pathname.endsWith("/store");
  const transparent = isHome && !scrolled;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setCartOpen(false);
  }, [location.pathname, location.search, setMobileMenuOpen, setCartOpen]);

  useEffect(() => {
    if (!mobileMenuOpen && !searchOpen && !cartOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileMenuOpen, searchOpen, cartOpen]);

  const linkFor = (to: string) => buildStorefrontPath(location.pathname, to, location.search);

  const switchLocale = (next: "en" | "ar") => {
    if (next === locale) return;
    persistStorefrontLocale(next);
    window.dispatchEvent(new CustomEvent("storefront:locale-change", { detail: { locale: next } }));
    const params = new URLSearchParams(location.search);
    params.set("lang", next);
    navigate(`${location.pathname}?${params.toString()}`, { replace: true });
  };

  const openMega = (label: string) => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    setMega(CH_MEGA_MENU[label] ? label : null);
  };
  const scheduleCloseMega = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setMega(null), 140);
  };

  const localResults = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!isPreview || !needle) return [];
    return CHANTILLY_PREVIEW_PRODUCTS.filter((product) =>
      `${product.name} ${product.description}`.toLowerCase().includes(needle),
    ).slice(0, 5);
  }, [isPreview, query]);

  const cartSubtotal = getSubtotal();
  const freeShippingTarget = isPreview ? 100 : 1000;
  const freeShippingRemaining = Math.max(0, freeShippingTarget - cartSubtotal);

  const logo = displayLogoUrl || (transparent ? `${CH_MEDIA}/logo-white.svg` : `${CH_MEDIA}/logo-black.svg`);
  const brandName = displayStoreName || "SYMMETRY";

  return (
    <div className={`ch-theme ch-header-wrap${transparent ? " ch-header-transparent" : ""}${scrolled ? " ch-scrolled" : ""}`}>
      <div className="ch-announcement">
        <div className="ch-announcement__inner">
          <span className="ch-announcement__left" aria-hidden="true" />
          <div className="ch-announcement__center">
            <Link to={linkFor("/shop")} className="ch-announcement__shipping">
              {locale === "ar" ? "شحن مجاني للطلبات فوق $50" : "Free shipping on orders over $50"}
            </Link>
            <span className="ch-announcement__timer"><Countdown compact locale={locale} /></span>
          </div>
          <div className="ch-announcement__right">
            <button
              type="button"
              className="ch-announcement__locale"
              onClick={() => switchLocale(locale === "ar" ? "en" : "ar")}
            >
              {locale === "ar" ? "English" : "العربية"} <Chevron />
            </button>
            <span className="ch-announcement__country">
              {isPreview ? (locale === "ar" ? "فرنسا (EUR €)" : "France (EUR €)") : `${locale === "ar" ? "مصر" : "Egypt"} (${currency})`}
              <Chevron />
            </span>
          </div>
        </div>
      </div>

      <header className="ch-header" onMouseLeave={scheduleCloseMega}>
        <div className="ch-header__inner">
          <div className="ch-header__left">
            <button
              type="button"
              className="ch-icon-btn ch-hamburger"
              aria-label={locale === "ar" ? "القائمة" : "Menu"}
              onClick={() => setMobileMenuOpen(true)}
            >
              <MenuIcon />
            </button>
            <nav className="ch-nav" aria-label={locale === "ar" ? "التنقل الرئيسي" : "Primary"}>
              {CH_NAV.map((item) => (
                <div
                  key={item.label.en}
                  className="ch-nav__item"
                  onMouseEnter={() => openMega(item.label.en)}
                  onFocus={() => openMega(item.label.en)}
                >
                  <Link to={linkFor(item.to)} className="ch-nav__link">
                    {chPick(item.label, locale)}
                  </Link>
                </div>
              ))}
            </nav>
          </div>

          <div className="ch-header__center">
            <StorefrontHomeLink {...brandHomeLinkProps} pathname={location.pathname} search={location.search} className="ch-logo" aria-label={brandName}>
              <img src={logo} alt={brandName} />
            </StorefrontHomeLink>
          </div>

          <div className="ch-header__right">
            <Link to={linkFor("/account")} className="ch-icon-btn" aria-label={locale === "ar" ? "الحساب" : "Account"}>
              <AccountIcon />
            </Link>
            {showSearch ? (
              <button type="button" className="ch-icon-btn" aria-label={locale === "ar" ? "بحث" : "Search"} onClick={() => setSearchOpen(true)}>
                <SearchIcon />
              </button>
            ) : null}
            <button type="button" className="ch-icon-btn ch-cart-btn" aria-label={locale === "ar" ? "السلة" : "Cart"} onClick={() => setCartOpen(true)}>
              <BagIcon />
              {totalItems > 0 ? <span className="ch-cart-count">{totalItems}</span> : null}
            </button>
          </div>
        </div>

        {mega ? (
          <div className="ch-mega" onMouseEnter={() => openMega(mega)}>
            {(CH_MEGA_MENU[mega] || []).map((group) => (
              <div className="ch-mega__group" key={group.title.en}>
                <p className="ch-mega__title">{chPick(group.title, locale)}</p>
                {group.links.map((link) => (
                  <Link key={`${group.title.en}-${link.label.en}`} to={linkFor(link.to)} className="ch-mega__link" onClick={() => setMega(null)}>
                    {chPick(link.label, locale)}
                  </Link>
                ))}
              </div>
            ))}
          </div>
        ) : null}
      </header>

      <div className={`ch-drawer-overlay${mobileMenuOpen ? " is-open" : ""}`} onClick={() => setMobileMenuOpen(false)} />
      <aside className={`ch-mobile-menu${mobileMenuOpen ? " is-open" : ""}`} aria-hidden={!mobileMenuOpen}>
        <div className="ch-mobile-menu__head">
          <button type="button" className="ch-icon-btn" aria-label={locale === "ar" ? "إغلاق" : "Close"} onClick={() => setMobileMenuOpen(false)}>
            <CloseIcon />
          </button>
          <img src={`${CH_MEDIA}/logo-black.svg`} alt={brandName} />
          <span className="ch-mobile-menu__spacer" />
        </div>
        <nav className="ch-mobile-menu__nav">
          {CH_NAV.map((item) => (
            <Link key={`m-${item.label.en}`} to={linkFor(item.to)} onClick={() => setMobileMenuOpen(false)}>
              {chPick(item.label, locale)}
            </Link>
          ))}
        </nav>
        <div className="ch-mobile-menu__foot">
          <button type="button" onClick={() => switchLocale(locale === "ar" ? "en" : "ar")}>
            {locale === "ar" ? "English" : "العربية"}
          </button>
          <Link to={linkFor("/account")}>{locale === "ar" ? "الحساب" : "Account"}</Link>
        </div>
      </aside>

      {searchOpen ? (
        <div className="ch-search" role="dialog" aria-modal="true" aria-label={locale === "ar" ? "بحث" : "Search"}>
          <div className="ch-search__inner">
            <button type="button" className="ch-search__close" aria-label={locale === "ar" ? "إغلاق" : "Close"} onClick={closeSearchOverlay}>
              <CloseIcon />
            </button>
            <p className="ch-search__eyebrow">{locale === "ar" ? "ابحثي في المجموعة" : "Search the collection"}</p>
            <div className="ch-search__field">
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={locale === "ar" ? "ابحثي عن قطعة..." : "Search for a piece..."}
                aria-label={locale === "ar" ? "بحث" : "Search"}
              />
              {query ? (
                <Link to={moreResultsPath || linkFor("/shop")} onClick={closeSearchOverlay}>
                  {locale === "ar" ? "عرض الكل" : "View all"}
                </Link>
              ) : null}
            </div>
            <div className="ch-search__results">
              {query ? (
                isPreview ? (
                  localResults.length ? localResults.map((product) => (
                    <Link
                      key={product.id}
                      to={linkFor(`/product/${encodeURIComponent(product.slug || product.id)}`)}
                      onClick={closeSearchOverlay}
                      className="ch-search__result"
                    >
                      <img src={product.images?.[0]} alt={chLocalizedProductName(product, locale)} />
                      <span>{chLocalizedProductName(product, locale)}</span>
                      <b>{price(product.price)}</b>
                    </Link>
                  )) : <p>{locale === "ar" ? "لا توجد نتائج." : "No products found."}</p>
                ) : results?.length ? results.slice(0, 6).map((result: any) => (
                  <Link
                    key={result.id || result.slug}
                    to={linkFor(`/product/${encodeURIComponent(result.slug || result.id)}`)}
                    onClick={closeSearchOverlay}
                    className="ch-search__result"
                  >
                    <img src={result.image || result.images?.[0]} alt={result.name} />
                    <span>{result.name}</span>
                    <b>{price(result.price)}</b>
                  </Link>
                )) : isLoading ? <p>{locale === "ar" ? "جاري البحث..." : "Searching..."}</p> : null
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <div className={`ch-cart-overlay${cartOpen ? " is-open" : ""}`} onClick={() => setCartOpen(false)} />
      <aside className={`ch-cart-drawer${cartOpen ? " is-open" : ""}`} aria-hidden={!cartOpen}>
        <div className="ch-cart-drawer__head">
          <h2>{locale === "ar" ? "سلتك" : "Your cart"}</h2>
          <button type="button" className="ch-icon-btn" aria-label={locale === "ar" ? "إغلاق" : "Close"} onClick={() => setCartOpen(false)}>
            <CloseIcon />
          </button>
        </div>
        <div className="ch-cart-drawer__ship">
          {freeShippingRemaining > 0 ? (
            <p>
              {locale === "ar"
                ? `أضيفي ${price(freeShippingRemaining)} للحصول على شحن مجاني`
                : `Spend ${price(freeShippingRemaining)} more for free shipping`}
            </p>
          ) : (
            <p>{locale === "ar" ? "طلبك مؤهل للشحن المجاني!" : "Your order is eligible for free shipping!"}</p>
          )}
          <span className="ch-cart-progress"><i style={{ width: `${Math.min(100, (cartSubtotal / freeShippingTarget) * 100)}%` }} /></span>
        </div>
        <div className="ch-cart-drawer__items">
          {items.length ? items.map((item) => (
            <div className="ch-cart-line" key={item.id}>
              <img src={item.imageUrl} alt={item.name} />
              <div className="ch-cart-line__body">
                <p className="ch-cart-line__name">{item.name}</p>
                {item.attributes ? (
                  <p className="ch-cart-line__meta">
                    {formatChantillyAttributes(item.attributes, locale)}
                  </p>
                ) : null}
                <div className="ch-cart-line__foot">
                  <div className="ch-qty ch-qty--small">
                    <button type="button" onClick={() => updateQuantity(item.id, Math.max(1, item.quantity - 1))} aria-label="-">−</button>
                    <span>{item.quantity}</span>
                    <button type="button" onClick={() => updateQuantity(item.id, item.quantity + 1)} aria-label="+">+</button>
                  </div>
                  <b>{price(getCartItemPricing(item, items).lineSubtotal)}</b>
                </div>
                <button type="button" className="ch-cart-line__remove" onClick={() => removeItem(item.id)}>
                  {locale === "ar" ? "إزالة" : "Remove"}
                </button>
              </div>
            </div>
          )) : (
            <div className="ch-cart-empty">
              <p>{locale === "ar" ? "سلتك فارغة" : "Your bag is empty"}</p>
              <Link to={linkFor("/shop")} onClick={() => setCartOpen(false)} className="ch-btn ch-btn--dark">
                {locale === "ar" ? "ابدئي التسوق" : "Start shopping"}
              </Link>
            </div>
          )}
        </div>
        <div className="ch-cart-drawer__foot">
          <div className="ch-cart-subtotal">
            <span>{locale === "ar" ? "المجموع الفرعي" : "Subtotal"}</span>
            <b>{price(cartSubtotal)}</b>
          </div>
          <Link to={linkFor("/checkout")} className="ch-btn ch-btn--dark ch-btn--wide" onClick={() => setCartOpen(false)}>
            {locale === "ar" ? "إتمام الطلب" : "CHECKOUT"}
          </Link>
        </div>
      </aside>
    </div>
  );
};

