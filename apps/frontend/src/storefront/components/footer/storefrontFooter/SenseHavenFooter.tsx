import React from 'react';
import { Link } from 'react-router-dom';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import { renderStorefrontSocialBrandIcon } from './FooterSocialIcons';

/**
 * Sense housewares footer — pastel radial gradient, four quiet columns, a
 * centered row of social icons and a small centered copyright line.
 */
export const SenseHavenFooter: React.FC<{ controller: StorefrontFooterController }> = ({
  controller,
}) => {
  const {
    theme,
    displayStoreName,
    footerDescriptionText,
    footerContactRows,
    socialIcons,
    footerLinksData,
    legalLinks,
    footerCopyrightText,
    shouldForceDocumentNavigation,
  } = controller;

  const socialEntries = Object.entries(socialIcons).filter(([, url]) => Boolean(url));

  return (
    <footer className="sense-footer" dir={theme.direction}>
      <div className="sense-container">
        <div className="sense-footer__grid">
          <div className="sense-footer__brand">
            <span className="sense-footer__logo">{displayStoreName}</span>
            <p className="sense-footer__description">
              {footerDescriptionText ||
                (theme.direction === 'rtl'
                  ? 'قطع مختارة للبيت بخامات نضيفة ومقاسات واضحة — من مطبخك للسفرة.'
                  : 'Quiet, useful pieces for the home — from the kitchen to the table.')}
            </p>
          </div>

          {footerLinksData.map((group) => (
            <div key={group.title} className="sense-footer__column">
              <h3>{group.title}</h3>
              <ul>
                {group.links.map((link) => (
                  <li key={`${group.title}-${link.label}-${link.to}`}>
                    <Link to={link.to} reloadDocument={shouldForceDocumentNavigation}>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="sense-footer__column">
            <h3>{theme.direction === 'rtl' ? 'تواصل معنا' : 'Contact'}</h3>
            <ul>
              {footerContactRows.length ? (
                footerContactRows.map((row) => (
                  <li key={`${row.label}-${row.value}`}>
                    {row.href ? (
                      <a href={row.href}>
                        {row.label}: {row.value}
                      </a>
                    ) : (
                      <span>
                        {row.label}: {row.value}
                      </span>
                    )}
                  </li>
                ))
              ) : (
                <li>
                  <span>
                    {theme.direction === 'rtl'
                      ? 'يوميًا من 9 ص إلى 9 م'
                      : 'Daily 9am – 9pm'}
                  </span>
                </li>
              )}
            </ul>
          </div>
        </div>

        {socialEntries.length ? (
          <div className="sense-footer__social" aria-label={theme.direction === 'rtl' ? 'تابعنا' : 'Follow us'}>
            {socialEntries.map(([social, url]) => (
              <a
                key={social}
                href={url as string}
                target="_blank"
                rel="noopener noreferrer"
                className="sense-footer__social-link"
                aria-label={social}
              >
                {renderStorefrontSocialBrandIcon(social) ?? (
                  <span aria-hidden="true">{social.charAt(0).toUpperCase()}</span>
                )}
              </a>
            ))}
          </div>
        ) : null}

        <div className="sense-footer__bottom">
          <p>
            {footerCopyrightText ||
              (theme.direction === 'rtl'
                ? `© 2026 ${displayStoreName}. جميع الحقوق محفوظة.`
                : `© 2026 ${displayStoreName}. All rights reserved.`)}
          </p>
          {legalLinks.length ? (
            <div className="sense-footer__legal">
              {legalLinks.map((link) => (
                <Link
                  key={`${link.label}-${link.to}`}
                  to={link.to}
                  reloadDocument={shouldForceDocumentNavigation}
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

export default SenseHavenFooter;
