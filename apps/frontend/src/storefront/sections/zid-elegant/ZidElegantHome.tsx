import React, { useLayoutEffect, useRef } from 'react';
import ZidElegantShadow from './ZidElegantShadow';
import homeHtml from './zidElegantHome.html?raw';
import zidMeta from './zidElegantMeta.json';

const ZidElegantHome: React.FC = () => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const syncHeaderOverlap = () => {
      const headerHost = document.querySelector<HTMLElement>('.zid-header-host');
      const shadow = headerHost?.shadowRoot;
      const header = shadow?.querySelector('header');
      const utility = shadow?.querySelector<HTMLElement>('[data-utility-bar]');
      if (!header) {
        host.style.marginTop = '';
        return;
      }
      const utilityHeight =
        utility && getComputedStyle(utility).display !== 'none'
          ? utility.getBoundingClientRect().height
          : 0;
      const headerHeight = header.getBoundingClientRect().height;
      host.style.marginTop = `-${Math.round(utilityHeight + headerHeight)}px`;
    };

    let resizeObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;

    const attachHeader = () => {
      const headerHost = document.querySelector<HTMLElement>('.zid-header-host');
      if (!headerHost) return false;
      syncHeaderOverlap();
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(syncHeaderOverlap);
        resizeObserver.observe(headerHost);
      }
      return true;
    };

    if (!attachHeader() && typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        if (attachHeader()) {
          mutationObserver?.disconnect();
          mutationObserver = null;
        }
      });
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    }

    window.addEventListener('resize', syncHeaderOverlap);

    return () => {
      window.removeEventListener('resize', syncHeaderOverlap);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, []);

  return (
    <div ref={hostRef} className="zid-elegant-home-host">
      <ZidElegantShadow
        html={homeHtml}
        hostClassName="zid-elegant-home"
        bodyClassName={zidMeta.bodyClass}
        bodyAttrs={zidMeta.bodyAttrs}
        onReady={(root) => {
          const heroTrack = root.querySelector('.section--hero-slider .carousel-track');
          if (heroTrack instanceof HTMLElement) {
            heroTrack.style.transform = 'translate3d(0, 0, 0)';
            const hero = heroTrack.closest('.section--hero-slider');
            const viewport = heroTrack.closest('[data-carousel]') as HTMLElement | null;
            const slides = Array.from(heroTrack.querySelectorAll('.carousel-slide'));
            const dots = Array.from(
              hero?.querySelectorAll('[data-carousel-dot]') || [],
            );
            let index = 0;
            const goTo = (next: number) => {
              if (!slides.length || !viewport) return;
              index = (next + slides.length) % slides.length;
              heroTrack.style.transform = `translate3d(${-index * viewport.clientWidth}px, 0, 0)`;
              dots.forEach((dot, dotIndex) => {
                dot.setAttribute('aria-current', dotIndex === index ? 'true' : 'false');
              });
            };
            hero?.querySelectorAll('[data-carousel-next]').forEach((button) => {
              button.addEventListener('click', () => goTo(index + 1));
            });
            hero?.querySelectorAll('[data-carousel-prev]').forEach((button) => {
              button.addEventListener('click', () => goTo(index - 1));
            });
            dots.forEach((dot, dotIndex) => {
              dot.addEventListener('click', () => goTo(dotIndex));
            });
          }

          const scrollTop = document.createElement('button');
          scrollTop.type = 'button';
          scrollTop.className = 'zid-scroll-top';
          scrollTop.setAttribute('aria-label', 'العودة للأعلى');
          scrollTop.innerHTML =
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>';
          root.appendChild(scrollTop);

          const syncScrollTop = () => {
            scrollTop.classList.toggle('is-visible', window.scrollY > 560);
          };
          const onClick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
          scrollTop.addEventListener('click', onClick);
          window.addEventListener('scroll', syncScrollTop, { passive: true });
          syncScrollTop();

          return () => {
            window.removeEventListener('scroll', syncScrollTop);
            scrollTop.removeEventListener('click', onClick);
          };
        }}
      />
    </div>
  );
};

export default ZidElegantHome;
