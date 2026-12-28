import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { StorefrontHomeLink } from "../../components/header/storefrontHeaderHelpers";
import type { StorefrontHeaderController } from "../../components/header/storefrontHeaderTypes";
import { useStorefrontLocale } from "../../i18n";
import { persistStorefrontLocale } from "../../i18n/storefrontLocale";
import { useCartStore } from "../../store/useCartStore";
import { buildStorefrontPath } from "../../utils/paths";
import { getCartItemPricing } from "../../utils/cartQuantityOffers";
import { Icon, OwsIconSprite } from "./OceanwpStoreIcon";
import { formatOwsPrice } from "./oceanwpStoreHelpers";
import { OWS_COPY, OWS_SOCIAL_ORDER, type OwsLocale } from "./oceanwpStoreData";
import "./oceanwp-store.css";
import "./oceanwp-store.extra.css";

const socialLabel: Record<string, string> = {
  x: "X",
  facebook: "Facebook",
  pinterest: "Pinterest",
  dribbble: "Dribbble",
  instagram: "Instagram",
  youtube: "YouTube",
  vine: "Vine",
  rss: "RSS",
  linkedin: "LinkedIn",
  whatsapp: "WhatsApp",
};

const DEFAULT_NAV = [
  { label: "Home", labelAr: "الرئيسية", to: "/" },
  { label: "Shop", labelAr: "المتجر", to: "/shop" },
  { label: "Women", labelAr: "نساء", to: "/shop?category=women" },
  { label: "Men", labelAr: "رجال", to: "/shop?category=men" },
  { label: "News", labelAr: "الأخبار", to: "/shop?sort=latest" },
];

const MEGA = {
  women: {
    columns: [
      { en: "Dresses", ar: "فساتين", links: [["Jackets", "جاكيتات"], ["Tops", "توبات"], ["Shorts", "شورت"], ["Jumper", "جمبر"]] },
      { en: "Coats", ar: "معاطف", links: [["Jeans", "جينز"], ["Skirts", "جيبات"], ["Jumpsuits", "جمبسوت"], ["Basics", "أساسيات"]] },
      { en: "Shoes", ar: "أحذية", links: [["Shoes", "أحذية"], ["Sport", "رياضة"], ["Accessories", "إكسسوارات"], ["Swimwear", "ملابس سباحة"]] },
      { en: "Handbags", ar: "شنط", links: [["Shirts", "قمصان"], ["Blouses", "بلوزات"], ["Underwear", "ملابس داخلية"], ["Beauty", "جمال"]] },
    ],
    promo: "/assets/themes/tpl-124-oceanwp-store/media/misc/collection-summer.jpg",
    promoLabel: { en: "Shop the summer edit", ar: "تسوق تشكيلة الصيف" },
  },
  men: {
    columns: [
      { en: "Pants", ar: "بناطيل", links: [["Shorts", "شورت"], ["Jackets", "جاكيتات"], ["Suit", "بدل"], ["Jeans", "جينز"]] },
      { en: "Shirts", ar: "قمصان", links: [["Blazers", "بليزر"], ["Suits", "بدل"], ["Shirts", "قمصان"], ["Jumpers", "جمبر"]] },
      { en: "Accessories", ar: "إكسسوارات", links: [["T-shirts", "تيشيرتات"], ["Shoes", "أحذية"], ["Sport", "رياضة"], ["Pants", "بناطيل"]] },
      { en: "Bags", ar: "شنط", links: [["Tops", "توبات"], ["Underwear", "ملابس داخلية"], ["Grooming", "عناية"], ["Polo", "بولو"]] },
    ],
    promo: "/assets/themes/tpl-124-oceanwp-store/media/products/dark-265x331.png",
    promoLabel: { en: "The tailoring edit", ar: "تشكيلة التفصيل" },
  },
} as const;

