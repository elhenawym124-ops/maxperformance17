import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { StorefrontFooterController } from "../../components/footer/storefrontFooter/useStorefrontFooterController";
import { useStorefrontLocale } from "../../i18n";
import { persistStorefrontLocale } from "../../i18n/storefrontLocale";
import { buildStorefrontPath } from "../../utils/paths";
import { CH_MEDIA, CH_PRESS } from "./chantillyData";
import "./chantilly.css";

const SOCIAL_ICONS: Record<string, React.ReactNode> = {
  facebook: <path d="M13.5 21v-7h2.4l.4-2.8h-2.8V9.4c0-.8.2-1.4 1.4-1.4h1.5V5.5c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2H8v2.8h2.5v7h3Z" fill="currentColor" />,
  youtube: <><path d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8Z" fill="currentColor" /><path d="m10 15.2 5-3.2-5-3.2v6.4Z" fill="#232323" /></>,
  instagram: <><rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.8" fill="none" /><circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" fill="none" /><circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" /></>,
  tiktok: <path d="M16.5 3c.4 2.1 1.7 3.4 3.8 3.6v2.7c-1.4 0-2.7-.4-3.8-1.2v5.5c0 3.2-2.2 5.4-5.2 5.4A5.1 5.1 0 0 1 6 13.9c0-3 2.3-5.2 5.3-5.1v2.8c-1.4-.2-2.6.8-2.6 2.3 0 1.3 1 2.4 2.4 2.4 1.5 0 2.5-1 2.5-2.7V3h2.9Z" fill="currentColor" />,
  twitter: <path d="M17.2 3h3.1l-6.8 7.8L21.6 21h-6.3l-4.9-6.4L4.7 21H1.6l7.3-8.3L1.4 3h6.5l4.4 5.8L17.2 3Zm-1.1 16.2h1.7L7.1 4.7H5.3l10.8 14.5Z" fill="currentColor" />,
  x: <path d="M17.2 3h3.1l-6.8 7.8L21.6 21h-6.3l-4.9-6.4L4.7 21H1.6l7.3-8.3L1.4 3h6.5l4.4 5.8L17.2 3Zm-1.1 16.2h1.7L7.1 4.7H5.3l10.8 14.5Z" fill="currentColor" />,
};

const PAYMENTS = [
  { file: "visa.svg", alt: "Visa" },
  { file: "mastercard.svg", alt: "Mastercard" },
  { file: "american-express.svg", alt: "American Express" },
  { file: "paypal.svg", alt: "PayPal" },
  { file: "diners-club.svg", alt: "Diners Club" },
  { file: "discover.svg", alt: "Discover" },
];

