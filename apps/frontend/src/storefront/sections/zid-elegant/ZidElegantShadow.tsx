import React, { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { buildStorefrontPath } from '../../utils/paths';
import zidElegantCss from './zidElegant.css?raw';

type ZidElegantShadowProps = {
  html: string;
  hostClassName?: string;
  bodyClassName?: string;
  bodyAttrs?: Record<string, string>;
  onSearchOpen?: () => void;
  onReady?: (root: ShadowRoot, host: HTMLElement) => void | (() => void);
};

let sharedSheet: CSSStyleSheet | null | undefined;

const getSharedSheet = (): CSSStyleSheet | null => {
  if (sharedSheet !== undefined) return sharedSheet;
  if (typeof CSSStyleSheet === 'undefined') {
    sharedSheet = null;
    return sharedSheet;
  }
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(zidElegantCss);
    sharedSheet = sheet;
  } catch {
    sharedSheet = null;
  }
  return sharedSheet;
};

const ensureFonts = () => {
  if (typeof document === 'undefined') return;
  const id = 'zid-elegant-fonts';
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href =
    'https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&display=swap';
  document.head.appendChild(link);
};

const isReferenceHost = (host: string) =>
  host === 'cmn8fd.dev.zid.store' || host.endsWith('.zid.store');

const ZID_DEMO_PRODUCT_ROUTE = '/product/workbook-14-air-laptop';

const mapReferencePath = (pathname: string): string => {
  if (!pathname || pathname === '/') return '/';
  if (pathname === '/cart') return '/cart';
  if (pathname.startsWith('/products/')) return ZID_DEMO_PRODUCT_ROUTE;
  if (pathname.startsWith('/products')) return '/shop';
  if (pathname.startsWith('/categories/')) return '/collections';
  if (pathname.startsWith('/categories')) return '/collections';
  if (pathname.startsWith('/blogs')) return '/collections';
  if (pathname === '/wishlist') return '/shop';
  if (pathname.startsWith('/pages/')) return '/contact';
  return pathname;
};

const ZidElegantShadow: React.FC<ZidElegantShadowProps> = ({
  html,
  hostClassName,
  bodyClassName,
  bodyAttrs,
  onSearchOpen,
  onReady,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const searchOpenRef = useRef(onSearchOpen);
  const readyRef = useRef(onReady);
  searchOpenRef.current = onSearchOpen;
  readyRef.current = onReady;

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    ensureFonts();

    const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    const sheet = getSharedSheet();
    if (sheet) {
      try {
        root.adoptedStyleSheets = [sheet];
      } catch {
        // fall through to a style element
      }
    }
    if (!root.adoptedStyleSheets?.length) {
      const style = document.createElement('style');
      style.textContent = zidElegantCss;
      root.replaceChildren(style);
    }

    const wrapper = document.createElement('div');
    wrapper.className = ['zid-body', bodyClassName].filter(Boolean).join(' ');
    wrapper.setAttribute('dir', 'rtl');
    for (const [name, value] of Object.entries(bodyAttrs || {})) {
      if (name !== 'class') wrapper.setAttribute(name, value);
    }
    wrapper.innerHTML = html;
    root.append(wrapper);

    const onLinkClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('#') || /^(mailto:|tel:|javascript:)/i.test(href)) {
        return;
      }
      let url: URL;
      try {
        url = new URL(href, window.location.origin);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin && !isReferenceHost(url.hostname)) {
        return;
      }
      event.preventDefault();
      const mapped = mapReferencePath(url.pathname);
      const next = buildStorefrontPath(location.pathname, mapped, location.search);
      navigate(next);
    };

    const onShadowClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target) return;
      if (target.closest('[data-search-open]')) {
        event.preventDefault();
        searchOpenRef.current?.();
        return;
      }
      onLinkClick(event);
    };

    const onSubmit = (event: Event) => event.preventDefault();
    root.addEventListener('click', onShadowClick);
    root.addEventListener('submit', onSubmit);

    root.querySelectorAll('[data-marquee-track]').forEach((track) => {
      const unit = track.querySelector('[data-marquee-unit]');
      if (!unit) return;
      const existingClones = track.querySelectorAll('[data-marquee-clone]').length;
      for (let index = existingClones; index < 3; index += 1) {
        const clone = unit.cloneNode(true) as Element;
        clone.setAttribute('aria-hidden', 'true');
        clone.setAttribute('data-marquee-clone', '');
        track.appendChild(clone);
      }
      track.setAttribute('data-ready', 'true');
    });

    const announcementClose = root.querySelector('[data-announcement-close]');
    announcementClose?.addEventListener('click', () => {
      announcementClose.closest('[data-announcement]')?.remove();
    });

    root.querySelectorAll('video[autoplay]').forEach((video) => {
      const el = video as HTMLVideoElement;
      el.muted = true;
      el.play().catch(() => undefined);
    });

    const cleanupReady = readyRef.current?.(root, host);

    return () => {
      root.removeEventListener('click', onShadowClick);
      root.removeEventListener('submit', onSubmit);
      if (typeof cleanupReady === 'function') cleanupReady();
      root.replaceChildren();
    };
  }, [html, bodyClassName, bodyAttrs, location.pathname, location.search, navigate]);

  return <div ref={hostRef} className={hostClassName} dir="rtl" />;
};

export default ZidElegantShadow;
