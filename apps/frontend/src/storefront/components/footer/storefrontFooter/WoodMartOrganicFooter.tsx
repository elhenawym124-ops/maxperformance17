import React from 'react';
import { Link } from 'react-router-dom';
import { buildStorefrontPath } from '../../../utils/paths';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import { renderStorefrontSocialBrandIcon } from './FooterSocialIcons';

export const WoodMartOrganicFooter: React.FC<{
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
    socialIcons,
    shouldForceDocumentNavigation,
  } = controller;

  const isRtl = theme.direction === 'rtl';
  const isThemePreview = new URLSearchParams(location.search).has('previewTheme');

  const scopedHref = (target: string) =>
    buildStorefrontPath(
      location.pathname,
      target.startsWith('/') ? target : `/${target}`,
      location.search,
    );

  const safeBrand = isThemePreview
    ? theme.header?.brandName || 'مزرعة أورجانيك'
    : displayStoreName || 'مزرعة أورجانيك';

  const safeDescription =
    isThemePreview ||
    !footerDescriptionText ||
    footerDescriptionText.includes('عروض كايرو')
      ? theme.footer?.description ||
        (isRtl
          ? 'متجر مزرعة أورجانيك للمنتجات العضوية الطبيعية 100% — عصائر معصورة على البارد، آيس كريم فواكه طبيعي، وشاي أعشاب وفواكه طازجة يومياً من المزرعة لباب البيت.'
          : 'Organic fresh produce, cold-pressed fruit juices, natural fruit sorbets, and superfood pantry staples.')
      : footerDescriptionText;

  const safeCopyright =
    isThemePreview ||
    !footerCopyrightText ||
    footerCopyrightText.includes('عروض كايرو')
      ? theme.footer?.copyrightText ||
        (isRtl
          ? `© ${new Date().getFullYear()} ${safeBrand} — جميع الحقوق محفوظة.`
          : `© ${new Date().getFullYear()} ${safeBrand}. All rights reserved.`)
      : footerCopyrightText;

  const recentPosts = [
    {
      title: isRtl
        ? 'فوائد العصائر المعصورة على البارد لتعزيز المناعة اليومية'
        : 'Cold-pressed fruit juices for daily immunity',
      date: isRtl ? '23 يوليو 2026' : '23 Jul 2026',
      image: '/assets/themes/tpl-064-mazra3a-produce/mosaic-fruit-juice.jpg',
      to: scopedHref('/collections'),
    },
    {
      title: isRtl
        ? 'كيف تختار فواكه التوت العضوية وتحافظ عليها طازجة طوال الأسبوع'
        : 'How to pick and store organic seasonal berries',
      date: isRtl ? '18 يوليو 2026' : '18 Jul 2026',
      image: '/assets/themes/tpl-064-mazra3a-produce/mosaic-berries.jpg',
      to: scopedHref('/collections'),
    },
  ];

  const ourStores = isRtl
    ? [
        'القاهرة الجديدة',
        'المعادي',
        'الشيخ زايد',
        'التجمع الخامس',
        'المهندسين',
        'الإسكندرية',
      ]
    : ['New Cairo', 'Maadi', 'Sheikh Zayed', 'Fifth Settlement', 'Mohandessin', 'Alexandria'];

  const usefulLinks =
    footerLinksData[0]?.links?.length
      ? footerLinksData[0].links
      : [
          { label: isRtl ? 'سياسة الخصوصية' : 'Privacy Policy', to: scopedHref('/contact') },
          { label: isRtl ? 'الاستبدال والاسترجاع' : 'Returns', to: scopedHref('/contact') },
          { label: isRtl ? 'الشروط والأحكام' : 'Terms & Conditions', to: scopedHref('/contact') },
          { label: isRtl ? 'تواصل معنا' : 'Contact Us', to: scopedHref('/contact') },
          { label: isRtl ? 'مدونة التغذية' : 'Latest News', to: scopedHref('/collections') },
          { label: isRtl ? 'جميع الأقسام' : 'Collections', to: scopedHref('/collections') },
        ];

  const footerMenuLinks =
    footerLinksData[1]?.links?.length
      ? footerLinksData[1].links
      : [
          { label: isRtl ? 'آيس كريم فواكه' : 'Fruit Ice Cream', to: scopedHref('/shop?category=ice-cream') },
          { label: isRtl ? 'شاي الفواكه' : 'Fruit Tea', to: scopedHref('/shop?category=fruit-tea') },
          { label: isRtl ? 'عصائر طازجة' : 'Fresh Juices', to: scopedHref('/shop?category=juice') },
          { label: isRtl ? 'مربى طبيعية' : 'Natural Jam', to: scopedHref('/shop?category=fruit-jam') },
          { label: isRtl ? 'بودرة سوبرفود' : 'Superfood Powder', to: scopedHref('/shop?category=powder') },
          { label: isRtl ? 'تسوق الكل' : 'Shop All', to: scopedHref('/shop') },
        ];

  const contactRows =
    !isThemePreview && footerContactRows.length > 0
      ? footerContactRows
      : [
          {
            label: isRtl ? 'العنوان' : 'Address',
            value: isRtl ? 'التجمع الخامس، القاهرة الجديدة، مصر' : 'New Cairo, Egypt',
          },
          {
            label: isRtl ? 'الهاتف' : 'Phone',
            value: '19842',
            href: 'tel:19842',
          },
          {
            label: isRtl ? 'البريد' : 'Email',
            value: 'hello@mazra3a-organic.com',
            href: 'mailto:hello@mazra3a-organic.com',
          },
        ];

  const socialEntries = Object.entries(socialIcons || {}).filter(([, url]) => Boolean(url));
  const paymentLabels = isRtl
    ? ['VISA', 'Mastercard', 'ميزة', 'InstaPay', 'الدفع عند الاستلام']
    : ['VISA', 'Mastercard', 'Meeza', 'InstaPay', 'Cash on Delivery'];

  return (
    <footer
      dir={theme.direction}
      data-testid="woodmart-organic-footer"
      className={`w-full border-t border-[#E6E6E6] text-[#767676] ${
        theme.id === 'tpl-003-local-market-women-fashion'
          ? 'bg-[#F5EFE5]'
          : theme.id === 'tpl-002-marketplace-multi-women-fashion'
            ? 'bg-[#F7F3EC]'
            : 'bg-white'
      }`}
    >
      {/* 5-Column Main Footer Grid matching WoodMart Organic */}
      <div className="mx-auto max-w-[1222px] px-4 py-12 md:px-6 md:py-14">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-[1.35fr_1.25fr_0.85fr_0.85fr_0.85fr] lg:gap-7">
          {/* Column 1: Brand Logo, Description, Contact Info */}
          <div className="space-y-4 text-start">
            <Link
              to={homePath}
              reloadDocument={shouldForceDocumentNavigation}
              className="inline-flex items-center gap-2 text-[#242424]"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 28 28"
                fill="none"
                aria-hidden="true"
                className="shrink-0 text-[#83AC2B]"
              >
                <path
                  d="M14 24V12"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d="M14 14C14 8.5 18.5 4.5 24 4C23.5 9.8 19.5 14 14 14Z"
                  fill="currentColor"
                />
                <path
                  d="M14 17C14 11.8 10 8.5 4.5 8C5 13.5 8.8 17 14 17Z"
                  fill="currentColor"
                  fillOpacity="0.78"
                />
              </svg>
              <span className="font-heading text-2xl font-extrabold leading-none text-[#242424]">
                {safeBrand}
                <span className="text-[#83AC2B]">.</span>
              </span>
            </Link>

            <p className="text-[13px] leading-6 text-[#767676]">{safeDescription}</p>

            <ul className="space-y-2 text-[13px] text-[#767676]">
              {contactRows.map((row) => (
                <li key={`${row.label}-${row.value}`} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#83AC2B]" />
                  {row.href ? (
                    <a
                      href={row.href}
                      className="inline-flex min-h-[24px] items-center transition-colors hover:text-[#83AC2B]"
                    >
                      {row.label}: <span dir="ltr">{row.value}</span>
                    </a>
                  ) : (
                    <span>
                      {row.label}: {row.value}
                    </span>
                  )}
                </li>
              ))}
            </ul>

            {socialEntries.length > 0 ? (
              <div className="flex items-center gap-2.5 pt-1">
                {socialEntries.map(([platform, url]) => (
                  <a
                    key={platform}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={platform}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E6E6E6] text-[#555555] transition-colors hover:border-[#83AC2B] hover:bg-[#83AC2B] hover:text-white"
                  >
                    {renderStorefrontSocialBrandIcon(platform)}
                  </a>
                ))}
              </div>
            ) : null}
          </div>

          {/* Column 2: Recent Posts */}
          <div className="text-start">
            <h3 className="font-heading text-[15px] font-bold text-[#333333]">
              {isRtl ? 'أحدث المقالات' : 'RECENT POSTS'}
            </h3>
            <div className="mt-2 mb-4 h-[2px] w-8 bg-[#83AC2B]" />
            <div className="space-y-4">
              {recentPosts.map((post, idx) => (
                <Link
                  key={idx}
                  to={post.to}
                  reloadDocument={shouldForceDocumentNavigation}
                  className="group flex items-start gap-3 border-b border-[#F2F2F2] pb-3.5 last:border-b-0 last:pb-0"
                >
                  <div className="h-[58px] w-[58px] shrink-0 overflow-hidden bg-[#F8F8F8]">
                    <img
                      src={post.image}
                      alt={post.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[13px] font-semibold leading-5 text-[#333333] transition-colors group-hover:text-[#83AC2B]">
                      {post.title}
                    </p>
                    <p className="mt-1 text-[11px] text-[#999999]">{post.date}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          {/* Column 3: Our Stores / Coverage */}
          <div className="text-start">
            <h3 className="font-heading text-[15px] font-bold text-[#333333]">
              {isRtl ? 'فروعنا والتغطية' : 'OUR STORES'}
            </h3>
            <div className="mt-2 mb-4 h-[2px] w-8 bg-[#83AC2B]" />
            <ul className="space-y-2.5 text-[13px]">
              {ourStores.map((city) => (
                <li key={city}>
                  <Link
                    to={scopedHref('/contact')}
                    reloadDocument={shouldForceDocumentNavigation}
                    className="inline-flex min-h-[24px] min-w-[24px] items-center text-[#767676] transition-colors hover:text-[#83AC2B]"
                  >
                    {city}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: Useful Links */}
          <div className="text-start">
            <h3 className="font-heading text-[15px] font-bold text-[#333333]">
              {footerLinksData[0]?.title || (isRtl ? 'روابط مفيدة' : 'USEFUL LINKS')}
            </h3>
            <div className="mt-2 mb-4 h-[2px] w-8 bg-[#83AC2B]" />
            <ul className="space-y-2.5 text-[13px]">
              {usefulLinks.slice(0, 6).map((link) => (
                <li key={`${link.label}-${link.to}`}>
                  <Link
                    to={link.to}
                    reloadDocument={shouldForceDocumentNavigation}
                    className="inline-flex min-h-[24px] min-w-[24px] items-center text-[#767676] transition-colors hover:text-[#83AC2B]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 5: Footer Menu */}
          <div className="text-start">
            <h3 className="font-heading text-[15px] font-bold text-[#333333]">
              {footerLinksData[1]?.title || (isRtl ? 'أقسام المتجر' : 'FOOTER MENU')}
            </h3>
            <div className="mt-2 mb-4 h-[2px] w-8 bg-[#83AC2B]" />
            <ul className="space-y-2.5 text-[13px]">
              {footerMenuLinks.slice(0, 6).map((link) => (
                <li key={`${link.label}-${link.to}`}>
                  <Link
                    to={link.to}
                    reloadDocument={shouldForceDocumentNavigation}
                    className="inline-flex min-h-[24px] min-w-[24px] items-center text-[#767676] transition-colors hover:text-[#83AC2B]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Bottom Copyright & Payment Bar */}
      <div className="border-t border-[#EFEFEF] bg-white">
        <div className="mx-auto flex max-w-[1222px] flex-col items-center justify-between gap-4 px-4 py-5 text-xs md:flex-row md:px-6">
          <p className="text-center text-[#767676] md:text-start">{safeCopyright}</p>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {paymentLabels.map((badge) => (
              <span
                key={badge}
                className="inline-flex h-7 items-center justify-center border border-[#E6E6E6] bg-[#FAFAFA] px-2.5 text-[11px] font-bold text-[#444444]"
              >
                {badge}
              </span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
};
