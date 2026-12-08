import React from 'react';
import { useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  PackageCheck,
  RefreshCw,
  Ruler,
  ShieldCheck,
} from 'lucide-react';
import { useProduct } from '../hooks/useProduct';
import { useStorefrontTheme } from '../engine/ThemeProvider';
import { ProductGallery } from './ProductGallery';
import { ProductInfo } from './ProductInfo';
import PdpQuickOrderPanel from './PdpQuickOrderPanel';
import type { StorefrontSectionConfig } from '../types/theme.types';

type Settings = Record<string, unknown>;

const asSettings = (value: unknown): Settings =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Settings) : {};

const asText = (value: unknown, fallback = ''): string =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback;

const asArray = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

const valueIcons = [ShieldCheck, Ruler, PackageCheck, RefreshCw];

const DEFAULT_VALUES = [
  { title: 'خامات آمنة', description: 'ستانلس وسيراميك آمنين على الأكل، وكل خامة مكتوبة قبل الشراء.' },
  { title: 'مقاسات حقيقية', description: 'كل مقاس بالسنتيمتر — عشان تعرف القطعة هتاخد مساحة قد إيه.' },
  { title: 'تغليف يحمي', description: 'الزجاج والكريستال بيتغلّفوا بطبقتين فوم قبل الشحن.' },
  { title: 'استبدال 14 يوم', description: 'لو المقاس مش مناسب، بنستبدله من غير أسئلة.' },
];

const DEFAULT_CHECKOUT_SETTINGS: Settings = {
  title: 'اطلب أدوات البيت الآن',
  subtitle: 'اكتب بياناتك وسنؤكد طلبك ونجهزه للشحن — الدفع عند الاستلام بعد المعاينة.',
  submitButtonText: 'تأكيد الطلب الآن',
  showQuantity: true,
  showOrderSummary: true,
};

const findSection = (
  sections: Array<string | StorefrontSectionConfig>,
  type: string,
): StorefrontSectionConfig | undefined =>
  sections.find(
    (section): section is StorefrontSectionConfig =>
      Boolean(section) && typeof section === 'object' && section.type === type,
  );

export const SenseHavenProduct: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { theme } = useStorefrontTheme();
  const { product, isLoading } = useProduct(id);

  const pdp = theme.pages.pdp;
  const gallerySection = findSection(pdp.sections, 'product-gallery') || {
    type: 'product-gallery',
    variant: 'stacked',
  };
  const infoSection = findSection(pdp.sections, 'product-info') || {
    type: 'product-info',
    variant: 'standard',
  };
  const storedCheckoutSettings = asSettings(
    (pdp.settings as Settings | undefined)?.pdpCheckout,
  );
  const checkoutSettings = Object.keys(storedCheckoutSettings).length
    ? storedCheckoutSettings
    : DEFAULT_CHECKOUT_SETTINGS;

  const homeSections = theme.pages.home.sections;
  const quoteSettings = asSettings(findSection(homeSections, 'richtext')?.settings);
  const valuesSettings = asSettings(findSection(homeSections, 'features-bar')?.settings);
  const newsletterSettings = asSettings(findSection(homeSections, 'newsletter')?.settings);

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
  const newsletter = {
    title: asText(newsletterSettings.title, 'جديد البيت أول بأول'),
    subtitle: asText(
      newsletterSettings.subtitle,
      'رسالة واحدة في الشهر — لما تنزل مجموعة جديدة بس، مش كل أسبوع.',
    ),
    buttonText: asText(newsletterSettings.buttonText, 'اشترك'),
    placeholder: asText(newsletterSettings.placeholder, 'بريدك الإلكتروني'),
  };

  const [email, setEmail] = React.useState('');
  const [submitted, setSubmitted] = React.useState(false);
  const [orderOpen, setOrderOpen] = React.useState(false);
  const handleNewsletterSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim()) return;
    setSubmitted(true);
    setEmail('');
  };

  if (isLoading) {
    return (
      <div className="sense-pdp sense-pdp--loading">
        <div className="sense-container">
          <div className="sense-pdp__loading-card" />
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="sense-pdp sense-pdp--empty">
        <div className="sense-container">
          <h1>{theme.direction === 'rtl' ? 'المنتج غير موجود' : 'Product not found'}</h1>
        </div>
      </div>
    );
  }

  const quickOrderProduct = {
    ...product,
    hasVariants: Boolean(product.productVariants?.length),
    imageUrl: product.images?.[0],
  };

  return (
    <div className="sense-pdp">
      <div className="sense-container">
        <div className="sense-pdp__grid">
          <div className="sense-pdp__gallery">
            <ProductGallery section={gallerySection} />
          </div>
          <div className="sense-pdp__info">
            <div className="sense-pdp__vendor">HAVEN</div>
            <ProductInfo section={infoSection} settings={asSettings(infoSection.settings)} />
          </div>
        </div>

        <section className="sense-pdp__order" id="sense-pdp-order">
          <button
            type="button"
            className="sense-pdp__order-toggle"
            onClick={() => setOrderOpen((open) => !open)}
            aria-expanded={orderOpen}
          >
            <span>{theme.direction === 'rtl' ? 'اطلب الآن — الدفع عند الاستلام' : 'Order now — cash on delivery'}</span>
            <span aria-hidden="true">{orderOpen ? '−' : '+'}</span>
          </button>
          {orderOpen ? (
            <PdpQuickOrderPanel
              product={quickOrderProduct}
              sectionSettings={{ ...checkoutSettings, showPanelHeader: false }}
            />
          ) : null}
        </section>
      </div>

      <section className="sense-quote">
        <div className="sense-quote__inner">
          <h2>{quote.title}</h2>
          {quote.subtitle ? <p>{quote.subtitle}</p> : null}
        </div>
      </section>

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

      <section className="sense-newsletter">
        <div className="sense-newsletter__inner">
          <h2>{newsletter.title}</h2>
          <p>{newsletter.subtitle}</p>
          <form className="sense-newsletter__form" onSubmit={handleNewsletterSubmit}>
            <label className="sr-only" htmlFor="sense-pdp-newsletter-email">
              {newsletter.placeholder}
            </label>
            <input
              id="sense-pdp-newsletter-email"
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

export default SenseHavenProduct;
