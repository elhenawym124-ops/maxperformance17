import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import type { FooterLinkGroup } from './footerTypes';
import { buildStorefrontPath } from '../../../utils/paths';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../../preview/previewContext';
import { beautyAsset, BEAUTY_NEWSLETTER } from '../../../sections/lines-beauty/linesBeautyData';
import '../../../sections/lines/lines.css';
import '../../../sections/lines-beauty/linesBeauty.css';

const SOCIAL_ASSETS: Record<string, string> = {
  facebook: beautyAsset('1772931768518207801social-facebook.svg'),
  instagram: beautyAsset('1772931768536101390social-instagram.svg'),
  twitter: beautyAsset('1772931768552184378social-twitter.svg'),
  x: beautyAsset('1772931768552184378social-twitter.svg'),
  linkedin: beautyAsset('1772931768536283260social-linkedin.svg'),
  tiktok: beautyAsset('1772931768549267451social-tiktok.svg'),
  youtube: beautyAsset('1772931768562123847social-youtube.svg'),
  snapchat: beautyAsset('1772931825496111313logo-snapchat.svg'),
  whatsapp: beautyAsset('1779198419878752462whatsapp.svg'),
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
    title: 'شركتنا',
    links: [
      { label: 'سياسة الشحن', to: '/pages/shipping-policy' },
      { label: 'سياسة الاستبدال', to: '/pages/refund-policy' },
      { label: 'الشروط والأحكام', to: '/pages/terms-and-conditions' },
      { label: 'سياسة الخصوصية', to: '/pages/privacy-policy' },
    ],
  },
  {
    title: 'تسوقي التصنيفات',
    links: [
      { label: 'كريمات وزيوت', to: '/shop' },
      { label: 'ظلال العيون', to: '/shop' },
      { label: 'أحمر الشفاه', to: '/shop' },
      { label: 'إكسسوارات', to: '/shop' },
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
      setError('أدخلي بريدًا إلكترونيًا صحيحًا');
      setSuccess('');
      return;
    }

    setError('');
    setSuccess('شكرًا لاشتراكك!');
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
          placeholder={BEAUTY_NEWSLETTER.placeholder}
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
          {BEAUTY_NEWSLETTER.button}
        </button>
      </div>
      {error ? <small className="ab-footer-email-error" style={{ display: 'block' }}>{error}</small> : null}
      {success ? <small className="lines-newsletter-success">{success}</small> : null}
      <p className="ab-footer-newsletter-legal">
        بإدخال بريدك الإلكتروني فإنك توافقين على <strong>الشروط والأحكام</strong> و
        <strong>سياسة الخصوصية.</strong>
      </p>
    </form>
  );
};

export const LinesBeautyFooter: React.FC<{ controller: StorefrontFooterController }> = ({ controller }) => {
  const { theme, settings, location, displayStoreName, shouldForceDocumentNavigation } = controller;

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
    String(settings?.storefront?.settings?.['logoUrl'] || '') ||
    String(settings?.storefrontSettings?.['logoUrl'] || '') ||
    settings?.company?.logo ||
    '';

  const logoSrc =
    storeLogo ||
    String(theme.footer?.['logoUrl'] || '') ||
    String(theme.header?.['logoUrl'] || '');
  const company = settings?.company as Record<string, unknown> | undefined;
  const phone = String(company?.['phone'] || footerTheme?.phoneText || '');
  const email = String(company?.['email'] || footerTheme?.emailText || '');
  const brandName = isPreview
    ? String(theme.header?.brandName || displayStoreName || '')
    : String(displayStoreName || theme.header?.brandName || '');

  const description =
    footerTheme?.descriptionText ||
    theme.footer?.description ||
    'أي مساعدة في اختيار المنتج أو المقاس؟ كلمينا وهنرد عليك في نفس اليوم.';

  const copyright =
    (isPreview ? theme.footer?.copyrightText : '') ||
    `© ${new Date().getFullYear()} ${brandName}. كل الحقوق محفوظة`;

  const groups: FooterLinkGroup[] = useMemo(() => {
    const navigation = (theme.footer?.navigation || []) as Array<{
      title: string;
      links: Array<{ label: string; to: string }>;
    }>;

    return navigation.map((group) => ({
      title: group.title,
      links: group.links.map((link) => ({
        label: link.label,
        to: buildStorefrontPath(location.pathname, link.to, location.search),
      })),
    }));
  }, [location.pathname, location.search, theme.footer?.navigation]);

  const resolvedGroups: FooterLinkGroup[] = groups.length > 0 ? groups : DEFAULT_FOOTER_LINKS;
  const resolvedSocialIcons = (theme.footer?.socialLinks || {}) as Record<string, string>;
  const socialEntries = SOCIAL_ORDER.flatMap((key) => {
    const href =
      resolvedSocialIcons[key] ||
      resolvedSocialIcons[key === 'twitter' ? 'x' : key] ||
      '';
    const asset = SOCIAL_ASSETS[key] || '';

    if (!href || !asset) return [];

    return [{ key, href, asset, label: SOCIAL_LABELS[key] || key }];
  });

  const newsletterTitle = footerTheme?.newsletterTitle || 'اشتركي في نشرتنا';
  const newsletterText =
    footerTheme?.newsletterText ||
    'اشتركي واحصلي على خصم 10% على أول طلب مع شحن مجاني. تابعي أحدث العروض والتخفيضات.';
  const paymentImage = footerTheme?.paymentImage || beautyAsset('payment.webp');
  const poweredByText = footerTheme?.poweredByText || 'Powered by';
  const infoTitle = footerTheme?.infoTitle || 'مساعدة العملاء';

  return (
    <div className="lines-theme lines-beauty storefront-lines-beauty-footer" dir="rtl" lang="ar">
      <footer className="ab-footer">
        <div className="ab-footer-inner">
          <div className="ab-footer-top">
            <div className="ab-footer-col ab-footer-col--info">
              <Link
                to={buildStorefrontPath(location.pathname, '/', location.search)}
                className="ab-footer-logo"
              >
                {logoSrc ? (
                  <img src={logoSrc} alt={brandName} width={150} height={50} />
                ) : (
                  <span className="lb-footer-wordmark">{brandName || 'ritual cod'}</span>
                )}
              </Link>

              <h4 className="ab-footer-col-heading">{infoTitle}</h4>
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
                <h4 className="ab-footer-col-heading">{group.title}</h4>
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
              <NewsletterForm inputId="lines-beauty-footer-newsletter-desktop" />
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
                <NewsletterForm inputId="lines-beauty-footer-newsletter-mobile" />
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
              <img src={paymentImage} alt="طرق الدفع المتاحة" width={220} height={32} loading="lazy" />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LinesBeautyFooter;
