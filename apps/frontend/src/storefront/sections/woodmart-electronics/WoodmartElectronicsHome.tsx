import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useProducts, type Product } from '../../hooks/useProducts';
import { useStorefrontSettings } from '../../hooks/useStorefrontSettings';
import { useStorefrontTheme } from '../../engine/ThemeProvider';
import { useCartStore } from '../../store/useCartStore';
import { formatStorefrontCurrency } from '../../utils/currency';
import { buildStorefrontPath } from '../../utils/paths';
import {
  WOODMART_HERO_BANNERS,
  WOODMART_MOSAIC,
  WOODMART_PARTNERS,
  WOODMART_POSTS,
  WOODMART_SIDEBAR_ITEMS,
  WOODMART_SLIDES,
  type WoodmartSidebarItem,
} from './data';
import {
  CableIcon,
  CaseIcon,
  ChargerIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GamepadIcon,
  HeadphonesIcon,
  LaptopIcon,
  PhoneIcon,
  PlayIcon,
  PowerbankIcon,
  ScreenIcon,
  WatchIcon,
} from './icons';
import '../../styles/woodmart-electronics.css';

const SIDEBAR_ICONS: Record<WoodmartSidebarItem['icon'], React.FC<{ size?: number }>> = {
  laptop: LaptopIcon,
  phone: PhoneIcon,
  headphones: HeadphonesIcon,
  gaming: GamepadIcon,
  charger: ChargerIcon,
  powerbank: PowerbankIcon,
  cable: CableIcon,
  case: CaseIcon,
  screen: ScreenIcon,
  watch: WatchIcon,
};

const useCurrency = () => {
  const { settings } = useStorefrontSettings();
  return (
    (settings?.storefront?.settings?.currency as string) ||
    (settings?.company?.currency as string) ||
    'EGP'
  );
};

const money = (value: number, currency: string) =>
  formatStorefrontCurrency(Number.isFinite(value) ? value : 0, currency);

const useProductLink = () => {
  const location = useLocation();
  return (product: Product) =>
    buildStorefrontPath(
      location.pathname,
      `/product/${product.slug || product.id}`,
      location.search,
    );
};

const ProductMedia: React.FC<{
  product: Product;
  heightClass?: string;
  onAdd: (product: Product) => void;
  showActions?: boolean;
  linkTo?: string;
}> = ({ product, heightClass, onAdd, showActions = true, linkTo }) => {
  const image = product.images?.[0] || '';
  const hasDiscount =
    typeof product.comparePrice === 'number' && product.comparePrice > product.price;

  const media = (
    <>
      {hasDiscount ? <span className="wme-product-badge">خصم</span> : null}
      {image ? (
        <img src={image} alt={product.name} loading="lazy" />
      ) : (
        <div className="wme-product-placeholder" aria-hidden="true" />
      )}
    </>
  );

  return (
    <div className={`wme-product-media ${heightClass || ''}`.trim()}>
      {linkTo ? (
        <Link to={linkTo} className="wme-product-image-link">
          {media}
        </Link>
      ) : (
        media
      )}
      {showActions ? (
        <div className="wme-product-actions">
          <button
            type="button"
            className="wme-btn wme-btn--sm"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onAdd(product);
            }}
          >
            أضف للسلة
          </button>
        </div>
      ) : null}
    </div>
  );
};

const ProductCard: React.FC<{
  product: Product;
  currency: string;
  onAdd: (product: Product) => void;
  mediaHeight?: string;
}> = ({ product, currency, onAdd, mediaHeight }) => {
  const productLink = useProductLink();
  const href = productLink(product);
  const categoryLabel =
    product.category?.name ||
    (product as Product & { categoryName?: string }).categoryName ||
    'إلكترونيات';
  const comparePrice =
    typeof product.comparePrice === 'number' && product.comparePrice > product.price
      ? product.comparePrice
      : null;

  return (
    <div className="wme-product">
      <ProductMedia
        product={product}
        onAdd={onAdd}
        heightClass={mediaHeight}
        linkTo={href}
      />
      <Link to={href} className="wme-product-body">
        <h3 className="wme-product-title">{product.name}</h3>
        <p className="wme-product-cat">{categoryLabel}</p>
        <p className="wme-price">
          {money(product.price, currency)}
          {comparePrice ? <del>{money(comparePrice, currency)}</del> : null}
        </p>
      </Link>
    </div>
  );
};

