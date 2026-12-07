import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildStorefrontPath } from '../../../utils/paths';
import { useLocation } from 'react-router-dom';
import {
  AZIMUTH_FOOTER_SOCIALS,
  AZIMUTH_NEWSLETTER,
} from '../../../sections/azimuth/azimuthData';
import '../../../sections/azimuth/azimuth.css';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import type { FooterLinkGroup } from './footerTypes';

const LOGO_LIGHT = '/theme-assets/tpl-077-azimuth/2type_type2.svg';

interface AzimuthFooterProps {
  controller: StorefrontFooterController;
}

const MailGlyph = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="1.4" />
    <path d="m4 7 8 6 8-6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const AzimuthFooter: React.FC<AzimuthFooterProps> = ({ controller }) => {
  const { theme } = controller;
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [openGroups, setOpenGroups] = useState<string[]>([]);

  const footer = theme.footer;
  const groups = (footer?.navigation || []) as FooterLinkGroup[];

  const previewHref = React.useCallback(
    (route: string) => buildStorefrontPath(location.pathname, route, location.search),
    [location.pathname, location.search],
  );

  const legalLinks = useMemo<Array<{ label: string; to: string }>>(
    () =>
      (footer?.legalLinks?.length
        ? footer.legalLinks
        : [
            { label: 'Privacy Policy', to: '/contact' },
            { label: 'Refund Policy', to: '/contact' },
            { label: 'Terms of Service', to: '/contact' },
          ]) as Array<{ label: string; to: string }>,
    [footer?.legalLinks],
  );

  return (
    <footer className="azf-root" dir="ltr">
      <div className="azm-container">
        <div className="azf-top">
          <Link className="azf-logo" to={previewHref('/')} aria-label={footer?.description || 'Home'}>
            <img src={LOGO_LIGHT} alt={footer?.description || 'Home'} />
          </Link>
          <div className="azf-socials">
            {AZIMUTH_FOOTER_SOCIALS.map((link) => (
              <a key={link.label} href={link.href} target="_blank" rel="noreferrer">
                {link.label}
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className="azm-container">
        <div className="azf-separator" />
      </div>

      <div className="azm-container">
        <div className="azf-main">
          <div className="azf-newsletter">
            <p className="azf-newsletter__title">
              Subscribe to our newsletter to be the first to learn about new products,
              promotions and special offers
            </p>
            <form
              className="azf-form"
              onSubmit={(event) => {
                event.preventDefault();
                setEmail('');
              }}
            >
              <input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Your Email *"
                aria-label="Your email"
              />
              <button type="submit" aria-label="Subscribe">
                <MailGlyph />
              </button>
            </form>
            <p className="azf-note">{AZIMUTH_NEWSLETTER.note}</p>
          </div>

          {groups.map((group) => {
            const isOpen = openGroups.includes(group.title);
            return (
              <div className={`azf-col${isOpen ? ' is-open' : ''}`} key={group.title}>
                <button
                  type="button"
                  className="azf-col__heading"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpenGroups((current) =>
                      current.includes(group.title)
                        ? current.filter((title) => title !== group.title)
                        : [...current, group.title],
                    )
                  }
                >
                  <span>{group.title}</span>
                  <span className="azf-col__icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
                      <path
                        d={isOpen ? 'M5 12h14' : 'M12 5v14M5 12h14'}
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                </button>
                <ul>
                  {group.links.map((link) => (
                    <li key={`${group.title}-${link.label}`}>
                      <Link to={previewHref(link.to)}>{link.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      <div className="azm-container">
        <div className="azf-bottom">
          <div className="azf-payments" aria-label="Payment methods">
            <span className="azf-payment azf-payment--visa">VISA</span>
            <span className="azf-payment azf-payment--mc">MC</span>
            <span className="azf-payment azf-payment--amex">AMEX</span>
            <span className="azf-payment azf-payment--paypal">PayPal</span>
            <span className="azf-payment azf-payment--discover">DISC</span>
          </div>
          <div className="azf-legal">
            {legalLinks.map((link) => (
              <Link key={link.label} to={previewHref(link.to)}>
                {link.label}
              </Link>
            ))}
          </div>
          <span className="azf-copy">
            © 2026 Azimuth Workout. Powered by MaxP.
          </span>
        </div>
      </div>
    </footer>
  );
};

export default AzimuthFooter;
