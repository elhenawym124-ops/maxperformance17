import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { StorefrontHeaderController } from "../../components/header/storefrontHeaderTypes";
import { StorefrontHomeLink } from "../../components/header/storefrontHeaderHelpers";
import { persistStorefrontLocale } from "../../i18n";
import { buildStorefrontPath } from "../../utils/paths";
import { BY_BRAND, byPick } from "./beyoursData";
import { ByBrush, ByIcon, useByLocale } from "./beyoursShared";
import "./beyours.css";

type ByNavItem = {
  label: { ar: string; en: string };
  to: string;
  active?: boolean;
  children?: Array<{ label: { ar: string; en: string }; to: string }>;
};

const NAV: ByNavItem[] = [
  {
    label: { ar: "العناية بالبشرة", en: "SKINCARE" },
    to: "/shop",
    active: true,
    children: [
      { label: { ar: "غسولات وتونرات", en: "Cleansers & Toners" }, to: "/shop?category=cleanse" },
      { label: { ar: "سيرومات وإيسنس", en: "Serums & Essences" }, to: "/shop?category=treat" },
      { label: { ar: "كريمات الوجه", en: "Face Creams" }, to: "/shop?category=protect" },
      { label: { ar: "واقيات الشمس", en: "Sun Care" }, to: "/shop?category=protect" },
    ],
  },
  {
    label: { ar: "الماركات", en: "BRANDS" },
    to: "/shop",
    children: [
      { label: { ar: "د. إلوين ليز", en: "Dr. Elowen Liz" }, to: "/shop?brand=dr-elowen-liz" },
      { label: { ar: "أوفيليا", en: "Ophelia" }, to: "/shop?brand=ophelia" },
      { label: { ar: "بوتيجور", en: "Boutijour" }, to: "/shop?brand=boutijour" },
      { label: { ar: "فيسبير", en: "Vesper" }, to: "/shop?brand=vesper" },
    ],
  },
  {
    label: { ar: "الأطفال", en: "BABY & KIDS" },
    to: "/shop?collection=baby",
  },
  {
    label: { ar: "العناية بالشعر", en: "HAIR CARE" },
    to: "/shop?collection=hair",
  },
  {
    label: { ar: "فروعنا", en: "STORE LOCATOR" },
    to: "/contact",
  },
  {
    label: { ar: "استكشفي", en: "EXPLORE" },
    to: "/shop",
    children: [
      { label: { ar: "الأكثر مبيعاً", en: "Bestsellers" }, to: "/shop" },
      { label: { ar: "وصل حديثاً", en: "New Arrivals" }, to: "/shop?sort=new" },
      { label: { ar: "أطقم الهدايا", en: "Gift Sets" }, to: "/shop?collection=sets" },
    ],
  },
  {
    label: { ar: "عن العلامة", en: "OUR STORY" },
    to: "/about",
  },
];

const formatCountdown = (ms: number, isAr: boolean) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return isAr
    ? [
        { value: days, label: "يوم" },
        { value: pad(hours), label: "ساعة" },
        { value: pad(minutes), label: "دقيقة" },
        { value: pad(seconds), label: "ثانية" },
      ]
    : [
        { value: days, label: "D" },
        { value: pad(hours), label: "HOUR" },
        { value: pad(minutes), label: "MIN" },
        { value: pad(seconds), label: "SEC" },
      ];
};

