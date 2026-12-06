import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { HeroSlide, HeroVariantProps } from './heroTypes';

export const ImpactSoundHero: React.FC<HeroVariantProps> = (props) => {
  const preparedSlides = useMemo(() => {
    const configured = (props.slides || []).filter((slide) => Boolean(slide.image?.trim()));
    if (configured.length > 0) return configured;

    return [
      {
        image: props.backgroundImage,
        alt: props.title,
        eyebrow: props.eyebrow,
        title: props.title,
        subtitle: props.subtitle,
        ctaText: props.ctaText,
        ctaLink: props.primaryHref,
      },
    ].filter((slide) => Boolean(slide.image?.trim())) as HeroSlide[];
  }, [
    props.backgroundImage,
    props.ctaText,
    props.eyebrow,
    props.primaryHref,
    props.slides,
    props.subtitle,
    props.title,
  ]);

  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [preparedSlides.length]);

  useEffect(() => {
    if (preparedSlides.length <= 1) return undefined;
    const interval = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % preparedSlides.length);
    }, 6500);
    return () => window.clearInterval(interval);
  }, [preparedSlides.length]);

  if (preparedSlides.length === 0) return null;

  const activeSlide = preparedSlides[Math.min(activeIndex, preparedSlides.length - 1)];

  return (
    <section className="impact-hero" aria-label={props.title}>
      <div className="impact-hero-frame">
        {preparedSlides.map((slide, index) => (
          <img
            key={`${slide.image}-${index}`}
            src={slide.image}
            alt={slide.alt || slide.title || props.title || 'Storefront banner'}
            className={`impact-hero-image ${index === activeIndex ? 'is-active' : ''}`}
            loading={index === 0 ? 'eager' : 'lazy'}
            {...(index === 0 ? ({ fetchpriority: 'high' } as Record<string, string>) : {})}
          />
        ))}
        <div className="impact-hero-overlay" aria-hidden="true" />
        <div className="impact-hero-content">
          {activeSlide?.eyebrow ? (
            <p className="impact-hero-eyebrow">{activeSlide.eyebrow}</p>
          ) : null}
          {activeSlide?.title ? <h1 className="impact-hero-title">{activeSlide.title}</h1> : null}
          {activeSlide?.subtitle ? (
            <p className="impact-hero-subtitle">{activeSlide.subtitle}</p>
          ) : null}
          {activeSlide?.ctaText ? (
            <Link className="impact-hero-cta" to={activeSlide.ctaLink || props.primaryHref || '/shop'}>
              {activeSlide.ctaText}
            </Link>
          ) : null}
        </div>

        {preparedSlides.length > 1 ? (
          <div className="impact-hero-dots" role="tablist" aria-label="Slides">
            {preparedSlides.map((slide, index) => (
              <button
                key={`${slide.image}-dot-${index}`}
                type="button"
                role="tab"
                aria-selected={index === activeIndex}
                aria-label={`Go to slide ${index + 1}`}
                className={`impact-hero-dot ${index === activeIndex ? 'is-active' : ''}`}
                onClick={() => setActiveIndex(index)}
              >
                {index + 1}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
};
