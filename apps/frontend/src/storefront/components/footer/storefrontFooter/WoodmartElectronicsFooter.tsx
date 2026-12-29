import React from 'react';
import { Link } from 'react-router-dom';
import { buildStorefrontPath } from '../../../utils/paths';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import {
  MailIcon,
  PhoneCallIcon,
  PinIcon,
} from '../../../sections/woodmart-electronics/icons';
import '../../../styles/woodmart-electronics.css';

const PAYMENT_BADGES = ['VISA', 'Mastercard', 'PayPal', 'AMEX', 'Meeza'];

export const WoodmartElectronicsFooter: React.FC<{
  controller: StorefrontFooterController;
}> = ({ controller }) => {
  const {
    theme,
    location,
    homePath,
    displayStoreName,
    footerDescriptionText,
    footerCopyrightText,
    footerLinksData,
    footerContactRows,
    legalLinks,
    shouldForceDocumentNavigation,
  } = controller;

  const isRtl = (theme.direction || 'rtl') === 'rtl';
  const isThemePreview = new URLSearchParams(location.search).has('previewTheme');
  const brandName =
    displayStoreName || theme.header?.brandName || theme.name || 'DEPOT GRID';

  const scopedHref = (target: string) =>
    buildStorefrontPath(
      location.pathname,
      target.startsWith('/') ? target : `/${target}`,
      location.search,
    );

  const description =
    footerDescriptionText ||
    theme.footer?.description ||
    'كل الأجهزة تحت سقف واحد: موبايلات، لابتوبات، سماعات وإكسسوارات — بضمان محلي وشحن سريع.';

  const copyright =
    footerCopyrightText ||
    `© ${new Date().getFullYear()} ${brandName} — جميع الحقوق محفوظة.`;

  const contactIcon = (label: string) => {
    const normalized = label.trim().toLowerCase();
    if (normalized.includes('phone') || normalized.includes('هاتف') || normalized.includes('واتس')) {
      return <PhoneCallIcon size={15} />;
    }
    if (normalized.includes('email') || normalized.includes('بريد') || normalized.includes('ايميل')) {
      return <MailIcon size={15} />;
    }
    return <PinIcon size={15} />;
  };

  const groups = footerLinksData.slice(0, 4);

  return (
    <footer
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="woodmart-electronics-footer"
      className="wme-footer"
    >
      <div className="wme-wrap">
        <div className="wme-footer-top">
          <div className="wme-footer-brand">
            <Link
              to={homePath}
              className="wme-logo"
              reloadDocument={shouldForceDocumentNavigation}
            >
              {!isThemePreview && theme.header?.logoUrl ? (
                <img
                  src={theme.header.logoUrl}
                  alt={brandName}
                  style={{ height: 38, width: 'auto', objectFit: 'contain' }}
                />
              ) : (
                <>
                  <span className="wme-logo-mark" aria-hidden="true">
                    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 2 3 7v10l9 5 9-5V7l-9-5Z" />
                      <path d="m3 7 9 5 9-5M12 12v10" />
                    </svg>
                  </span>
                  <span className="wme-logo-text">{brandName}</span>
                </>
              )}
            </Link>

            <p className="wme-footer-desc">{description}</p>

            {footerContactRows.length > 0 ? (
              <div className="wme-footer-contact">
                {footerContactRows.slice(0, 4).map((row) => (
                  <a
                    key={`${row.label}-${row.value}`}
                    href={row.href || undefined}
                    className="wme-footer-contact-row"
                  >
                    {contactIcon(row.label)}
                    <span>
                      {row.value}
                    </span>
                  </a>
                ))}
              </div>
            ) : (
              <div className="wme-footer-contact">
                <span className="wme-footer-contact-row">
                  <PinIcon size={15} />
                  <span>القاهرة، مصر</span>
                </span>
                <a href="tel:+201000000000" className="wme-footer-contact-row">
                  <PhoneCallIcon size={15} />
                  <span>+20 100 000 0000</span>
                </a>
                <a href="mailto:hello@depotgrid.com" className="wme-footer-contact-row">
                  <MailIcon size={15} />
                  <span>hello@depotgrid.com</span>
                </a>
              </div>
            )}
          </div>

          {groups.map((group) => (
            <div key={group.title}>
              <h3 className="wme-footer-title">{group.title}</h3>
              <ul className="wme-footer-links">
                {group.links.slice(0, 6).map((link) => (
                  <li key={`${group.title}-${link.label}-${link.to}`}>
                    <Link to={link.to} reloadDocument={shouldForceDocumentNavigation}>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="wme-footer-bottom">
          <span>{copyright}</span>
          <div className="wme-payments" aria-label="طرق الدفع">
            {PAYMENT_BADGES.map((badge) => (
              <span key={badge} className="wme-pay">
                {badge}
              </span>
            ))}
          </div>
          {legalLinks.length > 0 ? (
            <div className="flex items-center gap-4">
              {legalLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  reloadDocument={shouldForceDocumentNavigation}
                  className="wme-legal-link"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </footer>
  );
};

export default WoodmartElectronicsFooter;
