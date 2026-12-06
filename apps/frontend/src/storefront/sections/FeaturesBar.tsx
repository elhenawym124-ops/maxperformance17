import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStorefrontTheme } from '../engine/ThemeProvider';
import { buildStorefrontPath } from '../utils/paths';
import { getDefaultRegisteredVariantId, hasRegisteredVariant } from '../variants';
import AutomotiveBento from './AutomotiveBento';
import { WoodMartOrganicSectionHeader } from './product-grid/WoodMartOrganicGrid';
/* ────────────── types ────────────── */

interface FeatureItem {
  icon?: string;
  title: string;
  description: string;
  image?: string;
  imageAlt?: string;
  link?: string;
  ctaText?: string;
  bgColor?: string;
}

interface FeaturesBarProps {
  section?: {
    variant?: string;
    [key: string]: unknown;
  };
  settings?: {
    title?: string;
    subtitle?: string;
    image?: string;
    imageAlt?: string;
    items?: FeatureItem[];
    [key: string]: unknown;
  };
}

/* ────────────── inline icons ────────────── */

const TruckIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
    <path d="M15 18H9" />
    <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.24-4.05a1 1 0 0 0-.78-.38H14v10" />
    <circle cx="17" cy="18.5" r="2.5" />
    <circle cx="6.5" cy="18.5" r="2.5" />
  </svg>
);

const ClockIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </svg>
);

const RefreshIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
  </svg>
);

const HeadsetIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
    <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
  </svg>
);

const ShieldCheckIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <polyline points="9 12 11 14 15 10" />
  </svg>
);

const ICONS: Record<string, React.FC<{ className?: string }>> = {
  truck: TruckIcon,
  shipping: TruckIcon,
  clock: ClockIcon,
  dispatch: ClockIcon,
  refresh: RefreshIcon,
  returns: RefreshIcon,
  headset: HeadsetIcon,
  support: HeadsetIcon,
  'shield-check': ShieldCheckIcon,
  shieldcheck: ShieldCheckIcon,
  warranty: ShieldCheckIcon,
  scale: ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
      <path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
      <path d="M7 21h10" />
      <path d="M12 3v18" />
      <path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
    </svg>
  ),
  thermometer: ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z" />
    </svg>
  ),
  snowflake: ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <line x1="2" x2="22" y1="12" y2="12" />
      <line x1="12" x2="12" y1="2" y2="22" />
      <path d="m20 16-4-4 4-4" />
      <path d="m4 8 4 4-4 4" />
      <path d="m16 4-4 4-4-4" />
      <path d="m8 20 4-4 4 4" />
    </svg>
  ),
  thermometersnowflake: ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z" />
      <line x1="2" x2="8" y1="9" y2="9" />
      <line x1="2" x2="8" y1="13" y2="13" />
      <line x1="5" x2="5" y1="6" y2="16" />
    </svg>
  ),
  target: ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  ),
  grid: ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  ),
  search: ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.35-4.35" />
    </svg>
  ),
  clipboard: ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M12 11h4" />
      <path d="M12 16h4" />
      <path d="M8 11h.01" />
      <path d="M8 16h.01" />
    </svg>
  ),
  leaf: ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 8C8 10 5.9 16.17 3.82 21.34l1.89-.82 1.67-3.52C9.7 12 14 10 17 8z" />
      <path d="M6 15c2-2 4.5-3.5 8-4" />
      <path d="M21 3s-3-.5-6 1c-3 1.5-5 4-6 7 3-1 6-2 9-1" />
    </svg>
  ),
  shield: ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  ),
};

const ICON_KEYS = Object.keys(ICONS);

const resolveFeatureIcon = (item: FeatureItem, index: number): React.FC<{ className?: string }> => {
  const iconKey = String(item.icon || '').trim().toLowerCase();
  const title = String(item.title || '').toLowerCase();

  if (iconKey === 'truck' || iconKey === 'shipping' || iconKey === 'delivery') return TruckIcon;
  if (iconKey === 'clock' || iconKey === 'dispatch' || iconKey === 'bolt') return ClockIcon;
  if (iconKey === 'refresh' || iconKey === 'returns' || iconKey === 'return') return RefreshIcon;
  if (iconKey === 'headset' || iconKey === 'support' || iconKey === 'chat' || iconKey === 'phone') return HeadsetIcon;
  if (iconKey === 'shield-check' || iconKey === 'warranty' || iconKey === 'verified') return ShieldCheckIcon;

  // Contextual fallback for legacy generic icon keys
  if (title.includes('شحن') || title.includes('shipping')) return TruckIcon;
  if (title.includes('توصيل') || title.includes('dispatch') || title.includes('next day') || title.includes('سريع')) return ClockIcon;
  if (title.includes('استرجاع') || title.includes('استبدال') || title.includes('return') || title.includes('60 يوم') || title.includes('14-day')) return RefreshIcon;
  if (title.includes('عملاء') || title.includes('دعم') || title.includes('support') || title.includes('24/7')) return HeadsetIcon;
  if (title.includes('ضمان') || title.includes('معتمد') || title.includes('warranty') || title.includes('verified') || title.includes('أصلية')) return ShieldCheckIcon;

  if (ICONS[iconKey]) return ICONS[iconKey]!;
  return ICONS[ICON_KEYS[index % ICON_KEYS.length]!] || ShieldCheckIcon;
};

/* ────────────── defaults ────────────── */

const DEFAULT_ITEMS: FeatureItem[] = [
  { icon: 'target',    title: 'وعد أوضح',          description: 'السعر، الشحن، وسياسة الاستبدال تظهر قبل الإتمام بدون مفاجآت.' },
  { icon: 'grid',      title: 'أقسام مرتبة',        description: 'التنقل بين الفئات والعروض يختصر وقت البحث من أول زيارة.' },
  { icon: 'search',    title: 'تفاصيل تساعدك',      description: 'الخامة، المقاس، والمعلومات الأساسية تظهر بصياغة مختصرة تسهّل المقارنة.' },
  { icon: 'clipboard', title: 'خدمة مطمئنة',       description: 'متابعة الطلب، الدعم، وخيارات الدفع تكون واضحة في كل خطوة.' },
];

