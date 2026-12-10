import React, { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import type { StorefrontFooterController } from "../../components/footer/storefrontFooter/useStorefrontFooterController";
import { useStorefrontLocale } from "../../i18n";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { buildStorefrontPath } from "../../utils/paths";
import { Icon } from "./OceanwpStoreIcon";
import {
  OWS_BLOG_POSTS,
  OWS_COPY,
  OWS_SOCIAL_ORDER,
  OWS_TAGS,
  type OwsLocale,
} from "./oceanwpStoreData";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import "./oceanwp-store.css";
import "./oceanwp-store.extra.css";

export const OceanwpStoreFooter: React.FC<{ controller: StorefrontFooterController }> = ({ controller }) => {
  const {
    theme,
    displayStoreName,
    footerCopyrightText,
    footerContactRows,
    socialIcons,
    legalLinks,
  } = controller as StorefrontFooterController & { settings?: any };
  const location = useLocation();
  const { locale } = useStorefrontLocale(theme.defaultLocale);
  const { settings } = useStorefrontSettings();
  const copy = OWS_COPY[locale as OwsLocale];
  const isPreview =
    resolvePreviewThemeId(location.search) === theme.id &&
    resolvePreviewSource(location.search) === "marketplace";

  const phoneRow = (footerContactRows || []).find((row: any) => /phone|هاتف|هوت|موبايل/i.test(`${row.label} ${(row as any).key}`));
  const emailRow = (footerContactRows || []).find((row: any) => /email|بريد|ميل/i.test(`${row.label} ${(row as any).key}`));
  const addressRow = (footerContactRows || []).find((row: any) => /address|عنوان|pin/i.test(`${row.label} ${(row as any).key}`));

  const socials = useMemo(() => {
    const configured = (socialIcons || {}) as Record<string, string>;
    return OWS_SOCIAL_ORDER.map((name) => ({
      name,
      url: configured[name] || configured[name === "x" ? "twitter" : name] || "#",
    })).filter((item) => item.url);
  }, [socialIcons]);

  const storeLinks = [
    { label: copy.footer.women, to: "/shop?category=women" },
    { label: copy.footer.men, to: "/shop?category=men" },
    { label: copy.footer.brands, to: "/shop" },
    { label: copy.footer.latest, to: "/shop?sort=latest" },
  ];

  const usefulLinks = [
    { label: copy.footer.about, to: "/about" },
    { label: copy.footer.contactUs, to: "/contact" },
    { label: copy.footer.terms, to: "/terms" },
    { label: copy.footer.faq, to: "/contact" },
  ];

  const copyright = isPreview
    ? copy.footer.copyright
    : footerCopyrightText || `© ${new Date().getFullYear()} ${displayStoreName || ""}`;
  const year = new Date().getFullYear();
  const storeWebsite =
    (settings as any)?.company?.customDomain ||
    (settings as any)?.storefront?.settings?.storeName ||
    displayStoreName;

  const contact = {
    text: isPreview ? copy.footer.contactText : (theme.footer?.description || copy.footer.contactText),
    address: isPreview ? "Street Name, FL 54785" : addressRow?.value || (theme.footer as any)?.addressText || "",
    phone: isPreview ? "621-254-2147" : phoneRow?.value || (theme.footer as any)?.phoneText || "",
    email: isPreview ? "contact@support.com" : emailRow?.value || (theme.footer as any)?.emailText || "",
    website: isPreview ? "yourwebsite.com" : String(storeWebsite || ""),
  };

  return (
    <div className="ows-theme ows-footer-shell" dir={locale === "ar" ? "rtl" : "ltr"}>
      <div id="footer-callout" className="footer-callout">
        <div className="container footer-callout__inner">
          <div className="callout-item">
            <Icon name="globe" />
            <p className="callout-item__text">{copy.callout[0]}</p>
          </div>
          <div className="callout-item">
            <Icon name="plane" />
            <p className="callout-item__text">{copy.callout[1]}</p>
          </div>
          <div className="callout-item">
            <Icon name="card" />
            <p className="callout-item__text">{copy.callout[2]}</p>
          </div>
          <div className="callout-item">
            <Icon name="star" />
            <p className="callout-item__text">{copy.callout[3]}</p>
          </div>
        </div>
      </div>
      <footer className="site-footer">
        <div className="container footer-widgets">
          <div className="footer-widget">
            <h4 className="widget-title">{copy.footer.contact}</h4>
            <ul className="contact-list">
              <li className="text">{contact.text}</li>
              <li>
                <span className="icon-box"><Icon name="pin" /></span>
                <div>
                  <span className="label">{copy.footer.address}</span>
                  <span className="value">{contact.address || "—"}</span>
                </div>
              </li>
              <li>
                <span className="icon-box"><Icon name="phone" /></span>
                <div>
                  <span className="label">{copy.footer.phone}</span>
                  <a className="value" href={`tel:${String(contact.phone).replace(/[^\d+]/g, "")}`}>{contact.phone || "—"}</a>
                </div>
              </li>
              <li>
                <span className="icon-box"><Icon name="mail" /></span>
                <div>
                  <span className="label">{copy.footer.email}</span>
                  <a className="value" href={`mailto:${contact.email}`}>{contact.email || "—"}</a>
                </div>
              </li>
              <li>
                <span className="icon-box"><Icon name="link" /></span>
                <div>
                  <span className="label">{copy.footer.website}</span>
                  <span className="value">{contact.website || "—"}</span>
                </div>
              </li>
            </ul>
          </div>

          <div className="footer-widget">
            <h4 className="widget-title">{copy.footer.recentPosts}</h4>
            <ul className="footer-recent">
              {OWS_BLOG_POSTS.map((post) => (
                <li key={post.title.en}>
                  <Link className="footer-recent__thumb" to={buildStorefrontPath(location.pathname, "/shop", location.search)}>
                    <img src={post.thumb} alt="" loading="lazy" />
                  </Link>
                  <div>
                    <Link className="footer-recent__title" to={buildStorefrontPath(location.pathname, "/shop", location.search)}>
                      {locale === "ar" ? post.title.ar : post.title.en}
                    </Link>
                    <div className="footer-recent__meta">
                      {post.date} / {post.comments} {locale === "ar" ? "تعليقات" : "Comments"}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="footer-widget">
            <h4 className="widget-title">{copy.footer.store}</h4>
            <ul className="footer-links">
              {storeLinks.map((link) => (
                <li key={link.label}>
                  <Link to={buildStorefrontPath(location.pathname, link.to, location.search)}>{link.label}</Link>
                </li>
              ))}
            </ul>
            <h4 className="widget-title widget-title--gap">{copy.footer.usefulLinks}</h4>
            <ul className="footer-links">
              {usefulLinks.map((link) => (
                <li key={link.label}>
                  <Link to={buildStorefrontPath(location.pathname, link.to, location.search)}>{link.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="footer-widget">
            <h4 className="widget-title">{copy.footer.tags}</h4>
            <div className="footer-tags">
              {OWS_TAGS.map((tag) => (
                <Link
                  key={tag}
                  to={buildStorefrontPath(
                    location.pathname,
                    `/shop?category=${encodeURIComponent(tag.toLowerCase())}`,
                    location.search,
                  )}
                >
                  {tag}
                </Link>
              ))}
            </div>
            <h4 className="widget-title widget-title--gap">{copy.footer.followUs}</h4>
            <div className="footer-social" aria-label="Social links">
              {socials.map((social) => (
                <a
                  key={social.name}
                  href={social.url}
                  target={social.url === "#" ? undefined : "_blank"}
                  rel="noreferrer"
                  aria-label={social.name}
                  title={social.name}
                >
                  <Icon name={social.name} />
                </a>
              ))}
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <div className="container footer-bottom__inner">
            <div className="footer-credit">{copyright.replace("2026", String(year))}</div>
            <ul className="footer-menu">
              {(legalLinks || []).length ? (
                legalLinks.map((link: any) => (
                  <li key={`${link.label}-${link.to}`}>
                    <Link to={buildStorefrontPath(location.pathname, link.to, location.search)}>{link.label}</Link>
                  </li>
                ))
              ) : (
                <>
                  <li><Link to={buildStorefrontPath(location.pathname, "/about", location.search)}>{copy.footer.aboutUs}</Link></li>
                  <li><Link to={buildStorefrontPath(location.pathname, "/contact", location.search)}>{copy.footer.contactUs}</Link></li>
                  <li><Link to={buildStorefrontPath(location.pathname, "/terms", location.search)}>{copy.footer.terms}</Link></li>
                  <li><Link to={buildStorefrontPath(location.pathname, "/privacy", location.search)}>{copy.footer.privacy}</Link></li>
                </>
              )}
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
};