const SearchPanel: React.FC<{
  controller: StorefrontHeaderController;
  locale: OwsLocale;
}> = ({ controller, locale }) => {
  const { searchOpen, setSearchOpen, query, setQuery, results, isLoading, moreResultsPath, closeSearchOverlay } = controller;
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchOpen) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [searchOpen]);

  if (!searchOpen) return null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const value = query.trim();
    if (!value) return;
    closeSearchOverlay?.();
    navigate(
      moreResultsPath ||
        buildStorefrontPath(
          location.pathname,
          `/shop?search=${encodeURIComponent(value)}`,
          location.search,
        ),
    );
  };

  return (
    <>
      <button
        type="button"
        className="ows-search-backdrop"
        aria-label={locale === "ar" ? "إغلاق البحث" : "Close search"}
        onClick={() => setSearchOpen(false)}
      />
      <div className="search-panel is-open" role="dialog" aria-modal="true" aria-label={locale === "ar" ? "البحث" : "Search"}>
        <div className="container">
          <form className="search-form" onSubmit={submit} role="search">
            <label className="screen-reader-text" htmlFor="ows-header-search">
              {locale === "ar" ? "ابحث عن المنتجات" : "Search products"}
            </label>
            <input
              ref={inputRef}
              id="ows-header-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={locale === "ar" ? "ابحث عن منتجات…" : "Search products…"}
              autoComplete="off"
            />
            <button type="submit" aria-label={locale === "ar" ? "بحث" : "Search"}>
              <Icon name="search" />
            </button>
          </form>
          {query.trim() ? (
            <div className="ows-search-results">
              {isLoading ? (
                <p className="ows-search-empty">{locale === "ar" ? "جاري البحث…" : "Searching…"}</p>
              ) : results && results.length ? (
                <ul>
                  {results.slice(0, 6).map((result: any) => (
                    <li key={result.id || result.slug}>
                      <Link
                        to={buildStorefrontPath(
                          location.pathname,
                          `/product/${encodeURIComponent(result.slug || result.id)}`,
                          location.search,
                        )}
                        onClick={() => setSearchOpen(false)}
                      >
                        {result.image || result.images?.[0] ? (
                          <img src={result.image || result.images?.[0]} alt="" loading="lazy" />
                        ) : null}
                        <span>{result.name}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ows-search-empty">
                  {locale === "ar" ? "مفيش نتائج مطابقة." : "No matching products."}
                </p>
              )}
              {results && results.length ? (
                <Link className="ows-search-more" to={moreResultsPath || "/shop"} onClick={() => setSearchOpen(false)}>
                  {locale === "ar" ? "عرض كل النتائج" : "View all results"}
                </Link>
              ) : null}
            </div>
          ) : null}
          <button type="button" className="search-close" onClick={() => setSearchOpen(false)} aria-label={locale === "ar" ? "إغلاق" : "Close"}>
            <Icon name="close" />
          </button>
        </div>
      </div>
    </>
  );
};

export const OceanwpStoreHeader: React.FC<{ controller: StorefrontHeaderController }> = ({ controller }) => {
  const {
    theme,
    location,
    settings,
    displayStoreName,
    brandHomeLinkProps,
    totalItems,
    showSearch,
    mobileMenuOpen,
    setMobileMenuOpen,
    setSearchOpen,
    searchOpen,
    isActive,
  } = controller;

  const { locale } = useStorefrontLocale(theme.defaultLocale);
  const copy = OWS_COPY[locale as OwsLocale];
  const navigate = useNavigate();
  const headerRef = useRef<HTMLElement>(null);
  const [pinned, setPinned] = useState(false);
  const [miniCartOpen, setMiniCartOpen] = useState(false);
  const { items: cartItems, removeItem, getSubtotal } = useCartStore();
  const cartCurrency =
    (settings as any)?.storefront?.settings?.currency ||
    (settings as any)?.company?.currency ||
    "EGP";
  const cartSubtotal = getSubtotal();

  const isPreview = useMemo(
    () => new URLSearchParams(location.search).get("previewTheme") === theme.id,
    [location.search, theme.id],
  );

  useEffect(() => {
    const onScroll = () => {
      const top = headerRef.current?.offsetTop || 0;
      setPinned(window.scrollY > Math.max(top, 24));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    setMiniCartOpen(false);
    setMobileMenuOpen(false);
  }, [location.pathname, location.search, setMobileMenuOpen]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  useEffect(() => {
    if (!mobileMenuOpen && !searchOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileMenuOpen, searchOpen]);

  const nav = useMemo(() => {
    const configured = (theme.header?.navigation || []).filter((item) => item?.label && item?.to);
    if (configured.length) {
      return configured.map((item) => {
        const fallback = DEFAULT_NAV.find(
          (entry) => entry.to === item.to || entry.label.toLowerCase() === item.label.toLowerCase(),
        );
        return {
          ...item,
          labelAr: fallback?.labelAr || item.label,
        };
      });
    }
    return DEFAULT_NAV;
  }, [theme.header?.navigation]);

  const socials = useMemo(() => {
    const configured = (theme.footer?.socialLinks || {}) as Record<string, string>;
    return OWS_SOCIAL_ORDER.map((name) => ({
      name,
      url: configured[name] || configured[name === "x" ? "twitter" : name] || "#",
    }));
  }, [theme.footer?.socialLinks]);

  const logoUrl = isPreview
    ? theme.header?.logoUrl || "/assets/themes/tpl-124-oceanwp-store/media/misc/logo.png"
    : (settings?.storefront?.settings as any)?.logoUrl ||
      (settings?.company as any)?.logo ||
      null;

  const cartHref = buildStorefrontPath(location.pathname, "/cart", location.search);
  const accountHref = buildStorefrontPath(location.pathname, "/account", location.search);
  const contactHref = buildStorefrontPath(location.pathname, "/contact", location.search);
  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);
  const hrefProduct = (id: string) =>
    buildStorefrontPath(location.pathname, `/product/${encodeURIComponent(id)}`, location.search);

  const switchLocale = (next: OwsLocale) => {
    if (next === locale) return;
    persistStorefrontLocale(next);
    window.dispatchEvent(new CustomEvent("storefront:locale-change", { detail: { locale: next } }));
    const params = new URLSearchParams(location.search);
    params.set("lang", next);
    navigate(`${location.pathname}?${params.toString()}`, { replace: true });
  };

  const navItemLabel = (item: { label: string; labelAr?: string }) =>
    locale === "ar" ? item.labelAr || item.label : item.label;

  const renderMega = (key: "women" | "men") => {
    const data = MEGA[key];
    return (
      <div className="mega-menu">
        {data.columns.map((column) => (
          <div className="mega-col" key={column.en}>
            <h4>{locale === "ar" ? column.ar : column.en}</h4>
            <ul>
              {column.links.map(([en, ar]) => (
                <li key={en}>
                  <Link to={buildStorefrontPath(location.pathname, `/shop?category=${encodeURIComponent(en.toLowerCase())}`, location.search)}>
                    {locale === "ar" ? ar : en}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <Link
          className="mega-promo"
          to={buildStorefrontPath(location.pathname, key === "women" ? "/shop?category=women" : "/shop?category=men", location.search)}
        >
          <img src={data.promo} alt="" loading="lazy" />
          <span className="mega-promo__label">{locale === "ar" ? data.promoLabel.ar : data.promoLabel.en}</span>
        </Link>
      </div>
    );
  };

  const navLink = (item: { label: string; labelAr?: string; to: string }) => {
    const label = navItemLabel(item);
    const key = item.label.toLowerCase();
    const isMega = key === "women" || key === "men";
    const isShop = key === "shop";

    return (
      <li
        key={`${item.label}-${item.to}`}
        className={`nav-item ${isMega ? "has-mega" : ""} ${isShop ? "nav-item--dropdown" : ""} ${isActive?.(item.to) ? "is-active" : ""}`.trim()}
      >
        <Link to={buildStorefrontPath(location.pathname, item.to, location.search)}>
          {label}
          {isMega || isShop ? <Icon name="chevron-down" /> : null}
        </Link>
        {isMega ? renderMega(key as "women" | "men") : null}
        {isShop ? (
          <ul className="dropdown">
            <li><Link to={buildStorefrontPath(location.pathname, "/shop", location.search)}>{locale === "ar" ? "كل المنتجات" : "All Products"}</Link></li>
            <li><Link to={buildStorefrontPath(location.pathname, "/shop?sort=latest", location.search)}>{locale === "ar" ? "وصل حديثًا" : "New Arrivals"}</Link></li>
            <li><Link to={buildStorefrontPath(location.pathname, "/shop?sort=popular", location.search)}>{locale === "ar" ? "الأكثر مبيعًا" : "Best Sellers"}</Link></li>
            <li><Link to={buildStorefrontPath(location.pathname, "/sale", location.search)}>{locale === "ar" ? "العروض" : "Sale"}</Link></li>
          </ul>
        ) : null}
      </li>
    );
  };

  return (
    <div className="ows-theme ows-header-shell" dir={locale === "ar" ? "rtl" : "ltr"}>
      <OwsIconSprite />
      <div className="top-bar">
        <div className="container top-bar__inner">
          <div className="top-bar__social" aria-label="Social links">
            {socials.map((social) => (
              <a key={social.name} href={social.url} target={social.url === "#" ? undefined : "_blank"} rel="noreferrer" aria-label={socialLabel[social.name] || social.name} title={socialLabel[social.name] || social.name}>
                <Icon name={social.name} />
              </a>
            ))}
          </div>
          <ul className="top-bar__menu">
            <li>
              <Link to={accountHref}>
                <Icon name="lock" />
                <span>{copy.topbar.account}</span>
              </Link>
            </li>
            <li>
              <Link to={cartHref}>
                <Icon name="bag" />
                <span>{copy.topbar.cart}</span>
              </Link>
            </li>
            <li>
              <Link to={contactHref}>
                <Icon name="envelope-open" />
                <span>{copy.topbar.contact}</span>
              </Link>
            </li>
            <li className="ows-lang-item">
              <button type="button" className="ows-lang-btn" onClick={() => switchLocale(locale === "ar" ? "en" : "ar")}>
                <Icon name="globe" />
                <span>{locale === "ar" ? "English" : "العربية"}</span>
              </button>
            </li>
          </ul>
        </div>
      </div>

      {pinned ? <div id="header-spacer" className="is-visible" aria-hidden="true" /> : null}
      <header
        ref={headerRef}
        id="site-header"
        className={`site-header ${pinned ? "is-sticky" : ""} ${searchOpen ? "search-open" : ""}`.trim()}
      >
        <div className="container header-inner">
          <StorefrontHomeLink {...brandHomeLinkProps} className="logo">
            {logoUrl ? (
              <img src={logoUrl} alt={displayStoreName} width={122} height={50} />
            ) : (
              <span className="logo__text">{displayStoreName || "Store"}</span>
            )}
          </StorefrontHomeLink>

          <nav className="main-nav" aria-label="Main navigation">
            <ul className="main-menu">
              {nav.map(navLink)}
              <li className="nav-cta">
                <Link to={buildStorefrontPath(location.pathname, "/shop", location.search)}>
                  {copy.nav.shopNow}
                </Link>
              </li>
            </ul>
          </nav>

          <div className="header-actions">
            <div
              className={`cart-widget ${miniCartOpen ? "is-open" : ""}`.trim()}
              onMouseEnter={() => setMiniCartOpen(true)}
              onMouseLeave={() => setMiniCartOpen(false)}
            >
              <Link className="cart-link" to={cartHref} aria-label={copy.topbar.cart}>
                <Icon name="bag" />
                <span className="cart-count">{totalItems || 0}</span>
              </Link>
              <div className="mini-cart">
                <div className="mini-cart__title">
                  <span>{copy.topbar.cart}</span>
                  <Link to={cartHref}>{locale === "ar" ? "عرض السلة" : "View cart"}</Link>
                </div>
                {cartItems.length ? (
                  <>
                    <ul className="mini-cart__items">
                      {cartItems.map((item) => (
                        <li className="mini-cart__item" key={item.id}>
                          <Link to={hrefProduct(item.productId)}>
                            <img src={item.imageUrl || "/assets/themes/tpl-124-oceanwp-store/media/products/dress-265x331.png"} alt="" />
                          </Link>
                          <div className="mini-cart__info">
                            <Link className="mini-cart__name" to={hrefProduct(item.productId)}>
                              {item.name}
                            </Link>
                            <span className="mini-cart__qty">
                              {item.quantity} × {formatOwsPrice(getCartItemPricing(item, cartItems).effectiveUnitPrice, cartCurrency, isPreview)}
                            </span>
                          </div>
                          <button
                            className="mini-cart__remove"
                            type="button"
                            onClick={() => removeItem(item.id)}
                            aria-label={locale === "ar" ? "إزالة" : "Remove"}
                          >
                            <Icon name="close" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="mini-cart__subtotal">
                      <span>{locale === "ar" ? "المجموع" : "Subtotal"}</span>
                      <span>{formatOwsPrice(cartSubtotal, cartCurrency, isPreview)}</span>
                    </div>
                    <div className="mini-cart__actions">
                      <Link className="btn btn--ghost" to={cartHref}>
                        {locale === "ar" ? "عرض السلة" : "View cart"}
                      </Link>
                      <Link className="btn" to={href("/checkout")}>
                        {locale === "ar" ? "إتمام الطلب" : "Checkout"}
                      </Link>
                    </div>
                  </>
                ) : (
                  <p className="mini-cart__empty">
                    {locale === "ar" ? "سلة التسوق فارغة." : "Your cart is empty."}
                  </p>
                )}
              </div>
            </div>
            {showSearch ? (
              <button className="header-icon-btn" type="button" onClick={() => setSearchOpen(!searchOpen)} aria-label={locale === "ar" ? "بحث" : "Search"}>
                <Icon name="search" />
              </button>
            ) : null}
            <button className="mobile-toggle" type="button" onClick={() => setMobileMenuOpen(true)} aria-label={locale === "ar" ? "فتح القائمة" : "Open menu"}>
              <Icon name="menu" />
            </button>
          </div>
        </div>

        {showSearch ? <SearchPanel controller={controller} locale={locale as OwsLocale} /> : null}
      </header>

      <div className={`mobile-overlay ${mobileMenuOpen ? "is-open" : ""}`.trim()} onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
      <aside className={`mobile-menu ${mobileMenuOpen ? "is-open" : ""}`.trim()} aria-label="Mobile menu" aria-hidden={!mobileMenuOpen}>
        <div className="mobile-menu__head">
          <StorefrontHomeLink {...brandHomeLinkProps} className="logo">
            {logoUrl ? <img src={logoUrl} alt={displayStoreName} width={122} height={50} /> : <span className="logo__text">{displayStoreName || "Store"}</span>}
          </StorefrontHomeLink>
          <button className="mobile-menu__close" type="button" onClick={() => setMobileMenuOpen(false)} aria-label={locale === "ar" ? "إغلاق" : "Close"}>
            <Icon name="close" />
          </button>
        </div>
        <div className="mobile-menu__utility">
          <Link to={accountHref}><Icon name="lock" /><span>{copy.topbar.account}</span></Link>
          <Link to={cartHref}><Icon name="bag" /><span>{copy.topbar.cart}</span></Link>
          <Link to={contactHref}><Icon name="envelope-open" /><span>{copy.topbar.contact}</span></Link>
          <button type="button" className="ows-mobile-lang" onClick={() => switchLocale(locale === "ar" ? "en" : "ar")}>
            <Icon name="globe" />
            <span>{locale === "ar" ? "English" : "العربية"}</span>
          </button>
        </div>
        <ul className="mobile-nav">
          {nav.map((item) => (
            <li key={`${item.label}-${item.to}`}>
              <Link to={buildStorefrontPath(location.pathname, item.to, location.search)} onClick={() => setMobileMenuOpen(false)}>
                {navItemLabel(item)}
              </Link>
            </li>
          ))}
        </ul>
        <div className="nav-cta">
          <Link className="btn" to={buildStorefrontPath(location.pathname, "/shop", location.search)} onClick={() => setMobileMenuOpen(false)}>
            {copy.nav.shopNow}
          </Link>
        </div>
      </aside>
    </div>
  );
};
