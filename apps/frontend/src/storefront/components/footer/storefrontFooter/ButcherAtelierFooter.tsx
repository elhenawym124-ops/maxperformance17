import React from 'react';
import { Link } from 'react-router-dom';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import { renderStorefrontSocialBrandIcon } from './FooterSocialIcons';

export const ButcherAtelierFooter: React.FC<{ controller: StorefrontFooterController }> = ({
  controller,
}) => {
  const {
    theme,
    displayStoreName,
    footerDescriptionText,
    footerContactRows,
    isMinimal,
    footerLinksData,
    legalLinks,
    socialIcons,
    footerCopyrightText,
    shouldForceDocumentNavigation,
  } = controller;

  const bgToken = theme?.tokens?.colors?.background || '';
  const isLight = Boolean(
    bgToken.includes('100%') ||
    bgToken.includes('98%') ||
    bgToken.includes('95%') ||
    bgToken === '0 0% 100%'
  );

  const isEnglish = theme.direction === 'ltr';
  const isOrganicButchery = theme.id === 'tpl-065-qassab-noir';

  const safeDescription =
    !isEnglish &&
    footerDescriptionText &&
    !footerDescriptionText.includes("أفضل المنتجات والخدمات") &&
    !footerDescriptionText.includes("عروض كايرو")
      ? footerDescriptionText
      : theme.footer?.description ||
        "قصابة نوار — تقطيعات مختارة بوزن مكتوب وتغليف مبرد يوصلك طازة حتى باب بيتك تحت إشراف بيطري كامل.";

  const safeCopyright =
    !isEnglish &&
    footerCopyrightText &&
    !footerCopyrightText.includes("عروض كايرو") &&
    !(isLight && footerCopyrightText.includes("Swan"))
      ? footerCopyrightText
      : theme.footer?.copyrightText ||
        `© ${new Date().getFullYear()} ${displayStoreName || "قصابة"}. جميع الحقوق محفوظة — ذبح بلدي حلال.`;

  return (
    <footer
      dir={theme.direction}
      className={
        isLight
          ? "border-t border-[#1e1b16] bg-[#191511] text-[#f5f2eb]"
          : "border-t border-[#37312c] bg-[#080706] text-[#f4ead8]"
      }
    >
      {isLight && (
        <div className="w-full bg-black px-4 py-2 text-center text-[11px] text-[#c7bfb5]">
          {theme.direction === 'rtl'
            ? '*لا يمكن الجمع بين العروض والخصومات الترويجية. تطبق الشروط والأحكام على التوصيل المبرد.'
            : '*Offers and promotions cannot be combined. Terms and exclusions apply.'}
        </div>
      )}
      <div className="container px-4 py-10 md:px-6 md:py-12">
        <div
          className={`grid gap-8 border-y py-6 ${
            !isMinimal && footerLinksData.length >= 3
              ? "lg:grid-cols-[minmax(0,1.35fr)_repeat(3,minmax(0,0.75fr))]"
              : "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)_minmax(0,0.85fr)]"
          } ${
            isLight ? "border-white/15" : "border-[#37312c]"
          }`}
        >
          <div className="space-y-5">
            {!isOrganicButchery ? (
              <span
                className={`inline-flex px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.28em] ${
                  isLight
                    ? "border border-[#c5b28b]/50 bg-[#3a462f] text-[#f3ead8]"
                    : "border border-[#8b6b3e] bg-[#15110f] text-[#d7b674]"
                }`}
              >
                {isLight ? "Certified Organic Butchery" : "Premium butcher shop"}
              </span>
            ) : null}
            {isOrganicButchery && theme.header?.logoUrl ? (
              <img
                src={theme.header.logoUrl}
                alt={displayStoreName}
                className="h-[52px] w-auto object-contain"
                style={{ filter: "brightness(0) invert(1)" }}
                loading="lazy"
              />
            ) : (
              <h2
                className={`font-heading text-[2.2rem] font-black leading-tight md:text-[3rem] ${
                  isLight ? "text-white" : "text-[#fff7e8]"
                }`}
              >
                {displayStoreName}
              </h2>
            )}
            <p className={`max-w-xl text-sm leading-7 ${isLight ? "text-[#d8dfd2]" : "text-[#b7ab9c]"}`}>
              {safeDescription}
            </p>
            {isOrganicButchery && theme.footer?.contactRows?.length ? (
              <div className={`space-y-1.5 text-sm ${isLight ? "text-[#d8dfd2]" : "text-[#b7ab9c]"}`}>
                {theme.footer.contactRows.map((row) =>
                  row.href ? (
                    <a
                      key={`${row.label}-${row.value}`}
                      href={row.href}
                      className={`block min-h-[24px] transition-colors ${isLight ? "hover:text-white" : "hover:text-[#fff7e8]"}`}
                    >
                      {row.value}
                    </a>
                  ) : (
                    <p key={`${row.label}-${row.value}`}>{row.value}</p>
                  ),
                )}
                <div className="flex items-center gap-2 pt-3">
                  <span className="inline-flex h-5 items-center gap-0.5 bg-[#00b67a] px-1.5 text-[11px] font-black leading-none text-white">
                    ★★★★★
                  </span>
                  <span className="text-xs">
                    {theme.direction === 'rtl' ? 'ممتاز · 710 تقييم على Trustpilot' : 'Excellent · 710 reviews on Trustpilot'}
                  </span>
                </div>
              </div>
            ) : footerContactRows.length ? (
              <div className="flex flex-wrap gap-2">
                {footerContactRows.map((row) =>
                  row.href ? (
                    <a
                      key={`${row.label}-${row.value}`}
                      href={row.href}
                      className={`border px-3 py-2 text-sm font-bold transition-colors ${
                        isLight
                          ? "border-white/15 bg-[#364129] text-[#f5f2eb] hover:border-[#c5b28b] hover:text-white"
                          : "border-[#37312c] bg-[#15110f] text-[#d6cbbb] hover:border-[#8b6b3e] hover:text-[#fff7e8]"
                      }`}
                    >
                      {row.label}: {row.value}
                    </a>
                  ) : (
                    <span
                      key={`${row.label}-${row.value}`}
                      className={`border px-3 py-2 text-sm font-bold ${
                        isLight
                          ? "border-white/15 bg-[#364129] text-[#f5f2eb]"
                          : "border-[#37312c] bg-[#15110f] text-[#d6cbbb]"
                      }`}
                    >
                      {row.label}: {row.value}
                    </span>
                  ),
                )}
              </div>
            ) : null}
          </div>

          {!isMinimal &&
            footerLinksData.map((group) => (
              <div
                key={group.title}
                className={`border-s ps-5 ${isLight ? "border-white/15" : "border-[#37312c]"}`}
              >
                <h3
                  className={`text-[10px] font-black uppercase tracking-[0.28em] ${
                    isLight ? "text-[#d4c49e]" : "text-[#d7b674]"
                  }`}
                >
                  {group.title}
                </h3>
                <ul className="mt-5 space-y-3">
                  {group.links.map((link) => (
                    <li key={link.label}>
                      <Link
                        to={link.to}
                        reloadDocument={shouldForceDocumentNavigation}
                        className={`inline-flex min-h-[24px] items-center text-sm font-bold transition-colors ${
                          isLight
                            ? "text-[#d8dfd2] hover:text-white"
                            : "text-[#b7ab9c] hover:text-[#fff7e8]"
                        }`}
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </div>

        <div
          className={`flex flex-col gap-4 border-b py-4 text-sm md:flex-row md:items-center md:justify-between ${
            isLight ? "border-white/15 text-[#c7d0be]" : "border-[#37312c] text-[#8f8579]"
          }`}
        >
          <div className="flex flex-wrap gap-4">
            {legalLinks.map((link) => (
              <Link
                key={link.label}
                to={link.to}
                reloadDocument={shouldForceDocumentNavigation}
                className={`inline-flex min-h-[24px] items-center transition-colors ${isLight ? "hover:text-white" : "hover:text-[#f4ead8]"}`}
              >
                {link.label}
              </Link>
            ))}
          </div>
          {isLight && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {['AMEX', 'Apple Pay', 'Google Pay', 'Klarna', 'Mastercard', 'PayPal', 'Meeza', 'VISA'].map((pm) => (
                <span
                  key={pm}
                  className="inline-flex h-6 items-center justify-center rounded-[2px] border border-white/15 bg-white/90 px-2 text-[9px] font-black text-[#1c1c1c]"
                >
                  {pm}
                </span>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {Object.entries(socialIcons).map(([social, url]) =>
              url ? (
                <a
                  key={social}
                  href={url as string}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex h-9 w-9 items-center justify-center border text-xs font-black uppercase transition-colors ${
                    isLight
                      ? "border-white/20 text-[#f3ead8] hover:border-[#d4c49e] hover:text-white"
                      : "border-[#37312c] text-[#d7b674] hover:border-[#8b6b3e] hover:text-[#fff7e8]"
                  }`}
                  aria-label={
                    theme.direction === 'rtl'
                      ? `تابعنا على ${social}`
                      : `Follow us on ${social}`
                  }
                >
                  {renderStorefrontSocialBrandIcon(social) ?? social[0]?.toUpperCase()}
                </a>
              ) : null,
            )}
          </div>
        </div>

        <p className={`pt-5 text-sm ${isLight ? "text-[#c7d0be]" : "text-[#8f8579]"}`}>
          {safeCopyright}
        </p>
      </div>
    </footer>
  );
};
