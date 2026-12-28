import React from "react";
import { useLocation } from "react-router-dom";
import { useStorefrontLocale } from "../../i18n/useStorefrontLocale";
import { buildStorefrontPath } from "../../utils/paths";
import type { ByLocale } from "./beyoursData";
import { BY_BRAND, byPick } from "./beyoursData";

export type ByIconName =
  | "search"
  | "user"
  | "bag"
  | "bell"
  | "globe"
  | "menu"
  | "close"
  | "arrow"
  | "arrowLeft"
  | "play"
  | "star"
  | "leaf"
  | "recycle"
  | "shield"
  | "check"
  | "chevronDown"
  | "chevronLeft"
  | "chevronRight"
  | "plus"
  | "minus"
  | "heart"
  | "instagram"
  | "facebook"
  | "x"
  | "pinterest"
  | "tiktok"
  | "linkedin"
  | "youtube"
  | "mic"
  | "location"
  | "truck"
  | "mail";

const paths: Record<ByIconName, React.ReactNode> = {
  search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.4 4.4" /></>,
  user: <><circle cx="12" cy="7.6" r="3.6" /><path d="M4.8 20.2c.8-3.6 3.6-5.4 7.2-5.4s6.4 1.8 7.2 5.4" /></>,
  bag: <><path d="M5 8h14l-1 12.2H6L5 8Z" /><path d="M9 8.2V6a3 3 0 0 1 6 0v2.2" /></>,
  bell: <><path d="M6.2 17.2h11.6l-1.4-2.4v-4a4.4 4.4 0 0 0-8.8 0v4l-1.4 2.4Z" /><path d="M10 19.6a2 2 0 0 0 4 0" /></>,
  globe: <><circle cx="12" cy="12" r="8.4" /><path d="M3.6 12h16.8M12 3.6c2.4 2.3 3.6 5.1 3.6 8.4S14.4 18.1 12 20.4c-2.4-2.3-3.6-5.1-3.6-8.4S9.6 5.9 12 3.6Z" /></>,
  menu: <path d="M3.4 6.8h17.2M3.4 12h17.2M3.4 17.2h17.2" />,
  close: <path d="m5.8 5.8 12.4 12.4M18.2 5.8 5.8 18.2" />,
  arrow: <path d="M3.8 12h16.4m-6.2-6.2L20.2 12l-6.2 6.2" />,
  arrowLeft: <path d="M20.2 12H3.8m6.2-6.2L3.8 12l6.2 6.2" />,
  play: <path d="M8.4 4.8v14.4L19 12 8.4 4.8Z" />,
  star: <path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5L2.6 9.4l6.5-.9L12 2.6Z" />,
  leaf: <><path d="M19.6 4.4C11.2 4.6 5 8.8 5 15.2c0 1.8.7 3.2 1.8 4.2C9.6 13 13.8 9.8 19.6 4.4Z" /><path d="M4.4 19.6c2.8-3.4 6.6-6 11-7.8" /></>,
  recycle: <><path d="m8.8 5.6 2.2-3.2 2 3.2M4.2 15.8l-1.8-3.2 3.8-.6M16.6 19h3.8l-1.8-3.4M7.4 19.8 5 15.6l3.8-1.4M19.8 9.2l1.8 3-3 1.2" /><path d="M12.6 6.2 16 12l-4.6 1.2L8 9" /></>,
  shield: <><path d="M12 3.2 19 6v5.2c0 4.2-2.6 7.4-7 9.6-4.4-2.2-7-5.4-7-9.6V6l7-2.8Z" /><path d="m8.8 11.8 2.2 2.2 4.4-4.4" /></>,
  check: <path d="m4.6 12.4 4.6 4.6 10.2-10.2" />,
  chevronDown: <path d="m5.6 8.8 6.4 6.4 6.4-6.4" />,
  chevronLeft: <path d="m15.2 4.8-7.2 7.2 7.2 7.2" />,
  chevronRight: <path d="m8.8 4.8 7.2 7.2-7.2 7.2" />,
  plus: <path d="M12 4.8v14.4M4.8 12h14.4" />,
  minus: <path d="M4.8 12h14.4" />,
  heart: <path d="M12 20.4C7.2 16.8 3.6 13.6 3.6 9.7A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 8.4 3.1c0 3.9-3.6 7.1-8.4 10.7Z" />,
  instagram: <><rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" /><circle cx="12" cy="12" r="4.2" /><circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" /></>,
  facebook: <path d="M14.8 21v-8h2.8l.5-3.2h-3.3V7.6c0-.9.3-1.6 1.7-1.6h1.8V3.1c-.3 0-1.4-.1-2.7-.1-2.7 0-4.6 1.7-4.6 4.7v2.1H8V13h3v8h3.8Z" />,
  x: <path d="M4 3.6h4.6l4.4 6 5-6H20l-6.3 7.6L21 20.4h-4.6l-4.8-6.5-5.4 6.5H4.4l6.8-8.2L4 3.6Z" />,
  pinterest: <><path d="M12 3.2a8.8 8.8 0 0 0-3.2 17c-.1-1.4 0-3 .4-4.5l1.4-6.1s-.4-.8-.4-2c0-1.9 1.1-3.3 2.5-3.3 1.2 0 1.8.9 1.8 2 0 1.2-.8 3-1.2 4.7-.3 1.4.7 2.5 2 2.5 2.4 0 4.2-2.5 4.2-6.2 0-3.2-2.3-5.5-5.6-5.5-3.8 0-6.1 2.9-6.1 5.9 0 1.2.4 2.4 1 3 .1.1.1.2.1.4l-.4 1.5c0 .2-.2.2-.4.1-1.6-.7-2.5-2.8-2.5-4.5 0-3.7 2.7-7.1 7.8-7.1 4.1 0 7.3 2.9 7.3 6.8 0 4.1-2.5 7.3-6.1 7.3-1.2 0-2.3-.6-2.7-1.4l-.7 2.9c-.3 1.2-1.1 2.6-1.7 3.4A8.8 8.8 0 1 0 12 3.2Z" /></>,
  tiktok: <path d="M16.6 3.4c.4 2.6 1.8 4.2 4.4 4.3v3c-1.7.1-3.2-.4-4.4-1.3v6.2a5.9 5.9 0 1 1-5.9-5.9c.4 0 .7 0 1 .1v3.1a2.8 2.8 0 1 0 2 2.7V3.4h2.9Z" />,
  linkedin: <><path d="M6.4 9.4V20M6.4 4.2v.1M11 20v-6.1a3.1 3.1 0 0 1 6.2 0V20" /><circle cx="6.4" cy="6.4" r="1.4" fill="currentColor" stroke="none" /></>,
  youtube: <><rect x="2.8" y="6" width="18.4" height="12" rx="3.4" /><path d="m10.4 9.6 5 2.4-5 2.4V9.6Z" fill="currentColor" stroke="none" /></>,
  mic: <><rect x="9.2" y="3.4" width="5.6" height="10" rx="2.8" /><path d="M6 11.4a6 6 0 0 0 12 0M12 17.4v3.2M8.8 20.6h6.4" /></>,
  location: <><path d="M12 21s6.6-5.6 6.6-11a6.6 6.6 0 1 0-13.2 0C5.4 15.4 12 21 12 21Z" /><circle cx="12" cy="10" r="2.4" /></>,
  truck: <><path d="M3 6h11.4v10H3V6Zm11.4 3h3.4l2.6 3.2V16h-6" /><circle cx="7" cy="17.6" r="1.6" /><circle cx="16.8" cy="17.6" r="1.6" /></>,
  mail: <><rect x="3" y="5.4" width="18" height="13.2" rx="1.4" /><path d="m3.6 6.4 8.4 6.4 8.4-6.4" /></>,
};

