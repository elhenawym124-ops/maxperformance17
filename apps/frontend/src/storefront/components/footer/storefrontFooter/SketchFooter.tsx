import React from "react";
import { Link } from "react-router-dom";
import type { StorefrontFooterController } from "./useStorefrontFooterController";
import type { FooterContactRow } from "./footerTypes";
import { renderStorefrontSocialBrandIcon } from "./FooterSocialIcons";
import "../../../styles/academy-sketch.css";

interface SketchFooterProps {
  controller: StorefrontFooterController;
}

const isPhoneHref = (href?: string): boolean => Boolean(href && /^(tel:|https?:\/\/wa\.me)/i.test(href));

export const SketchFooter: React.FC<SketchFooterProps> = ({ controller }) => {
  const {
    theme,
    settings,
    displayStoreName,
    footerDescriptionText,
    footerCopyrightText,
    footerContactRows,
    socialIcons,
    footerLinksData,
    legalLinks,
    shouldForceDocumentNavigation,
  } = controller;

  const logoUrl =
    theme.header?.logoUrl ||
    (settings?.storefront?.settings?.["logoUrl"] as string | undefined) ||
    settings?.company?.logo ||
    null;

  const activeSocials = Object.entries(socialIcons).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string" && Boolean(entry[1].trim()),
  );

  const renderLink = (to: string, label: string) =>
    shouldForceDocumentNavigation || to.startsWith("/parent") ? (
      <a href={to}>{label}</a>
    ) : (
      <Link to={to}>{label}</Link>
    );

  return (
    <footer className="sk sk-footer" dir={theme.direction || "rtl"}>
      <div className="sk-wrap">
        <div className="sk-footer-top">
          <div>
            {logoUrl ? (
              <img src={logoUrl} alt={displayStoreName} className="sk-footer-logo" />
            ) : (
              <p className="sk-footer-brand">{displayStoreName}</p>
            )}
            {footerDescriptionText ? (
              <p className="sk-footer-desc">{footerDescriptionText}</p>
            ) : null}
            {activeSocials.length > 0 ? (
              <div className="sk-socials">
                {activeSocials.map(([social, url]) => (
                  <a
                    key={social}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social}
                    className="sk-social"
                  >
                    {renderStorefrontSocialBrandIcon(social) || social.slice(0, 2)}
                  </a>
                ))}
              </div>
            ) : null}
          </div>

          <div className="sk-footer-col">
            {footerLinksData.slice(0, 2).map((group) => (
              <div key={group.title}>
                <h3>{group.title}</h3>
                <ul>
                  {group.links.map((item) => (
                    <li key={item.to + item.label}>{renderLink(item.to, item.label)}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {footerContactRows.length > 0 ? (
            <div className="sk-footer-col">
              <h3>التواصل</h3>
              <div className="sk-footer-contact">
                {footerContactRows.map((row: FooterContactRow) => (
                  <div key={row.label + row.value}>
                    <span className="sk-footer-contact-label">{row.label}</span>
                    {row.href ? (
                      <a href={row.href}>
                        {isPhoneHref(row.href) ? (
                          <bdi dir="ltr" className="sk-num">
                            {row.value}
                          </bdi>
                        ) : (
                          row.value
                        )}
                      </a>
                    ) : (
                      <span>{row.value}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {footerCopyrightText || legalLinks.length > 0 ? (
          <div className="sk-footer-bottom">
            {footerCopyrightText ? <p>{footerCopyrightText}</p> : <span />}
            {legalLinks.length > 0 ? (
              <div className="sk-footer-legal">
                {legalLinks.map((item: { to: string; label: string }) => (
                  <span key={item.to + item.label}>{renderLink(item.to, item.label)}</span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </footer>
  );
};

export default SketchFooter;