/* ────────────── component ────────────── */

type FeaturesBarVariant =
  | 'trust-strip'
  | 'service-clarity'
  | 'delivery-clarity'
  | 'kids-guarantee'
  | 'store-advantages-pastel'
  | 'system-assurance'
  | 'butcher-proof-board'
  | 'farmison-usp'
  | 'woodmart-organic-how-it-works'
  | 'woodmart-organic-steps'
  | 'vela-store-advantages'
  | 'marketplace-utility-strip'
  | 'impact-features'
  | 'automotive-bento';

const FEATURES_BAR_FAMILY = 'FeaturesBar';
const FEATURES_BAR_DEFAULT =
  (getDefaultRegisteredVariantId(FEATURES_BAR_FAMILY) as FeaturesBarVariant | undefined) ||
  'trust-strip';

const normalizeFeaturesBarVariant = (rawVariant: unknown): FeaturesBarVariant => {
  const value = String(rawVariant || '').trim().toLowerCase();
  if (
    (
      value === 'trust-strip' ||
      value === 'service-clarity' ||
      value === 'delivery-clarity' ||
      value === 'kids-guarantee' ||
      value === 'store-advantages-pastel' ||
      value === 'system-assurance' ||
      value === 'butcher-proof-board' ||
      value === 'farmison-usp' ||
      value === 'woodmart-organic-how-it-works' ||
      value === 'woodmart-organic-steps' ||
      value === 'vela-store-advantages' ||
      value === 'marketplace-utility-strip' ||
      value === 'impact-features' ||
      value === 'automotive-bento'
    ) &&
    hasRegisteredVariant(FEATURES_BAR_FAMILY, value)
  ) {
    return value as FeaturesBarVariant;
  }
  if (value === 'automotive-bento') {
    return 'automotive-bento';
  }
  return FEATURES_BAR_DEFAULT;
};

