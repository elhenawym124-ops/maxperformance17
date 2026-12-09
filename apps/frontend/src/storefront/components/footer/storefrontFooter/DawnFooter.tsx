import React, { useState } from "react";
import { Link } from "react-router-dom";
import type { StorefrontFooterController } from "./useStorefrontFooterController";
import "../../../sections/dawn/dawn.css";

const SOCIAL_PATHS: Record<string, React.ReactNode> = {
  facebook: (
    <path
      d="M14 8h2V5h-2c-2 0-3.4 1.4-3.4 3.4V10H8v3h2.6v8h3.2v-8h2.4l.4-3h-2.8V8.7c0-.5.3-.7.9-.7z"
      fill="currentColor"
    />
  ),
  instagram: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="17" cy="7" r="1" fill="currentColor" />
    </>
  ),
  youtube: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="3.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="m10.5 9.3 4.6 2.7-4.6 2.7V9.3z" fill="currentColor" />
    </>
  ),
  tiktok: (
    <path
      d="M15.5 4c.3 1.9 1.4 3.1 3.5 3.3v2.5c-1.3.1-2.5-.3-3.5-1v5.2c0 4.2-4.6 5.5-6.5 2.5-1.2-1.9-.5-5.2 3.2-5.4v2.7c-.3.1-.6.1-.9.2-1 .4-1 1.8-.3 2.4.9.7 2.4.2 2.4-1.3V4h2.1z"
      fill="currentColor"
    />
  ),
  twitter: (
    <path
      d="M18.9 4H21l-4.6 5.3L21.7 20h-4.2l-3.3-4.7L10 20H7.9l4.9-5.6L6.6 4h4.3l3 4.3L18.9 4zm-1.1 14.3h1.2L10.3 5.6H9l7.8 12.7z"
      fill="currentColor"
    />
  ),
  whatsapp: (
    <path
      d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3zm0 2a7 7 0 0 1 5.7 11.1l-.3.4.5 1.8-1.9-.5-.4.2A7 7 0 1 1 12 5zm-3.1 3.4c-.2 0-.5.1-.7.4-.3.3-.9.9-.9 2s.9 2.3 1 2.5c.1.2 1.7 2.7 4.2 3.7 2.1.8 2.5.7 3 .6.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2 0-.1-.2-.2-.5-.4l-1.6-.8c-.2-.1-.4-.1-.6.1l-.8.9c-.1.2-.3.2-.5.1-.3-.1-1.2-.5-2.2-1.4-.8-.7-1.3-1.6-1.4-1.9-.1-.2 0-.4.1-.5l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.7-1.7c-.2-.4-.4-.4-.5-.4z"
      fill="currentColor"
    />
  ),
};

const Chevron: React.FC = () => (
  <svg viewBox="0 0 10 6" fill="none" aria-hidden="true">
    <path d="m1 1 4 4 4-4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Arrow: React.FC = () => (
  <svg viewBox="0 0 20 14" fill="none" aria-hidden="true">
    <path d="M1 7h17M12 1l6 6-6 6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const DawnFooter: React.FC<{ controller: StorefrontFooterController }> = ({
  controller,
}) => {
  const {
    theme,
    footerDescriptionText,
    footerLinksData,
    socialIcons,
    footerCopyrightText,
    legalLinks,
  } = controller;

  const [subscribed, setSubscribed] = useState(false);

  const themeGroups = Array.isArray(theme.footer?.navigation) ? theme.footer.navigation : [];
  const runtimeGroups = Array.isArray(footerLinksData) ? footerLinksData : [];

  const groups = [0, 1]
    .map((index) => {
      const runtime = runtimeGroups[index];
      if (runtime?.links?.length) return runtime;
      return themeGroups[index];
    })
    .filter(Boolean);

  const description =
    footerDescriptionText ||
    theme.footer?.description ||
    "جودة في الخامات، تصميم مدروس، وحرفية بتدوم.";

  const socialEntries = Object.entries(socialIcons || {}).filter(([, url]) =>
    Boolean(url && String(url).trim()),
  );
  const socialFallback = Object.entries(theme.footer?.socialLinks || {}).filter(([, url]) =>
    Boolean(url && String(url).trim()),
  );
  const socials = socialEntries.length ? socialEntries : socialFallback;

  const copyright =
    footerCopyrightText ||
    theme.footer?.copyrightText ||
    `© ${new Date().getFullYear()}، ${theme.header?.brandName || "MONO"}. كل الحقوق محفوظة.`;

  return (
    <footer className="dawn-footer" dir={theme.direction}>
      <div className="dawn-wrap">
        <div className="dawn-footer__columns">
          {groups.map((group, index) => (
            <div key={`${group?.title || index}`}>
              <h2 className="dawn-footer__heading">{group?.title}</h2>
              <ul className="dawn-footer__links">
                {(group?.links || []).map((link) => (
                  <li key={`${link.label}-${link.to}`}>
                    <Link to={link.to}>{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div>
            <h2 className="dawn-footer__heading">رسالتنا</h2>
            <p className="dawn-footer__mission">{description}</p>
          </div>
        </div>

        <div className="dawn-footer__newsletter-row">
          <div className="dawn-footer__newsletter">
            <h2 className="dawn-footer__heading" style={{ marginBottom: 0 }}>
              اشترك في بريدنا
            </h2>
            {subscribed ? (
              <p className="dawn-footer__done">تم الاشتراك — شكرًا ليك.</p>
            ) : (
              <form
                className="dawn-footer__form"
                onSubmit={(event) => {
                  event.preventDefault();
                  setSubscribed(true);
                }}
              >
                <input
                  className="dawn-footer__input"
                  type="email"
                  required
                  placeholder="البريد الإلكتروني"
                  aria-label="البريد الإلكتروني"
                />
                <button type="submit" className="dawn-footer__submit" aria-label="اشترك">
                  <Arrow />
                </button>
              </form>
            )}
          </div>

          {socials.length > 0 ? (
            <div className="dawn-footer__socials" aria-label="حسابات التواصل">
              {socials.slice(0, 5).map(([key, url]) => (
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

        <div className="dawn-footer__divider" />

        <div className="dawn-footer__bottom">
          <span className="dawn-footer__locale">
            <span>مصر | ج.م</span>
            <Chevron />
          </span>
          <div className="dawn-footer__payments" aria-label="وسائل الدفع">
            <span className="dawn-pay dawn-pay--visa">VISA</span>
            <span className="dawn-pay dawn-pay--mc">MC</span>
            <span className="dawn-pay dawn-pay--meeza">MEEZA</span>
            <span className="dawn-pay dawn-pay--cod">COD</span>
            <span className="dawn-pay dawn-pay--instapay">INSTAPAY</span>
          </div>
        </div>

        <div className="dawn-footer__legal">
          <span>{copyright}</span>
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
      </div>
    </footer>
  );
};

export default DawnFooter;
