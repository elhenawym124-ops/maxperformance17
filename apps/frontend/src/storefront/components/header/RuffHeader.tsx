import React from 'react';
import { Link } from 'react-router-dom';
import type { StorefrontHeaderController } from './storefrontHeaderTypes';
import { buildStorefrontPath } from '../../utils/paths';
import { useLocation } from 'react-router-dom';
import {
  BagIcon,
  CloseIcon,
  MenuIcon,
  SearchIcon,
  UserIcon,
  useRuffEnglishLocale,
} from '../../sections/ruff/RuffShared';
import { RUFF_NAV } from '../../sections/ruff/ruffData';
import '../../sections/ruff/ruff.css';

const collectionLinks = [
  { label: 'Leashes', to: '/shop?category=leash' },
  { label: 'Harnesses', to: '/shop?category=harness' },
  { label: 'Collars', to: '/shop?category=collar' },
  { label: 'Accessories', to: '/shop?category=accessory' },
];

const exploreLinks = [
  { label: 'About Us', to: '/pages/about' },
  { label: 'Journal', to: '/pages/journal' },
  { label: 'FAQ', to: '/pages/faq' },
  { label: 'Contact', to: '/pages/contact' },
];

const shopColumns = [
  {
    title: 'By Category',
    links: collectionLinks,
  },
  {
    title: 'By Product Type',
    links: [
      { label: 'Harnesses', to: '/shop?category=harness' },
      { label: 'Leashes', to: '/shop?category=leash' },
      { label: 'Collars', to: '/shop?category=collar' },
      { label: 'Toys', to: '/shop?category=toy' },
      { label: 'Bowls', to: '/shop?category=bowl' },
      { label: 'Beds', to: '/shop?category=bed' },
    ],
  },
  {
    title: 'By Pet & Use',
    links: [
      { label: 'For Dogs', to: '/shop?category=dog' },
      { label: 'For Cats', to: '/shop?category=cat' },
      { label: 'Small Breeds', to: '/shop?category=small-breed' },
      { label: 'Outdoor Walks', to: '/shop?category=outdoor' },
      { label: 'Home & Play', to: '/shop?category=indoor' },
    ],
  },
];

const megaImage = '/assets/themes/tpl-078-rafiq-pets/ruff/mega-1.jpg';