const useAddToCart = () => {
  const addItem = useCartStore((state) => state.addItem);
  return (product: Product) => {
    addItem(
      {
        productId: product.id,
        name: product.name,
        price: product.price,
        basePrice: product.price,
        comparePrice: product.comparePrice,
        quantity: 1,
        imageUrl: product.images?.[0],
      },
      { openCart: true },
    );
  };
};

const HeroSlider: React.FC = () => {
  const location = useLocation();
  const [index, setIndex] = useState(0);
  const timerRef = useRef<number | null>(null);

  const go = (next: number) => {
    setIndex((current) => (next + WOODMART_SLIDES.length) % WOODMART_SLIDES.length);
  };

  useEffect(() => {
    timerRef.current = window.setInterval(() => {
      setIndex((current) => (current + 1) % WOODMART_SLIDES.length);
    }, 6500);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const scoped = (target: string) =>
    buildStorefrontPath(location.pathname, target, location.search);

  return (
    <div className="wme-slider" aria-roledescription="carousel">
      {WOODMART_SLIDES.map((slide, slideIndex) => (
        <div
          key={slide.title}
          className={`wme-slide ${slideIndex === index ? 'is-active' : ''}`}
          aria-hidden={slideIndex !== index}
        >
          <div className="wme-slide-copy">
            <p className="wme-slide-eyebrow">{slide.eyebrow}</p>
            <h2 className="wme-slide-title">{slide.title}</h2>
            <p className="wme-slide-sub">{slide.subtitle}</p>
            <Link to={scoped('/shop')} className="wme-btn wme-slide-cta">
              {slide.cta}
            </Link>
          </div>
          <div className="wme-slide-media">
            <img src={slide.image} alt={slide.title} loading={slideIndex === 0 ? 'eager' : 'lazy'} />
          </div>
        </div>
      ))}

      <button
        type="button"
        className="wme-slider-arrow prev"
        aria-label="السابق"
        onClick={() => go(index - 1)}
      >
        <ChevronRightIcon size={18} />
      </button>
      <button
        type="button"
        className="wme-slider-arrow next"
        aria-label="التالي"
        onClick={() => go(index + 1)}
      >
        <ChevronLeftIcon size={18} />
      </button>

      <div className="wme-slider-dots">
        {WOODMART_SLIDES.map((slide, dotIndex) => (
          <button
            key={slide.title}
            type="button"
            aria-label={`الشريحة ${dotIndex + 1}`}
            className={`wme-slider-dot ${dotIndex === index ? 'is-active' : ''}`}
            onClick={() => go(dotIndex)}
          />
        ))}
      </div>
    </div>
  );
};

const Sidebar: React.FC = () => {
  const location = useLocation();
  const scoped = (target: string) =>
    buildStorefrontPath(location.pathname, target, location.search);

  return (
    <aside className="wme-sidebar">
      <div className="wme-sidebar-head">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 6h18M3 12h18M3 18h18" />
        </svg>
        <span>تصفح الأقسام</span>
      </div>
      {WOODMART_SIDEBAR_ITEMS.map((item) => {
        const Icon = SIDEBAR_ICONS[item.icon];
        return (
          <Link key={item.label} to={scoped(item.to)} className="wme-sidebar-link">
            <Icon size={17} />
            <span>{item.label}</span>
            <ChevronLeftIcon size={13} className="wme-sidebar-chevron" />
          </Link>
        );
      })}
    </aside>
  );
};

const HeroBanners: React.FC = () => {
  const location = useLocation();
  const scoped = (target: string) =>
    buildStorefrontPath(location.pathname, target, location.search);

  return (
    <div className="wme-banners">
      {WOODMART_HERO_BANNERS.map((banner) => (
        <Link
          key={banner.title}
          to={scoped(banner.to)}
          className={`wme-banner ${banner.tone === 'blue' ? 'wme-banner--blue' : 'wme-banner--light'}`}
        >
          <div className="wme-banner-copy">
            <p className="wme-banner-eyebrow">{banner.eyebrow}</p>
            <h3 className="wme-banner-title">{banner.title}</h3>
            <p className="wme-banner-sub">{banner.subtitle}</p>
            <span className="wme-btn wme-btn--sm" style={{ marginTop: 18 }}>
              {banner.cta}
            </span>
          </div>
          <div className="wme-banner-media">
            <img src={banner.image} alt={banner.title} loading="lazy" />
          </div>
        </Link>
      ))}
    </div>
  );
};

type CatalogTab = 'new' | 'featured' | 'top';

const ProductTabs: React.FC<{
  tab: CatalogTab;
  onChange: (tab: CatalogTab) => void;
  count: number;
}> = ({ tab, onChange, count }) => (
  <div className="wme-tabs-head">
    <h2 className="wme-tabs-title">الإلكترونيات</h2>
    <div className="wme-tabs" role="tablist" aria-label="أقسام المنتجات">
      {[
        { key: 'new' as const, label: 'جديد' },
        { key: 'featured' as const, label: 'مميز' },
        { key: 'top' as const, label: 'الأكثر مبيعاً' },
      ].map((item) => (
        <button
          key={item.key}
          type="button"
          role="tab"
          aria-selected={tab === item.key}
          className={`wme-tab ${tab === item.key ? 'is-active' : ''}`}
          onClick={() => onChange(item.key)}
        >
          {item.label}
        </button>
      ))}
    </div>
    <div className="wme-tabs-nav" aria-hidden="true">
      <button type="button" aria-label="السابق">
        <ChevronRightIcon size={18} />
      </button>
      <button type="button" aria-label="التالي">
        <ChevronLeftIcon size={18} />
      </button>
    </div>
    <span className="sr-only">
      {count ? `${count} منتجات` : 'لا توجد منتجات'}
    </span>
  </div>
);

const Countdown: React.FC = () => {
  const target = useRef(Date.now() + 23 * 24 * 60 * 60 * 1000 + 14 * 60 * 60 * 1000);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const remaining = Math.max(0, target.current - now);
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  const boxes = [
    { value: days, label: 'يوم' },
    { value: hours, label: 'ساعة' },
    { value: minutes, label: 'دقيقة' },
    { value: seconds, label: 'ثانية' },
  ];

  return (
    <div className="wme-countdown">
      {boxes.map((box) => (
        <span key={box.label} className="wme-count-box">
          <span className="wme-count-num">{String(box.value).padStart(2, '0')}</span>
          <span className="wme-count-label">{box.label}</span>
        </span>
      ))}
    </div>
  );
};

const WoodmartElectronicsHome: React.FC = () => {
  const { products, isLoading } = useProducts({ limit: 24 });
  const currency = useCurrency();
  const addToCart = useAddToCart();
  const location = useLocation();
  const { theme } = useStorefrontTheme();
  const scoped = (target: string) =>
    buildStorefrontPath(location.pathname, target, location.search);

  const [catalogTab, setCatalogTab] = useState<CatalogTab>('new');
  const [featuredTab, setFeaturedTab] = useState<'new' | 'featured' | 'offers'>('new');

  const dealProducts = products.slice(0, 3);
  const featuredList = products.slice(0, 4);

  const catalogProducts = useMemo(() => {
    const list = [...products];
    if (catalogTab === 'featured') {
      list.sort(
        (left, right) =>
          Number(Boolean(right.comparePrice)) - Number(Boolean(left.comparePrice)),
      );
    } else if (catalogTab === 'top') {
      list.reverse();
    }
    return list.slice(0, 8);
  }, [products, catalogTab]);

  const featuredGrid = useMemo(() => {
    const list = products.slice(4, 10);
    if (featuredTab === 'offers') {
      list.sort(
        (left, right) =>
          Number(Boolean(right.comparePrice)) - Number(Boolean(left.comparePrice)),
      );
    } else if (featuredTab === 'featured') {
      list.reverse();
    }
    return list;
  }, [products, featuredTab]);

  return (
    <div className="wme-home" dir={theme.direction || 'rtl'}>
      <h1 className="sr-only">DEPOT GRID — إلكترونيات وموبايلات وإكسسوارات</h1>

      <div className="wme-wrap">
        <div className="wme-hero-row">
          <Sidebar />
          <HeroSlider />
        </div>
        <HeroBanners />
      </div>

      <section className="wme-section" id="electronics">
        <div className="wme-wrap">
          <ProductTabs
            tab={catalogTab}
            onChange={setCatalogTab}
            count={catalogProducts.length}
          />
          <div className="wme-grid wme-grid--4">
            {isLoading
              ? Array.from({ length: 8 }).map((_, index) => (
                  <div key={index} className="wme-product" aria-hidden="true">
                    <div className="wme-product-media wme-product-skeleton" />
                    <div className="wme-skeleton-line" />
                    <div className="wme-skeleton-line short" />
                  </div>
                ))
              : catalogProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    currency={currency}
                    onAdd={addToCart}
                  />
                ))}
          </div>
        </div>
      </section>

      <section className="wme-section" style={{ paddingTop: 0 }}>
        <div className="wme-wrap">
          <div className="wme-mosaic">
            {WOODMART_MOSAIC.map((tile) => (
              <Link
                key={tile.title}
                to={scoped(tile.to)}
                className={`wme-tile wme-tile--${tile.tone} ${tile.tall ? 'wme-tile--tall' : ''}`}
              >
                <p className="wme-tile-eyebrow">{tile.eyebrow}</p>
                <h3 className="wme-tile-title">{tile.title}</h3>
                {tile.cta ? (
                  <span className="wme-btn wme-btn--light wme-btn--sm wme-tile-cta">
                    {tile.cta}
                  </span>
                ) : null}
                <div className="wme-tile-media">
                  <img src={tile.image} alt="" loading="lazy" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="wme-deals">
        <div className="wme-wrap">
          <div className="wme-center-head">
            <h2>عروض اليوم الساخنة</h2>
          </div>
          <div className="wme-deal-grid">
            {dealProducts.map((product) => {
              const comparePrice =
                typeof product.comparePrice === 'number' &&
                product.comparePrice > product.price
                  ? product.comparePrice
                  : null;
              return (
                <Link
                  key={product.id}
                  to={buildStorefrontPath(
                    location.pathname,
                    `/product/${product.slug || product.id}`,
                    location.search,
                  )}
                  className="wme-deal"
                >
                  <ProductMedia product={product} onAdd={addToCart} showActions={false} />
                  <h3 className="wme-product-title">{product.name}</h3>
                  <p className="wme-product-cat">{product.category?.name || 'إلكترونيات'}</p>
                  <p className="wme-price">
                    {money(product.price, currency)}
                    {comparePrice ? <del>{money(comparePrice, currency)}</del> : null}
                  </p>
                  <Countdown />
                </Link>
              );
            })}
          </div>
          <div className="wme-deals-cta">
            <Link to={scoped('/shop')} className="wme-btn">
              شوف كل العروض
            </Link>
          </div>
        </div>
      </section>

      <section className="wme-section">
        <div className="wme-wrap">
          <div className="wme-featured">
            <div className="wme-featured-aside">
              <Link to={scoped('/shop?category=accessories')} className="wme-news-card">
                <p className="wme-banner-eyebrow">أخبار التقنية</p>
                <h3 className="wme-banner-title">جوجل سمارت هوم 2024</h3>
                <span className="wme-btn wme-btn--light wme-btn--sm">اقرأ المزيد</span>
                <div className="wme-news-media">
                  <img
                    src="https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&q=80&w=700"
                    alt=""
                    loading="lazy"
                  />
                </div>
              </Link>

              <div className="wme-featured-list">
                <div className="wme-featured-list-head">المنتجات المميزة</div>
                <div className="wme-featured-list-body">
                  {featuredList.map((product) => (
                    <Link
                      key={product.id}
                      to={buildStorefrontPath(
                        location.pathname,
                        `/product/${product.slug || product.id}`,
                        location.search,
                      )}
                      className="wme-mini"
                    >
                      {product.images?.[0] ? (
                        <img src={product.images[0]} alt={product.name} loading="lazy" />
                      ) : null}
                      <div>
                        <p className="wme-mini-title">{product.name}</p>
                        <p className="wme-price">
                          {money(product.price, currency)}
                          {typeof product.comparePrice === 'number' &&
                          product.comparePrice > product.price ? (
                            <del>{money(product.comparePrice, currency)}</del>
                          ) : null}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            <div className="wme-featured-main">
              <div className="wme-tabs-head">
                <h2 className="wme-tabs-title">الإلكترونيات</h2>
                <div className="wme-tabs" role="tablist" aria-label="أقسام المنتجات المميزة">
                  {[
                    { key: 'new' as const, label: 'جديد' },
                    { key: 'featured' as const, label: 'مميز' },
                    { key: 'offers' as const, label: 'عروض' },
                  ].map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      role="tab"
                      aria-selected={featuredTab === item.key}
                      className={`wme-tab ${featuredTab === item.key ? 'is-active' : ''}`}
                      onClick={() => setFeaturedTab(item.key)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="wme-tabs-nav" aria-hidden="true">
                  <button type="button" aria-label="السابق">
                    <ChevronRightIcon size={18} />
                  </button>
                  <button type="button" aria-label="التالي">
                    <ChevronLeftIcon size={18} />
                  </button>
                </div>
              </div>
              <div className="wme-grid wme-grid--3">
                {featuredGrid.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    currency={currency}
                    onAdd={addToCart}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="wme-section" style={{ paddingTop: 0 }}>
        <div className="wme-wrap">
          <div className="wme-gaming">
            <div className="wme-gaming-copy">
              <p className="wme-gaming-eyebrow">مجموعة الجيمنج</p>
              <h2 className="wme-gaming-title">سوني بلايستيشن 4 — دراع Dualshock</h2>
              <div className="wme-gaming-actions">
                <Link to={scoped('/shop?category=gaming')} className="wme-btn">
                  اشتري الآن
                </Link>
                <Link to={scoped('/shop?category=gaming')} className="wme-text-link">
                  اقرأ المزيد
                </Link>
              </div>
            </div>
            <div className="wme-gaming-media">
              <img
                src="https://images.unsplash.com/photo-1552820728-8b83bb6b773f?auto=format&fit=crop&q=80&w=1000"
                alt="دراع بلايستيشن"
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="wme-section">
        <div className="wme-wrap">
          <div className="wme-center-head">
            <h2>أجهزة مبتكرة</h2>
          </div>
          <div className="wme-blog-grid">
            {WOODMART_POSTS.map((post) => (
              <Link key={post.title} to={scoped(post.to)} className="wme-post">
                <div className="wme-post-media">
                  <div className="wme-post-image">
                    <img src={post.image} alt={post.title} loading="lazy" />
                  </div>
                  <span className="wme-post-date">
                    <span className="wme-post-day">{post.day}</span>
                    <span className="wme-post-month">{post.month}</span>
                  </span>
                  <span className="wme-post-cat">{post.category}</span>
                </div>
                <div className="wme-post-body">
                  <h3 className="wme-post-title">{post.title}</h3>
                  <p className="wme-post-meta">نشر بواسطة فريق المتجر</p>
                  <p className="wme-post-excerpt">{post.excerpt}</p>
                  <span className="wme-post-link">اقرأ المزيد</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="wme-section" style={{ paddingTop: 0 }}>
        <div className="wme-wrap">
          <div className="wme-center-head">
            <h2>شركاؤنا</h2>
          </div>
          <div className="wme-partners-grid">
            <Link to={scoped('/shop')} className="wme-video" aria-label="فيديو المتجر">
              <img
                src="https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&q=80&w=1200"
                alt=""
                loading="lazy"
              />
              <span className="wme-play">
                <PlayIcon size={28} />
              </span>
            </Link>
            <div className="wme-logos">
              {WOODMART_PARTNERS.map((partner) => (
                <div key={partner} className="wme-logo-cell">
                  {partner}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default WoodmartElectronicsHome;
export { WoodmartElectronicsHome };
