import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { buildStorefrontPath } from '../../../utils/paths';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import '../../../sections/floril/floril.css';

const SendIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M21 3 3 10.5l7 2.5 2.5 7L21 3Z" />
    <path d="m10 13 5.5-5.5" />
  </svg>
);

const TwitterIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M22 5.9c-.7.3-1.5.5-2.3.6.8-.5 1.5-1.3 1.8-2.3-.8.5-1.7.8-2.6 1A4.1 4.1 0 0 0 12 8.2c0 .3 0 .6.1.9A11.6 11.6 0 0 1 3.6 4.7a4.1 4.1 0 0 0 1.3 5.5c-.7 0-1.3-.2-1.9-.5v.1c0 2 1.4 3.7 3.3 4.1-.6.2-1.2.2-1.8.1a4.1 4.1 0 0 0 3.8 2.9A8.2 8.2 0 0 1 2 18.6a11.6 11.6 0 0 0 6.3 1.8c7.5 0 11.7-6.3 11.7-11.7v-.5c.8-.6 1.5-1.3 2-2.3Z" />
  </svg>
);

const DribbbleIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M5 7.5c4.4 3.7 8.2 8.8 9.6 13.6M8.4 3.3c2.6 3.9 4.7 9.5 4.8 16.5M3.2 13.6c4.8-1.6 10.6-1.9 17.2-.5" />
  </svg>
);

const BehanceIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8.3 6H2.5v12h6c2.8 0 4.7-1.3 4.7-3.6 0-1.7-.9-2.8-2.3-3.2 1.1-.4 1.8-1.4 1.8-2.7C12.7 6.8 11 6 8.3 6Zm-.5 4.6H5v-2.4h2.7c1.1 0 1.7.4 1.7 1.2 0 .8-.7 1.2-1.6 1.2Zm.3 5H5v-2.7h3c1.3 0 1.9.5 1.9 1.3 0 .9-.7 1.4-1.8 1.4ZM18.2 9c-2.6 0-4.3 1.8-4.3 4.4 0 2.6 1.7 4.5 4.4 4.5 2 0 3.4-1.1 3.9-2.9h-2.2c-.3.6-.8.9-1.6.9-1 0-1.7-.5-1.9-1.6h5.8v-.7c0-2.7-1.6-4.6-4.1-4.6Zm-1.7 3.6c.2-1 .8-1.6 1.7-1.6.9 0 1.5.5 1.7 1.6h-3.4ZM15.2 6.6h4.9V7.9h-4.9V6.6Z" />
  </svg>
);

const InstagramIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
    <circle cx="12" cy="12" r="3.8" />
    <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
  </svg>
);

const FLORIL_FOOTER_FALLBACK = [
  {
    title: 'INFORMATION',
    links: [
      { label: 'Help', to: '/contact' },
      { label: 'Track Order', to: '/contact' },
      { label: 'Delivery & Returns', to: '/contact' },
      { label: '10% Student Discount', to: '/contact' },
    ],
  },
  {
    title: 'About us',
    links: [
      { label: 'Help Center', to: '/contact' },
      { label: 'Store Locations', to: '/contact' },
      { label: 'Registry', to: '/contact' },
      { label: 'Privacy Policy', to: '/contact' },
      { label: 'Terms of Service', to: '/contact' },
    ],
  },
  {
    title: 'Categories',
    links: [
      { label: 'Sitemap', to: '/shop' },
      { label: 'Contact Us', to: '/contact' },
      { label: 'Support Center', to: '/contact' },
      { label: 'Delivery & Returns', to: '/contact' },
      { label: 'Investors Site', to: '/contact' },
    ],
  },
];

export const FlorilFooter: React.FC<{ controller: StorefrontFooterController }> = ({ controller }) => {
  const { theme, location, footerLinksData, socialIcons } = controller;
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const scopedHref = (route: string) =>
    buildStorefrontPath(location.pathname, route, location.search);

  const columns = footerLinksData.length >= 3 ? footerLinksData.slice(0, 3) : FLORIL_FOOTER_FALLBACK;
  const social = socialIcons as Record<string, string | undefined>;
  const footerBg = theme.footer as typeof theme.footer & { backgroundImage?: string };

  return (
    <div className="floril-theme">
      <footer
        className="fl-footer"
        dir="ltr"
        lang="en"
        style={
          footerBg?.backgroundImage
            ? ({ '--fl-footer-bg': `url(${footerBg.backgroundImage})` } as React.CSSProperties)
            : undefined
        }
      >
        <div className="fl-footer-top">
          <div className="fl-wrap">
            <div className="fl-footer-grid">
              {columns.map((group) => (
                <div key={group.title}>
                  <h4 className="fl-title-border">{group.title}</h4>
                  <ul>
                    {group.links.map((link) => (
                      <li key={`${group.title}-${link.label}`}>
                        <Link to={scopedHref(link.to)}>{link.label}</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}

              <div>
                <h4>The good stuff in your inbox</h4>
                <p className="fl-footer-copy">
                  News &amp; updates from FlorilStore.
                  <br />
                  No spam, we promise.
                </p>
                <form
                  className="fl-news-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setSubscribed(true);
                  }}
                >
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder={subscribed ? 'Thank you for subscribing!' : 'Enter your email...'}
                    aria-label="Email address"
                  />
                  <button type="submit" aria-label="Subscribe">
                    <SendIcon />
                  </button>
                </form>
                <div className="fl-social">
                  <a href={social.twitter || '#'} aria-label="Twitter" target="_blank" rel="noreferrer">
                    <TwitterIcon />
                  </a>
                  <a href={social.dribbble || '#'} aria-label="Dribbble" target="_blank" rel="noreferrer">
                    <DribbbleIcon />
                  </a>
                  <a href={social.behance || '#'} aria-label="Behance" target="_blank" rel="noreferrer">
                    <BehanceIcon />
                  </a>
                  <a href={social.instagram || '#'} aria-label="Instagram" target="_blank" rel="noreferrer">
                    <InstagramIcon />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="fl-copyright">
          <div className="fl-wrap fl-copyright-inner">
            <p>
              Website by <a href="https://engotheme.com" target="_blank" rel="noreferrer">EngoTheme</a>. Copyright{' '}
              Floril
            </p>
            <img src="/assets/themes/tpl-079-hadiya-gifts/floril/payments.png" alt="Accepted payments" />
          </div>
        </div>
      </footer>
    </div>
  );
};

export default FlorilFooter;
