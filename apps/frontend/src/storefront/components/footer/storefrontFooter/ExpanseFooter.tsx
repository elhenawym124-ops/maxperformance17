import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import type { FooterContactRow } from './footerTypes';
import { useStorefrontLocale } from '../../../i18n/useStorefrontLocale';
import {
  expanseCopy,
  EXPANSE_FOOTER_PROMOS,
  EXPANSE_SECTION_COPY,
} from '../../../sections/expanse/expanseContent';
import { ExpanseIcon } from '../../../sections/expanse/ExpanseShared';
import '../../../sections/expanse/expanse.css';

interface ExpanseFooterProps {
  controller: StorefrontFooterController;
}

const PAYMENT_BADGES = ['VISA', 'Mastercard', 'Meeza', 'InstaPay', 'Cash'];

const SOCIAL_GLYPHS: Record<string, React.ReactNode> = {
  facebook: (
    <path
      d="M14 8.5h2.5V5.5H14c-2.2 0-4 1.8-4 4v2H7.5v3H10v6h3v-6h2.5l.5-3H13v-2c0-.8.4-1.5 1-1.5Z"
      fill="currentColor"
      stroke="none"
    />
  ),
  instagram: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4.2" fill="none" stroke="currentColor" />
      <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" />
      <circle cx="17" cy="7" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  pinterest: (
    <>
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" />
      <path d="M10.2 17.5c.4-1.5.9-3.3 1.2-4.7.2.4.8.8 1.5.8 1.8 0 3-1.6 3-3.6 0-1.9-1.5-3.3-3.6-3.3-2.5 0-4.1 1.8-4.1 3.8 0 1.2.5 2.1 1.2 2.5" fill="none" stroke="currentColor" />
    </>
  ),
  tiktok: (
    <path
      d="M14 4c.4 2.2 1.8 3.5 4 3.8v2.7c-1.4 0-2.7-.4-4-1.2v5.6a5 5 0 1 1-4.3-4.9v2.8a2.2 2.2 0 1 0 1.6 2.1V4H14Z"
      fill="currentColor"
      stroke="none"
    />
  ),
  twitter: (
    <path d="M5 5l14 14M19 5 5 19" fill="none" stroke="currentColor" strokeWidth="2" />
  ),
  x: (
    <path d="M5 5l14 14M19 5 5 19" fill="none" stroke="currentColor" strokeWidth="2" />
  ),
  whatsapp: (
    <>
      <path d="M20 12a8 8 0 0 1-11.8 7L4 20l1.1-4A8 8 0 1 1 20 12Z" fill="none" stroke="currentColor" />
      <path d="M9.2 9.6c.2 2.6 2.6 5 5.2 5.2l1-1.3-1.6-.8-.8.8c-.9-.4-1.7-1.2-2.1-2.1l.8-.8-.8-1.6-1.7 1Z" fill="currentColor" stroke="none" />
    </>
  ),
};

const SocialGlyph: React.FC<{ network: string }> = ({ network }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {SOCIAL_GLYPHS[network.toLowerCase()] || (
      <text x="12" y="16" textAnchor="middle" fontSize="10" fill="currentColor" stroke="none">
        {network.slice(0, 1).toUpperCase()}
      </text>
    )}
  </svg>
);

