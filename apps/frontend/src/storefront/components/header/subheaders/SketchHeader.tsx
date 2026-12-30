import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { StorefrontHeaderController } from "../storefrontHeaderTypes";
import { StorefrontHomeLink } from "../storefrontHeaderHelpers";
import { buildStorefrontPath } from "../../../utils/paths";
import "../../../styles/academy-sketch.css";

interface SketchHeaderProps {
  controller: StorefrontHeaderController;
}

const stripStorePrefix = (href: string): string =>
  href.replace(/^\/store(?=\/parent\b)/, "");

export const SketchHeader: React.FC<SketchHeaderProps> = ({ controller }) => {
  const {
    theme,
    location,
    mobileMenuOpen,
    setMobileMenuOpen,
    brandHomeLinkProps,
    displayLogoUrl,
    displayStoreName,
    navLinks,
    isActive,
    announcementBarElement,
  } = controller;

  const [isSquareLogo, setIsSquareLogo] = useState(false);

  useEffect(() => {
    setIsSquareLogo(false);
  }, [displayLogoUrl]);

  const normalizedPath = location.pathname.replace(/\/+$/, "") || "/";
  const isHome = normalizedPath === "/" || normalizedPath === "/store";

  const ctaLink = navLinks.find((item) => item.to.includes("/registration"));
  const parentLink = navLinks.find((item) => item !== ctaLink && item.to.includes("/parent"));
  const regularLinks = navLinks
    .filter((item) => item !== ctaLink && item !== parentLink)
    .slice(0, 4);

  const ctaHref =
    ctaLink?.to || buildStorefrontPath(location.pathname, "/registration", location.search);
  const ctaLabel = ctaLink?.label || "احجز تقييم مجاني";
  const parentHref = parentLink ? stripStorePrefix(parentLink.to) : "";

  const handleNavClick = (event: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    setMobileMenuOpen(false);
    const hashIndex = to.indexOf("#");
    if (hashIndex === -1) return;
    const hash = to.slice(hashIndex + 1);
    const targetPath = to.slice(0, hashIndex).replace(/\/+$/, "") || "/";
    if (targetPath !== normalizedPath) return;
    const target = document.getElementById(hash);
    if (target) {
      event.preventDefault();
      target.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <>
      {announcementBarElement}
      <header className="sk sk-nav" dir={theme.direction || "rtl"}>
        <div className="sk-wrap">
          <button
            type="button"
            className="sk-menu-btn"
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "إغلاق القائمة" : "فتح القائمة"}
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            {mobileMenuOpen ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <line x1="4" x2="20" y1="7" y2="7" />
                <line x1="4" x2="20" y1="12" y2="12" />
                <line x1="4" x2="20" y1="17" y2="17" />
              </svg>
            )}
          </button>

          <StorefrontHomeLink
            pathname={brandHomeLinkProps.pathname ?? location.pathname}
            search={brandHomeLinkProps.search ?? location.search}
            forceDocumentNavigation={brandHomeLinkProps.forceDocumentNavigation}
            onClick={brandHomeLinkProps.onClick}
            className="sk-nav-brand"
          >
            {displayLogoUrl ? (
              <img
                src={displayLogoUrl}
                alt={displayStoreName}
                className={isSquareLogo ? "sk-nav-logo sk-logo-square" : "sk-nav-logo"}
                onLoad={(event) => {
                  const { naturalWidth, naturalHeight } = event.currentTarget;
                  if (naturalWidth > 0 && naturalHeight > 0) {
                    const ratio = naturalWidth / naturalHeight;
                    setIsSquareLogo(ratio >= 0.85 && ratio <= 1.15);
                  }
                }}
              />
            ) : (
              <span className="sk-nav-name">{displayStoreName}</span>
            )}
          </StorefrontHomeLink>

          <nav className="sk-nav-links" aria-label="القائمة">
            {regularLinks.map((item) => (
              <Link
                key={item.to + item.label}
                to={item.to}
                aria-current={isActive(item.to) ? "page" : undefined}
                onClick={(event) => handleNavClick(event, item.to)}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {parentLink ? (
            <a className="sk-login" href={parentHref}>
              {parentLink.label}
            </a>
          ) : null}

          <Link className="sk-btn sk-nav-cta" to={ctaHref}>
            {ctaLabel}
          </Link>
        </div>

        {mobileMenuOpen ? (
          <nav className="sk-drawer" aria-label="قائمة الجوال">
            {regularLinks.map((item) => (
              <Link
                key={item.to + item.label}
                to={item.to}
                aria-current={isActive(item.to) ? "page" : undefined}
                onClick={(event) => handleNavClick(event, item.to)}
              >
                {item.label}
              </Link>
            ))}
            <Link to={ctaHref} onClick={() => setMobileMenuOpen(false)}>
              {ctaLabel}
            </Link>
          </nav>
        ) : null}
      </header>

      {isHome ? (
        <div className="sk sk-bar" dir={theme.direction || "rtl"}>
          <Link className="sk-btn" to={ctaHref}>
            {ctaLabel}
          </Link>
        </div>
      ) : null}
    </>
  );
};

export default SketchHeader;