export const ByIcon: React.FC<{
  name: ByIconName;
  size?: number | string;
  className?: string;
  strokeWidth?: number;
  filled?: boolean;
}> = ({ name, size = 20, className, strokeWidth = 1.35, filled = false }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill={filled ? "currentColor" : "none"}
    stroke={filled ? "none" : "currentColor"}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {paths[name]}
  </svg>
);

export const useByLocale = (fallback: ByLocale = "ar") => {
  const { locale } = useStorefrontLocale(fallback);
  const active: ByLocale = locale === "en" ? "en" : "ar";
  return { locale: active, isAr: active === "ar" };
};

export const useByHref = () => {
  const location = useLocation();
  return (route: string) =>
    route.startsWith("http") || route.startsWith("#") || route.startsWith("mailto:") || route.startsWith("tel:")
      ? route
      : buildStorefrontPath(location.pathname, route, location.search);
};

export const ByPrice: React.FC<{
  amount: number;
  currency?: string | null;
  locale: ByLocale;
  compare?: number;
  className?: string;
}> = ({ amount, currency = "EGP", locale, compare, className }) => {
  const safe = Number.isFinite(amount) ? amount : 0;
  const whole = Math.round(safe * 100) / 100;
  const [intPart, decPart] = whole.toFixed(2).split(".");
  const symbol = currency === "EGP" ? (locale === "en" ? "EGP" : "ج.م") : currency;
  return (
    <span className={`by-price ${className || ""}`} dir="ltr">
      {locale === "en" ? <span className="by-price__symbol">{symbol}</span> : null}
      <span className="by-price__int">{Number(intPart).toLocaleString("en-US")}</span>
      <sup className="by-price__dec">.{decPart}</sup>
      {locale === "ar" ? <span className="by-price__symbol">{symbol}</span> : null}
      {compare && compare > amount ? (
        <span className="by-price__compare">
          {locale === "en" ? <span className="by-price__symbol">{symbol}</span> : null}
          {Math.round(compare).toLocaleString("en-US")}
          <sup>.00</sup>
          {locale === "ar" ? <span className="by-price__symbol">{symbol}</span> : null}
        </span>
      ) : null}
    </span>
  );
};

