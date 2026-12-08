import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  PackageCheck,
  RefreshCw,
  Ruler,
  ShieldCheck,
} from 'lucide-react';
import { useProducts } from '../hooks/useProducts';
import { useStorefrontTheme } from '../engine/ThemeProvider';
import ProductCard from '../components/ProductCard';
import { buildStorefrontPath } from '../utils/paths';
import type { StorefrontSectionConfig, StorefrontTheme } from '../types/theme.types';

type Settings = Record<string, unknown>;

const asSettings = (value: unknown): Settings =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Settings) : {};

const asText = (value: unknown, fallback = ''): string =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback;

const asArray = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

const sectionSettings = (theme: StorefrontTheme, type: string): Settings => {
  const sections = theme.pages?.home?.sections || [];
  const section = sections.find(
    (entry): entry is StorefrontSectionConfig =>
      Boolean(entry) && typeof entry === 'object' && (entry as StorefrontSectionConfig).type === type,
  );
  return asSettings(section?.settings);
};

const valueIcons = [ShieldCheck, Ruler, PackageCheck, RefreshCw];

const DEFAULT_VALUES = [
  {
    title: 'خامات آمنة',
    description: 'ستانلس وسيراميك آمنين على الأكل، وكل خامة مكتوبة قبل الشراء.',
  },
  {
    title: 'مقاسات حقيقية',
    description: 'كل مقاس بالسنتيمتر — عشان تعرف القطعة هتاخد مساحة قد إيه.',
  },
  {
    title: 'تغليف يحمي',
    description: 'الزجاج والكريستال بيتغلّفوا بطبقتين فوم قبل الشحن.',
  },
  {
    title: 'استبدال 14 يوم',
    description: 'لو المقاس مش مناسب، بنستبدله من غير أسئلة.',
  },
];

const DEFAULT_COLLECTIONS = [
  {
    label: 'المطبخ',
    title: 'أدوات المطبخ',
    subtitle: 'حلل · مقلاة · أدوات خشب',
    image: '/assets/themes/tpl-053-haven-housewares/hero.jpg',
    link: '/shop?category=kitchen',
  },
  {
    label: 'المائدة',
    title: 'طقم المائدة',
    subtitle: 'أطباق · كوبايات · صواني',
    image: '/assets/themes/tpl-053-haven-housewares/product-table.jpg',
    link: '/shop?category=table',
  },
  {
    label: 'التنظيف',
    title: 'تنظيم وتنظيف',
    subtitle: 'برطمانات · صناديق · رفوف',
    image: '/assets/themes/tpl-053-haven-housewares/room-2.jpg',
    link: '/shop?category=cleaning',
  },
];

const ProductSkeleton: React.FC = () => (
  <div className="sense-card sense-card--skeleton" aria-hidden="true">
    <div className="sense-card__media" />
    <div className="sense-card__body">
      <span className="sense-skeleton-line sense-skeleton-line--title" />
      <span className="sense-skeleton-line sense-skeleton-line--price" />
    </div>
  </div>
);

