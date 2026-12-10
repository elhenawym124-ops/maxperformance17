import React from "react";
import { Link } from "react-router-dom";
import type { useStorefrontFooterController } from "../../components/footer/storefrontFooter/useStorefrontFooterController";
import { buildStorefrontPath } from "../../utils/paths";
import { getStorefrontLocale } from "../../i18n";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { getGarderobeCopy } from "./garderobeData";
import "./garderobe.css";

const SocialIcon: React.FC<{ name: "facebook" | "instagram" | "x" | "mail" | "phone" }> = ({ name }) => {
  if (name === "facebook") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14 8.5h3V5.2h-3c-2.6 0-4.4 1.8-4.4 4.5v2.4H7v3.3h2.6V22h3.5v-6.6h3l.5-3.3h-3.5v-1.9c0-.9.4-1.7.9-1.7Z" />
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
  if (name === "x") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3.4 3.5h4.7l4.5 6.1 5-6.1h2.9l-6.7 8.1 7 9.4h-4.6l-4.9-6.6-5.4 6.6H3l7.2-8.8L3.4 3.5Zm2.2 1.7 11.7 15.7h1.5L7.1 5.2H5.6Z" />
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

interface Props {
  controller: ReturnType<typeof useStorefrontFooterController>;
}

const GarderobeFooter: React.FC<Props> = ({ controller }) => {
  const {
    theme,
    location,
    displayStoreName,
    footerDescriptionText,
    footerCopyrightText,
    footerContactRows,
    socialIcons,
  } = controller;
  const locale = getStorefrontLocale(location.search);
  const copy = getGarderobeCopy(locale);
  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === "marketplace";
  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);
  const socials = (socialIcons || (isPreview ? theme.footer?.socialLinks : {})) as Record<string, string>;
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
  const storeName = isPreview ? "Garderobe" : localizedStoreName || "Garderobe";
  const brandMark = (storeName || "G").trim().charAt(0).toUpperCase();
  const copyright = isPreview
    ? copy.copyright
    : locale === "en"
      ? copy.copyright
      : footerCopyrightText || copy.copyright;
  const description = isPreview
    ? copy.aboutText
    : locale === "en"
      ? copy.aboutText
      : footerDescriptionText || copy.aboutText;
  const previewContactRows = [
    { label: copy.footerPhone, value: theme.footer?.phoneText || "", href: theme.footer?.phoneText ? `tel:${theme.footer.phoneText}` : undefined },
    { label: "Email", value: theme.footer?.emailText || "", href: theme.footer?.emailText ? `mailto:${theme.footer.emailText}` : undefined },
    { label: locale === "ar" ? "العنوان" : "Studio", value: copy.footerAddress },
  ];
  const contactRows = isPreview
    ? previewContactRows
    : (footerContactRows?.length ? footerContactRows : previewContactRows);

  return (
    <footer className="garderobe-scope site-footer garderobe-footer">
      <div className="container">
        <div className="footer__grid">
          <div className="footer__col footer__col--about">
            <h2 className="footer__title">{copy.footerAbout}</h2>
            <p>{description}</p>
            <p>{copy.aboutText2}</p>
            <div className="footer__socials">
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
              {socials.twitter ? (
                <a href={socials.twitter} target="_blank" rel="noreferrer" aria-label="X">
                  <SocialIcon name="x" />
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

          <div className="footer__col">
            <h2 className="footer__title">{copy.footerAccount}</h2>
            <ul className="footer__links">
              {copy.footerAccountLinks.map((item) => (
                <li key={item.label}>
                  <Link to={href(item.to)}>{item.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="footer__col">
            <h2 className="footer__title">{copy.footerShipping}</h2>
            <ul className="footer__links">
              {copy.footerShippingLinks.map((item) => (
                <li key={item.label}>
                  <Link to={href(item.to)}>{item.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="footer__col">
            <h2 className="footer__title">{copy.footerContact}</h2>
            <ul className="footer__contact">
              {contactRows.map((row) => {
                const label =
                  locale === "en"
                    ? row.href?.startsWith("tel:")
                      ? "Phone"
                      : row.href?.startsWith("mailto:")
                        ? "Email"
                        : "Studio"
                    : row.label;
                return (
                  <li key={`${row.label}-${row.value}`}>
                    <span>{label}:</span>{" "}
                    {row.href ? <a href={row.href}>{row.value}</a> : row.value}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className="footer__brand">
          <Link className="brand brand--footer" to={href("/")} aria-label={`${storeName} — home`}>
            <span className="brand__mark" aria-hidden="true">
              {brandMark}
            </span>
            <span className="brand__word">{storeName}</span>
          </Link>
        </div>

        <div className="footer__bottom">
          <p>{copyright}</p>
          <p className="footer__mini">
            {locale === "ar"
              ? "أزياء تحريرية بلمسة هادئة — قطع تعيش معك."
              : "A considered edit of elevated essentials."}
          </p>
        </div>
      </div>
    </footer>
  );
};

export default GarderobeFooter;
