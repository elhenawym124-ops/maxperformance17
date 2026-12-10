import React, { useState } from "react";
import { Link } from "react-router-dom";
import type { StorefrontFooterController } from "../../components/footer/storefrontFooter/useStorefrontFooterController";
import { LF_MEDIA, LF_PAYMENT_STRIP } from "./luxuryFashionData";
import "./luxury-fashion.css";

const SOCIAL_MASKS: Record<string, string> = {
  facebook: `${LF_MEDIA}/products/1772931768518207801social-facebook-085aed.svg`,
  instagram: `${LF_MEDIA}/products/1772931768536101390social-instagram-eaf0fc.svg`,
  x: `${LF_MEDIA}/products/1772931768552184378social-twitter-71c1c4.svg`,
  twitter: `${LF_MEDIA}/products/1772931768552184378social-twitter-71c1c4.svg`,
  linkedin: `${LF_MEDIA}/products/1772931768536283260social-linkedin-df9771.svg`,
  tiktok: `${LF_MEDIA}/products/1772931768549267451social-tiktok-312619.svg`,
  youtube: `${LF_MEDIA}/products/1772931768562123847social-youtube-ab1f73.svg`,
  snapchat: `${LF_MEDIA}/products/1772931825496111313logo-snapchat-45e0b4.svg`,
  whatsapp: `${LF_MEDIA}/products/1779198419878752462whatsapp-263c99.svg`,
};

const ContactIcon: React.FC<{ name?: string }> = ({ name }) => {
  if (name === "mail") {
    return (
      <svg className="contact-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
        <rect x="2.5" y="4.5" width="19" height="15" rx="1.5" />
        <path d="m3 6 9 7 9-7" />
      </svg>
    );
  }
  if (name === "pin") {
    return (
      <svg className="contact-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z" />
        <circle cx="12" cy="10" r="3" />
      </svg>
    );
  }
  return (
    <svg className="contact-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
      <rect x="5" y="2" width="14" height="20" rx="2" />
      <path d="M12 18h.01" strokeLinecap="round" />
    </svg>
  );
};

const ArrowIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="email-signup__button-icon">
    <path d="M3.5 10h13M12.5 6l4 4-4 4" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const LuxuryFashionFooter: React.FC<{ controller: StorefrontFooterController }> = ({ controller }) => {
  const {
    theme,
    displayStoreName,
    footerCopyrightText,
    footerContactRows,
    socialIcons,
    footerLinksData,
    legalLinks,
  } = controller;
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);

  const socials = Object.entries(socialIcons || {}).filter(([, url]) => Boolean(url));
  const columns = footerLinksData && footerLinksData.length ? footerLinksData : [];
  const copyright = footerCopyrightText || `© ${new Date().getFullYear()} ${displayStoreName || "Luxury Fashion"}`;

  return (
    <div className="lf-theme">
      <footer className="ab-footer">
        <div className="ab-footer-inner">
          <div className="ab-footer-columns">
            {columns.map((group) => (
              <div className="ab-footer-col" key={group.title}>
                <h4 className="ab-footer-heading">{group.title}</h4>
                <ul className="ab-footer-links">
                  {group.links.map((link) => (
                    <li key={`${group.title}-${link.label}`}>
                      <Link to={link.to}>{link.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="ab-footer-subscribe-section">
            <h4 className="ab-footer-heading">Subscribe to Our Newsletter</h4>
            <form
              className="ab-footer-subscribe-form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (!email.trim()) return;
                setSubscribed(true);
                setEmail("");
              }}
            >
              <div className="ab-footer-input-wrapper">
                <input
                  type="email"
                  className="ab-footer-subscribe-input"
                  placeholder={subscribed ? "Thank you for subscribing" : "Email Address"}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
                <button type="submit" className="ab-footer-subscribe-btn" aria-label="Subscribe">
                  <ArrowIcon />
                </button>
              </div>
              <small className="ab-footer-email-error" aria-live="polite" />
            </form>
          </div>

          <div className="ab-footer-contact-info">
            <address className="ab-footer-contact">
              {footerContactRows.map((row, index) => {
                const content = (
                  <>
                    <ContactIcon name={row.key} />
                    <span dir={row.key === "phone" ? "ltr" : undefined}>{row.value}</span>
                  </>
                );
                return row.href ? (
                  <a key={`${row.value}-${index}`} href={row.href} className="ab-footer-contact-item">
                    {content}
                  </a>
                ) : (
                  <span key={`${row.value}-${index}`} className="ab-footer-contact-item">
                    {content}
                  </span>
                );
              })}
            </address>
          </div>

          <div className="ab-footer-brand-section">
            <Link to="/" className="ab-footer-logo">
              <img src={`${LF_MEDIA}/products/1778848434167892225-81af74.png`} alt={displayStoreName || "Luxury Fashion"} />
            </Link>
            {socials.length ? (
              <div className="ab-footer-social">
                <div className="ab-footer-social-icons">
                  {socials.map(([name, href]) => (
                    <a key={name} href={href} target="_blank" rel="noreferrer" aria-label={name}>
                      <span
                        className="ab-footer-social-img"
                        style={{
                          WebkitMaskImage: `url(${SOCIAL_MASKS[name] || SOCIAL_MASKS.instagram})`,
                          maskImage: `url(${SOCIAL_MASKS[name] || SOCIAL_MASKS.instagram})`,
                        }}
                      />
                    </a>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className="ab-footer-bottom">
            <p className="ab-footer-copy">{copyright}</p>
            <div className="ab-footer-payment">
              <img src={LF_PAYMENT_STRIP} alt="Accepted payment methods" />
            </div>
            {legalLinks.length ? (
              <p className="ab-footer-legal">
                {legalLinks.map((link, index) => (
                  <React.Fragment key={link.label}>
                    {index > 0 ? <span aria-hidden="true"> · </span> : null}
                    <Link to={link.to}>{link.label}</Link>
                  </React.Fragment>
                ))}
              </p>
            ) : null}
          </div>
        </div>
      </footer>
    </div>
  );
};

export { LuxuryFashionFooter };
