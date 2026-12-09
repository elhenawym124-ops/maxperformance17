import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

interface StreamlinePromoProps {
  variant: 'offer' | 'getmove' | 'summer';
  title: React.ReactNode;
  subtitle?: string;
  buttonText?: string;
  buttonHref?: string;
  slides?: string[];
  video?: string;
  interval?: number;
  align?: 'bottom-right' | 'top-right' | 'center';
}

const Arrow: React.FC<{ direction: 'left' | 'right' }> = ({ direction }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    {direction === 'left' ? <path d="M15 5 8 12l7 7" /> : <path d="m9 5 7 7-7 7" />}
  </svg>
);

export const StreamlinePromo: React.FC<StreamlinePromoProps> = ({
  variant,
  title,
  subtitle,
  buttonText,
  buttonHref = '/shop',
  slides = [],
  video,
  interval = 3000,
  align = 'bottom-right',
}) => {
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (video || slides.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % slides.length);
    }, interval);
    return () => window.clearInterval(timer);
  }, [interval, slides.length, video]);

  const alignmentClass =
    align === 'top-right'
      ? 'vertical-top horizontal-right'
      : align === 'center'
        ? 'vertical-center horizontal-center'
        : 'vertical-bottom horizontal-right';

  return (
    <div className={`hero-wrapper hero-animated sl-promo sl-promo--${variant}`}>
      <div className="hero" data-natural="true">
        {video ? (
          <div className="hero__image-wrapper sl-promo__slides">
            <video className="sl-promo__video" autoPlay muted loop playsInline src={video} />
          </div>
        ) : (
          <div className="sl-promo__slides">
            {slides.map((slide, index) => (
              <div key={slide} className={`sl-promo__slide${index === active ? ' is-active' : ''}`}>
                <img src={slide} alt="" loading={index === 0 ? 'eager' : 'lazy'} />
              </div>
            ))}
          </div>
        )}

        <div className="hero__text-wrap">
          <div className="page-width">
            <div className={`hero__text-content ${alignmentClass}`}>
              <div className="hero__text-shadow">
                <div className="h1 hero__title">{title}</div>
                {subtitle ? <div className="hero__subtitle">{subtitle}</div> : null}
                {buttonText ? (
                  <div className="hero__link">
                    <Link className="btn" to={buttonHref}>
                      {buttonText}
                    </Link>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {!video && slides.length > 1 && variant === 'getmove' ? (
          <div className="sl-promo__controls">
            <button
              type="button"
              className="sl-promo__dot"
              aria-label="Previous slide"
              onClick={() => setActive((current) => (current - 1 + slides.length) % slides.length)}
            >
              <Arrow direction="left" />
            </button>
            <button
              type="button"
              className="sl-promo__dot"
              aria-label="Next slide"
              onClick={() => setActive((current) => (current + 1) % slides.length)}
            >
              <Arrow direction="right" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default StreamlinePromo;
