import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import { buildStorefrontPath } from '../../../utils/paths';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../../preview/previewContext';
import '../../../sections/streamline/streamline.css';

const SocialIcon: React.FC<{ name: string }> = ({ name }) => {
  if (name === 'twitter' || name === 'x') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d="M17.7 3h3.1l-6.8 7.8L22 21h-6.3l-4.9-6.4L5.2 21H2l7.3-8.4L2.3 3h6.4l4.4 5.9L17.7 3Zm-1.1 16.1h1.7L7.4 4.8H5.6l11 14.3Z" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
};

const MailIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
    <rect x="2.5" y="5" width="19" height="14" rx="1" />
    <path d="m3 6 9 7 9-7" />
  </svg>
);

const PaymentIcons = () => (
  <ul className="inline-list payment-icons">
    <li className="icon--payment">
      <svg viewBox="0 0 38 24" role="img" aria-label="Visa">
        <rect width="38" height="24" rx="3" fill="#142fbd" />
        <text x="19" y="16" textAnchor="middle" fill="#fff" fontSize="9" fontFamily="Arial" fontWeight="700" fontStyle="italic">VISA</text>
      </svg>
    </li>
    <li className="icon--payment">
      <svg viewBox="0 0 38 24" role="img" aria-label="Mastercard">
        <rect width="38" height="24" rx="3" fill="#fff" stroke="#e5e5e5" />
        <circle cx="16" cy="12" r="6.5" fill="#eb001b" />
        <circle cx="23" cy="12" r="6.5" fill="#f79e1b" fillOpacity="0.9" />
      </svg>
    </li>
    <li className="icon--payment">
      <svg viewBox="0 0 38 24" role="img" aria-label="American Express">
        <rect width="38" height="24" rx="3" fill="#1f72cd" />
        <text x="19" y="15.5" textAnchor="middle" fill="#fff" fontSize="7" fontFamily="Arial" fontWeight="700">AMEX</text>
      </svg>
    </li>
    <li className="icon--payment">
      <svg viewBox="0 0 38 24" role="img" aria-label="PayPal">
        <rect width="38" height="24" rx="3" fill="#fff" stroke="#e5e5e5" />
        <text x="19" y="16" textAnchor="middle" fill="#003087" fontSize="8" fontFamily="Arial" fontWeight="700" fontStyle="italic">PayPal</text>
      </svg>
    </li>
    <li className="icon--payment">
      <svg viewBox="0 0 38 24" role="img" aria-label="Diners Club">
        <rect width="38" height="24" rx="3" fill="#fff" stroke="#e5e5e5" />
        <circle cx="19" cy="12" r="7" fill="#0079be" />
        <circle cx="19" cy="12" r="4" fill="#fff" />
      </svg>
    </li>
    <li className="icon--payment">
      <svg viewBox="0 0 38 24" role="img" aria-label="Discover">
        <rect width="38" height="24" rx="3" fill="#fff" stroke="#e5e5e5" />
        <text x="18" y="15" textAnchor="middle" fill="#231f20" fontSize="6" fontFamily="Arial" fontWeight="700">DISCOVER</text>
        <path d="M27 17c4-1 7-4 8-8v12H27z" fill="#f58220" />
      </svg>
    </li>
  </ul>
);

const FOOTER_LINKS = [
  { label: 'Contact', to: '/contact' },
  { label: 'About Us', to: '/shop' },
  { label: 'Certificate of Analysis', to: '/shop' },
  { label: 'Refund Policy', to: '/returns' },
  { label: 'Privacy Policy', to: '/privacy' },
  { label: 'Terms of Service', to: '/terms' },
];

export const StreamlineFooter: React.FC<{ controller: StorefrontFooterController }> = ({ controller }) => {
  const { theme, settings, location } = controller;
  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === 'marketplace';
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);
  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || 'USD';
  const socials = Object.entries(theme.footer?.socialLinks || {}).filter(([, value]) => Boolean(value));
  const copyright =
    theme.footer?.copyrightText || `© ${new Date().getFullYear()} Noir Atelier`;

  return (
    <div className="streamline-scope streamline-footer-wrap" data-animate_images="false" dir="ltr" lang="en">
      <footer className="streamline-footer site-footer text-center">
        <div className="site-footer__section site-footer__section--newsletter">
          <div className="page-width">
            <h2 className="h2">Join the core club</h2>
            <div className="rte rte--block">
              <p>Subscribe to our newsletter and get exclusive promotions directly to your inbox.</p>
            </div>
            {subscribed ? (
              <p className="rte rte--block">Thanks — you&apos;re on the list.</p>
            ) : (
              <form
                className="contact-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (email.trim()) setSubscribed(true);
                }}
              >
                <label className="hidden-label" htmlFor="streamline-newsletter-email">
                  Enter your email
                </label>
                <div className="newsletter-form-group">
                  <input
                    autoCapitalize="off"
                    className="newsletter-form-group__input"
                    id="streamline-newsletter-email"
                    name="contact[email]"
                    placeholder="Enter your email"
                    required
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                  <button
                    className="newsletter-form-group__submit"
                    name="commit"
                    title="Subscribe"
                    type="submit"
                    aria-label="Subscribe"
                  >
                    <span className="icon">
                      <MailIcon />
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        <div className="page-width">
          <div className="multi-selectors site-footer__section">
            <button type="button" className="faux-select disclosure__toggle">
              <span className="sl-flag" aria-hidden="true" />
              <span className="multi-picker__label">
                {isPreview ? 'United States (USD $)' : `Egypt (${currency})`}
              </span>
              <span className="icon-chevron-down" aria-hidden="true">
                <svg viewBox="0 0 28 16" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="m1.57 1.59 12.76 12.77L27.1 1.59" />
                </svg>
              </span>
            </button>
          </div>

          {socials.length > 0 ? (
            <div className="site-footer__section">
              <ul className="no-bullets inline-list social-icons footer__social">
                {socials.map(([name, url]) => (
                  <li key={name}>
                    <a href={String(url)} rel="noopener noreferrer" target="_blank" aria-label={name}>
                      <SocialIcon name={name} />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="site-footer__section">
            <ul className="no-bullets inline-list site-footer__linklist">
              {FOOTER_LINKS.map((link) => (
                <li key={link.label}>
                  <Link to={href(link.to)}>{link.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="site-footer__section">
            <PaymentIcons />
          </div>

          <div className="site-footer__section site-footer__copyright">
            <span>{copyright}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default StreamlineFooter;