export const SenseHavenHome: React.FC = () => {
  const location = useLocation();
  const { theme } = useStorefrontTheme();
  const { products, isLoading } = useProducts({ limit: 10 });

  const heroSettings = sectionSettings(theme, 'hero-banner');
  const productSettings = sectionSettings(theme, 'product-grid');
  const quoteSettings = sectionSettings(theme, 'richtext');
  const valuesSettings = sectionSettings(theme, 'features-bar');
  const collectionSettings = sectionSettings(theme, 'collection-tab');
  const newsletterSettings = sectionSettings(theme, 'newsletter');

  const hero = {
    title: asText(heroSettings.title, 'بيتك يبدأ من المطبخ'),
    subtitle: asText(
      heroSettings.subtitle,
      'أواني ستانلس، برطمانات تخزين، وأدوات خشب — كل قطعة بمقاسها وخامتها مكتوبة قبل ما تشتري.',
    ),
    ctaText: asText(heroSettings.ctaText, 'اتفرج على المطبخ'),
    ctaLink: asText(heroSettings.ctaLink, '/collections'),
    image: asText(
      heroSettings.backgroundImage || heroSettings.panelImage,
      '/assets/themes/tpl-053-haven-housewares/room-1.jpg',
    ),
  };

  const railTitle = asText(productSettings.title, 'مختاراتنا الأكثر ثقة');
  const railProducts = products.slice(0, 4);
  const collageProducts = products.slice(4, 7);
  const featureProduct = collageProducts[2] || collageProducts[0];
  const smallCollageProducts = collageProducts.slice(0, 2);

  const quote = {
    title: asText(
      quoteSettings.title,
      '«بنختار كل قطعة في البيت كأنها لبيتنا — خامة نضيفة، مقاس واضح، وسعر على قد الإيد.»',
    ),
    subtitle: asText(quoteSettings.subtitle, 'فريق هيفن'),
  };

  const values = (asArray<Settings>(valuesSettings.items).length
    ? asArray<Settings>(valuesSettings.items)
    : DEFAULT_VALUES
  ).slice(0, 4);

  const collections = (asArray<Settings>(collectionSettings.tabs).length
    ? asArray<Settings>(collectionSettings.tabs)
    : DEFAULT_COLLECTIONS
  ).slice(0, 3);

  const newsletter = {
    title: asText(newsletterSettings.title, 'جديد البيت أول بأول'),
    subtitle: asText(
      newsletterSettings.subtitle,
      'رسالة واحدة في الشهر — لما تنزل مجموعة جديدة بس، مش كل أسبوع.',
    ),
    buttonText: asText(newsletterSettings.buttonText, 'اشترك'),
    placeholder: asText(newsletterSettings.placeholder, 'بريدك الإلكتروني'),
  };

  const toLink = (value: unknown, fallback = '/shop') =>
    buildStorefrontPath(location.pathname, asText(value, fallback), location.search);

  const [email, setEmail] = React.useState('');
  const [submitted, setSubmitted] = React.useState(false);

  const handleNewsletterSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim()) return;
    setSubmitted(true);
    setEmail('');
  };

  return (
    <div className="sense-home">
      <section className="sense-hero">
        <div className="sense-container">
          <div className="sense-hero__grid">
            <div className="sense-hero__panel">
              <h1 className="sense-hero__title">{hero.title}</h1>
              <p className="sense-hero__subtitle">{hero.subtitle}</p>
              <Link className="sense-button" to={toLink(hero.ctaLink, '/collections')}>
                {hero.ctaText}
              </Link>
            </div>
            <div className="sense-hero__media">
              <img src={hero.image} alt={hero.title} loading="eager" fetchpriority="high" />
            </div>
          </div>
        </div>
      </section>

      <section className="sense-products">
        <div className="sense-container">
          <h2 className="sense-section-title">{railTitle}</h2>
          <div className="sense-products__grid">
            {railProducts.length
              ? railProducts.map((product, index) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    variant="sense"
                    imageLoading={index < 4 ? 'eager' : 'lazy'}
                    imageFetchPriority={index < 4 ? 'high' : 'low'}
                  />
                ))
              : Array.from({ length: 4 }).map((_, index) => (
                  <ProductSkeleton key={isLoading ? `loading-${index}` : index} />
                ))}
          </div>
        </div>
      </section>

      <section className="sense-quote">
        <div className="sense-quote__inner">
          <h2>{quote.title}</h2>
          {quote.subtitle ? <p>{quote.subtitle}</p> : null}
        </div>
      </section>

      {featureProduct && smallCollageProducts.length >= 2 ? (
        <section className="sense-collage">
          <div className="sense-container">
            <div className="sense-collage__grid">
              {smallCollageProducts.slice(0, 2).map((product) => (
                <div key={product.id} className="sense-collage__small">
                  <ProductCard product={product} variant="sense" imageLoading="lazy" />
                </div>
              ))}
              <div className="sense-collage__feature">
                <ProductCard
                  product={featureProduct}
                  variant="sense-feature"
                  imageLoading="lazy"
                />
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <section className="sense-values">
        <div className="sense-container">
          <div className="sense-values__grid">
            {values.map((item, index) => {
              const Icon = valueIcons[index % valueIcons.length];
              return (
                <div className="sense-value" key={`${asText(item.title)}-${index}`}>
                  <span className="sense-value__icon">
                    <Icon size={34} strokeWidth={1.25} aria-hidden="true" />
                  </span>
                  <h3>{asText(item.title, DEFAULT_VALUES[index]?.title || '')}</h3>
                  <p>{asText(item.description, DEFAULT_VALUES[index]?.description || '')}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="sense-collections">
        <div className="sense-container">
          <div className="sense-collections__grid">
            {collections.map((collection, index) => (
              <Link
                key={`${asText(collection.title)}-${index}`}
                to={toLink(collection.link, '/shop')}
                className="sense-collection"
              >
                <img
                  src={asText(collection.image, DEFAULT_COLLECTIONS[index]?.image || '')}
                  alt={asText(collection.title, '')}
                  loading="lazy"
                />
                <span className="sense-collection__overlay" aria-hidden="true" />
                <span className="sense-collection__content">
                  <span className="sense-collection__label">{asText(collection.label, '')}</span>
                  <span className="sense-collection__title">{asText(collection.title, '')}</span>
                  {asText(collection.subtitle) ? (
                    <span className="sense-collection__subtitle">
                      {asText(collection.subtitle)}
                    </span>
                  ) : null}
                  <span className="sense-collection__arrow" aria-hidden="true">
                    {theme.direction === 'rtl' ? (
                      <ArrowLeft size={20} strokeWidth={1.5} />
                    ) : (
                      <ArrowRight size={20} strokeWidth={1.5} />
                    )}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="sense-newsletter">
        <div className="sense-newsletter__inner">
          <h2>{newsletter.title}</h2>
          <p>{newsletter.subtitle}</p>
          <form className="sense-newsletter__form" onSubmit={handleNewsletterSubmit}>
            <label className="sr-only" htmlFor="sense-newsletter-email">
              {newsletter.placeholder}
            </label>
            <input
              id="sense-newsletter-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={submitted ? 'تم الاشتراك بنجاح' : newsletter.placeholder}
              required
              autoComplete="email"
            />
            <button type="submit" aria-label={newsletter.buttonText}>
              {theme.direction === 'rtl' ? (
                <ArrowLeft size={18} strokeWidth={1.7} aria-hidden="true" />
              ) : (
                <ArrowRight size={18} strokeWidth={1.7} aria-hidden="true" />
              )}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
};

export default SenseHavenHome;