export const ByStars: React.FC<{ rating?: number; count?: number; locale: ByLocale; className?: string }> = ({
  rating,
  count,
  locale,
  className,
}) => {
  if (!(Number(rating) > 0)) return null;
  return (
    <span className={`by-stars ${className || ""}`} aria-label={`${rating}/5`}>
      {[0, 1, 2, 3, 4].map((index) => (
        <ByIcon key={index} name="star" size={15} filled className={index < Math.round(Number(rating)) ? "is-on" : "is-off"} />
      ))}
      {typeof count === "number" ? (
        <span className="by-stars__count">
          {count.toLocaleString(locale === "en" ? "en-US" : "ar-EG")} {locale === "en" ? "reviews" : "تقييم"}
        </span>
      ) : null}
    </span>
  );
};

export const ByBrush: React.FC<{ className?: string; flip?: boolean }> = ({ className, flip }) => (
  <svg
    className={`by-brush ${className || ""}`}
    viewBox="0 0 220 18"
    preserveAspectRatio="none"
    aria-hidden="true"
    style={flip ? { transform: "scaleX(-1)" } : undefined}
  >
    <path d="M4 12C48 4 108 3 216 9" />
    <path d="M18 16C62 9 130 8 203 13" />
  </svg>
);

export const ByWordmark: React.FC<{ locale: ByLocale; white?: boolean; compact?: boolean }> = ({
  locale,
  white,
  compact,
}) => (
  <span className={`by-wordmark ${white ? "is-white" : ""} ${compact ? "is-compact" : ""}`}>
    <img src={white ? BY_BRAND.logoWhite : BY_BRAND.logo} alt="" />
    <span>{locale === "en" ? "BE YOURS" : "بي يورز"}</span>
  </span>
);

export const ByEllipse: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={`by-ellipse ${className || ""}`} viewBox="0 0 320 92" preserveAspectRatio="none" aria-hidden="true">
    <path d="M24 52C56 15 150 6 236 14c57 5 78 25 60 46-21 24-117 29-196 22C39 77 10 73 24 52Z" />
    <path d="M13 59c40-32 142-40 233-30 45 5 65 17 51 30" />
  </svg>
);

export const byScrollTo = (id: string) => {
  if (typeof document === "undefined") return;
  const el = document.getElementById(id);
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - 118;
  window.scrollTo({ top, behavior: "smooth" });
};

export const byPickText = byPick;
