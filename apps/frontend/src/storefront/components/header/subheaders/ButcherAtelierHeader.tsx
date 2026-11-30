import React from "react";
import { Link } from "react-router-dom";
import { StorefrontSearchResults as SearchResults } from "../../StorefrontSearchResults";
import { StorefrontHomeLink } from "../storefrontHeaderHelpers";
import type { StorefrontHeaderController } from "../storefrontHeaderTypes";

interface ButcherAtelierHeaderProps {
  controller: StorefrontHeaderController;
}

export const ButcherAtelierHeader: React.FC<ButcherAtelierHeaderProps> = ({ controller }) => {
  const {
    theme,
    headerRailLabel,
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
  } = controller;

  const isLight = Boolean(
    theme.tokens?.colors?.background &&
    (theme.tokens.colors.background.includes('100%') ||
     theme.tokens.colors.background.includes('98%') ||
     theme.tokens.colors.background.includes('97%'))
  );

  return (
    <>
      <header
        dir={theme.direction}
        className={`sticky top-0 z-50 w-full transition-colors ${
          isLight
            ? 'border-b border-[#e5e3dc] bg-white/98 text-[#1c1c1c] shadow-sm'
            : 'border-b border-[#37312c] bg-[#080706]/96 text-[#f4ead8] shadow-[0_24px_70px_-54px_rgba(0,0,0,0.86)] backdrop-blur-xl'
        }`}
      >
        {/* Top Utility Announcement Rail */}
        <div className={`hidden md:block border-b ${isLight ? 'border-[#e5e3dc] bg-[#faf8f5]' : 'border-[#37312c] bg-[#0b0908]'}`}>
          <div className="container mx-auto flex h-9 items-center justify-between gap-5 overflow-hidden px-4 md:px-6">
            <span className={`shrink-0 px-3 py-0.5 text-[9px] font-black uppercase tracking-[0.24em] ${
              isLight
                ? 'border border-[#3e4f3a]/30 bg-[#3e4f3a] text-white rounded-sm'
                : 'border border-[#8b6b3e] bg-[#15110f] text-[#d7b674]'
            }`}>
              {headerRailLabel || (isLight ? "CERTIFIED ORGANIC" : "BLACK LABEL")}
            </span>
            <div className={`flex flex-1 items-center justify-end gap-3 overflow-hidden whitespace-nowrap text-[10px] font-black uppercase tracking-[0.2em] ${
              isLight ? 'text-[#666]' : 'text-[#b7ab9c]'
            }`}>
              {utilityHeaderRail.map((item, index) => (
                <React.Fragment key={item}>
                  {index > 0 ? <span className={isLight ? "text-[#ccc]" : "text-[#4a4138]"}>/</span> : null}
                  <span>{item}</span>
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>

        {/* Main Bar */}
        <div className="container mx-auto flex h-20 items-center justify-between gap-4 px-4 md:px-6">
          <div className="flex items-center gap-4 lg:gap-8">
            <button
              className={`md:hidden -ms-2 inline-flex h-11 w-11 items-center justify-center border transition-colors ${
                isLight
                  ? 'border-[#e5e3dc] text-[#1c1c1c] hover:border-[#3e4f3a]'
                  : 'border-[#37312c] text-[#d7b674] hover:border-[#8b6b3e] hover:text-[#fff7e8]'
              }`}
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label={
                theme.direction === "rtl"
                  ? mobileMenuOpen
                    ? "إغلاق القائمة"
                    : "فتح القائمة"
                  : mobileMenuOpen
                    ? "Close menu"
                    : "Open menu"
              }
            >
              {mobileMenuOpen ? (
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="4" x2="20" y1="12" y2="12" />
                  <line x1="4" x2="20" y1="6" y2="6" />
                  <line x1="4" x2="20" y1="18" y2="18" />
                </svg>
              )}
            </button>

            <StorefrontHomeLink
              {...brandHomeLinkProps}
              className="group flex items-center gap-3"
            >
              <span className={`grid h-11 w-11 place-items-center border transition-colors ${
                isLight
                  ? 'border-[#3e4f3a]/30 bg-[#f4f6f2] text-[#3e4f3a] group-hover:bg-[#3e4f3a] group-hover:text-white'
                  : 'border-[#8b6b3e] bg-[#15110f] text-[#d7b674] group-hover:bg-[#5f1118]'
              }`}>
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 4h12c1.1 0 2 .9 2 2v6c0 2.8-2.2 5-5 5H3V4z" fill="currentColor" fillOpacity="0.2" />
                  <circle cx="11.5" cy="7.5" r="1.2" fill="currentColor" />
                  <path d="M12 17l7 6a2 2 0 0 0 2.8-2.8l-6-7" />
                </svg>
              </span>
              <span className="flex flex-col text-start leading-none">
                <span className={`font-heading text-[1.18rem] font-black sm:text-[1.35rem] tracking-tight ${
                  isLight ? 'text-[#1c1c1c]' : 'text-[#fff7e8]'
                }`}>
                  {displayStoreName}
                </span>
                <span className={`mt-1 text-[9px] font-black uppercase tracking-[0.22em] ${
                  isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'
                }`}>
                  {headerTagline || "Grass-Fed Organic Meat"}
                </span>
              </span>
            </StorefrontHomeLink>
          </div>

          {/* Center Search Bar (Organic Butchery Layout on Desktop) */}
          {isLight ? (
            <div className="hidden lg:flex flex-1 max-w-md mx-6">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (query.trim()) {
                    setSearchOpen(true);
                  }
                }}
                className="relative flex w-full items-center"
              >
                <input
                  type="search"
                  placeholder={theme.direction === "rtl" ? "ابحث عن قطعية، ريب آي، بفتيك، بوكسات..." : "What are you looking for?"}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onFocus={() => setSearchOpen(true)}
                  className="h-10 w-full rounded-s-md border border-e-0 border-[#e5e3dc] bg-[#faf8f5] px-4 text-xs font-semibold text-[#1c1c1c] outline-none transition-colors focus:border-[#3e4f3a] focus:bg-white"
                />
                <button
                  type="submit"
                  className="h-10 rounded-e-md border border-[#3e4f3a] bg-[#3e4f3a] px-5 text-xs font-black uppercase tracking-wider text-white transition-colors hover:bg-[#4a5b44]"
                >
                  {theme.direction === "rtl" ? "بحث" : "SEARCH"}
                </button>
              </form>
            </div>
          ) : null}

          {/* Navigation Links (Desktop) */}
          <nav className="hidden items-center gap-1 md:flex">
            {Array.isArray(theme.header?.dropdowns) && theme.header.dropdowns.length > 0 ? (
              theme.header.dropdowns.map((dropdown, idx) => {
                const items = (dropdown.items || []).filter(
                  (it: { label?: string; to?: string }) => Boolean(it?.label && it?.to)
                );
                const isCatActive = isActive(dropdown.to || '');
                return (
                  <div key={`${dropdown.to}-${dropdown.label}-${idx}`} className="group relative">
                    <Link
                      to={dropdown.to || items[0]?.to || '/shop'}
                      reloadDocument={shouldForceDocumentNavigation}
                      className={`flex items-center gap-1 px-2.5 py-2 text-xs font-bold transition-colors ${
                        isCatActive
                          ? isLight
                            ? "border border-[#3e4f3a]/30 bg-[#f4f6f2] text-[#3e4f3a] rounded-md"
                            : "border border-[#8b6b3e] bg-[#15110f] text-[#d7b674]"
                          : isLight
                            ? "text-[#2c2c2c] hover:bg-[#f4f6f2] hover:text-[#3e4f3a] rounded-md"
                            : "text-[#b7ab9c] hover:bg-[#15110f] hover:text-[#fff7e8]"
                      }`}
                    >
                      <span>{dropdown.label}</span>
                      {items.length ? (
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          className="opacity-70 transition-transform duration-200 group-hover:rotate-180"
                        >
                          <path d="m6 9 6 6 6-6" />
                        </svg>
                      ) : null}
                    </Link>

                    {items.length ? (
                      <div className={`pointer-events-none invisible absolute start-0 top-full z-50 min-w-[240px] translate-y-1 p-2 opacity-0 transition-all duration-200 group-hover:pointer-events-auto group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 ${
                        isLight
                          ? 'border border-[#e5e3dc] bg-white shadow-xl rounded-lg'
                          : 'border border-[#37312c] bg-[#0c0a09] shadow-[0_24px_60px_rgba(0,0,0,0.95)]'
                      }`}>
                        <div className={`border-b pb-1.5 mb-1 px-2.5 ${isLight ? 'border-[#e5e3dc]' : 'border-[#37312c]/60'}`}>
                          <span className={`text-[10px] font-black uppercase tracking-[0.2em] ${isLight ? 'text-[#3e4f3a]' : 'text-[#8b6b3e]'}`}>
                            {dropdown.label}
                          </span>
                        </div>
                        <ul className="flex flex-col gap-0.5">
                          {items.map((subItem: { label: string; to: string }) => (
                            <li key={subItem.to + subItem.label}>
                              <Link
                                to={subItem.to}
                                reloadDocument={shouldForceDocumentNavigation}
                                className={`block rounded px-2.5 py-1.5 text-xs font-bold transition-colors ${
                                  isLight
                                    ? 'text-[#444] hover:bg-[#f4f6f2] hover:text-[#3e4f3a]'
                                    : 'text-[#b7ab9c] hover:bg-[#181311] hover:text-[#d7b674]'
                                }`}
                              >
                                {subItem.label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                );
              })
            ) : (
              navLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  reloadDocument={shouldForceDocumentNavigation}
                  className={`px-3 py-2 text-xs font-bold transition-colors ${
                    isActive(link.to)
                      ? isLight
                        ? "border border-[#3e4f3a]/30 bg-[#f4f6f2] text-[#3e4f3a] rounded-md"
                        : "border border-[#8b6b3e] bg-[#15110f] text-[#d7b674]"
                      : isLight
                        ? "text-[#2c2c2c] hover:bg-[#f4f6f2] hover:text-[#3e4f3a] rounded-md"
                        : "text-[#b7ab9c] hover:bg-[#15110f] hover:text-[#fff7e8]"
                  }`}
                >
                  {link.label}
                </Link>
              ))
            )}
          </nav>

          {/* Right Header Actions */}
          <div className="flex items-center gap-2">
            {headerActions.length > 0 ? (
              <div className="hidden items-center gap-2 md:flex">
                {headerActions.map((action) => (
                  <Link
                    key={`${action.label}-${action.href}`}
                    to={action.href}
                    reloadDocument={shouldForceDocumentNavigation}
                    className={`inline-flex min-h-[2.5rem] items-center justify-center rounded px-4 text-xs font-black transition-colors ${
                      action.style === "primary"
                        ? isLight
                          ? "border border-[#3e4f3a] bg-[#3e4f3a] text-white hover:bg-[#4a5b44]"
                          : "border border-[#8f1d2b] bg-[#7a131d] text-[#fff4dc] hover:bg-[#9a1d2a]"
                        : isLight
                          ? "border border-[#e5e3dc] bg-white text-[#1c1c1c] hover:border-[#3e4f3a]"
                          : "border border-[#4a4138] bg-[#15110f] text-[#d6cbbb] hover:border-[#8b6b3e] hover:text-[#fff7e8]"
                    }`}
                  >
                    {action.label}
                  </Link>
                ))}
              </div>
            ) : null}
            {showSearch ? (
              <button
                onClick={() => setSearchOpen(true)}
                className={`inline-flex h-10 w-10 items-center justify-center rounded border transition-colors ${
                  isLight
                    ? 'border-[#e5e3dc] text-[#1c1c1c] hover:border-[#3e4f3a]'
                    : 'border-[#37312c] text-[#d7b674] hover:border-[#8b6b3e] hover:text-[#fff7e8]'
                }`}
                aria-label={theme.direction === "rtl" ? "بحث" : "Search products"}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </button>
            ) : null}
            {showCart ? (
              <button
                onClick={() => setIsOpen(true)}
                className={`relative inline-flex h-10 w-10 items-center justify-center rounded border transition-colors ${
                  isLight
                    ? 'border-[#e5e3dc] text-[#1c1c1c] hover:border-[#3e4f3a]'
                    : 'border-[#37312c] text-[#d7b674] hover:border-[#8b6b3e] hover:text-[#fff7e8]'
                }`}
                aria-label={
                  theme.direction === "rtl"
                    ? `سلة التسوق (${totalItems} منتجات)`
                    : `Shopping cart (${totalItems} items)`
                }
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="8" cy="21" r="1" />
                  <circle cx="19" cy="21" r="1" />
                  <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
                </svg>
                {totalItems > 0 ? (
                  <span className={`absolute -end-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1 text-[10px] font-black text-white ${
                    isLight ? 'bg-[#3e4f3a]' : 'bg-[#7a131d]'
                  }`}>
                    {totalItems}
                  </span>
                ) : null}
              </button>
            ) : null}
          </div>
        </div>

        {/* Mobile Menu */}
        {mobileMenuOpen ? (
          <div className={`border-t px-4 py-4 md:hidden max-h-[75vh] overflow-y-auto ${
            isLight ? 'border-[#e5e3dc] bg-white text-[#1c1c1c]' : 'border-[#37312c] bg-[#0b0908] text-[#f4ead8]'
          }`}>
            <nav className="space-y-2">
              {Array.isArray(theme.header?.dropdowns) && theme.header.dropdowns.length > 0 ? (
                theme.header.dropdowns.map((dropdown, idx) => (
                  <div key={`${dropdown.label}-${idx}`} className="space-y-1">
                    <p className={`text-xs font-black uppercase tracking-wider ${isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'}`}>
                      {dropdown.label}
                    </p>
                    <div className="ps-2 space-y-1">
                      {(dropdown.items || []).map((subItem: { label: string; to: string }) => (
                        <Link
                          key={subItem.to + subItem.label}
                          to={subItem.to}
                          reloadDocument={shouldForceDocumentNavigation}
                          onClick={() => setMobileMenuOpen(false)}
                          className={`block py-1.5 text-xs font-bold ${
                            isLight ? 'text-[#333] hover:text-[#3e4f3a]' : 'text-[#b7ab9c] hover:text-[#fff7e8]'
                          }`}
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
                    className={`block py-2 text-xs font-bold ${
                      isLight ? 'text-[#333] hover:text-[#3e4f3a]' : 'text-[#b7ab9c] hover:text-[#fff7e8]'
                    }`}
                  >
                    {link.label}
                  </Link>
                ))
              )}
            </nav>
          </div>
        ) : null}
      </header>

      {/* Search Overlay */}
      {searchOpen ? (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm p-4 md:p-8 flex flex-col items-center">
          <div className={`w-full max-w-2xl rounded-xl border p-4 ${
            isLight ? 'border-[#e5e3dc] bg-white shadow-2xl' : 'border-[#37312c] bg-[#0b0908]'
          }`}>
            <div className="relative">
              <svg
                className={`absolute ${theme.direction === "rtl" ? "right-4" : "left-4"} top-1/2 -translate-y-1/2 ${
                  isLight ? 'text-[#3e4f3a]' : 'text-[#8b6b3e]'
                }`}
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                autoFocus
                type="text"
                placeholder={theme.direction === "rtl" ? "ابحث عن قطعية، ريب آي، بفتيك، بوكسات..." : "Search cuts or weights..."}
                className={`h-14 w-full rounded-lg border text-base font-bold outline-none transition-colors ${
                  isLight
                    ? 'border-[#e5e3dc] bg-[#faf8f5] text-[#1c1c1c] placeholder-[#888] focus:border-[#3e4f3a]'
                    : 'border-[#4a4138] bg-[#15110f] text-[#fff7e8] placeholder-[#81756b] focus:border-[#b99154]'
                } ${
                  theme.direction === "rtl" ? "pe-12 ps-12" : "ps-12 pe-12"
                }`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => event.key === "Escape" && closeSearchOverlay()}
              />
              <button
                onClick={closeSearchOverlay}
                className={`absolute ${theme.direction === "rtl" ? "left-3" : "right-3"} top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center transition-colors ${
                  isLight ? 'text-[#666] hover:text-[#1c1c1c]' : 'text-[#b7ab9c] hover:text-[#fff7e8]'
                }`}
                aria-label={theme.direction === "rtl" ? "إغلاق البحث" : "Close search"}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>

            {query.length > 2 ? (
              <div className={`mt-3 rounded-lg border p-3 ${
                isLight ? 'border-[#e5e3dc] bg-[#faf8f5]' : 'border-[#37312c] bg-[#080706]'
              }`}>
                <p className={`mb-3 text-start text-sm font-semibold ${isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'}`}>
                  {theme.direction === "rtl"
                    ? `نتائج البحث عن "${query}"`
                    : `Results for "${query}"`}
                </p>
                <SearchResults
                  results={results}
                  isLoading={isLoading}
                  close={closeSearchOverlay}
                />
                <Link
                  to={moreResultsPath}
                  onClick={closeSearchOverlay}
                  className={`mt-3 inline-flex items-center justify-center rounded border px-4 py-2 text-sm font-bold transition-colors ${
                    isLight
                      ? 'border-[#3e4f3a] bg-[#3e4f3a] text-white hover:bg-[#4a5b44]'
                      : 'border-[#8b6b3e] text-[#d7b674] hover:bg-[#15110f]'
                  }`}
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
