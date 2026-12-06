import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import type { FooterLinkGroup } from './footerTypes';
import { buildStorefrontPath } from '../../../utils/paths';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../../preview/previewContext';
import { linesAsset } from '../../../sections/lines/linesData';
import '../../../sections/lines/lines.css';

const SOCIAL_ASSETS: Record<string, string> = {
  facebook: linesAsset('1772931768518207801social-facebook.svg'),
  instagram: linesAsset('1772931768536101390social-instagram.svg'),
  twitter: linesAsset('1772931768552184378social-twitter.svg'),
  x: linesAsset('1772931768552184378social-twitter.svg'),
  linkedin: linesAsset('1772931768536283260social-linkedin.svg'),
  tiktok: linesAsset('1772931768549267451social-tiktok.svg'),
  youtube: linesAsset('1772931768562123847social-youtube.svg'),
  snapchat: linesAsset('1772931825496111313logo-snapchat.svg'),
  whatsapp: linesAsset('1779198419878752462whatsapp.svg'),
};

const SOCIAL_ORDER = [
  'facebook',
  'instagram',
  'twitter',
  'linkedin',
  'tiktok',
  'youtube',
  'snapchat',
  'whatsapp',
] as const;

const SOCIAL_LABELS: Record<string, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  twitter: 'X',
  linkedin: 'LinkedIn',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  snapchat: 'Snapchat',
  whatsapp: 'WhatsApp',
};

const DEFAULT_FOOTER_LINKS: FooterLinkGroup[] = [
  {
    title: 'Our Company',
    links: [
      { label: 'Shipping Policy', to: '/pages/shipping-policy' },
      { label: 'Refund Policy', to: '/pages/refund-policy' },
      { label: 'Terms of Use', to: '/pages/terms-and-conditions' },
      { label: 'Privacy Policy', to: '/pages/privacy-policy' },
    ],
  },
  {
    title: 'Shop Categories',
    links: [
      { label: 'Boys Clothes', to: '/shop' },
      { label: 'Girls Clothes', to: '/shop' },
      { label: 'Dresses', to: '/shop' },
      { label: 'Outerwear', to: '/shop' },
      { label: 'Accessory', to: '/shop' },
    ],
  },
];

const NewsletterForm: React.FC<{ inputId: string }> = ({ inputId }) => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Please enter a valid email');
      setSuccess('');
      return;
    }

    setError('');
    setSuccess('Thanks for subscribing!');
    setEmail('');
  };

  return (
    <form className="ab-footer-subscribe-form footer-subscribe-form" noValidate onSubmit={handleSubmit}>
      <div className="ab-footer-form-row">
        <input
          id={inputId}
          type="email"
          name="email"
          className="ab-footer-email-input"
          placeholder="Enter your email..."
          required
          autoComplete="email"
          inputMode="email"
          aria-required="true"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setError('');
            setSuccess('');
          }}
        />
        <button type="submit" className="ab-footer-signup-btn">
          Sign Up
        </button>
      </div>
      {error ? <small className="ab-footer-email-error" style={{ display: 'block' }}>{error}</small> : null}
      {success ? <small className="lines-newsletter-success">{success}</small> : null}
      <p className="ab-footer-newsletter-legal">
        ***By entering the e-mail you accept the <strong>terms and conditions</strong> and the{' '}
        <strong>privacy policy.</strong>
      </p>
    </form>
  );
};

