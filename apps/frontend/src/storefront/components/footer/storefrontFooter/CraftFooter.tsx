import React from "react";
import { Link } from "react-router-dom";
import type { StorefrontFooterController } from "./useStorefrontFooterController";
import "../../../sections/craft/craft.css";

const SOCIAL_PATHS: Record<string, React.ReactNode> = {
  facebook: (
    <path d="M14 8h2V5h-2c-2 0-3.4 1.4-3.4 3.4V10H8v3h2.6v8h3.2v-8h2.4l.4-3h-2.8V8.7c0-.5.3-.7.9-.7z" fill="currentColor" />
  ),
  instagram: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="17" cy="7" r="1" fill="currentColor" />
    </>
  ),
  whatsapp: (
    <path
      d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3zm0 2a7 7 0 0 1 5.7 11.1l-.3.4.5 1.8-1.9-.5-.4.2A7 7 0 1 1 12 5zm-3.1 3.4c-.2 0-.5.1-.7.4-.3.3-.9.9-.9 2s.9 2.3 1 2.5c.1.2 1.7 2.7 4.2 3.7 2.1.8 2.5.7 3 .6.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2 0-.1-.2-.2-.5-.4l-1.6-.8c-.2-.1-.4-.1-.6.1l-.8.9c-.1.2-.3.2-.5.1-.3-.1-1.2-.5-2.2-1.4-.8-.7-1.3-1.6-1.4-1.9-.1-.2 0-.4.1-.5l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.7-1.7c-.2-.4-.4-.4-.5-.4z"
      fill="currentColor"
    />
  ),
  twitter: (
    <path d="M18.9 4H21l-4.6 5.3L21.7 20h-4.2l-3.3-4.7L10 20H7.9l4.9-5.6L6.6 4h4.3l3 4.3L18.9 4zm-1.1 14.3h1.2L10.3 5.6H9l7.8 12.7z" fill="currentColor" />
  ),
  tiktok: (
    <path d="M15.5 4c.3 1.9 1.4 3.1 3.5 3.3v2.5c-1.3.1-2.5-.3-3.5-1v5.2c0 4.2-4.6 5.5-6.5 2.5-1.2-1.9-.5-5.2 3.2-5.4v2.7c-.3.1-.6.1-.9.2-1 .4-1 1.8-.3 2.4.9.7 2.4.2 2.4-1.3V4h2.1z" fill="currentColor" />
  ),
  youtube: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="3.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="m10.5 9.3 4.6 2.7-4.6 2.7V9.3z" fill="currentColor" />
    </>
  ),
};

const ChevronIcon: React.FC = () => (
  <svg viewBox="0 0 10 6" fill="none" aria-hidden="true">
    <path d="m1 1 4 4 4-4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const PaymentMark: React.FC<{ label: string; className?: string }> = ({ label, className }) => (
  <span className={`craft-pay ${className || ""}`.trim()}>{label}</span>
);

export const CraftFooter: React.FC<{ controller: StorefrontFooterController }> = ({
  controller,
}) => {
  const {
    theme,
    displayStoreName,
    footerDescriptionText,
    footerLinksData,
    footerContactRows,
    socialIcons,
    footerCopyrightText,
    legalLinks,
  } = controller;

  const groups = Array.isArray(footerLinksData) ? footerLinksData.slice(0, 2) : [];
  const themeGroups = Array.isArray(theme.footer?.navigation) ? theme.footer.navigation : [];
  const group0 = groups[0]?.links?.length
    ? groups[0]
    : Array.isArray(themeGroups[0]?.links)
      ? themeGroups[0]
      : undefined;
  const group1 = groups[1]?.links?.length
    ? groups[1]
    : Array.isArray(themeGroups[1]?.links)
      ? themeGroups[1]
      : undefined;
  const contactRows =
    footerContactRows.length > 0 ? footerContactRows : theme.footer?.contactRows || [];
  const descriptionText = footerDescriptionText || theme.footer?.description || "";
  const copyrightText = footerCopyrightText || theme.footer?.copyrightText || "";
  const socialEntries = Object.entries(socialIcons || {}).filter(([, url]) =>
    Boolean(url && String(url).trim()),
  );

  return (
    <footer dir={theme.direction} className="craft-footer">
      <div className="craft-footer__top">
        <div>
          <h2 className="craft-footer__heading">
            {group0?.title || `تعرف على ${displayStoreName}`}
          </h2>
          <ul className="craft-footer__links">
            {(group0?.links || []).map((link) => (
              <li key={`${link.label}-${link.to}`}>
                <Link to={link.to}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className="craft-footer__heading">رسالتنا</h2>
          <p className="craft-footer__text">{descriptionText}</p>
        </div>

        <div>
          <h2 className="craft-footer__heading">{group1?.title || "تواصل معنا"}</h2>
          <ul className="craft-footer__contact">
            {contactRows.map((row) => (
              <li key={`${row.label}-${row.value}`}>
                {row.href ? <a href={row.href}>{row.value}</a> : <span>{row.value}</span>}
              </li>
            ))}
            {legalLinks.slice(0, 3).map((link) => (
              <li key={`${link.label}-${link.to}`}>
                <Link to={link.to}>{link.label}</Link>
              </li>
            ))}
          </ul>
          {socialEntries.length > 0 ? (
            <div className="craft-footer__socials">
              {socialEntries.slice(0, 4).map(([key, url]) => (
                <a
                  key={key}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={key}
                >
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    {SOCIAL_PATHS[key.toLowerCase()] || (
                      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.5" />
                    )}
                  </svg>
                </a>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="craft-footer__bottom">
        <span className="craft-footer__locale">
          <span>مصر (ج.م)</span>
          <ChevronIcon />
        </span>
        <div className="craft-footer__payments" aria-label="وسائل الدفع">
          <PaymentMark label="VISA" />
          <PaymentMark label="MC" />
          <PaymentMark label="MEEZA" />
          <PaymentMark label="COD" />
        </div>
      </div>

      <div className="craft-footer__legal">
        <span>{copyrightText}</span>
        {legalLinks.length > 0 ? (
          <>
            {" · "}
            {legalLinks.map((link, index) => (
              <React.Fragment key={`${link.label}-${link.to}`}>
                {index > 0 ? " · " : null}
                <Link to={link.to}>{link.label}</Link>
              </React.Fragment>
            ))}
          </>
        ) : null}
      </div>
    </footer>
  );
};

export default CraftFooter;
