import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { buildStorefrontPath } from '../../../utils/paths';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import { renderStorefrontSocialBrandIcon } from './FooterSocialIcons';

export const FarmisonButcherFooter: React.FC<{ controller: StorefrontFooterController }> = ({
  controller,
}) => {
  const {
    theme,
    location,
    homePath,
    legalLinks,
    socialIcons,
    footerCopyrightText,
    shouldForceDocumentNavigation,
  } = controller;

  const [policiesOpen, setPoliciesOpen] = useState(false);
  const isRtl = theme.direction === 'rtl';

  const isThemePreview = new URLSearchParams(location.search).has('previewTheme');
  const safeCopyright =
    isThemePreview ||
    !footerCopyrightText ||
    footerCopyrightText.includes('عروض كايرو')
      ? theme.footer?.copyrightText ||
        (isRtl ? '© 2026 لحمة & كو — جزارة بلدي حلال' : '© 2026 Lahma & Co')
      : footerCopyrightText;

  const resolvedLegalLinks =
    legalLinks.length > 0
      ? legalLinks
      : [
          {
            label: isRtl ? 'سياسة الخصوصية' : 'Privacy Policy',
            to: buildStorefrontPath(location.pathname, '/privacy-policy', location.search),
          },
          {
            label: isRtl ? 'شروط الخدمة' : 'Terms of Service',
            to: buildStorefrontPath(location.pathname, '/terms', location.search),
          },
          {
            label: isRtl ? 'تواصل معنا' : 'Contact Us',
            to: buildStorefrontPath(location.pathname, '/contact', location.search),
          },
        ];

  const socialEntries = Object.entries(socialIcons || {}).filter(([, url]) => Boolean(url));

  return (
    <footer dir={theme.direction} className="w-full bg-[#1C2B45] text-[#F9F9F8]">
      <div className="mx-auto flex max-w-[1360px] flex-col items-center justify-between gap-4 px-6 py-7 text-xs md:flex-row md:px-10">
        <Link
          to={homePath}
          reloadDocument={shouldForceDocumentNavigation}
          className="text-[#F9F9F8]/90 transition-opacity hover:opacity-80"
        >
          {safeCopyright}
        </Link>

        <div className="relative">
          <button
            type="button"
            onClick={() => setPoliciesOpen((prev) => !prev)}
            aria-expanded={policiesOpen}
            className="border-b border-[#F9F9F8]/40 pb-0.5 text-[#F9F9F8] transition-opacity hover:opacity-80"
          >
            {isRtl ? 'الشروط والسياسات' : 'Terms and Policies'}
          </button>

          {policiesOpen ? (
            <div className="absolute bottom-full start-1/2 z-40 mb-3 flex min-w-[200px] -translate-x-1/2 flex-col gap-2 border border-[#E6E2D8] bg-white p-3.5 text-[#1C2B45] shadow-xl rtl:translate-x-1/2">
              {resolvedLegalLinks.map((item) => (
                <Link
                  key={`${item.label}-${item.to}`}
                  to={item.to}
                  reloadDocument={shouldForceDocumentNavigation}
                  onClick={() => setPoliciesOpen(false)}
                  className="text-xs font-medium text-[#1C2B45] transition-colors hover:text-[#945D5E]"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-4">
          {socialEntries.map(([platform, url]) => (
            <a
              key={platform}
              href={url}
              target="_blank"
              rel="noreferrer"
              aria-label={platform}
              className="inline-flex h-7 w-7 items-center justify-center text-[#F9F9F8] transition-opacity hover:opacity-75"
            >
              {renderStorefrontSocialBrandIcon(platform)}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
};
