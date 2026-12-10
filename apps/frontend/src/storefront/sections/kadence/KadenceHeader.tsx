import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { StorefrontHomeLink } from "../../components/header/storefrontHeaderHelpers";
import type { StorefrontHeaderController } from "../../components/header/storefrontHeaderTypes";
import { persistStorefrontLocale } from "../../i18n";
import { useStorefrontLocale } from "../../i18n/useStorefrontLocale";
import { buildStorefrontPath } from "../../utils/paths";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { KD_BRAND, KD_NAV, KD_PAGES_MENU, kdPick } from "./kadenceData";
import "./kadence.css";

const BagIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.1" aria-hidden="true">
    <path d="M4.6 8.4h14.8l-1.1 11.1a1.2 1.2 0 0 1-1.2 1.1H6.9a1.2 1.2 0 0 1-1.2-1.1L4.6 8.4Z" />
    <path d="M8.7 8.7V6.4a3.3 3.3 0 0 1 6.6 0v2.3" strokeLinecap="round" />
  </svg>
);
const MenuIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
    <path d="M3 7h18M3 12h18M3 17h18" strokeLinecap="round" />
  </svg>
);
const CloseIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
  </svg>
);
const ChevronDown = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const KadenceHeader: React.FC<{ controller: StorefrontHeaderController }> = ({ controller }) => {
  const {
    theme,
    location,
    mobileMenuOpen,
    setMobileMenuOpen,
    totalItems,
    setIsOpen,
    brandHomeLinkProps,
    displayStoreName,
    displayLogoUrl,
  } = controller;

  const { locale } = useStorefrontLocale((theme.defaultLocale as "ar" | "en") || "ar");
  const navigate = useNavigate();
  const [pagesOpen, setPagesOpen] = useState(false);
  const [mobilePagesOpen, setMobilePagesOpen] = useState(false);

  const path = location.pathname.replace(/\/+$/, "");
  const isHome = path === "" || path === "/store" || path === "/home";
  const overlay = isHome && theme.header?.transparentOnHome !== false;
  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === "marketplace";
  const logoUrl = isPreview
    ? theme.header?.logoUrl || KD_BRAND.logo
    : displayLogoUrl || theme.header?.logoUrl || KD_BRAND.logo;
  const brandName = theme.header?.brandName || displayStoreName || kdPick(KD_BRAND.name, locale);
  const loginLabel = locale === "en" ? "Login" : "دخول";

  const linkFor = (to: string) => (to.startsWith("/auth") ? to : buildStorefrontPath(location.pathname, to, location.search));
  const navigation = useMemo(() => {
    const configured = (theme.header?.navigation || []).filter((item) => item?.label && item?.to);
    return configured.length ? configured : KD_NAV.map((item) => ({ label: kdPick(item.label, locale), to: item.to }));
  }, [theme.header?.navigation, locale]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setPagesOpen(false);
    setMobilePagesOpen(false);
  }, [location.pathname, location.search, setMobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileMenuOpen]);

  const switchLocale = (next: "ar" | "en") => {
    persistStorefrontLocale(next);
    const params = new URLSearchParams(location.search);
    params.set("lang", next);
    navigate({ pathname: location.pathname, search: `?${params.toString()}` }, { replace: true });
    window.dispatchEvent(
      new CustomEvent("storefront:locale-change", {
        detail: { locale: next, direction: next === "en" ? "ltr" : "rtl" },
      }),
    );
  };

  return (
    <div
      className={`kd-theme kd-header-wrap${overlay ? " kd-header-wrap--overlay" : ""}`}
      dir={locale === "en" ? "ltr" : "rtl"}
    >
      <header className="kd-header">
        <div className="kd-container kd-header__inner">
          <nav className="kd-nav" aria-label={locale === "en" ? "Primary" : "القائمة الرئيسية"}>
            {navigation.map((item, index) => (
              <Link key={`${item.label}-${item.to}-${index}`} to={linkFor(item.to)} className="kd-nav__link">
                {item.label}
              </Link>
            ))}
            <div
              className={`kd-nav__dropdown${pagesOpen ? " is-open" : ""}`}
              onMouseEnter={() => setPagesOpen(true)}
              onMouseLeave={() => setPagesOpen(false)}
            >
              <button
                type="button"
                className="kd-nav__link kd-nav__link--button"
                aria-expanded={pagesOpen}
                onClick={() => setPagesOpen((open) => !open)}
              >
                {locale === "en" ? "Pages" : "صفحات"}
                <ChevronDown />
              </button>
              <div className="kd-nav__menu">
                {KD_PAGES_MENU.map((item) => (
                  <Link key={item.label.en} to={linkFor(item.to)} onClick={() => setPagesOpen(false)}>
                    {kdPick(item.label, locale)}
                  </Link>
                ))}
              </div>
            </div>
          </nav>

          <div className="kd-brand">
            <StorefrontHomeLink
              {...brandHomeLinkProps}
              pathname={brandHomeLinkProps.pathname || location.pathname}
              className="kd-brand__link"
              children={<img src={logoUrl} alt={brandName} />}
            />
          </div>

          <div className="kd-header__actions">
            <button
              type="button"
              className="kd-lang"
              aria-label={locale === "en" ? "التبديل إلى العربية" : "Switch to English"}
              onClick={() => switchLocale(locale === "en" ? "ar" : "en")}
            >
              {locale === "en" ? "ع" : "EN"}
            </button>
            <button
              type="button"
              className="kd-cart"
              aria-label={locale === "en" ? "Cart" : "السلة"}
              onClick={() => setIsOpen(true)}
            >
              <BagIcon />
              <span className="kd-cart__count">{totalItems > 0 ? totalItems : 0}</span>
            </button>
            <a className="kd-login" href="/auth/login">
              {loginLabel}
            </a>
          </div>

          <button
            type="button"
            className="kd-header__burger"
            aria-label={locale === "en" ? "Open menu" : "فتح القائمة"}
            onClick={() => setMobileMenuOpen(true)}
          >
            <MenuIcon />
          </button>
        </div>
      </header>

      <div className={`kd-mobile-overlay${mobileMenuOpen ? " is-open" : ""}`} onClick={() => setMobileMenuOpen(false)} />
      <aside className={`kd-mobile-menu${mobileMenuOpen ? " is-open" : ""}`} aria-hidden={!mobileMenuOpen}>
        <div className="kd-mobile-menu__head">
          <button type="button" className="kd-mobile-menu__close" aria-label={locale === "en" ? "Close menu" : "إغلاق"} onClick={() => setMobileMenuOpen(false)}>
            <CloseIcon />
          </button>
          <img src={logoUrl} alt={brandName} />
        </div>
        <nav className="kd-mobile-nav" aria-label={locale === "en" ? "Mobile menu" : "قائمة الموبايل"}>
          {navigation.map((item, index) => (
            <Link key={`m-${item.to}-${index}`} to={linkFor(item.to)} onClick={() => setMobileMenuOpen(false)}>
              {item.label}
            </Link>
          ))}
          <button type="button" className="kd-mobile-nav__toggle" onClick={() => setMobilePagesOpen((open) => !open)}>
            {locale === "en" ? "Pages" : "صفحات"}
            <ChevronDown />
          </button>
          {mobilePagesOpen
            ? KD_PAGES_MENU.map((item) => (
                <Link key={`mp-${item.label.en}`} to={linkFor(item.to)} className="kd-mobile-nav__sub" onClick={() => setMobileMenuOpen(false)}>
                  {kdPick(item.label, locale)}
                </Link>
              ))
            : null}
          <a className="kd-mobile-nav__login" href="/auth/login">
            {loginLabel}
          </a>
          <button type="button" className="kd-mobile-nav__lang" onClick={() => switchLocale(locale === "en" ? "ar" : "en")}>
            {locale === "en" ? "العربية" : "English"}
          </button>
        </nav>
      </aside>
    </div>
  );
};

export default KadenceHeader;
