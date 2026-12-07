import React from 'react';
import {
  RUFF_BLOG_POSTS,
  RUFF_BRANDS,
  RUFF_COMPARISON_ROWS,
  RUFF_FEATURED_COLLECTION_SLUGS,
  RUFF_FEATURED_COLLECTIONS,
  RUFF_FEATURED_PRODUCT_SLUGS,
  RUFF_HERO_SLIDES,
  RUFF_MOST_LOVED_SLUGS,
  RUFF_NEW_ARRIVAL_SLUGS,
  RUFF_POPULAR_TABS,
  RUFF_PRODUCT_BY_SLUG,
  RUFF_VIDEOS,
  RUFF_VIDEO_AVATARS,
  formatRuffPrice,
  ruffAsset,
} from './ruffData';
import {
  ArrowIcon,
  CheckIcon,
  CloseIcon,
  PlayPauseIcon,
  RuffLink,
  RuffProductCard,
  RuffSectionHeading,
  StarIcon,
  VolumeIcon,
  useRuffBrandName,
  useRuffEnglishLocale,
} from './RuffShared';
import './ruff.css';

const bySlug = (slug: string) => RUFF_PRODUCT_BY_SLUG[slug];

const RuffHero: React.FC = () => {
  const [index, setIndex] = React.useState(0);
  const [paused, setPaused] = React.useState(false);

  React.useEffect(() => {
    if (paused) return undefined;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % RUFF_HERO_SLIDES.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [paused]);

  const slide = RUFF_HERO_SLIDES[index];

  return (
    <section
      className="ruff-hero"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="ruff-hero__frames">
        {RUFF_HERO_SLIDES.map((item, i) => (
          <div key={item.image} className={`ruff-hero__frame ${i === index ? 'is-active' : ''}`}>
            <img src={item.image} alt="" loading={i === 0 ? 'eager' : 'lazy'} />
          </div>
        ))}
      </div>

      <div className="ruff-hero__content">
        <div className="ruff-hero__rating">
          <span className="ruff-hero__stars" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((star) => (
              <StarIcon key={star} className="ruff-hero__star" />
            ))}
          </span>
          <span>{slide.rating}</span>
          <span>{slide.reviews}</span>
        </div>
        <h1 className="ruff-hero__title">
          <span className="ruff-hero__line">
            <span className="ruff-mark ruff-mark--blue">{slide.lines[0]}</span>
          </span>
          <span className="ruff-hero__line">
            <span className="ruff-mark ruff-mark--blue">{slide.lines[1]}</span>
          </span>
        </h1>
        <div className="ruff-hero__actions">
          <RuffLink to="/shop?catalog=1" className="ruff-button ruff-button--primary">
            Shop Products
          </RuffLink>
          <button
            type="button"
            className="ruff-icon-button ruff-hero__next"
            aria-label="Next slide"
            onClick={() => setIndex((current) => (current + 1) % RUFF_HERO_SLIDES.length)}
          >
            <ArrowIcon dir="left" className="ruff-icon" />
          </button>
        </div>
      </div>

      <div className="ruff-hero__counter">
        <span>{index + 1}/{RUFF_HERO_SLIDES.length}</span>
        <ArrowIcon dir="right" className="ruff-hero__counter-arrow" />
      </div>
    </section>
  );
};