const WoodMartOrganicStepsBar: React.FC<{
  items: FeatureItem[];
  direction?: 'rtl' | 'ltr';
}> = ({ items, direction }) => {
  const location = useLocation();
  const isRtl = direction === 'rtl';
  const stepColors = ['#7C4D9B', '#F39C38', '#F16A78', '#8DB654'];
  const stepItems = items.slice(0, 4);

  return (
    <section
      dir={direction}
      data-testid="woodmart-organic-steps"
      className="w-full overflow-hidden"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {stepItems.map((item, idx) => {
          const bg = item.bgColor || stepColors[idx % stepColors.length]!;
          const targetHref = buildStorefrontPath(
            location.pathname,
            (item.link || '/shop').startsWith('/')
              ? item.link || '/shop'
              : `/${item.link}`,
            location.search,
          );
          return (
            <div
              key={`${item.title}-${idx}`}
              style={{ backgroundColor: bg }}
              className="relative flex min-h-[285px] flex-col justify-between overflow-hidden px-8 py-11 text-start text-white"
            >
              <svg
                viewBox="0 0 120 120"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-4 -end-4 h-36 w-36 text-white/15"
              >
                <circle cx="60" cy="60" r="46" />
                <path d="M60 22v76M22 60h76M33 33l54 54M87 33 33 87" />
              </svg>

              <div className="relative z-10 space-y-3">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-heading text-4xl font-extrabold leading-none text-white/95">
                    {idx + 1}.
                  </span>
                  <h3 className="font-heading text-xl font-bold leading-snug text-white">
                    {item.title}
                  </h3>
                </div>

                <p className="text-[14px] leading-6 text-white/90">
                  {item.description}
                </p>
              </div>

              <div className="relative z-10 mt-6">
                <Link
                  to={targetHref}
                  className="inline-block border-b-2 border-white/75 pb-0.5 text-[12px] font-bold text-white transition-opacity hover:border-white hover:opacity-85"
                >
                  {item.ctaText || (isRtl ? 'اعرف المزيد' : 'READ MORE')}
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

const FeaturesBar: React.FC<FeaturesBarProps> = ({ section, settings }) => {
  const { theme } = useStorefrontTheme();
  const isZenOrganic = theme.id === 'zen-organic';
  const isSmartBazaar = theme.id === 'smart-bazaar';
  const isDistrictMarket = theme.id === 'district-market';
  const isKidsPlay = theme.id === 'kids-play';
  const isMarketplaceAvenue = Boolean(
    theme.id === 'marketplace-avenue' ||
    theme.id === 'marketplace-avenue-ar' ||
    Boolean(theme.id?.startsWith('marketplace-avenue'))
  );
  const variant = normalizeFeaturesBarVariant(settings?.variant || section?.variant);
  const isSystemAssurance = variant === 'system-assurance';
  const isButcherProofBoard = variant === 'butcher-proof-board';
  const isPastelAdvantages = variant === 'store-advantages-pastel';
  const isVelaStoreAdvantages = variant === 'vela-store-advantages';

  if (variant === 'automotive-bento') {
    return <AutomotiveBento section={section} settings={settings as any} />;
  }

  const title = settings?.title || (isZenOrganic ? 'لماذا تختارنا' : isSmartBazaar ? 'Smart Bazaar System' : 'مميزاتنا');
  const subtitle = settings?.subtitle || '';
  const imageCandidate =
    typeof settings?.image === 'string' && settings.image.trim()
      ? settings.image.trim()
      : '';
  const sideImage =
    imageCandidate && !imageCandidate.toLowerCase().startsWith('javascript:')
      ? imageCandidate
      : '';
  const imageAlt =
    typeof settings?.imageAlt === 'string' && settings?.imageAlt.trim()
      ? settings.imageAlt.trim()
      : title || 'Feature visual';
  const configuredItems = Array.isArray(settings?.items)
    ? settings?.items
    : [];
  const items    = configuredItems.length > 0
    ? configuredItems
    : DEFAULT_ITEMS;

  if (variant === 'impact-features') {
    return (
      <section className="impact-features" dir={theme.direction}>
        <div className="impact-features-grid">
          {items.slice(0, 4).map((item, index) => {
            const Icon = resolveFeatureIcon(item, index);
            return (
              <div className="impact-feature" key={`${item.title}-${index}`}>
                <span className="impact-feature-icon">
                  <Icon className="h-6 w-6" />
                </span>
                <div>
                  <p className="impact-feature-title">{item.title}</p>
                  {item.description ? (
                    <p className="impact-feature-description">{item.description}</p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  if (variant === 'woodmart-organic-how-it-works') {
    const isRtl = theme.direction === 'rtl';
    const centerImg =
      sideImage || '/assets/themes/tpl-064-mazra3a-produce/how-it-works-superfood.jpg';
    const howItems = items.slice(0, 6);
    const startColItems = howItems.slice(0, 3);
    const endColItems = howItems.slice(3, 6);

    const renderOrganicIcon = (idx: number) => {
      switch (idx % 6) {
        case 0:
          return (
            <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
            </svg>
          );
        case 1:
          return (
            <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          );
        case 2:
          return (
            <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
              <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
            </svg>
          );
        case 3:
          return (
            <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          );
        case 4:
          return (
            <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
              <path d="M2 12h20" />
            </svg>
          );
        default:
          return (
            <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
            </svg>
          );
      }
    };

    return (
      <section
        dir={theme.direction}
        data-testid="woodmart-organic-how-it-works"
        className="w-full bg-[#FAFAFA] py-14 text-[#242424] md:py-20"
      >
        <div className="mx-auto max-w-[1222px] px-4 md:px-6">
          <WoodMartOrganicSectionHeader
            title={title || (isRtl ? 'كيف نضمن الجودة العضوية' : 'How It Works')}
            subtitle={subtitle}
          />

          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[1fr_1.05fr_1fr] lg:gap-8">
            {/* Start Column (3 radial items aligned toward center on desktop) */}
            <div className="space-y-9">
              {startColItems.map((item, idx) => (
                <div
                  key={`${item.title}-${idx}`}
                  className="flex items-start gap-4 text-start lg:flex-row-reverse lg:text-end"
                >
                  <div className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[#83AC2B]/30 bg-white text-[#83AC2B] shadow-xs">
                    {renderOrganicIcon(idx)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-heading text-[16px] font-bold text-[#333333]">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-[13px] leading-6 text-[#767676]">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Center Superfood Product Stage */}
            <div className="mx-auto w-full max-w-[380px] overflow-hidden bg-[#FAFAFA]">
              <img
                src={centerImg}
                alt={imageAlt}
                loading="lazy"
                className="aspect-[3/4] w-full object-cover"
              />
            </div>

            {/* End Column (3 radial items aligned away from center) */}
            <div className="space-y-9">
              {endColItems.map((item, idx) => (
                <div
                  key={`${item.title}-${idx}`}
                  className="flex items-start gap-4 text-start"
                >
                  <div className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[#83AC2B]/30 bg-white text-[#83AC2B] shadow-xs">
                    {renderOrganicIcon(idx + 3)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-heading text-[16px] font-bold text-[#333333]">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-[13px] leading-6 text-[#767676]">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'woodmart-organic-steps' && settings?.layout === 'numbered') {
    const sectionTitle =
      typeof settings?.['title'] === 'string' && settings['title'].trim()
        ? settings['title'].trim()
        : 'HOW WE WORK';
    const sectionSubtitle =
      typeof settings?.['subtitle'] === 'string' ? settings['subtitle'].trim() : '';
    const sectionEyebrow =
      typeof settings?.['badge'] === 'string' && settings['badge'].trim()
        ? settings['badge'].trim()
        : 'SEE OUR COLLECTION';
    return (
      <section dir={theme.direction} data-testid="woodmart-numbered-steps" className="w-full bg-white py-14 md:py-20">
        <div className="mx-auto max-w-[1222px] px-4 md:px-6">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#83AC2B]">{sectionEyebrow}</p>
            <h2 className="font-heading text-[26px] font-bold leading-tight text-[#242424] md:text-[32px]">{sectionTitle}</h2>
            {sectionSubtitle ? (
              <p className="mt-1.5 text-[14px] leading-6 text-[#767676] md:text-[15px]">{sectionSubtitle}</p>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-8">
            {items.slice(0, 3).map((item, idx) => (
              <div key={`${item.title}-${idx}`} className="flex items-start gap-4 text-start">
                <span className="font-heading text-[52px] font-extrabold leading-none text-[#83AC2B]">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-heading text-[15px] font-bold uppercase tracking-[0.06em] text-[#242424]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-[13px] leading-6 text-[#767676]">{item.description}</p>
                  <Link
                    to={item.link || '/shop'}
                    className="mt-3 inline-flex min-h-[24px] items-center border-b border-[#83AC2B] pb-0.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#83AC2B]"
                  >
                    {item.ctaText || (theme.direction === 'rtl' ? 'اعرف المزيد' : 'READ MORE')}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'woodmart-organic-steps') {
    return <WoodMartOrganicStepsBar items={items} direction={theme.direction} />;
  }

  if (variant === 'farmison-usp') {
    const ratingSummary =
      typeof settings?.['ratingSummary'] === 'string' && settings['ratingSummary'].trim()
        ? settings['ratingSummary'].trim()
        : theme.direction === 'rtl'
          ? '٤.٨ بناءً على ٣,٤٢٠ تقييم موثق'
          : '4.8 based on 3,420 reviews';

    const renderFarmisonStamp = (iconKey: string | undefined, idx: number) => {
      const normalized = String(iconKey || '').toLowerCase();
      if (normalized === 'calendar' || idx === 0) {
        return (
          <svg className="h-16 w-16 text-[#1C2B45]" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <rect x="17" y="10" width="4" height="7" fill="currentColor" />
            <rect x="30" y="10" width="4" height="7" fill="currentColor" />
            <rect x="43" y="10" width="4" height="7" fill="currentColor" />
            <path d="M12 15h40v35c0 2-7 4-20 4s-20-2-20-4V15Z" fill="currentColor" />
            <path d="M44 43c3 0 6 1.5 8 5.5-2.5 1-5 1.5-8 1.5v-7Z" fill="#0F1A2E" />
            <text x="32" y="32" textAnchor="middle" fill="#F9F9F8" fontSize="10" fontWeight="700">
              {theme.direction === 'rtl' ? 'اليوم' : 'next'}
            </text>
            <text x="32" y="44" textAnchor="middle" fill="#F9F9F8" fontSize="10" fontWeight="700">
              {theme.direction === 'rtl' ? 'التالي' : 'day'}
            </text>
          </svg>
        );
      }
      if (normalized === 'snowflake' || normalized === 'box' || idx === 1) {
        return (
          <svg className="h-16 w-16 text-[#1C2B45]" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <polygon points="10,22 32,14 54,22 32,30" fill="#293C5E" />
            <polygon points="10,22 32,30 32,50 10,42" fill="currentColor" />
            <polygon points="54,22 32,30 32,50 54,42" fill="#142034" />
            <g stroke="#F9F9F8" strokeWidth="1.8" strokeLinecap="round">
              <line x1="21" y1="30" x2="21" y2="42" />
              <line x1="15.8" y1="33" x2="26.2" y2="39" />
              <line x1="26.2" y1="33" x2="15.8" y2="39" />
            </g>
          </svg>
        );
      }
      return (
        <svg className="h-16 w-16 text-[#1C2B45]" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M8 18h28v22H8V18Z" fill="currentColor" />
          <path d="M36 22h11l7 9v9H36V22Z" fill="#233452" />
          <polygon points="39,25 46,25 50,31 39,31" fill="#F9F9F8" />
          <circle cx="17" cy="42" r="5" fill="#1C2B45" stroke="#F9F9F8" strokeWidth="2" />
          <circle cx="46" cy="42" r="5" fill="#1C2B45" stroke="#F9F9F8" strokeWidth="2" />
          <text x="22" y="32" textAnchor="middle" fill="#F9F9F8" fontSize="9" fontWeight="700">
            L&amp;CO
          </text>
        </svg>
      );
    };

    const farmisonItems = items.slice(0, 3);

    return (
      <section dir={theme.direction} className="w-full border-b border-[#F1EFE9] bg-[#FFFFFF] py-10 text-[#1C2B45] md:py-12">
        <div className="mx-auto max-w-[1360px] px-6 md:px-10">
          <div className="mb-9 flex flex-wrap items-center justify-center gap-2.5 text-center text-sm md:text-base">
            <span className="inline-flex items-center gap-1 text-[#945D5E]" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((star) => (
                <svg key={star} width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>
              ))}
            </span>
            <span className="text-[#1C2B45]">{ratingSummary}</span>
          </div>

          <div className="grid grid-cols-1 gap-8 text-center md:grid-cols-3 md:gap-10">
            {farmisonItems.map((item, idx) => (
              <div key={`${item.title}-${idx}`} className="flex flex-col items-center gap-4">
                {renderFarmisonStamp(item.icon, idx)}
                <p className="max-w-[280px] text-[15px] leading-7 text-[#1C2B45]">
                  {item.description || item.title}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'marketplace-utility-strip') {
    return (
      <section className="w-full bg-transparent py-4 md:py-6">
        <div className="mx-auto w-full max-w-[1235px] px-4 md:px-6">
          <div
            style={{ borderRadius: 'clamp(20px, 3.2vw, 50px)' }}
            className="bg-[#0d0625] px-6 py-4 md:py-5 text-white shadow-lg"
          >
            <div className="grid grid-cols-2 divide-y divide-white/10 sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0">
              {items.slice(0, 5).map((item, index) => {
                const Icon = resolveFeatureIcon(item, index);
                return (
                  <div
                    key={`${item.title}-${index}`}
                    className={`flex items-center gap-3 px-3 py-3 lg:justify-center lg:py-1 ${
                      index > 0 ? 'lg:border-s lg:border-white/15' : ''
                    }`}
                  >
                    <Icon className="h-6 w-6 shrink-0 text-[#e14a5c]" />
                    <div className="min-w-0 text-start">
                      <p className="truncate text-[13px] font-bold leading-tight text-white">{item.title}</p>
                      {item.description ? (
                        <p className="mt-1 truncate text-[11px] leading-tight text-white/70">{item.description}</p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (isMarketplaceAvenue) {
    const displayTitle = (settings?.title && settings.title.trim()) || 'مميزاتنا';
    const hasHeader = Boolean(displayTitle || subtitle);

    return (
      <section className="w-full bg-transparent py-8 sm:py-12">
        <div className="container mx-auto w-full max-w-[1235px] px-4 md:px-6">
          <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_14px_-4px_rgba(0,0,0,0.04)] dark:border-slate-800 dark:bg-slate-900">
            {hasHeader ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-7 pt-5 sm:pt-6 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="flex h-2.5 w-2.5 rounded-full bg-[#e14a5c]" aria-hidden="true" />
                  <h2 className="font-heading text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100 tracking-tight [text-wrap:balance]">
                    {displayTitle}
                  </h2>
                  {subtitle ? (
                    <>
                      <span className="hidden sm:inline-block text-xs text-slate-300 dark:text-slate-700" aria-hidden="true">|</span>
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 [text-wrap:balance]">{subtitle}</p>
                    </>
                  ) : null}
                </div>
                <div className="self-start sm:self-auto inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-[#e14a5c] bg-rose-50 dark:bg-rose-950/40 px-3 py-1 rounded-full border border-rose-100/80 dark:border-rose-900/40">
                  <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>تسوق آمن ومضمون 100%</span>
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800">
              {items.slice(0, 5).map((item, index) => {
                const IconComponent = resolveFeatureIcon(item, index);
                return (
                  <div
                    key={`${item.title}-${index}`}
                    className="group relative flex items-start sm:flex-col lg:items-center lg:text-center gap-3.5 p-4 sm:p-5 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors duration-200"
                  >
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#e14a5c] border border-rose-100/60 dark:bg-rose-950/40 dark:border-rose-900/40 dark:text-rose-400 group-hover:bg-[#e14a5c] group-hover:text-white group-hover:border-[#e14a5c] transition-all duration-200 shadow-xs">
                      <IconComponent className="h-5 w-5 stroke-[1.8]" />
                    </div>
                    <div className="min-w-0 flex-1 text-start lg:text-center">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug group-hover:text-[#e14a5c] transition-colors [text-wrap:balance]">
                        {item.title}
                      </h3>
                      {item.description ? (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed tabular-nums">
                          {item.description}
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (isButcherProofBoard) {
    const isOrganicButchery = theme.id === 'tpl-065-qassab-noir';
    const isLight = Boolean(
      theme.tokens?.colors?.background &&
      (theme.tokens.colors.background.includes('100%') ||
       theme.tokens.colors.background.includes('98%') ||
       theme.tokens.colors.background.includes('97%'))
    );

    if (isLight) {
      const hasExplicitTitle =
        typeof settings?.title === 'string' && settings.title.trim().length > 0;
      if (hasExplicitTitle || items.length === 3) {
        const eyebrow =
          typeof settings?.['eyebrow'] === 'string' && settings['eyebrow'].trim()
            ? settings['eyebrow'].trim()
            : theme.direction === 'rtl'
              ? 'الفرق العضوي الحقيقي'
              : 'The Organic Difference';

        return (
          <section className={`relative w-full bg-[#e6e1d5] text-[#1c1c1c] ${isOrganicButchery ? 'py-14' : 'py-14 md:py-16'}`}>
            <div className="mx-auto max-w-[1200px] px-6 md:px-10">
              <div className={`mx-auto max-w-2xl space-y-2.5 text-center ${isOrganicButchery ? 'mb-12' : 'mb-12'}`}>
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#6e6a64]">
                  {eyebrow}
                </p>
                <h2 className={`font-heading text-3xl tracking-tight text-[#1c1c1c] ${isOrganicButchery ? 'font-semibold leading-[1.08] md:text-[38px]' : 'font-bold md:text-[42px]'}`} style={isOrganicButchery ? { fontWeight: 600 } : undefined}>
                  {settings?.title}
                </h2>
                {subtitle ? (
                  <p className="text-sm leading-relaxed text-[#524e48] md:text-base">
                    {subtitle}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-12">
                {items.slice(0, 3).map((item, idx) => (
                  <div key={`${item.title}-${idx}`} className="space-y-3 text-start">
                    <div className="text-[#1c1c1c]">
                      {idx === 0 ? (
                        <svg className="h-10 w-10" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M20 5c2.2 0 4 1.8 4 4v2l3 21H13l3-21V9c0-2.2 1.8-4 4-4Z" />
                          <circle cx="20" cy="10" r="1.4" />
                          <path d="M17 18h6M16.5 23h7" />
                        </svg>
                      ) : idx === 1 ? (
                        <svg className="h-10 w-12" viewBox="0 0 48 36" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M10 14c1.5-2.2 4.5-3 9-3h12c3.5 0 6.5 1 8.5 3.2l2.8.8c.9.3 1.2 1.2.7 2l-2 2.4c-.6.7-1.4 1-2.3.8l-1.7-.4v8.2h-2.5v-5.5c-1.8.6-4.2.9-7.5.9s-6.2-.5-8.5-1.2V28h-2.5v-6.5l-2.2-.8-.8 7.3h-2.5l.6-9.2c-1-1.2-1.5-2.8-1-4.8Z" />
                          <path d="M39.5 13c1.2-.8 2.2-1.8 2.8-3" />
                          <path d="M7 15c-1.5 2-2 5-1.5 8" />
                          <path d="M4 31h40" strokeOpacity="0.45" />
                        </svg>
                      ) : (
                        <svg className="h-10 w-11" viewBox="0 0 44 40" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <ellipse cx="22" cy="15" rx="14" ry="7.5" />
                          <path d="M8 15v5.5c0 4.1 6.3 7.5 14 7.5s14-3.4 14-7.5V15" />
                          <ellipse cx="22" cy="14" rx="7" ry="3.8" />
                          <path d="M18 11.2v5.8M22 10.2v7.6M26 11.2v5.8" />
                          <path d="M13 25.5V31M31 25.5V31" />
                        </svg>
                      )}
                    </div>
                    <h3 className="font-heading text-lg font-bold text-[#1c1c1c]">
                      {item.title}
                    </h3>
                    {item.description ? (
                      <p className="text-xs leading-relaxed text-[#524e48] sm:text-sm">
                        {item.description}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      }

      const renderOrganicEmblem = (idx: number) => {
        if (idx === 0) {
          return (
            <div className="flex shrink-0 flex-col items-center justify-center leading-none text-[#1c1c1c]">
              <span className="font-heading text-[26px] font-bold tracking-tight">4.6</span>
              <span className="mt-0.5 text-[8px] tracking-[0.14em] text-[#6e6a64]" aria-hidden="true">
                ★★★★★
              </span>
            </div>
          );
        }
        if (idx === 1) {
          return (
            <svg className="h-11 w-11 shrink-0 text-[#1c1c1c]" viewBox="0 0 44 44" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
              <circle cx="22" cy="22" r="18.5" />
              <circle cx="22" cy="22" r="13.5" strokeDasharray="1.8 2.2" />
              <path d="M22 11.5c3.2 0 5.5 2.4 5.5 5.4 0 3.2-2.5 5.6-5.5 5.6" strokeLinecap="round" />
              <path d="M31 27.5c-1.6 2.8-4.8 3.6-7.4 2.1-2.8-1.6-3.6-5-2.1-7.6" strokeLinecap="round" />
              <path d="M13 27.5c-1.6-2.8-.8-6.2 1.8-7.7 2.8-1.6 6-.7 7.5 1.9" strokeLinecap="round" />
            </svg>
          );
        }
        if (idx === 2) {
          return (
            <svg className="h-10 w-12 shrink-0 text-[#1c1c1c]" viewBox="0 0 48 36" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 14c1.5-2.2 4.5-3 9-3h12c3.5 0 6.5 1 8.5 3.2l2.8.8c.9.3 1.2 1.2.7 2l-2 2.4c-.6.7-1.4 1-2.3.8l-1.7-.4v8.2h-2.5v-5.5c-1.8.6-4.2.9-7.5.9s-6.2-.5-8.5-1.2V28h-2.5v-6.5l-2.2-.8-.8 7.3h-2.5l.6-9.2c-1-1.2-1.5-2.8-1-4.8Z" />
              <path d="M39.5 13c1.2-.8 2.2-1.8 2.8-3" />
              <path d="M7 15c-1.5 2-2 5-1.5 8" />
              <path d="M4 31h40" strokeOpacity="0.45" />
            </svg>
          );
        }
        return (
          <svg className="h-10 w-11 shrink-0 text-[#1c1c1c]" viewBox="0 0 44 40" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <ellipse cx="22" cy="15" rx="14" ry="7.5" />
            <path d="M8 15v5.5c0 4.1 6.3 7.5 14 7.5s14-3.4 14-7.5V15" />
            <ellipse cx="22" cy="14" rx="7" ry="3.8" />
            <path d="M18 11.2v5.8M22 10.2v7.6M26 11.2v5.8" />
            <path d="M13 25.5V31M31 25.5V31" />
          </svg>
        );
      };

      return (
        <section className={`relative w-full overflow-hidden border-b border-[#e5e1d8] bg-white text-[#1c1c1c] ${isOrganicButchery ? 'py-6' : 'py-5'}`}>
          <div className="mx-auto max-w-[1440px] px-6 md:px-10">
            <div className="grid grid-cols-1 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
              {items.slice(0, 4).map((item, idx) => (
                <div
                  key={`${item.title}-${idx}`}
                  className={`flex items-center gap-4 px-5 lg:justify-center ${
                    idx > 0 ? 'lg:border-s lg:border-[#d5d1c7]' : ''
                  }`}
                >
                  {renderOrganicEmblem(idx)}
                  <div className="min-w-0 text-start">
                    <h4 className="text-sm font-bold leading-snug text-[#1c1c1c]">
                      {item.title}
                    </h4>
                    {item.description ? (
                      <p className="mt-0.5 text-xs leading-[18px] text-[#6e6a64]">
                        {item.description}
                      </p>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      );
    }

    return (
      <section className="relative overflow-hidden bg-[#080706] py-12 text-[#f4ead8] md:py-16">
        <div className="pointer-events-none absolute inset-0 opacity-[0.22] [background-image:linear-gradient(90deg,rgba(255,255,255,0.055)_0_1px,transparent_1px_104px),linear-gradient(180deg,rgba(255,255,255,0.04)_0_1px,transparent_1px_68px)]" />
        <div className="container relative z-10 px-4 md:px-6">
          <div className="grid gap-0 border-y border-[#37312c] lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)]">
            <div className="border-b border-[#37312c] px-5 py-7 md:px-7 lg:border-b-0 lg:border-s">
              <span className="inline-flex border border-[#8b6b3e] bg-[#15110f] px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.28em] text-[#d7b674]">
                COLD CHAIN / PROOF
              </span>
              {title ? (
                <h2 className="mt-5 font-heading text-[2rem] font-black leading-[1.05] text-[#fff7e8] md:text-[3.35rem]">
                  {title}
                </h2>
              ) : null}
              {subtitle ? (
                <p className="mt-5 max-w-xl text-sm leading-7 text-[#b7ab9c] md:text-base">
                  {subtitle}
                </p>
              ) : null}
              {sideImage ? (
                <div className="mt-7 aspect-[4/3] overflow-hidden border border-[#37312c] bg-[#15110f]">
                  <img
                    src={sideImage}
                    alt={imageAlt}
                    loading="lazy"
                    className="h-full w-full object-cover grayscale-[8%] saturate-[0.92]"
                  />
                </div>
              ) : null}
            </div>

            <div className="grid md:grid-cols-2">
              {items.slice(0, 4).map((item, idx) => {
                const rawIcon = String(item.icon || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                const IconComponent =
                  ICONS[item.icon || ''] ||
                  ICONS[rawIcon] ||
                  (rawIcon.includes('shield') ? ICONS['shield-check'] : null) ||
                  (rawIcon.includes('scale') ? ICONS['scale'] : null) ||
                  (rawIcon.includes('thermo') || rawIcon.includes('snow') ? ICONS['thermometersnowflake'] || ICONS['snowflake'] : null) ||
                  (rawIcon.includes('truck') ? ICONS['truck'] : null) ||
                  ICONS[ICON_KEYS[idx % ICON_KEYS.length]!]!;

                return (
                  <div
                    key={`${item.title}-${idx}`}
                    className={`group min-h-[14rem] border-[#37312c] px-5 py-6 transition-colors hover:bg-[#11100f] md:px-6 ${
                      idx % 2 === 1 ? 'md:border-s' : ''
                    } ${idx > 1 ? 'border-t' : idx > 0 ? 'border-t md:border-t-0' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <span className="text-[2.7rem] font-black leading-none text-[#2b2520] transition-colors group-hover:text-[#5f1118]">
                        0{idx + 1}
                      </span>
                      <span className="inline-flex h-12 w-12 items-center justify-center border border-[#4a4138] text-[#d7b674]">
                        <IconComponent className="h-6 w-6 stroke-[1.35]" />
                      </span>
                    </div>
                    <h3 className="mt-8 font-heading text-xl font-black text-[#fff7e8]">
                      {item.title}
                    </h3>
                    <p className="mt-3 text-sm leading-7 text-[#b7ab9c]">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (isVelaStoreAdvantages) {
    return (
      <section className="bg-[#fffdfb] py-12 md:py-16">
        <div className="container px-4 md:px-6">
          {(title || subtitle) && (
            <div className="mx-auto mb-10 max-w-3xl text-center">
              {title ? (
                <h2 className="font-heading text-[1.05rem] font-semibold uppercase tracking-[0.18em] text-[#171717] md:text-[1.15rem]">
                  {title}
                </h2>
              ) : null}
              {subtitle ? (
                <p className="mt-3 text-[1.6rem] font-semibold tracking-tight text-[#171717] md:text-[2.2rem]">
                  {subtitle}
                </p>
              ) : null}
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            {items.slice(0, 4).map((item, index) => (
              <div
                key={`${item.title}-${index}`}
                className="flex h-full items-start gap-4 rounded-[1.35rem] border border-[#ebe5df] bg-white p-5 shadow-[0_26px_64px_-52px_rgba(18,18,18,0.16)]"
              >
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#8d0023]">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.imageAlt || item.title}
                      loading="lazy"
                      className="h-6 w-6 object-contain"
                    />
                  ) : (
                    <span className="text-sm font-black text-white">
                      {index + 1}
                    </span>
                  )}
                </div>
                <div className="space-y-2 text-start">
                  <h3 className="text-sm font-semibold uppercase tracking-[0.08em] text-[#8d0023]">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-7 text-[#5c5c5c]">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className={`relative w-full overflow-hidden ${variant === 'service-clarity' || variant === 'delivery-clarity' ? 'py-10 md:py-18' : 'py-8 md:py-16'} bg-background`}>
      <div className="container px-4 md:px-6 relative z-10">
        {(title || subtitle) && (
          <div className="mx-auto mb-8 flex max-w-3xl flex-col items-center space-y-2 text-center md:mb-8">
            {title ? (
              <h2 className={`font-heading text-3xl md:text-4xl ${
                isSystemAssurance
                  ? 'font-black tracking-tight text-foreground'
                  : isPastelAdvantages
                    ? 'font-black tracking-tight text-[#3f2432]'
                  : isSmartBazaar
                    ? 'font-black tracking-tight text-foreground'
                  : 'font-extrabold tracking-tight text-foreground'
              }`}>
                {title}
              </h2>
            ) : null}
            {subtitle ? (
              <p className="max-w-2xl text-sm leading-7 text-muted-foreground md:text-base">
                {subtitle}
              </p>
            ) : null}
          </div>
        )}
        
        {/* Main Bar Wrapper */}
        <div className={`relative overflow-hidden ${
          isSystemAssurance
              ? 'rounded-[2.4rem] border border-[#1f242c]/10 bg-[linear-gradient(135deg,#1f242c,#2b313b)] shadow-[0_34px_96px_-44px_rgba(31,36,44,0.62)]'
            : isSmartBazaar
              ? 'rounded-[2rem] border border-primary/10 bg-[linear-gradient(135deg,hsl(var(--primary))_0%,hsl(var(--primary)/0.92)_34%,hsl(var(--foreground))_100%)] shadow-[0_34px_100px_-58px_hsl(var(--primary)/0.72)]'
            : isPastelAdvantages
              ? 'rounded-[2.25rem] border border-[#eddcd4] bg-[linear-gradient(135deg,#fffefd,#fff6f1,#fffaf7)] shadow-[0_30px_80px_-52px_rgba(90,54,57,0.18)]'
            : isDistrictMarket
              ? 'rounded-[2.35rem] border border-[#dba98d]/35 bg-[linear-gradient(135deg,#8d431f,#ad5529,#cc7442)] shadow-[0_32px_84px_-26px_rgba(120,45,18,0.38)]'
            : variant === 'service-clarity'
              ? 'rounded-[2.25rem] bg-[linear-gradient(135deg,#1f4d42,#275c4c,#2d6a57)] shadow-[0_30px_70px_-18px_rgba(20,60,40,0.45)]'
              : variant === 'delivery-clarity'
                ? 'rounded-[2.25rem] bg-[linear-gradient(135deg,#6f2f14,#9a4020,#c45b29)] shadow-[0_30px_70px_-18px_rgba(120,45,18,0.38)]'
                : variant === 'kids-guarantee' || isKidsPlay
                  ? 'rounded-[3rem] border-4 border-white bg-[linear-gradient(135deg,hsl(var(--secondary)/0.1),hsl(var(--accent)/0.1))] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.1)]'
                  : isZenOrganic
                    ? 'rounded-[2.5rem] bg-[#275c4c] shadow-[0_25px_50px_-12px_rgba(20,60,40,0.5)]'
                    : 'rounded-2xl border border-border bg-card text-card-foreground shadow-sm'
        }`}>
          {/* Abstract overlapping curved leaves for background texture */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            {isSystemAssurance ? (
              <>
                <div className="absolute inset-y-0 start-[26%] w-px bg-white/8" />
                <div className="absolute inset-y-0 start-[52%] w-px bg-white/8" />
                <div className="absolute inset-y-0 start-[78%] w-px bg-white/8" />
                <div className="absolute -top-8 end-8 h-44 w-44 rounded-full bg-[#ffd400]/20 blur-3xl" />
                <div className="absolute bottom-0 start-0 h-36 w-36 rounded-full bg-white/8 blur-3xl" />
              </>
            ) : isSmartBazaar ? (
              <>
                <div className="absolute inset-y-0 start-[35%] w-px bg-white/10" />
                <div className="absolute -top-12 end-8 h-40 w-40 rounded-full bg-accent/20 blur-3xl" />
                <div className="absolute bottom-0 start-0 h-36 w-36 rounded-full bg-white/10 blur-3xl" />
              </>
            ) : isZenOrganic ? (
              <>
                <div className="absolute -top-1/2 -start-1/4 w-[150%] h-[150%] rounded-full bg-white/5 mix-blend-overlay rotate-[24deg]" />
                <div className="absolute top-1/2 start-1/4 w-[120%] h-[150%] rounded-full bg-black/10 mix-blend-multiply rotate-[-15deg]" />
                <div className="absolute -bottom-1/2 -end-1/4 w-[150%] h-[150%] rounded-full bg-white/5 mix-blend-overlay rotate-[-30deg]" />
              </>
            ) : null}
          </div>

          <div
            className={`relative z-10 ${
              sideImage
                ? isDistrictMarket
                  ? 'grid gap-6 px-4 py-4 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:px-7 lg:py-7'
                  : 'grid gap-6 px-4 py-4 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] lg:px-6 lg:py-6'
                : ''
            }`}
          >
            {sideImage ? (
              <div className={`relative overflow-hidden ${
                isDistrictMarket
                  ? 'min-h-[19.5rem] rounded-[1.95rem] border border-white/18 bg-black/5 shadow-[0_36px_90px_-54px_rgba(35,18,12,0.78)]'
                  : 'min-h-[18rem] rounded-[1.75rem] border border-white/15 bg-black/10 shadow-[0_30px_90px_-50px_rgba(20,60,40,0.8)]'
              }`}>
                <img
                  src={sideImage}
                  alt={imageAlt}
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <div className={`absolute inset-0 ${
                  isDistrictMarket
                      ? 'bg-[linear-gradient(180deg,rgba(255,250,246,0.03),rgba(39,19,11,0.18))]'
                    : 'bg-[linear-gradient(180deg,rgba(13,52,40,0.08),rgba(13,52,40,0.45))]'
                }`} />
              </div>
            ) : null}

            <div className={`grid ${
              sideImage
                ? 'grid-cols-1 gap-6 sm:grid-cols-2'
                : isSmartBazaar
                  ? 'grid-cols-1 gap-4 px-5 py-6 sm:grid-cols-2 lg:grid-cols-4 lg:px-8 lg:py-8'
                  : 'grid-cols-2 gap-x-6 gap-y-12 px-6 py-12 md:grid-cols-4 lg:px-12 min-h-[220px]'
            }`}>
              {items.slice(0, 4).map((item, idx) => {
                const IconComponent = ICONS[item.icon || ''] || ICONS[ICON_KEYS[idx % ICON_KEYS.length]!]!;

                return (
                  <div
                    key={`${item.title}-${idx}`}
                    className={`group relative flex flex-col ${
                      isSystemAssurance
                          ? 'rounded-[1.55rem] border border-white/10 bg-white/[0.05] p-5 text-start shadow-[0_24px_64px_-50px_rgba(0,0,0,0.55)] backdrop-blur-md'
                        : isPastelAdvantages
                          ? 'rounded-[1.5rem] border border-[#f0ddd5] bg-white p-5 text-start shadow-[0_18px_52px_-42px_rgba(90,54,57,0.12)]'
                        : isSmartBazaar
                          ? 'rounded-[1.35rem] border border-white/12 bg-white/8 p-5 text-start shadow-[0_24px_60px_-42px_rgba(15,23,42,0.45)] backdrop-blur-md'
                        : isDistrictMarket
                          ? 'rounded-[1.55rem] border border-white/16 bg-white/[0.13] p-5 text-start shadow-[0_20px_48px_-38px_rgba(28,16,10,0.65)] backdrop-blur-md'
                        : variant === 'kids-guarantee' || isKidsPlay
                            ? 'rounded-[2rem] border-2 border-white/50 bg-white/40 p-6 text-center shadow-sm backdrop-blur-sm dark:bg-slate-900/40 dark:border-slate-800'
                          : sideImage
                            ? 'rounded-[1.5rem] border border-white/40 bg-white/12 p-5 text-left backdrop-blur-md'
                            : 'items-center text-center space-y-4'
                    }`}
                  >
                    {/* Icon */}
                    <div className={`relative flex items-center justify-center rounded-full transition-transform duration-500 group-hover:scale-110 ${
                      isSystemAssurance
                          ? 'h-14 w-14 border border-white/10 bg-[#ffd400] text-[#1f242c] shadow-[0_22px_54px_-36px_rgba(255,212,0,0.72)]'
                        : isPastelAdvantages
                          ? 'h-14 w-14 border border-[#f1ddd4] bg-[#fff1ea] text-[#d86b55] shadow-[0_18px_46px_-34px_rgba(216,107,85,0.22)]'
                        : isSmartBazaar
                          ? 'h-14 w-14 border border-white/18 bg-background/12 text-white shadow-[0_16px_40px_-26px_rgba(0,0,0,0.45)]'
                          : variant === 'kids-guarantee' || isKidsPlay
                            ? 'h-16 w-16 bg-secondary text-secondary-foreground shadow-inner'
                          : sideImage
                            ? 'h-12 w-12 border border-white/30 bg-white/12 text-white'
                            : isZenOrganic
                              ? 'h-[4.5rem] w-[4.5rem] border border-white/30 text-white'
                              : 'h-12 w-12 rounded-xl bg-primary/10 text-primary border border-primary/20'
                    }`}>
                      <IconComponent className="h-7 w-7 stroke-[1.4]" />
                      {/* Abstract offset ring for aesthetic */}
                      <div className="absolute -inset-1.5 rounded-full border border-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                    </div>

                    {/* Text Content */}
                    <div className={`space-y-2.5 ${(sideImage || isSmartBazaar || isSystemAssurance) ? 'pt-4' : 'max-w-[200px]'}`}>
                      {isSystemAssurance ? (
                        <span className="inline-flex rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] font-black uppercase tracking-[0.22em] text-[#ffd400]">
                          {`0${idx + 1}`}
                        </span>
                      ) : null}
                      <h3 className={`drop-shadow-sm ${
                        isSystemAssurance
                            ? 'text-sm font-black uppercase tracking-[0.18em] text-white'
                          : isPastelAdvantages
                            ? 'text-base font-black text-[#3f2432]'
                          : isSmartBazaar
                            ? 'text-sm font-black uppercase tracking-[0.18em] text-white'
                            : isDistrictMarket
                              ? 'text-base font-black text-white'
                            : variant === 'kids-guarantee' || isKidsPlay
                              ? 'text-lg font-black text-foreground'
                            : isZenOrganic
                              ? 'text-[1.1rem] font-bold tracking-wide text-white'
                              : 'text-base font-bold text-foreground'
                      }`}>
                        {item.title}
                      </h3>
                      <p className={`leading-relaxed ${
                        isSystemAssurance
                            ? 'text-xs text-white/72'
                          : isPastelAdvantages
                            ? 'text-xs leading-6 text-[#7b6367]'
                          : isSmartBazaar
                            ? 'text-xs text-white/72'
                            : isDistrictMarket
                              ? 'text-xs text-white/78'
                            : variant === 'kids-guarantee' || isKidsPlay
                              ? 'text-xs text-muted-foreground'
                            : isZenOrganic
                              ? 'text-[0.7rem] text-green-100/75 mix-blend-plus-lighter sm:text-xs'
                              : 'text-xs text-muted-foreground'
                      }`}>
                        {item.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

      </div>
    </section>
  );
};

export default FeaturesBar;
