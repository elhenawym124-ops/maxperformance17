import React from "react";
import { Link, useLocation } from "react-router-dom";
import type { StorefrontTheme } from "../../types/theme.types";
import { useStorefrontLocale } from "../../i18n/useStorefrontLocale";
import { buildStorefrontPath } from "../../utils/paths";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { KD_BRAND, KD_FOOTER_LINKS, kdPick } from "./kadenceData";
import "./kadence.css";

type KadenceFooterProps = {
  controller: {
    theme: StorefrontTheme;
    displayStoreName?: string;
    displayLogoUrl?: string | null;
    footerCopyrightText?: string;
  };
};

const FacebookIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M13.5 21v-7h2.4l.4-2.8h-2.8V9.4c0-.8.2-1.4 1.4-1.4h1.5V5.5c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2H8v2.8h2.5v7h3Z" />
  </svg>
);
const XIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M17.7 3h3.1l-6.8 7.8L22 21h-6.3l-4.9-6.4L5.2 21H2l7.3-8.3L1.6 3h6.4l4.5 6L17.7 3Zm-1.1 16.2h1.7L7.3 4.7H5.5l11.1 14.5Z" />
  </svg>
);
const InstagramIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <rect x="4" y="4" width="16" height="16" rx="4.5" />
    <circle cx="12" cy="12" r="3.4" />
    <circle cx="17.2" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

export const KadenceFooter: React.FC<KadenceFooterProps> = ({ controller }) => {
  const { theme, displayLogoUrl, footerCopyrightText } = controller;
  const location = useLocation();
  const { locale } = useStorefrontLocale((theme.defaultLocale as "ar" | "en") || "ar");
  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === "marketplace";
  const logoUrl = isPreview
    ? theme.header?.logoUrl || KD_BRAND.logo
    : displayLogoUrl || theme.header?.logoUrl || KD_BRAND.logo;
  const copyright =
    locale === "en"
      ? "© 2026 Saddle Leather Goods — All rights reserved."
      : footerCopyrightText || "© 2026 سادل للجلود — جميع الحقوق محفوظة.";
  const social = theme.footer?.socialLinks || {};

  return (
    <div className="kd-theme kd-footer" dir={locale === "en" ? "ltr" : "rtl"}>
      <div className="kd-container kd-footer__top">
        <nav className="kd-footer__nav" aria-label={locale === "en" ? "Footer" : "روابط الفوتر"}>
          {KD_FOOTER_LINKS.map((item, index) => (
            <Link key={`${item.label.en}-${index}`} to={buildStorefrontPath(location.pathname, item.to, location.search)}>
              {kdPick(item.label, locale)}
            </Link>
          ))}
        </nav>

        <Link to={buildStorefrontPath(location.pathname, "/", location.search)} className="kd-footer__brand" aria-label={kdPick(KD_BRAND.name, locale)}>
          <img src={logoUrl} alt={kdPick(KD_BRAND.name, locale)} />
        </Link>

        <div className="kd-footer__social">
          {social.facebook ? (
            <a href={social.facebook} target="_blank" rel="noreferrer" aria-label="Facebook">
              <FacebookIcon />
            </a>
          ) : null}
          {social.twitter ? (
            <a href={social.twitter} target="_blank" rel="noreferrer" aria-label="X">
              <XIcon />
            </a>
          ) : null}
          {social.instagram ? (
            <a href={social.instagram} target="_blank" rel="noreferrer" aria-label="Instagram">
              <InstagramIcon />
            </a>
          ) : null}
        </div>
      </div>
      <div className="kd-footer__bottom">
        <p>{copyright}</p>
      </div>
    </div>
  );
};

export default KadenceFooter;