export const ChantillyFooter: React.FC<{ controller: StorefrontFooterController }> = ({ controller }) => {  const {
    theme,
    displayStoreName,
    footerCopyrightText,
    footerLinksData,
    legalLinks,
    socialIcons,
  } = controller;
  const location = useLocation();
  const navigate = useNavigate();
  const { locale } = useStorefrontLocale(controller.theme?.defaultLocale);
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);

  const brand = displayStoreName || "SYMMETRY";

  const linkFor = (to: string) => buildStorefrontPath(location.pathname, to, location.search);

  const columns = locale === "en" && footerLinksData?.length
    ? footerLinksData
    : [
        {
          title: locale === "ar" ? "عن المتجر" : "About",
          links: [
            { label: locale === "ar" ? "مدونتنا" : "Our blog", to: linkFor("/shop") },
            { label: locale === "ar" ? "من نحن" : "About Us", to: linkFor("/shop") },
            { label: locale === "ar" ? "اتصلي بنا" : "Contact Us", to: linkFor("/contact") },
            { label: locale === "ar" ? "الأسئلة الشائعة" : "FAQs", to: linkFor("/contact") },
            { label: locale === "ar" ? "بحث" : "Search", to: linkFor("/shop") },
          ],
        },
        {
          title: locale === "ar" ? "المتجر" : "Shop",
          links: [
            { label: locale === "ar" ? "توبات سباحة" : "Swim Tops", to: linkFor("/shop?category=swim-tops") },
            { label: locale === "ar" ? "بوتومات سباحة" : "Swim Bottoms", to: linkFor("/shop?category=bikinis") },
            { label: locale === "ar" ? "قطعة واحدة" : "One Pieces", to: linkFor("/shop?category=one-pieces") },
            { label: locale === "ar" ? "ملابس الشاطئ" : "Cover-ups", to: linkFor("/shop?category=beachwear") },
          ],
        },
      ];

  const socials = Object.entries(socialIcons || {}) as Array<[string, string]>;
  const fallbackSocials = ["facebook", "youtube", "instagram", "tiktok", "twitter"];
  const socialEntries: Array<[string, string]> = socials.length
    ? socials
    : fallbackSocials.map((name) => [name, `https://${name}.com`] as [string, string]);

  const legalItems: Array<{ label: string; to: string }> = locale === "en" && legalLinks?.length
    ? legalLinks
    : [
        { label: locale === "ar" ? "الخصوصية" : "Privacy Policy", to: linkFor("/privacy") },
        { label: locale === "ar" ? "الشحن" : "Shipping Policy", to: linkFor("/shipping") },
        { label: locale === "ar" ? "الأسئلة الشائعة" : "FAQs", to: linkFor("/contact") },
        { label: locale === "ar" ? "الإرجاع" : "Returns Policy", to: linkFor("/returns") },
      ];

  const switchLocale = () => {
    const next = locale === "ar" ? "en" : "ar";
    persistStorefrontLocale(next);
    window.dispatchEvent(new CustomEvent("storefront:locale-change", { detail: { locale: next } }));
    const params = new URLSearchParams(location.search);
    params.set("lang", next);
    navigate(`${location.pathname}?${params.toString()}`, { replace: true });
  };

  return (
    <div className="ch-theme ch-footer-wrap">
      <div className="ch-press-marquee" aria-hidden="true">
        <div className="ch-press-track">
          {[...CH_PRESS, ...CH_PRESS, ...CH_PRESS].map((press, index) => (
            <img key={`${press.alt}-${index}`} src={press.src} alt={press.alt} />
          ))}
        </div>
      </div>

      <footer className="ch-footer">
        <div className="ch-footer__inner">
          <div className="ch-footer__grid">
            <div className="ch-footer__brand">
              <p className="ch-footer__about">
                {locale === "ar"
                  ? "بيست سويم وير بوتيك ملابس سباحة في هيرموسا بيتش بكاليفورنيا. بيئة دافئة تشعر فيها المرأة بالأمان في جسدها، بلا حدود للعمر أو المقاس أو القوام، بملابس سباحة بمقاس مريح وملمس جميل."
                  : "Best Swimwear is a bikini boutique, in sunny Hermosa Beach, California. A warm environment where instead of feeling self-conscious she feels secure in her own body, not limited by age, size or shape, wearing swimwear that fits and feels good."}
              </p>
              <Link to={linkFor("/")} className="ch-footer__logo">
                <img src={`${CH_MEDIA}/logo-white.svg`} alt={brand} />
              </Link>
              <div className="ch-footer__social">
                {socialEntries.map(([name, href]) => (
                  <a key={name} href={String(href)} target="_blank" rel="noreferrer" aria-label={name}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">{SOCIAL_ICONS[name] || SOCIAL_ICONS['instagram']}</svg>
                  </a>
                ))}
              </div>
            </div>

            {columns.map((group) => (
              <div className="ch-footer__col" key={group.title}>
                <h3>{group.title}</h3>
                <ul>
                  {group.links.map((link) => (
                    <li key={`${group.title}-${link.label}`}>
                      <Link to={link.to}>{link.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            <div className="ch-footer__newsletter">
              <h3>{locale === "ar" ? "النشرة البريدية" : "Newsletter"}</h3>
              <p>
                {locale === "ar"
                  ? "كوني أول من يعرف عن التخفيضات والمنتجات الجديدة والعروض الحصرية!"
                  : "Be the first to know about sales, new product launches and exclusive offers!"}
              </p>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!email.trim()) return;
                  setSubscribed(true);
                  setEmail("");
                }}
              >
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={subscribed ? (locale === "ar" ? "شكرًا لاشتراكك" : "Thank you for subscribing") : (locale === "ar" ? "بريدك الإلكتروني" : "Your email")}
                  aria-label={locale === "ar" ? "البريد الإلكتروني" : "Email"}
                />
                <button type="submit">{locale === "ar" ? "اشتركي" : "SUBSCRIBE"}</button>
              </form>
            </div>
          </div>

          <div className="ch-footer__divider" />

          <div className="ch-footer__bottom">
            <button type="button" className="ch-footer__country" onClick={switchLocale}>
              {locale === "ar" ? "فرنسا (EUR €)" : "France (EUR €)"} <span>⌄</span>
            </button>
            <div className="ch-footer__payments">
              {PAYMENTS.map((payment) => (
                <img
                  key={payment.file}
                  src={`${CH_MEDIA}/payments/${payment.file}`}
                  alt={payment.alt}
                />
              ))}
            </div>
          </div>

          <div className="ch-footer__legal">
            <p>
              {theme?.footer?.copyrightText ||
                footerCopyrightText ||
                `© ${new Date().getFullYear()} ${brand}. ${locale === "ar" ? "جميع الحقوق محفوظة" : "All rights reserved"}`}
            </p>
            <div>
              {legalItems.map((link) => (
                <Link key={link.label} to={link.to}>{link.label}</Link>
              ))}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default ChantillyFooter;
