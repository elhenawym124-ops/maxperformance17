import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { StorefrontSearchResults as SearchResults } from '../../StorefrontSearchResults';
import LanguageSwitcher from '../../LanguageSwitcher';
import { StorefrontHomeLink } from '../storefrontHeaderHelpers';
import { buildStorefrontPath } from '../../../utils/paths';
import { useCartStore } from '../../../store/useCartStore';
import { useWishlistStore } from '../../../store/useWishlistStore';
import { formatStorefrontCurrency } from '../../../utils/currency';
import type { StorefrontHeaderController } from '../storefrontHeaderTypes';

interface WoodMartOrganicHeaderProps {
  controller: StorefrontHeaderController;
}

export const WoodMartOrganicHeader: React.FC<WoodMartOrganicHeaderProps> = ({
  controller,
}) => {
  const {
    theme,
    settings,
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
  } = controller;

  const isRtl = theme.direction === 'rtl';
  const normalizedPath = location.pathname.replace(/\/+$/, '') || '/';
  const isHomePath = normalizedPath === '/' || normalizedPath.endsWith('/store');

  const [isScrolled, setIsScrolled] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const accountRef = useRef<HTMLDivElement | null>(null);
  const wishlistRef = useRef<HTMLDivElement | null>(null);

  const isThemePreview = new URLSearchParams(location.search).has('previewTheme');
  const shouldRenderLogoImage = Boolean(displayLogoUrl && !logoError && !isThemePreview);

  const subtotal = useCartStore((s) => s.getSubtotal());
  const wishlistItems = useWishlistStore((s) => s.items);
  const removeWishlistItem = useWishlistStore((s) => s.removeItem);

  const currency =
    settings?.storefront?.settings?.currency ||
    settings?.company?.currency ||
    'EGP';

  useEffect(() => {
    const onScroll = () => {
      const y = typeof window !== 'undefined' ? window.scrollY : 0;
      setIsScrolled(y > 110);
      setShowScrollTop(y > 320);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!accountOpen && !wishlistOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
      if (wishlistRef.current && !wishlistRef.current.contains(event.target as Node)) {
        setWishlistOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountOpen(false);
        setWishlistOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountOpen, wishlistOpen]);

  const hasDropdowns =
    Array.isArray(theme.header?.dropdowns) && theme.header!.dropdowns!.length > 0;

  const allowsTransparentHome =
    theme.header?.transparentOnHome !== false;
  const isOverlayMode = isHomePath && !isScrolled && allowsTransparentHome;
  const isLightInnerHeader = !isScrolled && (!isHomePath || !allowsTransparentHome);
  const formattedSubtotal = formatStorefrontCurrency(subtotal, currency);

  const scopedHref = (target: string) =>
    buildStorefrontPath(
      location.pathname,
      target.startsWith('/') ? target : `/${target}`,
      location.search,
    );

  const headerInner = (
    <header
      dir={theme.direction}
      data-testid="woodmart-organic-header"
      className={`w-full transition-all duration-300 ${
        isScrolled
          ? 'fixed inset-x-0 top-0 z-50 h-[62px] bg-[#333333] text-white shadow-[0_4px_18px_rgba(0,0,0,0.22)]'
          : isOverlayMode
            ? 'relative z-50 h-[85px] bg-transparent text-white'
            : 'relative z-50 h-[76px] border-b border-[#EFEFEF] bg-white text-[#333333]'
      }`}
    >
      <div className="mx-auto grid h-full max-w-[1222px] grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 md:px-6">
        {/* Start Zone (Right in RTL): Primary Navigation + Mobile Toggle */}
        <div className="flex items-center gap-1 justify-self-start">
          <button
            type="button"
            className={`inline-flex h-10 w-10 items-center justify-center transition-opacity hover:opacity-80 lg:hidden ${
              isLightInnerHeader ? 'text-[#333333]' : 'text-white'
            }`}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={isRtl ? (mobileMenuOpen ? 'إغلاق القائمة' : 'فتح القائمة') : 'Toggle menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="7" x2="21" y2="7" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="17" x2="21" y2="17" />
              </svg>
            )}
          </button>

          <nav
            className="hidden lg:block"
            aria-label={isRtl ? 'التنقل الرئيسي' : 'Primary navigation'}
          >
            <ul className="flex items-center gap-4 xl:gap-5">
              {hasDropdowns
                ? theme.header!.dropdowns!.slice(0, 6).map((dropdown, idx) => {
                    const items = (dropdown.items || []).filter(
                      (it: { label?: string; to?: string }) => Boolean(it?.label && it?.to),
                    );
                    const rawTarget = dropdown.to || items[0]?.to || '/shop';
                    const target = scopedHref(rawTarget);
                    const active = isActive(rawTarget);

                    return (
                      <li key={`${dropdown.label}-${idx}`} className="group relative">
                        <Link
                          to={target}
                          reloadDocument={shouldForceDocumentNavigation}
                          className={`inline-flex items-center gap-1 whitespace-nowrap py-2 text-[13px] font-bold transition-colors ${
                            active
                              ? 'text-[#83AC2B]'
                              : isLightInnerHeader
                                ? 'text-[#333333] hover:text-[#83AC2B]'
                                : 'text-white hover:text-white/80'
                          }`}
                        >
                          <span>{dropdown.label}</span>
                          {items.length > 0 ? (
                            <svg
                              width="10"
                              height="10"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.5"
                              className="opacity-75 transition-transform duration-200 group-hover:rotate-180"
                              aria-hidden="true"
                            >
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          ) : null}
                        </Link>

                        {items.length > 0 ? (
                          <div className="pointer-events-none invisible absolute start-0 top-full z-50 min-w-[215px] translate-y-1.5 border border-[#E6E6E6] bg-white py-2.5 text-[#333333] opacity-0 shadow-[0_8px_24px_rgba(0,0,0,0.12)] transition-all duration-200 group-hover:pointer-events-auto group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
                            {items.map((subItem: { label?: string; to?: string }) => (
                              <Link
                                key={`${subItem.label}-${subItem.to}`}
                                to={scopedHref(subItem.to || rawTarget)}
                                reloadDocument={shouldForceDocumentNavigation}
                                className="block px-4 py-2 text-[13px] font-medium text-[#555555] transition-colors hover:bg-[#FAFAFA] hover:text-[#83AC2B]"
                              >
                                {subItem.label}
                              </Link>
                            ))}
                          </div>
                        ) : null}
                      </li>
                    );
                  })
                : navLinks.slice(0, 6).map((link) => (
                    <li key={link.to}>
                      <Link
                        to={link.to}
                        reloadDocument={shouldForceDocumentNavigation}
                        className={`inline-flex items-center whitespace-nowrap py-2 text-[13px] font-bold transition-colors ${
                          isActive(link.to)
                            ? 'text-[#83AC2B]'
                            : isLightInnerHeader
                              ? 'text-[#333333] hover:text-[#83AC2B]'
                              : 'text-white hover:text-white/80'
                        }`}
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
            </ul>
          </nav>
        </div>

        {/* Center Zone: WoodMart-Style Organic Leaf Logo + Wordmark */}
        <StorefrontHomeLink
          {...brandHomeLinkProps}
          className={`flex items-center justify-center gap-2 justify-self-center transition-opacity hover:opacity-90 ${
            isLightInnerHeader ? 'text-[#242424]' : 'text-white'
          }`}
        >
          {shouldRenderLogoImage ? (
            <img
              src={displayLogoUrl!}
              alt={displayStoreName}
              onError={() => setLogoError(true)}
              className="h-8 w-auto object-contain md:h-9"
            />
          ) : (
            <>
              <svg
                width="26"
                height="26"
                viewBox="0 0 28 28"
                fill="none"
                aria-hidden="true"
                className={`shrink-0 ${isLightInnerHeader ? 'text-[#83AC2B]' : 'text-white'}`}
              >
                <path
                  d="M14 24V12"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d="M14 14C14 8.5 18.5 4.5 24 4C23.5 9.8 19.5 14 14 14Z"
                  fill="currentColor"
                />
                <path
                  d="M14 17C14 11.8 10 8.5 4.5 8C5 13.5 8.8 17 14 17Z"
                  fill="currentColor"
                  fillOpacity="0.82"
                />
              </svg>
              <span
                className={`font-heading text-2xl font-extrabold leading-none sm:text-[27px] ${
                  isLightInnerHeader ? 'text-[#242424]' : 'text-white'
                }`}
              >
                {displayStoreName}
                <span className="text-[#83AC2B]">.</span>
              </span>
            </>
          )}
        </StorefrontHomeLink>

        {/* End Zone (Left in RTL): Language + Account + Search + Wishlist + Cart & Subtotal */}
        <div
          className={`flex items-center gap-2 justify-self-end sm:gap-3.5 ${
            isLightInnerHeader ? 'text-[#333333]' : 'text-white'
          }`}
        >
          <LanguageSwitcher
            className={
              isLightInnerHeader
                ? '[&_button]:border-[#E6E6E6] [&_button]:bg-white [&_button]:text-[#333333] [&_button:hover]:bg-[#F5F5F5]'
                : '[&_button]:border-white/25 [&_button]:bg-white/10 [&_button]:text-white [&_button:hover]:bg-white/20'
            }
          />
          {/* Login / Register Popover Trigger */}
          <div ref={accountRef} className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => {
                setAccountOpen((prev) => !prev);
                setWishlistOpen(false);
              }}
              aria-expanded={accountOpen}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap py-1 text-[12px] font-bold transition-opacity hover:opacity-80 ${
                isLightInnerHeader ? 'text-[#333333]' : 'text-white'
              }`}
            >
              <span>{isRtl ? 'دخول / تسجيل' : 'LOGIN / REGISTER'}</span>
            </button>

            {accountOpen ? (
              <div className="absolute end-0 top-full z-50 mt-2.5 w-60 border border-[#E6E6E6] bg-white p-4 text-start text-[#333333] shadow-[0_10px_28px_rgba(0,0,0,0.14)]">
                <p className="font-heading text-sm font-bold text-[#242424]">
                  {isRtl ? 'حساب العميل' : 'My Account'}
                </p>
                <p className="mt-1 text-xs leading-5 text-[#767676]">
                  {isRtl
                    ? 'تابع طلباتك الأسبوعية وعناوين التوصيل بسهولة.'
                    : 'Track your organic orders and saved addresses.'}
                </p>
                <div className="mt-3.5 flex flex-col gap-2">
                  <Link
                    to={scopedHref('/contact')}
                    onClick={() => setAccountOpen(false)}
                    className="inline-flex h-9 items-center justify-center rounded-[35px] bg-[#83AC2B] px-4 text-xs font-bold text-white transition-colors hover:bg-[#779C27]"
                  >
                    {isRtl ? 'تواصل مع خدمة العملاء' : 'Customer Support'}
                  </Link>
                  <Link
                    to={scopedHref('/shop')}
                    onClick={() => setAccountOpen(false)}
                    className="inline-flex h-9 items-center justify-center rounded-[35px] bg-[#F7F7F7] px-4 text-xs font-bold text-[#333333] transition-colors hover:bg-[#EFEFEF]"
                  >
                    {isRtl ? 'تصفح المنتجات' : 'Browse Shop'}
                  </Link>
                </div>
              </div>
            ) : null}
          </div>

          {/* Search Icon */}
          {showSearch ? (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className={`inline-flex h-9 w-9 items-center justify-center transition-opacity hover:opacity-80 ${
                isLightInnerHeader ? 'text-[#333333]' : 'text-white'
              }`}
              aria-label={isRtl ? 'بحث عن المنتجات' : 'Search products'}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="7.5" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </button>
          ) : null}

          {/* Wishlist Heart + WoodMart Green Count Badge */}
          <div ref={wishlistRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setWishlistOpen((prev) => !prev);
                setAccountOpen(false);
              }}
              aria-expanded={wishlistOpen}
              aria-label={
                isRtl
                  ? `المفضلة (${wishlistItems.length})`
                  : `Wishlist (${wishlistItems.length})`
              }
              className={`relative inline-flex h-9 w-9 items-center justify-center transition-opacity hover:opacity-80 ${
                isLightInnerHeader ? 'text-[#333333]' : 'text-white'
              }`}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
              </svg>
              <span className="absolute -end-0.5 top-0.5 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[#83AC2B] px-1 text-[10px] font-bold leading-none text-white">
                {wishlistItems.length}
              </span>
            </button>

            {wishlistOpen ? (
              <div className="absolute end-0 top-full z-50 mt-2.5 w-64 border border-[#E6E6E6] bg-white p-4 text-start text-[#333333] shadow-[0_10px_28px_rgba(0,0,0,0.14)]">
                <div className="flex items-center justify-between border-b border-[#EFEFEF] pb-2">
                  <span className="font-heading text-sm font-bold text-[#242424]">
                    {isRtl ? 'قائمة المفضلة' : 'Wishlist'} ({wishlistItems.length})
                  </span>
                </div>
                {wishlistItems.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#767676]">
                    {isRtl
                      ? 'لا توجد منتجات في المفضلة بعد. اضغط على القلب في أي منتج لحفظه.'
                      : 'No products in your wishlist yet.'}
                  </p>
                ) : (
                  <ul className="mt-2.5 max-h-48 space-y-2 overflow-y-auto">
                    {wishlistItems.map((entry) => (
                      <li
                        key={entry.productId}
                        className="flex items-center justify-between gap-2 border-b border-[#F4F4F4] pb-2 text-xs"
                      >
                        <Link
                          to={scopedHref(`/product/${entry.productId}`)}
                          onClick={() => setWishlistOpen(false)}
                          className="truncate font-medium text-[#333333] hover:text-[#83AC2B]"
                        >
                          {entry.productId}
                        </Link>
                        <button
                          type="button"
                          onClick={() => removeWishlistItem(entry.productId)}
                          className="shrink-0 text-[#999999] hover:text-rose-600"
                          aria-label={isRtl ? 'إزالة من المفضلة' : 'Remove'}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <Link
                  to={scopedHref('/shop')}
                  onClick={() => setWishlistOpen(false)}
                  className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-[35px] bg-[#83AC2B] px-4 text-xs font-bold text-white transition-colors hover:bg-[#779C27]"
                >
                  {isRtl ? 'تصفح المتجر' : 'Return to Shop'}
                </Link>
              </div>
            ) : null}
          </div>

          {/* Cart Bag + Green Badge + Live Subtotal */}
          {showCart ? (
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className={`inline-flex items-center gap-2 transition-opacity hover:opacity-85 ${
                isLightInnerHeader ? 'text-[#333333]' : 'text-white'
              }`}
              aria-label={
                isRtl
                  ? `سلة التسوق (${totalItems})`
                  : `Shopping cart (${totalItems})`
              }
            >
              <span className="relative inline-flex h-9 w-9 items-center justify-center">
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                  <path d="M3 6h18" />
                  <path d="M16 10a4 4 0 0 1-8 0" />
                </svg>
                <span className="absolute -end-0.5 top-0.5 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[#83AC2B] px-1 text-[10px] font-bold leading-none text-white">
                  {totalItems}
                </span>
              </span>
              <span className="hidden text-[13px] font-bold tabular-nums md:inline">
                {formattedSubtotal}
              </span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen ? (
        <div className="max-h-[75vh] overflow-y-auto border-t border-white/15 bg-[#2A2A2A] px-5 py-4 text-white shadow-xl lg:hidden">
          <nav className="space-y-2.5">
            {hasDropdowns
              ? theme.header!.dropdowns!.map((dropdown, idx) => {
                  const rawTarget = dropdown.to || '/shop';
                  const items = dropdown.items || [];
                  return (
                    <div key={`${dropdown.label}-${idx}`} className="border-b border-white/10 pb-2.5">
                      <Link
                        to={scopedHref(rawTarget)}
                        reloadDocument={shouldForceDocumentNavigation}
                        onClick={() => setMobileMenuOpen(false)}
                        className="block py-1 text-sm font-bold text-white hover:text-[#83AC2B]"
                      >
                        {dropdown.label}
                      </Link>
                      {items.length > 0 ? (
                        <div className="mt-1 space-y-1 ps-3">
                          {items.map((subItem: { label?: string; to?: string }) => (
                            <Link
                              key={`${subItem.label}-${subItem.to}`}
                              to={scopedHref(subItem.to || rawTarget)}
                              reloadDocument={shouldForceDocumentNavigation}
                              onClick={() => setMobileMenuOpen(false)}
                              className="block py-1 text-xs text-white/75 hover:text-[#83AC2B]"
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
                    className="block border-b border-white/10 py-2 text-sm font-bold text-white hover:text-[#83AC2B]"
                  >
                    {link.label}
                  </Link>
                ))}
          </nav>
        </div>
      ) : null}
    </header>
  );

  return (
    <>
      {isOverlayMode ? (
        <div className="relative z-50 h-0 overflow-visible">{headerInner}</div>
      ) : (
        <>
          {headerInner}
          {isScrolled && !isHomePath ? <div className="h-[72px]" aria-hidden="true" /> : null}
        </>
      )}

      {/* Full-Screen White Search Overlay (WoodMart 1:1) */}
      {searchOpen ? (
        <div
          dir={theme.direction}
          className="fixed inset-0 z-[80] flex flex-col items-center justify-start bg-white/98 px-6 pt-24 text-[#242424] backdrop-blur-sm md:pt-32"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSearchOverlay();
          }}
        >
          <button
            type="button"
            onClick={closeSearchOverlay}
            aria-label={isRtl ? 'إغلاق البحث' : 'Close search'}
            className="absolute end-6 top-6 inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#E6E6E6] text-2xl text-[#333333] transition-colors hover:border-[#83AC2B] hover:text-[#83AC2B]"
          >
            ×
          </button>

          <div className="w-full max-w-3xl">
            <div className="relative border-b-2 border-[#E6E6E6] pb-3 focus-within:border-[#83AC2B]">
              <input
                autoFocus
                type="search"
                placeholder={
                  isRtl
                    ? 'ابحث عن المنتجات العضوية (عصائر، شاي فواكه، آيس كريم، مربى...)'
                    : 'Search for products'
                }
                className="w-full bg-transparent pe-12 text-center font-heading text-xl font-semibold text-[#242424] outline-none placeholder:text-[#999999] md:text-3xl"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && closeSearchOverlay()}
              />
            </div>

            {query.length <= 1 ? (
              <p className="mt-5 text-center text-sm text-[#767676]">
                {isRtl
                  ? 'ابدأ بالكتابة لعرض المنتجات العضوية التي تبحث عنها.'
                  : 'Start typing to see products you are looking for.'}
              </p>
            ) : (
              <div className="mt-6">
                <SearchResults
                  results={results}
                  isLoading={isLoading}
                  close={closeSearchOverlay}
                />
                <div className="mt-5 text-center">
                  <Link
                    to={moreResultsPath}
                    onClick={closeSearchOverlay}
                    className="inline-flex items-center justify-center rounded-[35px] bg-[#83AC2B] px-7 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#779C27]"
                  >
                    {isRtl ? 'عرض كل النتائج' : 'View all results'}
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* WoodMart Floating Scroll-To-Top Circular Button */}
      {showScrollTop ? (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label={isRtl ? 'العودة للأعلى' : 'Scroll to top'}
          className="fixed bottom-6 end-6 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#E6E6E6] bg-white text-[#333333] shadow-[0_4px_14px_rgba(0,0,0,0.12)] transition-all duration-200 hover:border-[#83AC2B] hover:bg-[#83AC2B] hover:text-white"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m18 15-6-6-6 6" />
          </svg>
        </button>
      ) : null}
    </>
  );
};
