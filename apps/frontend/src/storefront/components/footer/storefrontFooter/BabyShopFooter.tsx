import React from 'react';
import { Link } from 'react-router-dom';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import { BABY_SHOP_ASSETS } from '../../../sections/babyshop/babyShopData';

export const BabyShopFooter: React.FC<{ controller: StorefrontFooterController }> = ({
  controller,
}) => {
  const {
    theme,
    displayStoreName,
    footerDescriptionText,
    footerCopyrightText,
    footerContactRows,
    footerLinksData,
    socialIcons,
    shouldForceDocumentNavigation,
    homePath,
  } = controller;

  const isThemePreview =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('previewTheme');
  const logoUrl = isThemePreview
    ? (typeof theme.header?.logoUrl === 'string' && theme.header.logoUrl.trim()) || ''
    : '';
  const themeContactRows = Array.isArray(theme.footer?.contactRows)
    ? theme.footer.contactRows
    : [];
  const resolvedContactRows =
    isThemePreview && themeContactRows.length ? themeContactRows : footerContactRows;
  const resolvedDescription =
    isThemePreview && theme.footer?.description
      ? theme.footer.description
      : footerDescriptionText;
  const resolvedCopyright =
    isThemePreview && theme.footer?.copyrightText
      ? theme.footer.copyrightText
      : footerCopyrightText;
  const resolvedSocialIcons =
    isThemePreview && theme.footer?.socialLinks
      ? theme.footer.socialLinks
      : socialIcons;
  const instagramShots = [1, 2, 3, 4].map(
    (index) => `${BABY_SHOP_ASSETS}/${index}.0-4-300x300.jpg`,
  );
  const socialEntries = Object.entries(resolvedSocialIcons).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === 'string' && Boolean(entry[1].trim()),
  );

  return (
    <footer
      dir={theme.direction}
      className="baby-shop-footer relative mt-0 overflow-hidden bg-[var(--baby-mint)] text-white"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-6 border-b border-dashed border-white/55"
      />
      <div
        aria-hidden="true"
        className="baby-shop-confetti-newsletter pointer-events-none absolute inset-0"
      />

      <div className="relative mx-auto w-full max-w-[1280px] px-5 pb-8 pt-14 md:px-8 md:pt-16">
        <div className="grid gap-10 md:grid-cols-[1.25fr_0.8fr_0.8fr_0.9fr] md:gap-8">
          <div className="space-y-4">
            <Link
              to={homePath}
              className="inline-flex items-center"
              onClick={(event) => {
                if (shouldForceDocumentNavigation) {
                  event.preventDefault();
                  window.location.assign(homePath);
                }
              }}
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={displayStoreName}
                  className="h-9 w-auto max-w-[210px] object-contain brightness-0 invert"
                />
              ) : (
                <span className="baby-shop-display text-2xl text-white">
                  {displayStoreName}
                </span>
              )}
            </Link>

            {resolvedDescription ? (
              <p className="max-w-sm text-[13px] leading-6 text-white/90">
                {resolvedDescription}
              </p>
            ) : null}

            <ul className="space-y-2.5 text-[13px] text-white/95">
              {resolvedContactRows.map((row: { label: string; value: string; href?: string }) => (
                <li key={`${row.label}-${row.value}`} className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      {row.label.includes('هاتف') || row.label.toLowerCase().includes('phone') ? (
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92Z" />
                      ) : row.label.includes('بريد') || row.label.toLowerCase().includes('email') ? (
                        <>
                          <rect width="20" height="16" x="2" y="4" rx="2" />
                          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                        </>
                      ) : (
                        <>
                          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                          <circle cx="12" cy="10" r="3" />
                        </>
                      )}
                    </svg>
                  </span>
                  {row.href ? (
                    <a href={row.href} className="transition-opacity hover:opacity-80">
                      {row.value}
                    </a>
                  ) : (
                    <span>{row.value}</span>
                  )}
                </li>
              ))}
            </ul>

            {socialEntries.length ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {socialEntries.map(([network, href]) => (
                  <a
                    key={network}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
                    aria-label={network}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      {network === 'instagram' ? (
                        <path d="M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.7 3.7 0 0 1-1.38-.9 3.7 3.7 0 0 1-.9-1.38c-.16-.42-.36-1.06-.41-2.23C2.17 15.58 2.16 15.2 2.16 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41C8.42 2.17 8.8 2.16 12 2.16Zm0 1.8c-3.15 0-3.5.01-4.73.07-1.14.05-1.76.24-2.17.4-.55.21-.94.47-1.35.88-.41.41-.67.8-.88 1.35-.16.41-.35 1.03-.4 2.17-.06 1.23-.07 1.58-.07 4.73s.01 3.5.07 4.73c.05 1.14.24 1.76.4 2.17.21.55.47.94.88 1.35.41.41.8.67 1.35.88.41.16 1.03.35 2.17.4 1.23.06 1.58.07 4.73.07s3.5-.01 4.73-.07c1.14-.05 1.76-.24 2.17-.4.55-.21.94-.47 1.35-.88.41-.41.67-.8.88-1.35.16-.41.35-1.03.4-2.17.06-1.23.07-1.58.07-4.73s-.01-3.5-.07-4.73c-.05-1.14-.24-1.76-.4-2.17a3.6 3.6 0 0 0-.88-1.35 3.6 3.6 0 0 0-1.35-.88c-.41-.16-1.03-.35-2.17-.4-1.23-.06-1.58-.07-4.73-.07Zm0 3.06a4.98 4.98 0 1 1 0 9.96 4.98 4.98 0 0 1 0-9.96Zm0 8.22a3.24 3.24 0 1 0 0-6.48 3.24 3.24 0 0 0 0 6.48Zm6.34-8.4a1.16 1.16 0 1 1-2.32 0 1.16 1.16 0 0 1 2.32 0Z" />
                      ) : network === 'facebook' ? (
                        <path d="M13.5 22v-8.2h2.75l.41-3.19H13.5V8.57c0-.92.26-1.55 1.58-1.55h1.69V4.17A22.6 22.6 0 0 0 14.3 4c-2.44 0-4.12 1.49-4.12 4.23v2.38H7.42v3.19h2.76V22h3.32Z" />
                      ) : network === 'whatsapp' ? (
                        <path d="M20.52 3.48A11.8 11.8 0 0 0 12.05 0C5.46 0 .1 5.36.1 11.95c0 2.11.55 4.17 1.6 5.99L0 24l6.2-1.63a11.9 11.9 0 0 0 5.84 1.5h.01c6.59 0 11.95-5.36 11.95-11.95 0-3.19-1.24-6.19-3.48-8.44ZM12.05 21.8h-.01a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.68.97.98-3.59-.24-.37a9.86 9.86 0 0 1-1.51-5.27c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7c0 5.46-4.44 9.84-9.94 9.84Zm5.43-7.37c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.76-1.66-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.5h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.01-1.04 2.46 0 1.45 1.06 2.85 1.21 3.05.15.2 2.09 3.19 5.06 4.47.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.7.25-1.29.17-1.42-.07-.12-.27-.2-.57-.35Z" />
                      ) : network === 'tiktok' ? (
                        <path d="M16.6 5.82A5.4 5.4 0 0 0 15.55 2h-3.4v13.7a2.32 2.32 0 1 1-1.66-2.23V10a5.72 5.72 0 1 0 5.06 5.68V8.6a8.8 8.8 0 0 0 4.15 1.13V6.33a5.4 5.4 0 0 1-3.1-.51Z" />
                      ) : (
                        <circle cx="12" cy="12" r="9" />
                      )}
                    </svg>
                  </a>
                ))}
              </div>
            ) : null}
          </div>

          {footerLinksData.map((group) => (
            <div key={group.title}>
              <h3 className="baby-shop-display text-[17px] text-white">{group.title}</h3>
              <ul className="mt-4 space-y-2.5">
                {group.links.map((link) => (
                  <li key={`${group.title}-${link.label}`}>
                    <Link
                      to={link.to}
                      className="inline-flex min-h-6 items-center text-[13px] text-white/90 transition-opacity hover:opacity-75"
                      onClick={(event) => {
                        if (shouldForceDocumentNavigation) {
                          event.preventDefault();
                          window.location.assign(link.to);
                        }
                      }}
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div>
            <h3 className="baby-shop-display text-[17px] text-white">إنستجرام</h3>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {instagramShots.map((src, index) => (
                <Link
                  key={src}
                  to={homePath}
                  className="group block aspect-square overflow-hidden rounded-lg bg-white/10"
                  aria-label={`صورة إنستجرام ${index + 1}`}
                >
                  <img
                    src={src}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-dashed border-white/45 pt-5 text-center text-[11px] text-white/85 md:flex-row md:text-start">
          <p>{resolvedCopyright}</p>
          <p className="flex flex-wrap items-center justify-center gap-3">
            <span>الدفع عند الاستلام</span>
            <span aria-hidden="true">•</span>
            <span>شحن لكل المحافظات</span>
            <span aria-hidden="true">•</span>
            <span>استبدال خلال 14 يوم</span>
          </p>
        </div>
      </div>
    </footer>
  );
};

export default BabyShopFooter;
