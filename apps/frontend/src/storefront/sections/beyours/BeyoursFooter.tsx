import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import type { StorefrontTheme } from "../../types/theme.types";
import { buildStorefrontPath } from "../../utils/paths";
import { BY_BRAND, byPick } from "./beyoursData";
import { ByIcon, useByLocale } from "./beyoursShared";
import "./beyours.css";

type BeyoursFooterProps = {
  controller: {
    theme: StorefrontTheme;
    displayStoreName?: string;
    displayLogoUrl?: string | null;
    footerCopyrightText?: string;
  };
};

const COLUMNS = [
  {
    title: { ar: "المتجر", en: "SHOP" },
    links: [
      { label: { ar: "د. إلوين ليز", en: "Dr. Elowen Liz" }, to: "/shop" },
      { label: { ar: "أوفيليا", en: "Ophelia" }, to: "/shop" },
      { label: { ar: "بوتيجور", en: "Boutijour" }, to: "/shop" },
      { label: { ar: "فيسبير", en: "Vesper" }, to: "/shop" },
      { label: { ar: "كل المنتجات", en: "All Products" }, to: "/shop" },
    ],
  },
  {
    title: { ar: "استكشفي", en: "EXPLORE" },
    links: [
      { label: { ar: "من نحن", en: "About Us" }, to: "/about" },
      { label: { ar: "الشروط والأحكام", en: "Terms of Service" }, to: "/terms" },
      { label: { ar: "سياسة الخصوصية", en: "Privacy Policy" }, to: "/privacy" },
      { label: { ar: "الشحن والاسترجاع", en: "Shipping & Returns" }, to: "/shipping" },
      { label: { ar: "الكوكيز", en: "Cookies" }, to: "/privacy" },
    ],
  },
  {
    title: { ar: "المزيد", en: "MORE" },
    links: [
      { label: { ar: "حسابي", en: "My Account" }, to: "/account" },
      { label: { ar: "الوظائف", en: "Careers" }, to: "/contact" },
      { label: { ar: "اتصلي بنا", en: "Contact" }, to: "/contact" },
      { label: { ar: "الأسئلة الشائعة", en: "FAQ" }, to: "/contact" },
      { label: { ar: "فروعنا", en: "Store locator" }, to: "/contact" },
    ],
  },
];

const SOCIAL = [
  { icon: "facebook" as const, href: "https://facebook.com", label: "Facebook" },
  { icon: "x" as const, href: "https://x.com", label: "X" },
  { icon: "pinterest" as const, href: "https://pinterest.com", label: "Pinterest" },
  { icon: "instagram" as const, href: "https://instagram.com", label: "Instagram" },
  { icon: "tiktok" as const, href: "https://tiktok.com", label: "TikTok" },
  { icon: "linkedin" as const, href: "https://linkedin.com", label: "LinkedIn" },
];

const PAYMENTS = ["VISA", "MC", "AMEX", "PAYPAL", "APPLE PAY", "SHOP PAY"];

export const BeyoursFooter: React.FC<BeyoursFooterProps> = ({ controller }) => {
  const { theme, footerCopyrightText } = controller;
  const location = useLocation();
  const { locale } = useByLocale((theme.defaultLocale as "ar" | "en") || "ar");
  const isAr = locale === "ar";
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);
  const [localeOpen, setLocaleOpen] = useState(false);

  const href = (to: string) => buildStorefrontPath(location.pathname, to, location.search);
  const copyright =
    locale === "en"
      ? "© 2026, Be Yours. All rights reserved."
      : footerCopyrightText || "© 2026، بي يورز. جميع الحقوق محفوظة.";

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
    setEmail("");
    window.setTimeout(() => setSubscribed(false), 4200);
  };

  return (
    <footer className="by-footer" dir={isAr ? "rtl" : "ltr"}>
      <div className="by-footer__grid">
        {COLUMNS.map((column) => (
          <nav className="by-footer__col" key={column.title.en} aria-label={byPick(column.title, locale)}>
            <h3>{byPick(column.title, locale)}</h3>
            {column.links.map((link) => (
              <a href={href(link.to)} key={link.label.en}>
                {byPick(link.label, locale)}
              </a>
            ))}
          </nav>
        ))}

        <div className="by-footer__benefits">
          <h3>{isAr ? "مزايا حصرية" : "EXCLUSIVE BENEFITS"}</h3>
          <form className="by-footer__newsletter" onSubmit={submit}>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={isAr ? "أدخلي بريدك الإلكتروني" : "Enter email here"}
              aria-label={isAr ? "البريد الإلكتروني" : "Email"}
              required
            />
            <button type="submit" aria-label={isAr ? "اشتراك" : "Subscribe"}>
              <ByIcon name={subscribed ? "check" : "arrow"} size={18} />
            </button>
          </form>
          <p>
            {subscribed
              ? isAr
                ? "تم الاشتراك — أهلاً بك في القائمة."
                : "You are on the list."
              : isAr
                ? "سجّلي في العضوية المجانية لتصلك العروض والأخبار والفعاليات."
                : "Apply for our free membership to receive exclusive deals, news, and events."}
          </p>
          <div className="by-footer__social">
            {SOCIAL.map((item) => (
              <a key={item.label} href={item.href} target="_blank" rel="noreferrer" aria-label={item.label}>
                <ByIcon name={item.icon} size={17} strokeWidth={1.5} />
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className="by-footer__bottom">
        <div className="by-footer__legal">
          <span>{copyright}</span>
          <span className="by-footer__sep">·</span>
          <a href={href("/privacy")}>{isAr ? "سياسة الاسترجاع" : "Refund policy"}</a>
        </div>
        <div className="by-footer__locale">
          <span className="by-footer__locale-label">{isAr ? "البلد/المنطقة" : "Country/region"}</span>
          <button type="button" onClick={() => setLocaleOpen((value) => !value)} aria-expanded={localeOpen}>
            <ByIcon name="globe" size={17} />
            <span>{isAr ? "مصر (ج.م)" : "Egypt (EGP)"}</span>
            <ByIcon name="chevronDown" size={12} strokeWidth={1.7} />
          </button>
          {localeOpen ? (
            <div className="by-footer__locale-pop">
              <span>{isAr ? "مصر (ج.م)" : "Egypt (EGP)"}</span>
              <span>{isAr ? "الإمارات (د.إ)" : "UAE (AED)"}</span>
            </div>
          ) : null}
        </div>
        <div className="by-footer__payments" aria-label={isAr ? "طرق الدفع" : "Payment methods"}>
          {PAYMENTS.map((payment) => (
            <span key={payment}>{payment}</span>
          ))}
        </div>
      </div>
      <div className="by-footer__wordmark" aria-hidden="true">
        <span>{BY_BRAND.name.en}</span>
      </div>
    </footer>
  );
};

export default BeyoursFooter;