export const BeyoursHeader: React.FC<{ controller: StorefrontHeaderController }> = ({ controller }) => {
  const { theme, location, mobileMenuOpen, setMobileMenuOpen, totalItems, setIsOpen, search } = controller;
  const { locale: activeLocale } = useByLocale((theme.defaultLocale as "ar" | "en") || "ar");
  const isAr = activeLocale === "ar";
  const locale = activeLocale;
  const navigate = useNavigate();

  const path = location.pathname.replace(/\/+$/, "");
  const isHome = path === "" || path === "/store" || path === "/home" || path.endsWith("/store");
  const isShop = /\/shop\/?$/.test(path) || /\/collections\/?$/.test(path);
  const overlay = (isHome || isShop) && theme.header?.transparentOnHome !== false;
  const [scrolled, setScrolled] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(() => Date.now());
  const [mobileLocaleOpen, setMobileLocaleOpen] = useState(false);

  const target = useMemo(() => new Date("2027-03-21T00:00:00Z").getTime(), []);
  const currency =
    controller.settings?.storefront?.settings?.currency || controller.settings?.company?.currency || "EGP";
  const country = isAr ? "مصر" : "EGYPT";
  const localeLabel = `${country} (${currency === "EGP" ? (isAr ? "ج.م" : "EGP") : currency})`;
  const brandName = theme.header?.brandName || byPick(BY_BRAND.name, locale);
  const logo = theme.header?.logoUrl || (overlay && !scrolled ? BY_BRAND.logoWhite : BY_BRAND.logo);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setCountdown(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setOpenMenu(null);
    setMobileLocaleOpen(false);
  }, [location.pathname, location.search, setMobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileMenuOpen]);

  const linkFor = (to: string) => buildStorefrontPath(location.pathname, to, location.search);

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
    setMobileLocaleOpen(false);
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const query = search.query.trim();
    if (!query) {
      controller.setSearchOpen(true);
      return;
    }
    navigate(linkFor(`/search?q=${encodeURIComponent(query)}`));
  };

  const values = formatCountdown(target - countdown, isAr);
  const isSolid = !overlay || scrolled;

  return (
    <header dir={isAr ? "rtl" : "ltr"} className={`by-header ${overlay ? "is-overlay" : ""} ${scrolled ? "is-scrolled" : ""} ${isSolid ? "is-solid" : ""}`}>
      <div className="by-announce">
        <div className="by-announce__countdown" aria-live="off">
          {values.map((item, index) => (
            <React.Fragment key={item.label}>
              <span className="by-announce__unit">
                <b>{item.value}</b>
                <i>{item.label}</i>
              </span>
              {index < values.length - 1 ? <span className="by-announce__colon">:</span> : null}
            </React.Fragment>
          ))}
        </div>
        <div className="by-announce__ship">
          {isAr ? "شحن مجاني للطلبات فوق 1,500 ج.م" : "Complimentary shipping on orders over EGP 1,500"}
        </div>
      </div>

      <div className="by-headerbar">
        <div className="by-headerbar__start">
          <button type="button" className="by-locale" onClick={() => setMobileLocaleOpen((value) => !value)} aria-expanded={mobileLocaleOpen}>
            <ByIcon name="globe" size={20} />
            <span>{localeLabel}</span>
            <ByIcon name="chevronDown" size={13} strokeWidth={1.7} />
          </button>
          {mobileLocaleOpen ? (
            <div className="by-locale__pop">
              <button type="button" onClick={() => switchLocale("ar")} className={isAr ? "is-active" : ""}>العربية</button>
              <button type="button" onClick={() => switchLocale("en")} className={!isAr ? "is-active" : ""}>English</button>
            </div>
          ) : null}
          <button type="button" className="by-hamburger" onClick={() => setMobileMenuOpen(true)} aria-label={isAr ? "القائمة" : "Open menu"}>
            <ByIcon name="menu" size={22} />
          </button>
        </div>

        <StorefrontHomeLink
          pathname={location.pathname}
          search={location.search}
          className="by-brand"
          aria-label={brandName}
        >
          <img className="by-brand__mark" src={logo} alt="" />
          <span className="by-brand__name">{brandName}</span>
        </StorefrontHomeLink>

        <div className="by-headerbar__right">
          <div className="by-headerbar__mid">
            <form className="by-search" onSubmit={submitSearch} role="search">
              <ByIcon name="search" size={18} className="by-search__icon" />
              <input
                value={search.query}
                onChange={(event) => search.setQuery(event.target.value)}
                onFocus={() => controller.setSearchOpen(true)}
                placeholder={isAr ? "ابحثي عن منتج أو ماركة" : "Search products or brands"}
                aria-label={isAr ? "البحث" : "Search"}
              />
              <button type="button" className="by-search__mic" aria-label={isAr ? "البحث بالصوت" : "Search by voice"}>
                <ByIcon name="mic" size={18} />
              </button>
            </form>
          </div>

          <div className="by-headerbar__end">
            <button type="button" className="by-iconbtn" aria-label={isAr ? "الإشعارات" : "Notifications"}>
              <ByIcon name="bell" size={21} />
            </button>
            <a className="by-iconbtn" href={linkFor("/account")} aria-label={isAr ? "حسابي" : "Account"}>
              <ByIcon name="user" size={21} />
            </a>
            <button type="button" className="by-iconbtn by-cartbtn" onClick={() => setIsOpen(true)} aria-label={isAr ? "السلة" : "Cart"}>
              <ByIcon name="bag" size={22} />
              {totalItems > 0 ? <span className="by-cartbtn__count">{totalItems}</span> : null}
            </button>
          </div>
        </div>
      </div>

      <nav className="by-nav" aria-label={isAr ? "التنقل الرئيسي" : "Primary navigation"}>
        <ul>
          {NAV.map((item) => {
            const label = byPick(item.label, locale);
            const active = controller.isActive(item.to) || (item.active && (isHome || isShop));
            return (
              <li
                key={item.to + label}
                className={`by-nav__item ${openMenu === label ? "is-open" : ""}`}
                onMouseEnter={() => item.children ? setOpenMenu(label) : undefined}
                onMouseLeave={() => item.children ? setOpenMenu(null) : undefined}
              >
                <a
                  href={linkFor(item.to)}
                  className={`by-nav__link ${active ? "is-active" : ""}`}
                  onClick={(event) => {
                    if (item.children) {
                      event.preventDefault();
                      setOpenMenu((current) => (current === label ? null : label));
                    }
                  }}
                >
                  <span>{label}</span>
                  {active ? <ByBrush className="by-nav__brush" /> : null}
                </a>
                {item.children && openMenu === label ? (
                  <div className="by-navdrop">
                    {item.children.map((child) => (
                      <a key={child.to + child.label.en} href={linkFor(child.to)}>
                        {byPick(child.label, locale)}
                      </a>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        <span className="by-nav__note">{isAr ? "عناية مدروسة لكل نوع بشرة" : "Considered care for every skin type"}</span>
      </nav>

      {mobileMenuOpen ? (
        <div className="by-drawer" role="dialog" aria-modal="true">
          <div className="by-drawer__head">
            <img src={BY_BRAND.logo} alt="" />
            <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label={isAr ? "إغلاق" : "Close"}>
              <ByIcon name="close" size={24} />
            </button>
          </div>
          <nav className="by-drawer__nav">
            {NAV.map((item) => (
              <a key={item.to + item.label.en} href={linkFor(item.to)} onClick={() => setMobileMenuOpen(false)}>
                <span>{byPick(item.label, locale)}</span>
                <ByIcon name="arrow" size={16} />
              </a>
            ))}
          </nav>
          <div className="by-drawer__foot">
            <button type="button" onClick={() => switchLocale("ar")} className={isAr ? "is-active" : ""}>العربية</button>
            <button type="button" onClick={() => switchLocale("en")} className={!isAr ? "is-active" : ""}>English</button>
          </div>
        </div>
      ) : null}
      {mobileMenuOpen ? <button type="button" className="by-drawer__scrim" aria-label={isAr ? "إغلاق" : "Close"} onClick={() => setMobileMenuOpen(false)} /> : null}
    </header>
  );
};

export default BeyoursHeader;
