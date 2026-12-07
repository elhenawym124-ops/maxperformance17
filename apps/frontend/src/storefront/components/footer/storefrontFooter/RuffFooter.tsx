import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { buildStorefrontPath } from '../../../utils/paths';
import { useStorefrontTheme } from '../../../engine/ThemeProvider';
import { RUFF_FOOTER_GROUPS } from '../../../sections/ruff/ruffData';
import { RUFF_PAYMENT_SVGS } from '../../../sections/ruff/ruffPayments';
import '../../../sections/ruff/ruff.css';

const SocialIcon: React.FC<{ name: 'facebook' | 'instagram' | 'youtube' | 'tiktok' }> = ({ name }) => {
  if (name === 'facebook') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.2 0-1-.1-1.9-.1-2.3 0-3.9 1.4-3.9 4V11H8v3h2.6v7h2.9z" />
      </svg>
    );
  }
  if (name === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="4" y="4" width="16" height="16" rx="4.5" />
        <circle cx="12" cy="12" r="3.5" />
        <circle cx="17" cy="7" r="0.9" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (name === 'youtube') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d="M21.6 8.2c-.2-1.2-1-2-2.2-2.2C17.6 5.7 15 5.6 12 5.6s-5.6.1-7.4.4C3.4 6.2 2.6 7 2.4 8.2 2.2 9.4 2.1 10.6 2.1 12s.1 2.6.3 3.8c.2 1.2 1 2 2.2 2.2 1.8.3 4.4.4 7.4.4s5.6-.1 7.4-.4c1.2-.2 2-1 2.2-2.2.2-1.2.3-2.4.3-3.8s-.1-2.6-.3-3.8zM10 15.2V8.8l5.2 3.2-5.2 3.2z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M16.6 5.8c.5 1.1 1.3 2 2.4 2.5V11c-1.3 0-2.6-.4-3.7-1.1v5.2a5.1 5.1 0 11-4.4-5v2.7a2.4 2.4 0 101.7 2.3V2.6h2.7c.1 1.2.6 2.3 1.3 3.2z" />
    </svg>
  );
};

export const RuffFooter: React.FC = () => {
  const location = useLocation();
  const { theme } = useStorefrontTheme();
  const brandName = (theme.header?.brandName || 'RAFIQ').trim();
  const displayBrand = brandName ? `${brandName.charAt(0).toUpperCase()}${brandName.slice(1).toLowerCase()}` : 'Rafiq';
  const [email, setEmail] = React.useState('');
  const [subscribed, setSubscribed] = React.useState(false);
  const href = (to: string) => buildStorefrontPath(location.pathname, to, location.search);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (email.trim()) setSubscribed(true);
  };

  return (
    <footer className="ruff-footer">
      <div className="ruff-container">
        <div className="ruff-footer__grid">
          <div className="ruff-footer__left">
            <div className="ruff-footer__newsletter">
              <h2 className="ruff-footer__heading">
                Sign Up for <span className="ruff-mark ruff-mark--pink">10% Off</span> Your First Order
              </h2>
              {subscribed ? (
                <p className="ruff-footer__thanks">Thanks — check your inbox for the code.</p>
              ) : (
                <form onSubmit={submit} className="ruff-footer__form">
                  <label className="ruff-sr-only" htmlFor="ruff-newsletter">Email</label>
                  <input
                    id="ruff-newsletter"
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="Email"
                  />
                  <button type="submit">Subscribe</button>
                </form>
              )}
            </div>

            <div className="ruff-footer__wordmark" aria-label={brandName}>{brandName.toUpperCase()}</div>
          </div>

          <div className="ruff-footer__right">
            <div className="ruff-footer__links">
              {RUFF_FOOTER_GROUPS.map((group) => (
                <div key={group.title} className="ruff-footer__group">
                  <p className="ruff-footer__group-title">{group.title}</p>
                  {group.links.map((link) => (
                    <Link key={link.label} to={href(link.to)} className="ruff-footer__link">
                      {link.label}
                    </Link>
                  ))}
                </div>
              ))}
              <div className="ruff-footer__region">
                <img src="/assets/themes/tpl-078-rafiq-pets/ruff/flag-fr.svg" alt="" />
                <span>EUR €</span>
                <span>EN</span>
              </div>
            </div>

            <div className="ruff-footer__instagram">
              <img src="/assets/themes/tpl-078-rafiq-pets/ruff/instagram-cat.webp" alt="Cat in a blue harness on a blue rug" loading="lazy" />
              <p className="ruff-footer__instagram-title">
                <span className="ruff-mark ruff-mark--blue">Follow Us on Instagram</span>
              </p>
              <a
                href="https://instagram.com"
                target="_blank"
                rel="noreferrer"
                className="ruff-footer__instagram-link"
              >
                @{displayBrand.toLowerCase()}
              </a>
            </div>
          </div>
        </div>

        <div className="ruff-footer__bottom">
          <p className="ruff-footer__copyright">© 2026 {displayBrand}. All rights reserved.</p>
          <div className="ruff-footer__social">
            {(['facebook', 'instagram', 'youtube', 'tiktok'] as const).map((name) => (
              <a
                key={name}
                href={name === 'facebook' ? 'https://facebook.com' : name === 'instagram' ? 'https://instagram.com' : name === 'youtube' ? 'https://youtube.com' : 'https://tiktok.com'}
                target="_blank"
                rel="noreferrer"
                aria-label={name}
              >
                <SocialIcon name={name} />
              </a>
            ))}
          </div>
          <div className="ruff-footer__payments" aria-label="Payment methods">
            {RUFF_PAYMENT_SVGS.map((svg, index) => (
              <span key={index} dangerouslySetInnerHTML={{ __html: svg }} />
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
};

export default RuffFooter;