export const RuffHeader: React.FC<{ controller: StorefrontHeaderController }> = ({ controller }) => {
  useRuffEnglishLocale();
  const {
    theme,
    location,
    navLinks,
    searchOpen,
    setSearchOpen,
    query,
    setQuery,
    results,
    isLoading,
    totalItems,
    setIsOpen,
    mobileMenuOpen,
    setMobileMenuOpen,
  } = controller;
  const [openMenu, setOpenMenu] = React.useState<string | null>(null);
  const [regionOpen, setRegionOpen] = React.useState(false);
  const brandName = (theme.header?.brandName || 'RAFIQ').trim();
  const announcement = theme.header?.announcementText || 'Buy any 3 products and save 20%';
  const announcementLink = theme.header?.announcementLinkText || 'Shop Now';
  const announcementTo = theme.header?.announcementLinkTo || '/shop?catalog=1';

  const href = React.useCallback(
    (to: string) => buildStorefrontPath(location.pathname, to, location.search),
    [location.pathname, location.search],
  );

  const menuFor = (label: string) => {
    if (label === 'SHOP') return 'shop';
    if (label === 'COLLECTIONS') return 'collections';
    if (label === 'EXPLORE') return 'explore';
    return null;
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (query.trim()) {
      setSearchOpen(false);
      window.location.assign(href(`/shop?search=${encodeURIComponent(query.trim())}`));
    }
  };

  return (
    <div className="ruff-header-shell">
      <div className="ruff-announcement">
        <span>{announcement}</span>
        <Link to={href(announcementTo)} className="ruff-announcement__link">
          {announcementLink}
        </Link>
      </div>

      <header className="ruff-header" onMouseLeave={() => setOpenMenu(null)}>
        <div className="ruff-header__inner">
          <div className="ruff-header__left">
            <button
              type="button"
              className="ruff-header__mobile-trigger"
              aria-label="Open menu"
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              <MenuIcon className="ruff-header__icon" />
            </button>

            <Link to={href('/')} className="ruff-logo" aria-label={brandName}>
              {brandName}
            </Link>

            <nav className="ruff-nav" aria-label="Main menu">
              {RUFF_NAV.map((item) => {
                const menu = menuFor(item.label);
                const isActive = navLinks?.some(
                  (link) => link.label?.toUpperCase() === item.label && link.active,
                );
                return (
                  <div
                    key={item.label}
                    className={`ruff-nav__item ${isActive ? 'is-active' : ''}`}
                    onMouseEnter={() => setOpenMenu(menu)}
                  >
                    <Link to={href(item.to)} className="ruff-nav__link">
                      {item.label}
                    </Link>
                    {menu === 'collections' ? (
                      <div className={`ruff-mega ${openMenu === 'collections' ? 'is-open' : ''}`}>
                        <div className="ruff-mega__links">
                          {collectionLinks.map((link) => (
                            <Link key={link.label} to={href(link.to)} className="ruff-mega__title">
                              {link.label}
                            </Link>
                          ))}
                        </div>
                        <Link to={href('/collections')} className="ruff-mega__media">
                          <img src={megaImage} alt="" loading="lazy" />
                        </Link>
                      </div>
                    ) : null}
                    {menu === 'shop' ? (
                      <div className={`ruff-mega ruff-mega--wide ${openMenu === 'shop' ? 'is-open' : ''}`}>
                        {shopColumns.map((column) => (
                          <div key={column.title} className="ruff-mega__column">
                            <p className="ruff-mega__eyebrow">{column.title}</p>
                            {column.links.map((link) => (
                              <Link key={link.label} to={href(link.to)} className="ruff-mega__link">
                                {link.label}
                              </Link>
                            ))}
                          </div>
                        ))}
                        <div className="ruff-mega__column">
                          <p className="ruff-mega__eyebrow">Featured</p>
                          <Link to={href('/shop?sort=newest')} className="ruff-mega__link">New In</Link>
                          <Link to={href('/shop?sort=popular')} className="ruff-mega__link">Bestsellers</Link>
                          <Link to={href('/shop?sale=1')} className="ruff-mega__link">Sale</Link>
                          <Link to={href('/shop?catalog=1')} className="ruff-mega__link">Shop All</Link>
                        </div>
                      </div>
                    ) : null}
                    {menu === 'explore' ? (
                      <div className={`ruff-mega ruff-mega--small ${openMenu === 'explore' ? 'is-open' : ''}`}>
                        {exploreLinks.map((link) => (
                          <Link key={link.label} to={href(link.to)} className="ruff-mega__link">
                            {link.label}
                          </Link>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </nav>
          </div>

          <div className="ruff-header__actions">
            <div className="ruff-header__region">
              <button type="button" className="ruff-header__action" onClick={() => setRegionOpen((open) => !open)}>
                <img src="/assets/themes/tpl-078-rafiq-pets/ruff/flag-fr.svg" alt="" />
                <span>EUR €</span>
              </button>
              {regionOpen ? (
                <div className="ruff-region-pop">
                  <p>Region and language</p>
                  <button type="button" className="is-active">France · EUR € · EN</button>
                  <button type="button">United States · USD $ · EN</button>
                  <button type="button">United Kingdom · GBP £ · EN</button>
                </div>
              ) : null}
            </div>
            <button type="button" className="ruff-header__action" onClick={() => setSearchOpen(!searchOpen)}>
              SEARCH
            </button>
            <Link to={href('/pages/contact')} className="ruff-header__action">
              ACCOUNT
            </Link>
            <button type="button" className="ruff-header__action" onClick={() => setIsOpen(true)}>
              BAG {totalItems ? `${totalItems} ITEMS` : '0 ITEMS'}
            </button>
            <span className="ruff-header__mobile-actions">
              <button type="button" aria-label="Search" onClick={() => setSearchOpen(!searchOpen)}>
                <SearchIcon className="ruff-header__icon" />
              </button>
              <button type="button" aria-label="Account">
                <UserIcon className="ruff-header__icon" />
              </button>
              <button type="button" aria-label="Bag" onClick={() => setIsOpen(true)}>
                <BagIcon className="ruff-header__icon" />
              </button>
            </span>
          </div>
        </div>

        {searchOpen ? (
          <div className="ruff-search">
            <form onSubmit={submitSearch} className="ruff-search__form">
              <SearchIcon className="ruff-search__icon" />
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="What are you looking for?"
                aria-label="Search"
              />
              <button type="button" onClick={() => setSearchOpen(false)} aria-label="Close search">
                <CloseIcon className="ruff-search__close" />
              </button>
            </form>
            <div className="ruff-search__results">
              {isLoading ? <p className="ruff-search__hint">Searching…</p> : null}
              {!isLoading && query && results.length === 0 ? (
                <p className="ruff-search__hint">No products found for “{query}”.</p>
              ) : null}
              {results.slice(0, 5).map((product: any) => (
                <Link
                  key={product.id}
                  to={href(`/product/${product.slug || product.id}`)}
                  className="ruff-search__result"
                  onClick={() => setSearchOpen(false)}
                >
                  <img src={product.images?.[0] || product.mainImage || ''} alt="" />
                  <span>{product.name}</span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}

        {mobileMenuOpen ? (
          <div className="ruff-mobile-menu">
            <div className="ruff-mobile-menu__head">
              <span className="ruff-logo">{brandName}</span>
              <button type="button" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)}>
                <CloseIcon className="ruff-header__icon" />
              </button>
            </div>
            <nav>
              {RUFF_NAV.map((item) => (
                <Link key={item.label} to={href(item.to)} onClick={() => setMobileMenuOpen(false)}>
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="ruff-mobile-menu__sub">
              {collectionLinks.map((link) => (
                <Link key={link.label} to={href(link.to)} onClick={() => setMobileMenuOpen(false)}>
                  {link.label}
                </Link>
              ))}
            </div>
            <div className="ruff-mobile-menu__actions">
              <button type="button" onClick={() => { setMobileMenuOpen(false); setSearchOpen(true); }}>
                <SearchIcon className="ruff-header__icon" /> Search
              </button>
              <Link to={href('/pages/contact')}>Account</Link>
              <button type="button" onClick={() => { setMobileMenuOpen(false); setIsOpen(true); }}>
                <BagIcon className="ruff-header__icon" /> Bag ({totalItems})
              </button>
            </div>
          </div>
        ) : null}
      </header>
    </div>
  );
};

export default RuffHeader;