export const ExpanseFooter: React.FC<ExpanseFooterProps> = ({ controller }) => {
  const {
    isMinimal,
    footerLinksData,
    legalLinks,
    footerContactRows,
    socialIcons,
    footerCopyrightText,
    displayStoreName,
    theme,
  } = controller;
  const { locale, isRtl } = useStorefrontLocale(controller.theme.defaultLocale);
  const isPreview = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).has('previewTheme');
  const contactRows: FooterContactRow[] = isPreview && theme.footer?.contactRows?.length
    ? theme.footer.contactRows
    : footerContactRows;
  const copyrightText = isPreview && theme.footer?.copyrightText
    ? theme.footer.copyrightText
    : footerCopyrightText;
  const legalLinksLocal: Array<{ label: string; to: string }> = legalLinks || [];
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const copy = (key: keyof typeof EXPANSE_SECTION_COPY) =>
    expanseCopy(EXPANSE_SECTION_COPY[key], locale);

  if (isMinimal) return null;

  const socialEntries = Object.entries(socialIcons || {}).filter(
    ([, url]) => typeof url === 'string' && url.trim(),
  ) as Array<[string, string]>;

  return (
    <div className="expanse-theme" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="ex-footer-promos-wrap">
        <div className="ex-footer-promos">
          {EXPANSE_FOOTER_PROMOS.map((promo) => (
            <div
              key={promo.title.en}
              className={`ex-footer-promo tone-${promo.tone}`}
            >
              <img src={promo.image} alt="" loading="lazy" decoding="async" />
              <h3 className="ex-footer-promo-title">{expanseCopy(promo.title, locale)}</h3>
              <p className="ex-footer-promo-text">
                {expanseCopy(promo.description, locale)}
              </p>
              <Link className="ex-footer-promo-cta" to={promo.href}>
                {expanseCopy(promo.cta, locale)}
              </Link>
            </div>
          ))}
        </div>
      </div>

      <footer className="ex-footer">
        <div className="ex-footer-inner">
          <div className="ex-footer-newsletter">
            <div className="ex-footer-newsletter-copy">
              <h3 className="ex-footer-newsletter-title">
                {locale === 'en'
                  ? 'Subscribe today and get 10% off your first purchase'
                  : 'اشتركي النهاردة ووفري 10% على أول طلب'}
              </h3>
              {subscribed ? (
                <span className="ex-footer-newsletter-success">
                  {locale === 'en' ? 'Thanks for subscribing.' : 'تم الاشتراك، شكراً ليكي.'}
                </span>
              ) : null}
            </div>
            <form
              className="ex-footer-newsletter-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (!email.trim()) return;
                setSubscribed(true);
                setEmail('');
              }}
            >
              <input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={locale === 'en' ? 'Enter your email' : 'بريدك الإلكتروني'}
                aria-label={locale === 'en' ? 'Email address' : 'البريد الإلكتروني'}
              />
              <button type="submit" className="ex-btn">
                {locale === 'en' ? 'Subscribe' : 'اشتركي'}
              </button>
            </form>
          </div>
          <div className="ex-footer-columns">
            {footerLinksData.map((group) => (
              <div className="ex-footer-col" key={group.title}>
                <h3 className="ex-footer-col-title">{group.title}</h3>
                {group.links.map((link) => (
                  <Link key={`${link.to}-${link.label}`} to={link.to}>
                    {link.label}
                  </Link>
                ))}
              </div>
            ))}

            <div className="ex-footer-col">
              <h3 className="ex-footer-col-title">{copy('footerContact')}</h3>
              {contactRows.length ? (
                contactRows.map((row) => (
                  <div className="ex-footer-contact-row" key={`${row.label}-${row.value}`}>
                    {row.href ? (
                      <a href={row.href}>
                        {row.label}: {row.value}
                      </a>
                    ) : (
                      <span>
                        {row.label}: {row.value}
                      </span>
                    )}
                  </div>
                ))
              ) : (
                <span className="ex-footer-contact-row">
                  {displayStoreName}
                </span>
              )}
              <div className="ex-footer-socials">
                {socialEntries.map(([network, url]) => (
                  <a
                    key={network}
                    href={url}
                    target="_blank"
                    rel="noreferrer noopener"
                    aria-label={network}
                  >
                    <SocialGlyph network={network} />
                  </a>
                ))}
              </div>
            </div>
          </div>

          <div className="ex-footer-bottom">
            <div className="ex-footer-bottom-left">
              <span>{copy('footerAccept')}</span>
              <div className="ex-payment-badges">
                {PAYMENT_BADGES.map((badge) => (
                  <span className="ex-payment-badge" key={badge}>
                    {badge}
                  </span>
                ))}
              </div>
              <label className="ex-footer-currency">
                <ExpanseIcon name="globe" size={14} />
                <span>{copy('footerCurrency')}</span>
                <select defaultValue="EGP" aria-label={copy('footerCurrency')}>
                  <option value="EGP">EGP — ج.م</option>
                </select>
              </label>
            </div>
            <div className="ex-footer-legal">
              <span>{copyrightText || `© ${new Date().getFullYear()} ${displayStoreName}`}</span>
              {legalLinksLocal.map((link) => (
                <Link key={`${link.to}-${link.label}`} to={link.to}>
                  {link.label}
                </Link>
              ))}
              <span>{copy('poweredBy')}</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default ExpanseFooter;
