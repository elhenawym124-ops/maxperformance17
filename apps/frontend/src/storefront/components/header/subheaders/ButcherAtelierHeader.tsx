import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { StorefrontSearchResults as SearchResults } from "../../StorefrontSearchResults";
import { LanguageSwitcher } from "../../LanguageSwitcher";
import { StorefrontHomeLink } from "../storefrontHeaderHelpers";
import { buildStorefrontPath } from "../../../utils/paths";
import type { StorefrontHeaderController } from "../storefrontHeaderTypes";

interface ButcherAtelierHeaderProps {
  controller: StorefrontHeaderController;
}

const IconSearch = ({ size = 18 }: { size?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <circle cx="11" cy="11" r="7.5" />
    <path d="m21 21-4.3-4.3" />
  </svg>
);

const IconBasket = ({ size = 19 }: { size?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="butt" strokeLinejoin="miter" aria-hidden="true" focusable="false">
    <path d="M6.2 8h11.6l1.5 13H4.7L6.2 8Z" />
    <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />
  </svg>
);

const IconMenu = ({ size = 20 }: { size?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
    <path d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);

const IconClose = ({ size = 18 }: { size?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

const IconChevron = ({ size = 10 }: { size?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

const IconCheck = ({ size = 11 }: { size?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m5 12 4.5 4.5L19 7" />
  </svg>
);

const IconLock = ({ size = 13 }: { size?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="10" width="16" height="10" rx="1.5" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </svg>
);

const IconTruck = ({ size = 14 }: { size?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 6h11v9H2zM13 9h5l3 3v3h-8z" />
    <circle cx="7" cy="17.5" r="1.8" />
    <circle cx="17" cy="17.5" r="1.8" />
  </svg>
);

const IconTree = ({ size = 14 }: { size?: number }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3 6.5 11h3L5 17h14l-4.5-6h3L12 3Z" />
    <path d="M12 17v4" />
  </svg>
);

export const ButcherAtelierHeader: React.FC<ButcherAtelierHeaderProps> = ({ controller }) => {
  const {
    theme,
    utilityHeaderRail,
    mobileMenuOpen,
    setMobileMenuOpen,
    brandHomeLinkProps,
    displayStoreName,
    headerTagline,
    navLinks,
    shouldForceDocumentNavigation,
    isActive,
    headerActions,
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

  const location = useLocation();
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const themeAnnouncement = theme.header?.announcementText?.trim() || "";
  const announcementLinkText = theme.header?.announcementLinkText?.trim() || "";
  const announcementLinkTo = buildStorefrontPath(
    location.pathname,
    theme.header?.announcementLinkTo?.trim() || "/shop",
    location.search,
  );
  const trustItems = utilityHeaderRail.length > 0 ? utilityHeaderRail : (theme.header?.railItems || []);
  const hasDropdowns = Array.isArray(theme.header?.dropdowns) && theme.header!.dropdowns!.length > 0;
  const isOrganicButchery = theme.id === "tpl-065-qassab-noir";

  const navLinkClass = (path: string) =>
    `relative inline-flex items-center gap-1.5 whitespace-nowrap py-3 text-sm font-medium transition-colors ${
      isActive(path)
        ? "text-primary after:absolute after:inset-x-0 after:bottom-2 after:h-0.5 after:bg-primary"
        : "text-foreground hover:text-primary"
    }`;

  return (
    <>
      <header
        dir={theme.direction}
        className="sticky top-0 z-50 w-full bg-background text-foreground"
      >
        {/* 1. Offer bar — reference: green #3a462f, white copy, gold accent */}
        {!announcementDismissed && (announcementBarElement ?? (
          themeAnnouncement ? (
            isOrganicButchery ? (
              <div className="relative bg-[#8c1d2f] text-white">
                <div className="relative mx-auto flex h-9 max-w-[1440px] items-center justify-center px-10 text-center md:h-[42px]">
                  <span className="me-2 text-[#f3ead8]" aria-hidden="true">
                    <IconTree />
                  </span>
                  <Link to={announcementLinkTo} className="inline-flex min-h-[24px] items-center text-xs font-medium tracking-[0.06em] hover:underline hover:underline-offset-2">
                    {themeAnnouncement}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setAnnouncementDismissed(true)}
                    className="absolute end-4 inline-flex h-6 w-6 items-center justify-center text-white/80 transition-colors hover:text-white"
                    aria-label="إغلاق الإعلان"
                  >
                    <IconClose size={14} />
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-[#3a462f] text-white">
                <div className="container mx-auto flex h-9 items-center justify-center px-4 text-center md:h-10 md:px-6">
                  <p className="text-xs font-medium leading-none tracking-[0.06em]">
                    <Link to={announcementLinkTo} className="inline-flex min-h-[24px] items-center hover:underline hover:underline-offset-2">
                      {themeAnnouncement.replace(new RegExp(`\\s*·\\s*${announcementLinkText}$`), "")}
                    </Link>
                    {announcementLinkText ? (
                      <>
                        <span className="mx-2 opacity-60" aria-hidden="true">·</span>
                        <Link
                          to={announcementLinkTo}
                          className="inline-flex min-h-[24px] items-center font-semibold uppercase tracking-[0.1em] text-[#f3ead8] hover:underline hover:underline-offset-2"
                        >
                          {announcementLinkText}
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
              </div>
            )
          ) : null
        ))}

        {/* 2. Trust bar — reference: bone rail with round gold icons */}
        {trustItems.length > 0 ? (
          <div className="border-b border-[#e5e1d8] bg-[#f5f1e8] text-[#1c1c1c]">
            <div className="container mx-auto hidden items-center justify-center py-2 md:flex">
              {trustItems.map((item, index) => (
                <React.Fragment key={`${item}-${index}`}>
                  {index > 0 ? (
                    <span className="mx-7 h-3.5 w-px shrink-0 bg-border" aria-hidden="true" />
                  ) : null}
                  <span className="flex min-w-0 items-center gap-2 text-xs font-semibold tracking-[0.06em]">
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-border bg-background text-accent">
                      {isOrganicButchery ? (
                        index === 0 ? <IconLock /> : index === 1 ? <span className="text-[11px] leading-none text-[#b8a356]">★</span> : <IconTruck />
                      ) : (
                        <IconCheck />
                      )}
                    </span>
                    <span className="truncate">{item}</span>
                  </span>
                </React.Fragment>
              ))}
            </div>
            <div className="container mx-auto flex items-center gap-5 overflow-x-auto px-4 py-1.5 text-xs font-semibold tracking-[0.06em] md:hidden scrollbar-none">
              {trustItems.map((item, index) => (
                <span key={`${item}-m-${index}`} className="flex shrink-0 items-center gap-1.5">
                  <span className="text-accent">★</span>
                  <span className="whitespace-nowrap">{item}</span>
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {/* 3. Main bar — logo + wide search + minimal borderless icons */}
        <div className="border-b border-[#e8e5de] bg-white">
          <div className={`mx-auto flex h-[68px] max-w-[1440px] items-center gap-4 px-4 md:gap-10 md:px-10 ${isOrganicButchery ? "md:h-[85px]" : "md:h-[78px]"}`}>
            <button
              className="-ms-2 inline-flex h-10 w-10 shrink-0 items-center justify-center text-[#1c1c1c] transition-colors hover:text-[#4a5338] md:hidden"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label={
                theme.direction === "rtl"
                  ? mobileMenuOpen ? "إغلاق القائمة" : "فتح القائمة"
                  : mobileMenuOpen ? "Close menu" : "Open menu"
              }
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <IconClose /> : <IconMenu />}
            </button>

            <StorefrontHomeLink {...brandHomeLinkProps} className="group flex min-w-0 shrink items-center gap-2.5">
              {theme.header?.logoUrl ? (
                <img
                  src={theme.header.logoUrl}
                  alt={displayStoreName}
                  className={`h-10 w-auto object-contain ${isOrganicButchery ? "md:h-[52px]" : "md:h-[50px]"}`}
                />
              ) : (
                <span className="flex min-w-0 flex-col text-start leading-none">
                  <span className="truncate font-heading text-lg font-bold uppercase tracking-[0.14em] text-[#1c1c1c] sm:text-xl">
                    {displayStoreName}
                  </span>
                  {headerTagline ? (
                    <span className="mt-1 hidden text-[11px] font-medium tracking-[0.08em] text-[#6e6a64] sm:block">
                      {headerTagline}
                    </span>
                  ) : null}
                </span>
              )}
            </StorefrontHomeLink>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (query.trim()) setSearchOpen(true);
              }}
              className="mx-auto hidden w-full max-w-[640px] flex-1 md:flex"
              role="search"
            >
              <input
                type="search"
                placeholder={theme.direction === "rtl" ? "عن ماذا تبحث؟" : "What are you looking for?"}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => setSearchOpen(true)}
                className="h-11 min-w-0 flex-1 rounded-s-[2px] border border-e-0 border-[#d5d1c7] bg-[#f4f1ea] px-4 text-sm text-[#1c1c1c] outline-none transition-colors placeholder:text-[#6e6a64] focus:border-[#4a5338] focus:bg-white"
              />
              <button
                type="submit"
                className="h-11 shrink-0 rounded-e-[2px] border border-[#4a5338] bg-[#4a5338] px-7 text-xs font-bold uppercase tracking-[0.1em] text-white transition-colors hover:bg-[#586344]"
              >
                {theme.direction === "rtl" ? "بحث" : "Search"}
              </button>
            </form>

            <div className="ms-auto flex shrink-0 items-center gap-3 md:ms-0">
              {headerActions.length > 0 ? (
                <div className="hidden items-center gap-2 lg:flex">
                  {headerActions.map((action) => (
                    <Link
                      key={`${action.label}-${action.href}`}
                      to={action.href}
                      reloadDocument={shouldForceDocumentNavigation}
                      className={`inline-flex h-10 items-center justify-center rounded-[2px] border px-4 text-xs font-semibold uppercase tracking-[0.09em] transition-colors ${
                        action.style === "primary"
                          ? "border-[#4a5338] bg-[#4a5338] text-white hover:bg-[#586344]"
                          : "border-[#d5d1c7] text-[#1c1c1c] hover:border-[#4a5338] hover:text-[#4a5338]"
                      }`}
                    >
                      {action.label}
                    </Link>
                  ))}
                </div>
              ) : null}

              {isOrganicButchery ? (
                <Link
                  to={buildStorefrontPath(location.pathname, "/account", location.search)}
                  reloadDocument={shouldForceDocumentNavigation}
                  className="inline-flex h-10 w-10 items-center justify-center text-[#1c1c1c] transition-colors hover:text-[#4a5338]"
                  aria-label={theme.direction === "rtl" ? "حسابي" : "Account"}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="8.25" r="3.75" />
                    <path d="M5 20a7 7 0 0 1 14 0" />
                  </svg>
                </Link>
              ) : (
                <div className="hidden sm:flex items-center">
                  <LanguageSwitcher className="text-[#1c1c1c]" />
                </div>
              )}

              {showSearch ? (
                <button
                  onClick={() => setSearchOpen(true)}
                  className="inline-flex h-10 w-10 items-center justify-center text-[#1c1c1c] transition-colors hover:text-[#4a5338] md:hidden"
                  aria-label={theme.direction === "rtl" ? "بحث" : "Search products"}
                >
                  <IconSearch />
                </button>
              ) : null}

              {showCart ? (
                <button
                  onClick={() => setIsOpen(true)}
                  className="relative inline-flex h-10 w-10 items-center justify-center text-[#1c1c1c] transition-colors hover:text-[#4a5338]"
                  aria-label={
                    theme.direction === "rtl"
                      ? `سلة التسوق (${totalItems} منتجات)`
                      : `Shopping basket (${totalItems} items)`
                  }
                >
                  <IconBasket />
                  {totalItems > 0 ? (
                    <span className="absolute -end-1.5 -top-1.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                      {totalItems}
                    </span>
                  ) : null}
                </button>
              ) : null}
            </div>
          </div>

          {/* 4. Navigation row — reference: centred, hairline top border */}
          <nav className={`hidden border-t border-border ${isOrganicButchery ? "md:flex md:h-[58px] md:items-center" : "md:block"}`} aria-label={theme.direction === "rtl" ? "تسوق" : "Shop"}>
            <div className="container mx-auto px-4 md:px-6">
              <ul className="flex items-center justify-center gap-8">
                {hasDropdowns ? (
                  theme.header!.dropdowns!.map((dropdown, idx) => {
                    const items = (dropdown.items || []).filter(
                      (it: { label?: string; to?: string }) => Boolean(it?.label && it?.to)
                    );
                    const rawTarget = dropdown.to || items[0]?.to || "/shop";
                    const target = buildStorefrontPath(location.pathname, rawTarget, location.search);
                    return (
                      <li key={`${target}-${dropdown.label}-${idx}`} className="group relative">
                        <Link
                          to={target}
                          reloadDocument={shouldForceDocumentNavigation}
                          className={navLinkClass(target)}
                        >
                          {isOrganicButchery && idx === 0 ? (
                            <span className="text-[10px] leading-none text-[#b8a356]" aria-hidden="true">◆</span>
                          ) : null}
                          <span>{dropdown.label}</span>
                          {items.length ? (
                            <span className="opacity-60 transition-transform duration-200 group-hover:rotate-180">
                              <IconChevron />
                            </span>
                          ) : null}
                        </Link>

                        {items.length ? (
                          <div className="pointer-events-none invisible absolute start-0 top-full z-50 min-w-[240px] translate-y-1 border border-border bg-background p-2 opacity-0 shadow-xl transition-all duration-200 group-hover:pointer-events-auto group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
                            <p className="mb-1 border-b border-border px-2.5 pb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-accent">
                              {dropdown.label}
                            </p>
                            <ul className="flex flex-col gap-0.5">
                              {items.map((subItem: { label?: string; to?: string }) => (
                                <li key={`${subItem.to}-${subItem.label}`}>
                                  <Link
                                    to={buildStorefrontPath(
                                      location.pathname,
                                      subItem.to || rawTarget,
                                      location.search,
                                    )}
                                    reloadDocument={shouldForceDocumentNavigation}
                                    className="block px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                                  >
                                    {subItem.label}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </li>
                    );
                  })
                ) : (
                  navLinks.map((link) => (
                    <li key={link.to}>
                      <Link
                        to={link.to}
                        reloadDocument={shouldForceDocumentNavigation}
                        className={navLinkClass(link.to)}
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </nav>
        </div>

        {/* Mobile menu */}
        {mobileMenuOpen ? (
          <div className="max-h-[75vh] overflow-y-auto border-t border-border bg-background px-4 py-4 text-foreground md:hidden">
            <nav className="space-y-4">
              {hasDropdowns ? (
                theme.header!.dropdowns!.map((dropdown, idx) => (
                  <div key={`${dropdown.label}-${idx}`} className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-accent">
                      {dropdown.label}
                    </p>
                    <div className="space-y-1 ps-2">
                      {(dropdown.items || []).map((subItem: { label?: string; to?: string }) => (
                        <Link
                          key={`${subItem.to}-${subItem.label}`}
                          to={buildStorefrontPath(
                            location.pathname,
                            subItem.to || "/shop",
                            location.search,
                          )}
                          reloadDocument={shouldForceDocumentNavigation}
                          onClick={() => setMobileMenuOpen(false)}
                          className="block py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
                        >
                          {subItem.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                navLinks.map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    reloadDocument={shouldForceDocumentNavigation}
                    onClick={() => setMobileMenuOpen(false)}
                    className="block py-2 text-sm font-medium text-foreground hover:text-primary"
                  >
                    {link.label}
                  </Link>
                ))
              )}
              <div className="mt-3 flex items-center justify-between border-t border-border pt-3 sm:hidden">
                <span className="text-xs font-semibold text-muted-foreground">
                  {theme.direction === "rtl" ? "اللغة" : "Language"}
                </span>
                <LanguageSwitcher className="text-foreground" />
              </div>
            </nav>
          </div>
        ) : null}
      </header>

      {/* Search overlay */}
      {searchOpen ? (
        <div className="fixed inset-0 z-50 flex flex-col items-center bg-black/60 p-4 backdrop-blur-sm md:p-8">
          <div className="w-full max-w-2xl border border-border bg-background p-4 shadow-2xl">
            <div className="relative">
              <span className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-muted-foreground">
                <IconSearch size={20} />
              </span>
              <input
                autoFocus
                type="text"
                placeholder={theme.direction === "rtl" ? "ابحث عن قطعية، ريب آي، بفتيك، بوكسات..." : "Search cuts or weights..."}
                className="h-14 w-full rounded-[2px] border border-border bg-secondary pe-12 ps-12 text-base font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary focus:bg-background"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => event.key === "Escape" && closeSearchOverlay()}
              />
              <button
                onClick={closeSearchOverlay}
                className="absolute end-3 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
                aria-label={theme.direction === "rtl" ? "إغلاق البحث" : "Close search"}
              >
                <IconClose />
              </button>
            </div>

            {query.length > 2 ? (
              <div className="mt-3 border border-border bg-secondary p-3">
                <p className="mb-3 text-start text-sm font-medium text-primary">
                  {theme.direction === "rtl"
                    ? `نتائج البحث عن "${query}"`
                    : `Results for "${query}"`}
                </p>
                <SearchResults results={results} isLoading={isLoading} close={closeSearchOverlay} />
                <Link
                  to={moreResultsPath}
                  onClick={closeSearchOverlay}
                  className="mt-3 inline-flex items-center justify-center rounded-[2px] border border-primary bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  {theme.direction === "rtl" ? "عرض كل النتائج" : "View all results"}
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
};
