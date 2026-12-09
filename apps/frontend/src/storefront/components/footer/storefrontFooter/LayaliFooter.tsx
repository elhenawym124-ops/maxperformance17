import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import { buildStorefrontPath } from '../../../utils/paths';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../../preview/previewContext';
import { LAYALI_FOOTER } from '../../../sections/layali/layaliData';
import '../../../sections/layali/layali.css';

const PhoneIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
  </svg>
);

const MailIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <rect width="20" height="16" x="2" y="4" rx="2" />
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
  </svg>
);

export const LayaliFooter: React.FC<{ controller: StorefrontFooterController }> = ({
  controller,
}) => {
  const { theme, location, displayStoreName, footerDescriptionText, footerCopyrightText } =
    controller;

  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === 'marketplace';
  const aboutText = isPreview
    ? LAYALI_FOOTER.about
    : footerDescriptionText || LAYALI_FOOTER.about;
  const copyrightText = isPreview
    ? '© 2026 Luxe'
    : footerCopyrightText || '© 2026 Luxe';

  const scoped = (route: string) =>
    buildStorefrontPath(location.pathname, route, location.search);

  const themeFooter = theme.footer as typeof theme.footer & {
    phoneText?: string;
    emailText?: string;
  };

  const columns = Array.isArray(theme.footer?.navigation) && theme.footer.navigation.length
    ? theme.footer.navigation
    : LAYALI_FOOTER.columns;

  const phone = themeFooter?.phoneText || LAYALI_FOOTER.phone;
  const email = themeFooter?.emailText || LAYALI_FOOTER.email;
  const brand = displayStoreName || 'Luxe';

  return (
    <footer className="layali-footer" dir="rtl">
      <div className="layali-footer__inner">
        <Link className="layali-footer__wordmark" to={scoped('/')} aria-label={brand}>
          <svg viewBox="0 0 1000 270" preserveAspectRatio="xMidYMid meet" role="img" aria-label={brand}>
            <text
              x="500"
              y="228"
              textAnchor="middle"
              textLength="985"
              lengthAdjust="spacingAndGlyphs"
              fill="#1a1a1a"
              style={{
                fontFamily: "'Playfair Display', serif",
                fontWeight: 800,
                fontSize: 270,
                letterSpacing: '-0.02em',
              }}
            >
              {brand}
            </text>
          </svg>
        </Link>

        <div className="layali-footer__about">
          <h3>عن لوكس</h3>
          <p>{aboutText}</p>
        </div>

        <div className="layali-footer__lang">
          <span>{LAYALI_FOOTER.languageLabel}</span>
          <button type="button">السعودية - العربيّة</button>
        </div>

        <div className="layali-footer__contact">
          <h3>{LAYALI_FOOTER.contactTitle}</h3>
          <div className="layali-footer__contact-links">
            <a href={`tel:${phone}`} aria-label="اتصلي بنا">
              <PhoneIcon />
            </a>
            <a href={`mailto:${email}`} aria-label="راسلينا">
              <MailIcon />
            </a>
          </div>
        </div>

        <div className="layali-footer__columns">
          {columns.map((column) => (
            <div className="layali-footer__column" key={column.title}>
              <h3>{column.title}</h3>
              <ul>
                {column.links.map((link) => (
                  <li key={`${column.title}-${link.label}`}>
                    <Link to={scoped(link.to)}>{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="layali-footer__payments">
          <span className="layali-footer__payment">الدفع عند الاستلام</span>
          <span className="layali-footer__payment">Visa</span>
          <span className="layali-footer__payment">Mastercard</span>
        </div>

        <div className="layali-footer__bottom">
          <span>{copyrightText}</span>
          <span>صنع بواسطة MaxP</span>
        </div>
      </div>
    </footer>
  );
};

export default LayaliFooter;