const RuffPopular: React.FC = () => {
  const [tab, setTab] = React.useState<string>(RUFF_POPULAR_TABS[0].id);
  const slugs = tab === RUFF_POPULAR_TABS[1].id ? RUFF_MOST_LOVED_SLUGS : RUFF_NEW_ARRIVAL_SLUGS;
  const products = slugs.map(bySlug).filter(Boolean).map((product) => {
    if (product.id === 'chew-bone-toy') {
      return { ...product, badges: [{ label: '⭐ VIRAL', tone: 'info' as const }] };
    }
    if (product.id === 'slow-feeder-bowl-set') {
      return {
        ...product,
        badges: [
          { label: '💥 NEW ARRIVAL', tone: 'info' as const },
          { label: 'SALE', tone: 'sale' as const },
        ],
      };
    }
    return product;
  });

  return (
    <section className="ruff-section ruff-popular">
      <div className="ruff-container">
        <div className="ruff-popular__head">
          <div className="ruff-trustpilot">
            <span>Excellent</span>
            <span>4.8 out of 5</span>
            <span className="ruff-trustpilot__star" aria-hidden="true">★</span>
            <span className="ruff-trustpilot__name">Trustpilot</span>
          </div>
          <RuffSectionHeading accent="Pet Life">Thoughtfully Made for </RuffSectionHeading>
          <div className="ruff-tabs" role="tablist">
            {RUFF_POPULAR_TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                className={`ruff-tab ${tab === item.id ? 'is-active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="ruff-grid-4 ruff-popular__grid">
          {products.map((product) => (
            <RuffProductCard key={product.id} product={product} />
          ))}
        </div>
      </div>
    </section>
  );
};

const RuffFeaturedProducts: React.FC = () => {
  const images = [ruffAsset('featured-1.webp'), ruffAsset('featured-2.webp'), ruffAsset('featured-3.webp')];
  const [imageIndex, setImageIndex] = React.useState(0);
  const products = RUFF_FEATURED_PRODUCT_SLUGS.map(bySlug).filter(Boolean);
  const [productIndex, setProductIndex] = React.useState(0);

  React.useEffect(() => {
    const timer = window.setInterval(() => setImageIndex((current) => (current + 1) % images.length), 5200);
    return () => window.clearInterval(timer);
  }, [images.length]);

  return (
    <section className="ruff-section ruff-featured-products">
      <div className="ruff-container ruff-featured-products__inner">
        <div className="ruff-featured-products__media">
          {images.map((src, i) => (
            <img key={src} src={src} alt="" loading="lazy" className={i === imageIndex ? 'is-active' : ''} />
          ))}
          <button
            type="button"
            className="ruff-icon-button ruff-featured-products__media-arrow"
            aria-label="Next image"
            onClick={() => setImageIndex((current) => (current + 1) % images.length)}
          >
            <ArrowIcon dir="left" className="ruff-icon" />
          </button>
        </div>

        <div className="ruff-featured-products__content">
          <RuffSectionHeading accent="Happy Pets">Everyday Essentials for </RuffSectionHeading>
          <div className="ruff-mini-rail">
            <button
              type="button"
              className="ruff-icon-button ruff-mini-rail__arrow"
              aria-label="Previous product"
              onClick={() => setProductIndex((current) => (current - 1 + products.length) % products.length)}
            >
              <ArrowIcon dir="left" className="ruff-icon" />
            </button>
            <div className="ruff-mini-rail__viewport">
              <div
                className="ruff-mini-rail__track"
                style={{ transform: `translateX(-${productIndex * 100}%)` }}
              >
                {products.map((product) => (
                  <div key={product.id} className="ruff-mini-rail__item">
                    <RuffLink to={`/product/${product.slug}`} className="ruff-mini-card__media">
                      <img src={product.images[0]} alt={product.name} loading="lazy" />
                    </RuffLink>
                    <h3 className="ruff-mini-card__name">{product.name}</h3>
                    <p className="ruff-mini-card__tags">{product.tags}</p>
                    <p className="ruff-mini-card__price">{formatRuffPrice(product.price)}</p>
                  </div>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="ruff-icon-button ruff-mini-rail__arrow"
              aria-label="Next product"
              onClick={() => setProductIndex((current) => (current + 1) % products.length)}
            >
              <ArrowIcon dir="right" className="ruff-icon" />
            </button>
          </div>
          <RuffLink to="/shop?category=bowl" className="ruff-button ruff-button--primary">
            Shop Collection
          </RuffLink>
        </div>
      </div>
    </section>
  );
};

const RuffCollections: React.FC = () => {
  const [active, setActive] = React.useState(0);

  return (
    <section className="ruff-section ruff-collections">
      <div className="ruff-container">
        <div className="ruff-collections__stage">
          {RUFF_FEATURED_COLLECTIONS.map((collection, index) => (
            <img
              key={collection.image}
              src={collection.image}
              alt=""
              loading="lazy"
              className={index === active ? 'is-active' : ''}
            />
          ))}
          <span className="ruff-collections__scrim" aria-hidden="true" />
          <div className="ruff-collections__grid">
            {RUFF_FEATURED_COLLECTIONS.map((collection, index) => (
              <div
                key={collection.title}
                className={`ruff-collections__card ${index === active ? 'is-active' : ''}`}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
              >
                <button
                  type="button"
                  className="ruff-collections__hit"
                  aria-label={collection.title}
                  onClick={() => setActive(index)}
                />
                <h2 className="ruff-collections__title">
                  <span className="ruff-mark ruff-mark--blue">{collection.title}</span>
                </h2>
                <div className="ruff-collections__details">
                  <p>{collection.description}</p>
                  <RuffLink to={collection.link} className="ruff-button ruff-button--primary">
                    Shop Products
                  </RuffLink>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

const ComparisonCell: React.FC<{ value: boolean | string }> = ({ value }) => {
  if (value === true) {
    return (
      <span className="ruff-compare__badge ruff-compare__badge--yes">
        <CheckIcon className="ruff-compare__badge-icon" />
      </span>
    );
  }
  if (value === false) {
    return (
      <span className="ruff-compare__badge ruff-compare__badge--no">
        <CloseIcon className="ruff-compare__badge-icon" />
      </span>
    );
  }
  return <span className="ruff-compare__text">{value}</span>;
};

const RuffComparison: React.FC = () => {
  const brandName = useRuffBrandName();
  return (
  <section className="ruff-section ruff-compare">
    <div className="ruff-container">
      <div className="ruff-compare__eyebrow">
        <img src={ruffAsset('flag-us.svg')} alt="" aria-hidden="true" />
        <span>Made in United States</span>
      </div>
      <h2 className="ruff-heading">
        <span className="ruff-mark ruff-mark--pink">{brandName}</span> vs The Rest
      </h2>
      <p className="ruff-compare__intro">
        Put our leashes and collars side by side with store-bought gear and compare.
      </p>
      <div className="ruff-compare__table" role="table" aria-label={`${brandName} versus the rest`}>
        <div className="ruff-compare__row ruff-compare__row--head" role="row">
          <span className="ruff-compare__label" />
          <span className="ruff-compare__headcell ruff-compare__headcell--ruff">{brandName.toUpperCase()}</span>
          <span className="ruff-compare__headcell">Mass Market</span>
          <span className="ruff-compare__headcell">Pet Superstore</span>
        </div>
        {RUFF_COMPARISON_ROWS.map((row) => (
          <div className="ruff-compare__row" role="row" key={row.label}>
            <span className="ruff-compare__label">{row.label}</span>
            <span className="ruff-compare__cell ruff-compare__cell--ruff">
              <ComparisonCell value={row.ruff} />
            </span>
            <span className="ruff-compare__cell"><ComparisonCell value={row.mass} /></span>
            <span className="ruff-compare__cell"><ComparisonCell value={row.pet} /></span>
          </div>
        ))}
      </div>
    </div>
  </section>
  );
};

const RuffFeaturedCollection: React.FC = () => {
  const products = RUFF_FEATURED_COLLECTION_SLUGS.map(bySlug).filter(Boolean);
  const [index, setIndex] = React.useState(0);
  const visible = [products[index % products.length], products[(index + 1) % products.length]].filter(Boolean);

  return (
    <section className="ruff-section ruff-featured-collection">
      <div className="ruff-container">
        <div className="ruff-featured-collection__stage">
          <img src={ruffAsset('walk-banner.webp')} alt="" loading="lazy" className="ruff-featured-collection__bg" />
          <RuffSectionHeading as="h2" accent={undefined} className="ruff-featured-collection__title">
            Ready for the Next Walk
          </RuffSectionHeading>
          <div className="ruff-featured-collection__cards">
            {visible.map((product) => (
              <article className="ruff-product-pop" key={product.id}>
                <RuffLink to={`/product/${product.slug}`} className="ruff-product-pop__media">
                  <img src={product.images[0]} alt={product.name} loading="lazy" />
                </RuffLink>
                <div className="ruff-product-pop__body">
                  <h3>{product.name}</h3>
                  <p className="ruff-product-pop__tags">{product.tags}</p>
                  <p className="ruff-product-pop__price">
                    {product.comparePrice ? (
                      <>
                        <span>{formatRuffPrice(product.price)}</span>
                        <span className="ruff-product-pop__old">{formatRuffPrice(product.comparePrice)}</span>
                      </>
                    ) : (
                      <span>{formatRuffPrice(product.price)}</span>
                    )}
                  </p>
                </div>
              </article>
            ))}
            <button
              type="button"
              className="ruff-icon-button ruff-featured-collection__arrow ruff-featured-collection__arrow--prev"
              aria-label="Previous products"
              onClick={() => setIndex((current) => (current - 1 + products.length) % products.length)}
            >
              <ArrowIcon dir="left" className="ruff-icon" />
            </button>
            <button
              type="button"
              className="ruff-icon-button ruff-featured-collection__arrow ruff-featured-collection__arrow--next"
              aria-label="Next products"
              onClick={() => setIndex((current) => (current + 1) % products.length)}
            >
              <ArrowIcon dir="right" className="ruff-icon" />
            </button>
          </div>
          <RuffLink to="/shop?category=harness" className="ruff-button ruff-button--primary ruff-featured-collection__cta">
            Shop Collection
          </RuffLink>
        </div>
      </div>
    </section>
  );
};

const RuffVideos: React.FC = () => {
  const brandName = useRuffBrandName();
  return (
  <section className="ruff-section ruff-videos">
    <div className="ruff-container">
      <div className="ruff-videos__eyebrow">
        <span className="ruff-videos__avatars" aria-hidden="true">
          {RUFF_VIDEO_AVATARS.map((src) => (
            <img key={src} src={src} alt="" loading="lazy" />
          ))}
        </span>
        <span>Loved by 1,000+ Pet Lovers</span>
      </div>
      <RuffSectionHeading accent={brandName}>Out on Walks With </RuffSectionHeading>
      <p className="ruff-videos__intro">
        Tag your walks with {brandName} gear and your pup might show up here next, leash and all.
      </p>
      <div className="ruff-videos__rail">
        {RUFF_VIDEOS.map((video) => {
          const product = bySlug(video.productSlug);
          return (
            <article className="ruff-video-card" key={video.handle}>
              <img src={video.poster} alt="" loading="lazy" className="ruff-video-card__poster" />
              <span className="ruff-video-card__scrim" aria-hidden="true" />
              <div className="ruff-video-card__head">
                <span className="ruff-video-card__handle">
                  {video.handle}
                  <span className="ruff-video-card__verified" aria-hidden="true">✓</span>
                </span>
                <span className="ruff-video-card__controls">
                  <PlayPauseIcon className="ruff-video-card__icon" />
                  <VolumeIcon className="ruff-video-card__icon" />
                </span>
              </div>
              {product ? (
                <div className="ruff-video-card__product">
                  <span>{product.name}</span>
                  <span>{formatRuffPrice(product.price)}</span>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  </section>
  );
};

const RuffTicker: React.FC = () => (
  <section className="ruff-ticker" aria-label="Happy Pets Easy walks">
    <div className="ruff-ticker__track">
      {[0, 1, 2].map((copy) => (
        <span key={copy} className="ruff-ticker__group" aria-hidden={copy > 0}>
          <span>Happy Pets</span>
          <span>Easy walks</span>
        </span>
      ))}
    </div>
  </section>
);

const RuffImageText: React.FC = () => {
  const brandName = useRuffBrandName();
  return (
  <section className="ruff-section ruff-image-text">
    <div className="ruff-container ruff-image-text__inner">
      <div className="ruff-image-text__content">
        <p className="ruff-eyebrow">About Us</p>
        <h2 className="ruff-image-text__title">
          <span>Born From a</span>
          <span className="ruff-mark ruff-mark--blue">Muddy Leash</span>
        </h2>
        <p className="ruff-image-text__body">
          {brandName} started at one sewing table in Portland, with a dog who wrecked every cheap leash. We still sew
          every piece in small runs.
        </p>
        <RuffLink to="/pages/about" className="ruff-button ruff-button--primary">
          Our Story
        </RuffLink>
      </div>
      <div className="ruff-image-text__media">
        <img src={ruffAsset('about-cat.webp')} alt="A person playing with a cat on a tiled floor" loading="lazy" />
      </div>
    </div>
  </section>
  );
};

const RuffBlog: React.FC = () => (
  <section className="ruff-section ruff-blog">
    <div className="ruff-container">
      <RuffSectionHeading accent="Pack">Field Notes From the </RuffSectionHeading>
      <div className="ruff-blog__grid">
        {RUFF_BLOG_POSTS.map((post) => (
          <RuffLink key={post.title} to={post.link} className="ruff-blog-card">
            <img src={post.image} alt="" loading="lazy" />
            <span className="ruff-blog-card__scrim" aria-hidden="true" />
            <span className="ruff-blog-card__tag">{post.tag}</span>
            <span className="ruff-blog-card__title">
              <span className="ruff-mark ruff-mark--blue">{post.title}</span>
            </span>
          </RuffLink>
        ))}
      </div>
      <div className="ruff-blog__cta">
        <RuffLink to="/pages/journal" className="ruff-button ruff-button--primary">
          Explore More
        </RuffLink>
      </div>
    </div>
  </section>
);

const RuffBrands: React.FC = () => (
  <section className="ruff-brands">
    <div className="ruff-container ruff-brands__inner">
      <span className="ruff-brands__label">As Featured In</span>
      <div className="ruff-brands__marquee">
        <div className="ruff-brands__track">
          {[0, 1].map((copy) => (
            <div className="ruff-brands__group" key={copy} aria-hidden={copy > 0}>
              {RUFF_BRANDS.map((brand) => (
                <img key={`${copy}-${brand.name}`} src={brand.image} alt={brand.name} loading="lazy" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  </section>
);

export const RuffHome: React.FC = () => {
  useRuffEnglishLocale();
  return (
    <div className="ruff-home">
      <RuffHero />
    <RuffPopular />
    <RuffFeaturedProducts />
    <RuffCollections />
    <RuffComparison />
    <RuffFeaturedCollection />
    <RuffVideos />
    <RuffTicker />
    <RuffImageText />
    <RuffBlog />
    <RuffBrands />
    </div>
  );
};

export default RuffHome;
