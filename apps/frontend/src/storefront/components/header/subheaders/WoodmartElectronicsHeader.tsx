import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { StorefrontHomeLink } from '../storefrontHeaderHelpers';
import type { StorefrontHeaderController } from '../storefrontHeaderTypes';
import { buildStorefrontPath } from '../../../utils/paths';
import { useCartStore } from '../../../store/useCartStore';
import { useWishlistStore } from '../../../store/useWishlistStore';
import { formatStorefrontCurrency } from '../../../utils/currency';
import {
  CartIcon,
  ChevronLeftIcon,
  CloseIcon,
  FacebookIcon,
  HeartIcon,
  InstagramIcon,
  MailIcon,
  MenuIcon,
  PhoneCallIcon,
  SearchIcon,
  UserIcon,
  XIcon,
  YoutubeIcon,
} from '../../../sections/woodmart-electronics/icons';
import '../../../styles/woodmart-electronics.css';

interface WoodmartElectronicsHeaderProps {
  controller: StorefrontHeaderController;
}

const SOCIAL_LINKS = [
  { key: 'facebook', label: 'فيسبوك', Icon: FacebookIcon },
  { key: 'x', label: 'إكس', Icon: XIcon },
  { key: 'instagram', label: 'إنستجرام', Icon: InstagramIcon },
  { key: 'youtube', label: 'يوتيوب', Icon: YoutubeIcon },
] as const;

export const WoodmartElectronicsHeader: React.FC<
  WoodmartElectronicsHeaderProps
