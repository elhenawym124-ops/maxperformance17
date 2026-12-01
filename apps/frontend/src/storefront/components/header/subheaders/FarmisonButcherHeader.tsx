import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { StorefrontSearchResults as SearchResults } from '../../StorefrontSearchResults';
import { LanguageSwitcher } from '../../LanguageSwitcher';
import { FarmisonAccountPopover } from './FarmisonAccountPopover';
import { StorefrontHomeLink } from '../storefrontHeaderHelpers';
import { buildStorefrontPath } from '../../../utils/paths';
import type { StorefrontHeaderController } from '../storefrontHeaderTypes';

interface FarmisonButcherHeaderProps {
  controller: StorefrontHeaderController;
}

export const FarmisonButcherHeader: React.FC<FarmisonButcherHeaderProps> = ({ controller }) => {
  const {
    theme,
    location,
    mobileMenuOpen,
    setMobileMenuOpen,
    brandHomeLinkProps,
    displayStoreName,
    displayLogoUrl,
    navLinks,
    shouldForceDocumentNavigation,
    isActive,
    showSearch,
    setSearchOpen,
    showCart,
    setIsOpen,
    totalItems,
    searchOpen,
    query,
    setQuery,
    closeSearchOverlay,
    results,
    isLoading,
    moreResultsPath,
    announcementBarElement,
  } = controller;

  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountPopoverRef = useRef<HTMLDivElement | null>(null);
  const isRtl = theme.direction === 'rtl';

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        accountPopoverRef.current &&
        !accountPopoverRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen]);

  const themeAnnouncement = theme.header?.announcementText?.trim() || '';
  const announcementLinkTo = buildStorefrontPath(
    location.pathname,
    theme.header?.announcementLinkTo?.trim() || '/shop',
    location.search,
  );
  const hasDropdowns = Array.isArray(theme.header?.dropdowns) && theme.header!.dropdowns!.length > 0;

  return (
    <>
      {/* 1. Scrollable Top Navy Announcement Bar (matches farmison.com #1C2B45) */}
      {announcementBarElement ?? (
        themeAnnouncement ? (
          <div dir={theme.direction} className="w-full bg-[#1C2B45] text-[#F9F9F8]">
            <div className="mx-auto flex min-h-[44px] max-w-[1440px] items-center justify-center px-4 py-2 text-center">
              <Link
                to={announcementLinkTo}
                reloadDocument={shouldForceDocumentNavigation}
                className="font-sans text-xs font-semibold tracking-wide text-[#F9F9F8] hover:underline hover:underline-offset-4 sm:text-[13px]"
              >
                {themeAnnouncement}
              </Link>
            </div>
          </div>
        ) : null
      )}

      {/* 2. Sticky 2-Row Header (Warm Cream Top Row #F1EFE9 + Crisp White Centered Nav) */}
      <header
        dir={theme.direction}
        className="sticky top-0 z-50 w-full bg-white text-[#1C2B45] shadow-[0_1px_0_#F1EFE9]"
      >
        <div className="bg-[#F1EFE9]">
          <div className="mx-auto grid h-[60px] max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 md:px-10">
            {/* Start: Mobile Menu + Search */}
            <div className="flex items-center gap-3 justify-self-start">
              <button
                type="button"
                className="inline-flex h-9 w-9 items-center justify-center text-[#1C2B45] transition-opacity hover:opacity-75 md:hidden"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label={isRtl ? (mobileMenuOpen ? 'إغلاق القائمة' : 'فتح القائمة') : 'Toggle menu'}
                aria-expanded={mobileMenuOpen}
              >
                {mobileMenuOpen ? (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                ) : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                    <line x1="3" y1="8" x2="21" y2="8" />
                    <line x1="3" y1="16" x2="21" y2="16" />
                  </svg>
                )}
              </button>

              {showSearch ? (
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="inline-flex h-9 w-9 items-center justify-center text-[#1C2B45] transition-opacity hover:opacity-75"
                  aria-label={isRtl ? 'بحث' : 'Search'}
                >
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                    <circle cx="11" cy="11" r="7.5" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                </button>
              ) : null}
            </div>

            {/* Center: Brand Wordmark */}
            <StorefrontHomeLink
              {...brandHomeLinkProps}
              className="flex items-center justify-center gap-2.5 justify-self-center text-[#1C2B45]"
            >
              {displayLogoUrl ? (
                <img
                  src={displayLogoUrl}
                  alt={displayStoreName}
                  className="h-9 w-auto object-contain md:h-10"
                />
              ) : (
                <>
                  <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                    <rect x="2" y="2" width="28" height="28" stroke="#1C2B45" strokeWidth="1.5" />
                    <rect x="5" y="5" width="22" height="22" stroke="#945D5E" strokeWidth="1" />
                    <path d="M11 21V11M11 21H17M21 11V21" stroke="#1C2B45" strokeWidth="1.6" />
                  </svg>
                  <span className="font-heading text-xl font-bold tracking-wide text-[#1C2B45] sm:text-2xl">
                    {displayStoreName}
                  </span>
                </>
              )}
            </StorefrontHomeLink>

            {/* End: Language + Account + Cart */}
            <div className="flex items-center gap-2.5 justify-self-end sm:gap-3">
              <LanguageSwitcher className="hidden sm:inline-flex [&_button]:rounded-none [&_button]:border-[#D8D1C4] [&_button]:bg-white/80 [&_button]:px-2 [&_button]:py-1 [&_button]:text-[#1C2B45] [&_button]:hover:bg-white" />
              <div ref={accountPopoverRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="dialog"
                  data-testid="farmison-account-btn"
                  className="inline-flex h-9 w-9 items-center justify-center text-[#1C2B45] transition-opacity hover:opacity-75"
                  aria-label={isRtl ? 'حسابي' : 'Account'}
                >
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
                  </svg>
                </button>
                <FarmisonAccountPopover
                  open={accountMenuOpen}
                  onClose={() => setAccountMenuOpen(false)}
                  isRtl={isRtl}
                  locationPathname={location.pathname}
                  locationSearch={location.search}
                  shouldForceDocumentNavigation={shouldForceDocumentNavigation}
                />
              </div>

              {showCart ? (
                <button
                  type="button"
                  onClick={() => setIsOpen(true)}
                  className="relative inline-flex h-9 w-9 items-center justify-center text-[#1C2B45] transition-opacity hover:opacity-75"
                  aria-label={isRtl ? `سلة التسوق (${totalItems})` : `Shopping bag (${totalItems})`}
                >
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                    <path d="M6.2 8h11.6l1.5 13H4.7L6.2 8Z" />
                    <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />
                  </svg>
                  {totalItems > 0 ? (
                    <span className="absolute -end-1 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-none bg-[#945D5E] px-1 text-[10px] font-bold text-[#F9F9F8]">
                      {totalItems}
                    </span>
                  ) : null}
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Bottom Nav Row — White background, subtle #F1EFE9 border, centered serif links */}
        <nav
          className="relative hidden border-b border-[#F1EFE9] bg-white md:block"
          aria-label={isRtl ? 'التنقل الرئيسي' : 'Primary'}
        >
          <div className="mx-auto max-w-[1440px] px-4 lg:px-6">
            <ul className="flex min-h-[48px] flex-wrap items-center justify-center gap-4 lg:gap-6">
              {hasDropdowns
                ? theme.header!.dropdowns!.map((dropdown, idx) => {
                    const items = (dropdown.items || []).filter(
                      (it: { label?: string; to?: string }) => Boolean(it?.label && it?.to),
                    );
                    const rawTarget = dropdown.to || items[0]?.to || '/shop';
                    const target = buildStorefrontPath(location.pathname, rawTarget, location.search);

                    return (
                      <li key={`${rawTarget}-${dropdown.label}-${idx}`} className="group">
                        <Link
                          to={target}
                          reloadDocument={shouldForceDocumentNavigation}
                          className={`inline-flex items-center gap-1.5 whitespace-nowrap py-3 text-[14px] transition-colors ${
                            isActive(rawTarget)
                              ? 'border-b-2 border-[#945D5E] text-[#945D5E]'
                              : 'border-b-2 border-transparent text-[#1C2B45] hover:border-[#945D5E] hover:text-[#945D5E]'
                          }`}
                        >
                          <span>{dropdown.label}</span>
                          {items.length > 0 ? (
                            <svg
                              width="11"
                              height="11"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              className="opacity-65 transition-transform duration-200 group-hover:rotate-180"
                              aria-hidden="true"
                            >
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          ) : null}
                        </Link>

                        {items.length > 0 ? (
                          <div className="pointer-events-none invisible absolute inset-x-0 top-full z-50 border-y border-[#E6E2D8] bg-[#F9F9F8] py-5 opacity-0 shadow-sm transition-all duration-200 group-hover:pointer-events-auto group-hover:visible group-hover:opacity-100">
                            <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-center gap-8 px-6">
                              {items.map((subItem: { label?: string; to?: string }) => (
                                <Link
                                  key={`${subItem.to}-${subItem.label}`}
                                  to={buildStorefrontPath(
                                    location.pathname,
                                    subItem.to || rawTarget,
                                    location.search,
                                  )}
                                  reloadDocument={shouldForceDocumentNavigation}
                                  className="border-b border-transparent py-1 text-[15px] text-[#1C2B45] transition-colors hover:border-[#945D5E] hover:text-[#945D5E]"
                                >
                                  {subItem.label}
                                </Link>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </li>
                    );
                  })
                : navLinks.map((link) => (
                    <li key={link.to}>
                      <Link
                        to={link.to}
                        reloadDocument={shouldForceDocumentNavigation}
                        className={`inline-flex items-center py-3 text-[15px] transition-colors ${
                          isActive(link.to)
                            ? 'border-b-2 border-[#945D5E] text-[#945D5E]'
                            : 'border-b-2 border-transparent text-[#1C2B45] hover:border-[#945D5E] hover:text-[#945D5E]'
                        }`}
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
            </ul>
          </div>
        </nav>

        {/* Mobile Drawer */}
        {mobileMenuOpen ? (
          <div className="max-h-[75vh] overflow-y-auto border-t border-[#E6E2D8] bg-white px-5 py-4 md:hidden">
            <nav className="space-y-3">
              {hasDropdowns
                ? theme.header!.dropdowns!.map((dropdown, idx) => {
                    const rawTarget = dropdown.to || '/shop';
                    const items = dropdown.items || [];
                    return (
                      <div key={`${dropdown.label}-${idx}`} className="border-b border-[#F1EFE9] pb-2.5">
                        <Link
                          to={buildStorefrontPath(location.pathname, rawTarget, location.search)}
                          reloadDocument={shouldForceDocumentNavigation}
                          onClick={() => setMobileMenuOpen(false)}
                          className="block py-1 font-heading text-sm font-bold text-[#1C2B45]"
                        >
                          {dropdown.label}
                        </Link>
                        {items.length > 0 ? (
                          <div className="mt-1 space-y-1 ps-3">
                            {items.map((subItem: { label?: string; to?: string }) => (
                              <Link
                                key={`${subItem.to}-${subItem.label}`}
                                to={buildStorefrontPath(
                                  location.pathname,
                                  subItem.to || rawTarget,
                                  location.search,
                                )}
                                reloadDocument={shouldForceDocumentNavigation}
                                onClick={() => setMobileMenuOpen(false)}
                                className="block py-1 text-sm text-[#465368] hover:text-[#945D5E]"
                              >
                                {subItem.label}
                              </Link>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                : navLinks.map((link) => (
                    <Link
                      key={link.to}
                      to={link.to}
                      reloadDocument={shouldForceDocumentNavigation}
                      onClick={() => setMobileMenuOpen(false)}
                      className="block border-b border-[#F1EFE9] py-2 text-sm text-[#1C2B45]"
                    >
                      {link.label}
                    </Link>
                  ))}
            </nav>
            <div className="mt-4 flex items-center justify-between border-t border-[#E6E2D8] pt-3">
              <span className="font-sans text-xs font-semibold text-[#5E6775]">
                {isRtl ? 'اللغة' : 'Language'}
              </span>
              <LanguageSwitcher className="[&_button]:rounded-none [&_button]:border-[#D8D1C4] [&_button]:bg-[#F9F9F8]" />
            </div>
          </div>
        ) : null}
      </header>

      {/* Search Overlay */}
      {searchOpen ? (
        <div
          dir={theme.direction}
          className="fixed inset-0 z-50 flex flex-col items-center bg-[#1C2B45]/55 p-4 backdrop-blur-sm md:p-10"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSearchOverlay();
          }}
        >
          <div className="w-full max-w-2xl border border-[#E6E2D8] bg-[#F9F9F8] p-5 shadow-2xl">
            <div className="relative flex items-center">
              <input
                autoFocus
                type="search"
                placeholder={isRtl ? 'ابحث عن قطعية مثل: فلتو، ريب آي، ريش ضاني...' : 'Search cuts...'}
                className="h-12 w-full border border-[#E6E2D8] bg-white pe-12 ps-4 text-sm text-[#1C2B45] outline-none placeholder:text-[#6B7280] focus:border-[#945D5E]"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && closeSearchOverlay()}
              />
              <button
                type="button"
                onClick={closeSearchOverlay}
                className="absolute end-3 inline-flex h-8 w-8 items-center justify-center text-lg text-[#1C2B45] hover:text-[#945D5E]"
                aria-label={isRtl ? 'إغلاق البحث' : 'Close search'}
              >
                ×
              </button>
            </div>

            {query.length > 1 ? (
              <div className="mt-4 border-t border-[#E6E2D8] pt-3">
                <SearchResults results={results} isLoading={isLoading} close={closeSearchOverlay} />
                <Link
                  to={moreResultsPath}
                  onClick={closeSearchOverlay}
                  className="mt-3 inline-flex items-center justify-center bg-[#945D5E] px-5 py-2.5 font-heading text-xs font-bold text-[#F9F9F8] hover:bg-[#A1696A]"
                >
                  {isRtl ? 'عرض كل النتائج' : 'View all results'}
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
};
