import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { StorefrontFooterController } from './useStorefrontFooterController';
import type { FooterLinkGroup } from './footerTypes';
import { buildStorefrontPath } from '../../../utils/paths';
import { resolvePreviewSource, resolvePreviewThemeId } from '../../../preview/previewContext';
import { MOTION_FOOTER_PROMOS, motionAsset } from '../../../sections/motion/motionData';
import '../../../sections/motion/motion.css';

const socialPaths: Record<string, React.ReactNode> = {
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  facebook: <path d="M14 8h3V4h-3c-2.8 0-5 2.2-5 5v3H6v4h3v8h4v-8h3l1-4h-4V9c0-.6.4-1 1-1Z" />,
  youtube: (
    <>
      <rect x="2.5" y="6" width="19" height="13" rx="4" />
      <path d="m10 9.5 5 3-5 3v-6Z" fill="currentColor" stroke="none" />
    </>
  ),
  tiktok: (
    <path d="M14.5 3h3c.4 2.4 1.9 4 4.3 4.2v3.1c-1.7 0-3.2-.5-4.5-1.4v6.2a6.1 6.1 0 1 1-5.3-6v3.2a2.9 2.9 0 1 0 2.1 2.8V3Z" fill="currentColor" stroke="none" />
  ),
  vimeo: <path d="M22 7.4c-.1 2-1.5 4.7-4.2 8.1-2.8 3.5-5.2 5.3-7.1 5.3-1.2 0-2.2-1.1-3-3.3L6 11.7C5.4 9.5 4.7 8.4 4 8.4c-.2 0-.7.3-1.6.9L1.5 8.1c1-.9 2-1.8 3-2.7C5.8 4.2 6.8 3.7 7.5 3.6c1.7-.2 2.7.9 3.1 3.3.4 2.6.7 4.2.9 4.8.5 2.2 1 3.3 1.6 3.3.5 0 1.2-.7 2.2-2.2 1-1.5 1.5-2.6 1.5-3.4.1-1.3-.4-2-1.5-2-.5 0-1 .1-1.6.4 1.1-3.5 3.1-5.2 6.1-5.1 2.2.1 3.3 1.6 3.2 4.7Z" fill="currentColor" stroke="none" />,
  pinterest: <path d="M12 3a9 9 0 0 0-3.3 17.4c-.1-.7-.2-1.9 0-2.7l1.1-4.8s-.3-.6-.3-1.4c0-1.4.8-2.4 1.8-2.4.8 0 1.2.6 1.2 1.4 0 .8-.5 2.1-.8 3.2-.2 1 .5 1.8 1.5 1.8 1.7 0 3.1-1.8 3.1-4.5 0-2.3-1.7-4-4.1-4-2.8 0-4.4 2.1-4.4 4.3 0 .8.3 1.7.7 2.2.1.1.1.2.1.3l-.3 1.1c0 .2-.1.2-.3.1-1.2-.6-2-2.4-2-3.8 0-3.1 2.3-6 6.5-6 3.4 0 6.1 2.4 6.1 5.7 0 3.4-2.1 6.1-5.1 6.1-1 0-1.9-.5-2.3-1.1l-.6 2.4c-.2.9-.8 1.9-1.2 2.6A9 9 0 1 0 12 3Z" fill="currentColor" stroke="none" />,
  twitter: <path d="M17.7 3h3.1l-6.8 7.8L22 21h-6.3l-4.9-6.4L5.2 21H2l7.3-8.4L2.3 3h6.4l4.4 5.9L17.7 3Zm-1.1 16.1h1.7L7.4 4.8H5.6l11 14.3Z" fill="currentColor" stroke="none" />,
};

const SocialIcon: React.FC<{ name: string }> = ({ name }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
    {socialPaths[name] || socialPaths['instagram']}
  </svg>
);

export const MotionFooterPromos: React.FC = () => {
  const location = useLocation();
  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  return (
    <section className="motion-theme m-footer-promos" dir="ltr">
      <div className="m-page-width m-footer-promos__grid">
        {MOTION_FOOTER_PROMOS.map((promo) => (
          <div key={promo.label} className="m-footer-promos__item">
            <p>{promo.text}</p>
            <Link to={href(promo.href)} className="m-btn m-btn--outline">
              {promo.label}
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
};

export const MotionFooter: React.FC<{ controller: StorefrontFooterController }> = ({ controller }) => {
  const { theme, settings, location, footerLinksData, displayStoreName } = controller;
  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === 'marketplace';
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const columns = useMemo<FooterLinkGroup[]>(() => {
    const configured = (theme.footer?.navigation || []) as Array<{
      title: string;
      links?: Array<{ label: string; to: string }>;
    }>;
    if (configured.length > 0) {
      return configured.map((group) => ({
        title: group.title,
        links: (group.links || []).map((link) => ({ label: link.label, to: link.to })),
      }));
    }
    return footerLinksData || [];
  }, [footerLinksData, theme.footer?.navigation]);

  const socials = Object.entries(theme.footer?.socialLinks || {}).filter(([, value]) => Boolean(value));
  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || 'EUR';
  const copyright =
    theme.footer?.copyrightText ||
    `© ${new Date().getFullYear()} ${displayStoreName || 'Motion Theme — Apparel'}`;
  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  return (
    <div className="motion-theme m-footer-wrap" dir="ltr">
      <section className="m-newsletter">
        <div className="m-newsletter__media" aria-hidden="true">
          <img src={motionAsset('newsletter.jpg')} alt="" loading="lazy" />
        </div>
        <div className="m-newsletter__panel">
          <div className="m-newsletter__content">
            <h2>Join the list</h2>
            <p>Get early access to new drops, trail notes, field guides, and the occasional offer worth acting on.</p>
            {subscribed ? (
              <p className="m-newsletter__thanks">Thanks — you’re on the list.</p>
            ) : (
              <form
                className="m-newsletter__form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (email.trim()) setSubscribed(true);
                }}
              >
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="Enter your email"
                  aria-label="Enter your email"
                />
                <button type="submit" className="m-btn">
                  Subscribe
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      <footer className="m-footer">
        <div className="m-page-width m-footer__grid">
          <div className="m-footer__cols">
            {columns.map((group) => (
              <div key={group.title} className="m-footer__col">
                <h3>{group.title}</h3>
                <ul>
                  {group.links.map((link) => (
                    <li key={`${group.title}-${link.label}`}>
                      <Link to={href(link.to)}>{link.label}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="m-footer__social">
            {socials.map(([name, url]) => (
              <a key={name} href={String(url)} target="_blank" rel="noreferrer" aria-label={name}>
                <SocialIcon name={name} />
              </a>
            ))}
          </div>
        </div>

        <div className="m-footer__bottom">
          <button type="button" className="m-footer__country">
            <span className="m-footer__flag" aria-hidden="true" />
            <span>{isPreview ? 'France (EUR €)' : `Egypt (${currency})`}</span>
            <svg viewBox="0 0 28 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m1.57 1.59 12.76 12.77L27.1 1.59" />
            </svg>
          </button>
          <p className="m-footer__copyright">
            {copyright} <span>Powered by {isPreview ? 'Shopify' : 'MaxP'}</span>
          </p>
        </div>
      </footer>
    </div>
  );
};

export default MotionFooter;