export const LinesFooter: React.FC<{ controller: StorefrontFooterController }> = ({ controller }) => {
  const {
    theme,
    settings,
    location,
    displayStoreName,
    footerLinksData,
    socialIcons,
    shouldForceDocumentNavigation,
  } = controller;

  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === 'marketplace';

  const footerTheme = theme.footer as typeof theme.footer & {
    phoneText?: string;
    emailText?: string;
    newsletterTitle?: string;
    newsletterText?: string;
    paymentImage?: string;
    poweredByText?: string;
    infoTitle?: string;
    descriptionText?: string;
  };

  const storeLogo =
    settings?.storefront?.settings?.logoUrl ||
    settings?.storefrontSettings?.logoUrl ||
    settings?.company?.logo ||
    '';

  const logoSrc = isPreview
    ? String(theme.footer?.['logoUrl'] || theme.header?.logoUrl || '')
    : storeLogo;

  const phone = isPreview
    ? footerTheme?.phoneText || '+1 (973) 435-3638'
    : String(settings?.company?.phone || footerTheme?.phoneText || '');
  const email = isPreview
    ? footerTheme?.emailText || 'info@fashionkids.com'
    : String(settings?.company?.email || footerTheme?.emailText || '');

  const description =
    footerTheme?.descriptionText ||
    theme.footer?.description ||
    'Find a location nearest you to reduce shipping costs and make shopping easier. Show on google maps.';

  const copyright =
    theme.footer?.copyrightText ||
    `© ${new Date().getFullYear()} ${displayStoreName}. All Rights Reserved`;

  const groups: FooterLinkGroup[] = useMemo(() => {
    if (Array.isArray(footerLinksData) && footerLinksData.length > 0) {
      return footerLinksData;
    }

    return (theme.footer?.navigation || []).map((group) => ({
      title: group.title,
      links: group.links.map((link) => ({
        label: link.label,
        to: buildStorefrontPath(location.pathname, link.to, location.search),
      })),
    }));
  }, [footerLinksData, location.pathname, location.search, theme.footer?.navigation]);

  const resolvedGroups: FooterLinkGroup[] = groups.length > 0 ? groups : DEFAULT_FOOTER_LINKS;

  const resolvedSocialIcons = (socialIcons || {}) as Record<string, string>;
  const socialEntries = SOCIAL_ORDER.flatMap((key) => {
    const href =
      resolvedSocialIcons[key] ||
      resolvedSocialIcons[key === 'twitter' ? 'x' : key] ||
      '';
    const asset = SOCIAL_ASSETS[key] || '';

    if (!href || !asset) {
      return [];
    }

    return [{ key, href, asset, label: SOCIAL_LABELS[key] || key }];
  });

  const newsletterTitle = footerTheme?.newsletterTitle || 'Subscribe to Our Newsletter';
  const newsletterText =
    footerTheme?.newsletterText ||
    'Sign up for 10% off your first purchase and free shipping. Updates information on Sales and Offers.';
  const paymentImage = footerTheme?.paymentImage || linesAsset('1790169511545173332.avif');
  const poweredByText = footerTheme?.poweredByText || 'Powered by';
  const infoTitle = footerTheme?.infoTitle || 'Help Customers';

  return (
    <div className="lines-theme storefront-lines-footer" dir="ltr" lang="en">
      <footer className="ab-footer">
        <div className="ab-footer-inner">
          <div className="ab-footer-top">
            <div className="ab-footer-col ab-footer-col--info">
              <Link to={buildStorefrontPath(location.pathname, '/', location.search)} className="ab-footer-logo">
                {logoSrc ? (
                  <img src={logoSrc} alt={displayStoreName} />
                ) : (
                  <span className="lines-wordmark">{displayStoreName}</span>
                )}
              </Link>

              <h4 className="ab-footer-col-heading">
                <span className="ab-ft-lbl ab-ft-lbl--en">{infoTitle}</span>
              </h4>

              <p className="ab-footer-col-desc">{description}</p>

              {(phone || email) && (
                <address className="ab-footer-contact">
                  {phone ? (
                    <a href={`tel:${phone.replace(/\s+/g, '')}`} className="ab-footer-contact-link">
                      {phone}
                    </a>
                  ) : null}
                  {email ? (
                    <a href={`mailto:${email}`} className="ab-footer-contact-link">
                      {email}
                    </a>
                  ) : null}
                </address>
              )}

              {socialEntries.length > 0 ? (
                <div className="ab-footer-social-icons">
                  {socialEntries.map((entry) => (
                    <a
                      key={entry.key}
                      href={entry.href}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={entry.label}
                      className="ab-footer-social-btn"
                    >
                      <span
                        className="ab-footer-social-img"
                        style={{
                          WebkitMaskImage: `url(${entry.asset})`,
                          maskImage: `url(${entry.asset})`,
                        }}
                      />
                    </a>
                  ))}
                </div>
              ) : null}
            </div>

            {resolvedGroups.slice(0, 2).map((group, groupIndex) => (
              <div
                key={`${group.title}-${groupIndex}`}
                className={`ab-footer-col ${
                  groupIndex === 0 ? 'ab-footer-col--links' : 'ab-footer-col--cats'
                } ab-footer-desktop-col`}
              >
                <h4 className="ab-footer-col-heading">
                  <span className="ab-ft-lbl ab-ft-lbl--en">{group.title}</span>
                </h4>
                <ul className="ab-footer-links">
                  {group.links.map((link) => (
                    <li key={`${link.label}-${link.to}`}>
                      <Link to={link.to} reloadDocument={shouldForceDocumentNavigation}>
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            <div className="ab-footer-col ab-footer-col--newsletter ab-footer-desktop-col">
              <h4 className="ab-footer-col-heading">{newsletterTitle}</h4>
              <p className="ab-footer-col-desc">{newsletterText}</p>
              <NewsletterForm inputId="lines-footer-newsletter-desktop" />
            </div>
          </div>

          <div className="ab-footer-accordions">
            {resolvedGroups.slice(0, 2).map((group, groupIndex) => (
              <details key={`${group.title}-accordion-${groupIndex}`} className="ab-footer-accordion">
                <summary className="ab-footer-accordion-summary">
                  <span>{group.title}</span>
                  <span className="ab-footer-accordion-icon" aria-hidden="true" />
                </summary>
                <ul className="ab-footer-links ab-footer-accordion-body">
                  {group.links.map((link) => (
                    <li key={`${link.label}-${link.to}-mobile`}>
                      <Link to={link.to} reloadDocument={shouldForceDocumentNavigation}>
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ))}

            <details className="ab-footer-accordion">
              <summary className="ab-footer-accordion-summary">
                <span>{newsletterTitle}</span>
                <span className="ab-footer-accordion-icon" aria-hidden="true" />
              </summary>
              <div className="ab-footer-accordion-body">
                <p className="ab-footer-col-desc">{newsletterText}</p>
                <NewsletterForm inputId="lines-footer-newsletter-mobile" />
              </div>
            </details>
          </div>

          <hr className="ab-footer-divider" />

          <div className="ab-footer-bottom">
            <p className="ab-footer-copy">{copyright}</p>

            <p className="ab-footer-powered">
              {poweredByText}{' '}
              <a href="https://maxp.online" target="_blank" rel="noreferrer">
                MaxP
              </a>
            </p>

            <div className="ab-footer-payment">
              <img src={paymentImage} alt="Accepted payment methods" loading="lazy" />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LinesFooter;
