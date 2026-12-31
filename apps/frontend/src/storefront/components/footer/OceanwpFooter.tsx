import React from 'react';
import type { StorefrontFooterController } from './storefrontFooter/useStorefrontFooterController';
import { renderStorefrontSocialBrandIcon } from './storefrontFooter/FooterSocialIcons';

/**
 * OceanWP Restaurant footer: one dark band with centered social icons and
 * a single copyright line.
 */
export const OceanwpFooter: React.FC<{ controller: StorefrontFooterController }> = ({ controller }) => {
  const { theme, socialIcons, footerCopyrightText, displayStoreName } = controller;

  return (
    <footer dir={theme.direction} className="w-full bg-neutral-800 py-28 text-white/60">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-6 px-4 md:px-6">
        <div className="flex items-center justify-center gap-5">
          {Object.entries(socialIcons).map(
            ([social, url]) =>
              url ? (
                <a
                  key={social}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={social}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/5 text-white/70 transition-colors hover:bg-white/15 hover:text-white"
                >
                  {renderStorefrontSocialBrandIcon(social) ?? (
                    <span className="text-xs uppercase">{social[0]}</span>
                  )}
                </a>
              ) : null,
          )}
        </div>
        <p className="text-center text-[13px] tracking-[0.04em] text-white/55">
          {footerCopyrightText || `Copyright © 2026 ${displayStoreName}`}
        </p>
      </div>
    </footer>
  );
};
