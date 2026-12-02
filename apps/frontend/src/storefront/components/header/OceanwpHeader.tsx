import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { StorefrontHeaderController } from './storefrontHeaderTypes';
import { StorefrontHomeLink } from './storefrontHeaderHelpers';

/**
 * OceanWP Restaurant center-header: split navigation around a centered logo,
 * no search, cart, or language controls.
 */
export const OceanwpHeader: React.FC<{ controller: StorefrontHeaderController }> = ({ controller }) => {
  const {
    theme,
    navLinks,
    displayLogoUrl,
    displayStoreName,
    mobileMenuOpen,
    setMobileMenuOpen,
    brandHomeLinkProps,
    isActive,
  } = controller;

  const half = Math.ceil(navLinks.length / 2);
  const leftLinks = navLinks.slice(0, half);
  const rightLinks = navLinks.slice(half);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const update = () => {
      const previewBanner = document.querySelector('div.border-amber-200');
      const offset = previewBanner
        ? previewBanner.getBoundingClientRect().height
        : 0;
      setPinned(window.scrollY > offset + 1);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  const handleNavClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    to: string,
    onNavigate?: () => void,
  ) => {
    const hash = to.includes('#') ? to.slice(to.indexOf('#') + 1) : '';
    if (hash) {
      const target = document.getElementById(hash);
      if (target) {
        event.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } else if (to === '/' || to.startsWith('/?')) {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    onNavigate?.();
  };

  const renderNavLinks = (links: typeof navLinks, onNavigate?: () => void) =>
    links.map((link) => (
      <Link
        key={link.to}
        to={link.to}
        onClick={(event) => handleNavClick(event, link.to, onNavigate)}
        className={`px-3 py-2 text-[13px] font-medium uppercase tracking-[0.18em] transition-colors hover:text-primary ${
          isActive(link.to) ? 'text-primary' : 'text-foreground/80'
        }`}
      >
        {link.label}
      </Link>
    ));

  return (
    <>
      {pinned ? <div className="h-[90px]" aria-hidden="true" /> : null}
      <header
        dir={theme.direction}
        className={`z-50 w-full border-b border-border/60 bg-background/95 backdrop-blur ${
          pinned ? 'fixed inset-x-0 top-0' : 'relative'
        }`}
      >
      <div className="mx-auto flex h-[90px] w-full max-w-6xl items-center justify-between px-4 md:px-6">
        <button
          type="button"
          className="rounded-sm p-2 text-foreground md:hidden"
          aria-label="Open menu"
          onClick={() => setMobileMenuOpen(true)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>

        <nav className="hidden flex-1 items-center justify-end gap-1 md:flex">
          {renderNavLinks(leftLinks)}
        </nav>

        <StorefrontHomeLink
          {...brandHomeLinkProps}
          className="flex shrink-0 items-center justify-center px-4 md:px-10"
        >
          {displayLogoUrl ? (
            <img
              src={displayLogoUrl}
              alt={displayStoreName}
              className="h-[52px] w-auto object-contain md:h-[58px]"
            />
          ) : (
            <span className="font-heading text-4xl text-foreground">{displayStoreName}</span>
          )}
        </StorefrontHomeLink>

        <nav className="hidden flex-1 items-center justify-start gap-1 md:flex">
          {renderNavLinks(rightLinks)}
        </nav>

        <div className="w-8 md:hidden" aria-hidden="true" />
      </div>

      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-[70] flex flex-col bg-background md:hidden">
          <div className="flex h-[90px] items-center justify-between px-5">
            <span className="font-heading text-3xl text-foreground">{displayStoreName}</span>
            <button
              type="button"
              className="p-2 text-foreground"
              aria-label="Close menu"
              onClick={() => setMobileMenuOpen(false)}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <nav className="flex flex-1 flex-col items-center justify-center gap-2">
            {renderNavLinks(navLinks, () => setMobileMenuOpen(false))}
          </nav>
        </div>
      ) : null}
    </header>
    </>
  );
};