> = ({ controller }) => {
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
    isActive,
    shouldForceDocumentNavigation,
    showSearch,
    query,
    setQuery,
    handlePcHubSearchSubmit,
    showCart,
    setIsOpen,
    totalItems,
  } = controller;

  const navigate = useNavigate();
  const isRtl = (theme.direction || 'rtl') === 'rtl';
  const isThemePreview = new URLSearchParams(location.search).has('previewTheme');
  const [isCompact, setIsCompact] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('');

  const wishlistCount = useWishlistStore((state) => state.items.length);
  const subtotal = useCartStore((state) => state.getSubtotal());
  const currency =
    settings?.storefront?.settings?.currency ||
    settings?.company?.currency ||
    'EGP';

  const dropdowns = useMemo(
    () =>
      (theme.header?.dropdowns || []).filter(
        (group) => Boolean(group?.label),
      ),
    [theme.header?.dropdowns],
  );

  const quickActions = theme.header?.actions || [];
  const brandName = displayStoreName || theme.header?.brandName || 'DEPOT GRID';
  const showLogoImage = Boolean(displayLogoUrl && !isThemePreview);

  useEffect(() => {
    const onScroll = () => setIsCompact(window.scrollY > 110);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  const scopedHref = (target: string) =>
    buildStorefrontPath(
      location.pathname,
      target.startsWith('/') ? target : `/${target}`,
      location.search,
    );

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!query.trim() && selectedCategory) {
      const match = dropdowns.find((group) => group.label === selectedCategory);
      if (match?.to) {
        navigate(scopedHref(match.to));
        return;
      }
    }
    handlePcHubSearchSubmit(event);
  };

  const renderLogo = (footer = false) => (
    <StorefrontHomeLink
      {...brandHomeLinkProps}
      className={`wme-logo ${footer ? 'wme-logo--footer' : ''}`.trim()}
    >
      {showLogoImage ? (
        <img
          src={displayLogoUrl!}
          alt={brandName}
          style={{ height: 40, width: 'auto', objectFit: 'contain' }}
        />
      ) : (
        <>
          <span className="wme-logo-mark" aria-hidden="true">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2 3 7v10l9 5 9-5V7l-9-5Z" />
              <path d="m3 7 9 5 9-5M12 12v10" />
            </svg>
          </span>
          <span className="wme-logo-text">{brandName}</span>
        </>
      )}
    </StorefrontHomeLink>
  );

  return (
    <>
      <header
        dir={isRtl ? 'rtl' : 'ltr'}
        data-testid="woodmart-electronics-header"
        className="wme-header"
      >
        <div className="wme-topbar">
          <div className="wme-wrap wme-topbar-inner">
            <div className="wme-topbar-start">
              <button type="button" className="wme-topbar-link">
                العربية
                <ChevronLeftIcon size={11} />
              </button>
              <span className="wme-topbar-divider" aria-hidden="true" />
              <button type="button" className="wme-topbar-link">
                مصر
                <ChevronLeftIcon size={11} />
              </button>
              <span className="wme-topbar-note">
                شحن مجاني للطلبات فوق 1,500 ج.م
              </span>
            </div>
            <div className="wme-topbar-end">
              <span className="wme-topbar-social">
                {SOCIAL_LINKS.map(({ key, label, Icon }) => {
                  const socials = (theme.footer?.socialLinks || {}) as Record<
                    string,
                    string | undefined
                  >;
                  const url = key === 'x' ? socials.x || socials.twitter : socials[key];
                  return (
                    <a
                      key={key}
                      href={url || '#'}
                      target={url ? '_blank' : undefined}
                      rel={url ? 'noreferrer noopener' : undefined}
                      aria-label={label}
                      onClick={url ? undefined : (event) => event.preventDefault()}
                    >
                      <Icon />
                    </a>
                  );
                })}
              </span>
              <span className="wme-topbar-divider" aria-hidden="true" />
              {quickActions.length > 0 ? (
                quickActions.slice(0, 4).map((action) => (
                  <Link
                    key={`${action.label}-${action.to}`}
                    to={scopedHref(action.to)}
                    reloadDocument={shouldForceDocumentNavigation}
                    className="wme-topbar-link"
                  >
                    {action.label}
                  </Link>
                ))
              ) : (
                <>
                  <Link to={scopedHref('/contact')} className="wme-topbar-link">
                    تواصل معنا
                  </Link>
                  <Link to={scopedHref('/contact')} className="wme-topbar-link">
                    الأسئلة الشائعة
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="wme-mainbar">
          <div className="wme-wrap wme-mainbar-inner">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="wme-mobile-toggle"
                aria-label="فتح القائمة"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((open) => !open)}
              >
                <MenuIcon size={22} />
              </button>
              {renderLogo()}
            </div>

            {showSearch ? (
              <form onSubmit={submitSearch} className="wme-search" role="search">
                <label className="wme-search-cat">
                  <span className="sr-only">القسم</span>
                  <select
                    value={selectedCategory}
                    onChange={(event) => setSelectedCategory(event.target.value)}
                  >
                    <option value="">كل الأقسام</option>
                    {dropdowns.map((group) => (
                      <option key={group.label} value={group.label}>
                        {group.label}
                      </option>
                    ))}
                  </select>
                  <ChevronLeftIcon size={12} />
                </label>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="wme-search-input"
                  placeholder="ابحث عن موبايل، لابتوب، سماعة…"
                  aria-label="ابحث عن منتج"
                />
                <button type="submit" className="wme-search-submit" aria-label="بحث">
                  <SearchIcon size={19} />
                </button>
              </form>
            ) : (
              <span />
            )}

            <div className="wme-actions">
              <Link
                to={scopedHref('/registration')}
                className="wme-action"
                reloadDocument={shouldForceDocumentNavigation}
              >
                <span className="wme-action-icon">
                  <UserIcon size={20} />
                </span>
                <span className="wme-action-label">حسابي / تسجيل</span>
              </Link>

              <Link
                to={scopedHref('/shop')}
                className="wme-action"
                aria-label="المفضلة"
                reloadDocument={shouldForceDocumentNavigation}
              >
                <span className="wme-action-icon">
                  <HeartIcon size={20} />
                  {wishlistCount > 0 ? (
                    <span className="wme-count">{wishlistCount}</span>
                  ) : null}
                </span>
                <span className="wme-action-label">المفضلة</span>
              </Link>

              {showCart ? (
                <button
                  type="button"
                  className="wme-cart"
                  onClick={() => setIsOpen(true)}
                  aria-label="فتح السلة"
                >
                  <span className="wme-action-icon">
                    <CartIcon size={21} />
                    {totalItems > 0 ? <span className="wme-count">{totalItems}</span> : null}
                  </span>
                  <span className="wme-cart-total">
                    {formatStorefrontCurrency(subtotal, currency)}
                  </span>
                </button>
              ) : null}
            </div>

            <div className="wme-mobile-actions">
              <button
                type="button"
                aria-label="بحث"
                onClick={() => {
                  navigate(scopedHref('/shop'));
                }}
              >
                <SearchIcon size={20} />
              </button>
              {showCart ? (
                <button
                  type="button"
                  aria-label="السلة"
                  onClick={() => setIsOpen(true)}
                >
                  <CartIcon size={20} />
                  {totalItems > 0 ? <span className="wme-count">{totalItems}</span> : null}
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="wme-navbar">
          <div className="wme-wrap wme-navbar-inner">
            <div className="wme-browse-wrap">
              <Link to={scopedHref('/collections')} className="wme-browse">
                <span className="wme-browse-start">
                  <MenuIcon size={17} />
                  <span>تصفح الأقسام</span>
                </span>
                <ChevronLeftIcon size={14} />
              </Link>
              {dropdowns.length > 0 ? (
                <div className="wme-mega">
                  {dropdowns.slice(0, 3).map((group) => (
                    <div key={group.label}>
                      <Link
                        to={scopedHref(group.to || '/shop')}
                        className="wme-mega-title"
                        reloadDocument={shouldForceDocumentNavigation}
                      >
                        {group.label}
                      </Link>
                      {(group.items || []).map((item) =>
                        item?.label && item?.to ? (
                          <Link
                            key={`${item.label}-${item.to}`}
                            to={scopedHref(item.to)}
                            className="wme-mega-link"
                            reloadDocument={shouldForceDocumentNavigation}
                          >
                            {item.label}
                          </Link>
                        ) : null,
                      )}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <nav className="wme-nav" aria-label="التنقل الرئيسي">
              {navLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  reloadDocument={shouldForceDocumentNavigation}
                  className={`wme-navlink ${isActive(link.to) ? 'is-active' : ''}`.trim()}
                >
                  {link.label}
                </Link>
              ))}
            </nav>

            <div className="wme-navbar-end">
              <Link to={scopedHref('/shop?sortBy=createdAt&sortOrder=desc')}>
                عروض اليوم
              </Link>
              <span className="wme-navbar-sep" aria-hidden="true" />
              <Link to={scopedHref('/shop?sortBy=bestSelling&sortOrder=desc')}>
                الأكثر مبيعاً
              </Link>
            </div>
          </div>
        </div>
      </header>

      {isCompact ? (
        <div className="wme-stickybar" dir={isRtl ? 'rtl' : 'ltr'}>
          <div className="wme-wrap wme-stickybar-inner">
            <button
              type="button"
              className="wme-sticky-menu"
              aria-label="فتح القائمة"
              onClick={() => setMobileMenuOpen(true)}
            >
              <MenuIcon size={20} />
            </button>
            {renderLogo()}
            <nav className="wme-sticky-nav" aria-label="التنقل السريع">
              {navLinks.slice(0, 6).map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  reloadDocument={shouldForceDocumentNavigation}
                  className={isActive(link.to) ? 'is-active' : undefined}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
            <div className="wme-sticky-actions">
              <Link
                to={scopedHref('/registration')}
                aria-label="حسابي"
                reloadDocument={shouldForceDocumentNavigation}
              >
                <UserIcon size={19} />
              </Link>
              <Link
                to={scopedHref('/shop')}
                aria-label="المفضلة"
                reloadDocument={shouldForceDocumentNavigation}
              >
                <HeartIcon size={19} />
                {wishlistCount > 0 ? <span className="wme-count">{wishlistCount}</span> : null}
              </Link>
              {showCart ? (
                <button type="button" aria-label="السلة" onClick={() => setIsOpen(true)}>
                  <CartIcon size={20} />
                  {totalItems > 0 ? <span className="wme-count">{totalItems}</span> : null}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {mobileMenuOpen ? (
        <div className="wme-drawer" dir={isRtl ? 'rtl' : 'ltr'}>
          <button
            type="button"
            className="wme-drawer-backdrop"
            aria-label="إغلاق القائمة"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="wme-drawer-panel">
            <div className="wme-drawer-head">
              {renderLogo()}
              <button
                type="button"
                className="wme-drawer-close"
                aria-label="إغلاق"
                onClick={() => setMobileMenuOpen(false)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            <div className="wme-drawer-section">
              <p className="wme-drawer-title">القائمة</p>
              {navLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  reloadDocument={shouldForceDocumentNavigation}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {link.label}
                </Link>
              ))}
            </div>

            {dropdowns.length > 0 ? (
              <div className="wme-drawer-section">
                <p className="wme-drawer-title">الأقسام</p>
                {dropdowns.map((group) => (
                  <Link
                    key={group.label}
                    to={scopedHref(group.to || '/shop')}
                    reloadDocument={shouldForceDocumentNavigation}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {group.label}
                  </Link>
                ))}
              </div>
            ) : null}

            <div className="wme-drawer-section">
              <p className="wme-drawer-title">تواصل معنا</p>
              <div className="wme-drawer-contact">
                <span className="inline-flex items-center gap-2">
                  <PhoneCallIcon size={15} /> +20 100 000 0000
                </span>
                <span className="inline-flex items-center gap-2">
                  <MailIcon size={15} /> hello@depotgrid.com
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};

export default WoodmartElectronicsHeader;
