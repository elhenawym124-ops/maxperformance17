import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Clock, MapPin, Phone } from 'lucide-react';
import { useStorefrontTheme } from '../engine/ThemeProvider';
import { buildStorefrontPath } from '../utils/paths';
import { resolveSectionContentAlign } from '../utils/contentAlignment';
import {
  OrganicPdpLowerStory,
  OrganicCategorizedFaqSection,
  OrganicCategoryPillsBand,
  OrganicRecipesSection,
} from './product-info/buyboxes/ButcherOrganicPdpExtras';
import { MarketplaceContactSplit } from './info-content/MarketplaceContactSplit';
import { GlazierBranchesSection } from './glazier/GlazierBranchesSection';
import { WoodMartOrganicPdpTabs } from './info-content/WoodMartOrganicPdpTabs';

type DetailItem = {
  label?: string;
  value: string;
};

interface InfoContentSectionProps {
  section?: {
    type?: string;
    variant?: string;
    settings?: Record<string, unknown>;
  };
  settings?: {
    variant?: string;
    badge?: string;
    title?: string;
    subtitle?: string;
    body?: unknown;
    detailsTitle?: string;
    details?: unknown;
    ctaText?: string;
    ctaLink?: string;
    contentAlign?: string;
    helpTitle?: string;
    phone?: string;
    messenger?: string;
    telegram?: string;
    email?: string;
    subscribeText?: string;
    submitText?: string;
    sidebarLinks?: Array<{ title: string; link: string; active?: boolean }>;
    [key: string]: unknown;
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const isExternalHref = (href: string) => /^(https?:\/\/|mailto:|tel:)/i.test(href);

const parseParagraphs = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .filter((entry): entry is string => typeof entry === 'string')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  if (typeof value === 'string' && value.trim()) {
    return value
      .split(/\r?\n\s*\r?\n/)
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  return [];
};

const parseDetailItems = (value: unknown): DetailItem[] => {
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (typeof entry === 'string') {
          const [label, detailValue] = entry.split('|').map((part) => part.trim());
          if (!label && !detailValue) {
            return null;
          }
          return {
            label: label || undefined,
            value: detailValue || label || '',
          };
        }

        if (!isRecord(entry)) {
          return null;
        }

        const label =
          typeof entry.label === 'string'
            ? entry.label.trim()
            : typeof entry.title === 'string'
              ? entry.title.trim()
              : '';
        const detailValue =
          typeof entry.value === 'string'
            ? entry.value.trim()
            : typeof entry.description === 'string'
              ? entry.description.trim()
              : '';

        if (!label && !detailValue) {
          return null;
        }

        return {
          label: label || undefined,
          value: detailValue || label,
        };
      })
      .filter((entry): entry is DetailItem => Boolean(entry?.value));
  }

  if (typeof value === 'string' && value.trim()) {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [label, detailValue] = line.split('|').map((part) => part.trim());
        return {
          label: label || undefined,
          value: detailValue || label || '',
        };
      })
      .filter((entry) => entry.value);
  }

  return [];
};

const normalizeSmartBazaarInfoValue = (value: string): string =>
  value.trim().toLowerCase();

const resolveSmartBazaarQuickFacts = (
  badge: string,
  title: string,
): string[] => {
  const content = normalizeSmartBazaarInfoValue(`${badge} ${title}`);

  if (content.includes('دعم') || content.includes('تواصل')) {
    return ['رد يومي سريع', 'أولوية لأرقام الطلبات', 'قنوات تواصل واضحة'];
  }

  if (content.includes('شحن') || content.includes('توصيل')) {
    return ['تجهيز 24-48 ساعة', 'تكلفة قبل التأكيد', 'تحديث حالة الشحنة'];
  }

  if (content.includes('استبدال') || content.includes('استرجاع')) {
    return ['حتى 14 يومًا', 'المنتج بحالته الأصلية', 'بدء الطلب عبر الدعم'];
  }

  if (content.includes('خصوصية')) {
    return ['بيانات الطلب فقط', 'استخدام تشغيلي واضح', 'التزام بالشفافية'];
  }

  if (content.includes('شروط') || content.includes('أحكام')) {
    return ['تأكيد حسب التوفر', 'الدفع حسب الوسيلة', 'تحديثات تشغيلية معلنة'];
  }

  return ['معلومات أوضح', 'رسائل مختصرة', 'قرار أسهل'];
};

const InfoContentSection: React.FC<InfoContentSectionProps> = ({ section, settings }) => {
  const { theme } = useStorefrontTheme();
  const location = useLocation();
  const isSmartBazaar = theme.id === 'smart-bazaar';

  const rawVariant = String(section?.variant || settings?.variant || '').trim().toLowerCase();
  const preset = typeof settings?.['preset'] === 'string' ? settings['preset'].trim() : '';

  const badge =
    typeof settings?.badge === 'string' && settings.badge.trim()
      ? settings.badge.trim()
      : 'معلومات مهمة';
  const title =
    typeof settings?.title === 'string' && settings.title.trim()
      ? settings.title.trim()
      : 'تفاصيل أوضح قبل القرار';
  const paragraphs = useMemo(() => parseParagraphs(settings?.body), [settings?.body]);
  const details = useMemo(() => parseDetailItems(settings?.details), [settings?.details]);
  const quickFacts = useMemo(
    () => resolveSmartBazaarQuickFacts(badge, title),
    [badge, title],
  );
  const [expanded, setExpanded] = useState(false);

  if (rawVariant === 'oceanwp-find-us') {
    const items = parseDetailItems(settings?.details);
    const icons = [MapPin, Clock, Phone];
    return (
      <section id="find-us" className="w-full bg-[#fbfbfb] py-20 text-center md:py-24">
        <div className="mx-auto w-full max-w-5xl px-4 md:px-6">
          <h2 className="font-heading text-[46px] font-normal tracking-tight text-primary md:text-[70px]">
            {typeof settings?.title === 'string' && settings.title.trim()
              ? settings.title
              : 'Find Us'}
          </h2>
          <div className="mx-auto mt-4 h-px w-20 bg-border" />
          <div className="mt-14 grid grid-cols-1 gap-12 md:grid-cols-3">
            {items.slice(0, 3).map((item, index) => {
              const Icon = icons[index % icons.length];
              const lines = item.value.split('·').map((line) => line.trim()).filter(Boolean);
              return (
                <div key={`${item.label}-${index}`} className="flex flex-col items-center">
                  <Icon className="h-9 w-9 text-primary" strokeWidth={1.4} />
                  <h3 className="mt-5 font-body text-lg font-bold text-foreground">
                    {item.label || 'Contact'}
                  </h3>
                  <div className="mt-3 space-y-1 text-sm leading-7 text-muted-foreground">
                    {lines.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  if (rawVariant === 'woodmart-organic-pdp-tabs') {
    return <WoodMartOrganicPdpTabs isRtl={theme.direction === 'rtl'} />;
  }

  if (preset === 'organic-butchery-pdp-story') {
    return (
      <OrganicPdpLowerStory
        prefersArabicCopy={theme.direction === 'rtl'}
        shopPath={buildStorefrontPath(location.pathname, '/shop', location.search)}
      />
    );
  }

  if (preset === 'organic-butchery-category-pills') {
    return (
      <OrganicCategoryPillsBand
        prefersArabicCopy={theme.direction === 'rtl'}
        eyebrow={typeof settings?.['eyebrow'] === 'string' ? settings['eyebrow'] : undefined}
      />
    );
  }

  if (preset === 'organic-butchery-recipes') {
    return (
      <OrganicRecipesSection
        prefersArabicCopy={theme.direction === 'rtl'}
        shopPath={buildStorefrontPath(location.pathname, '/shop', location.search)}
      />
    );
  }

  if (preset === 'organic-butchery-home-faq') {
    return (
      <OrganicCategorizedFaqSection
        prefersArabicCopy={theme.direction === 'rtl'}
        showCategoryPills={false}
        showHeading={true}
      />
    );
  }

  if (rawVariant === 'glazier-branches') {
    return <GlazierBranchesSection section={section} settings={settings} />;
  }

  const isSplitFormCards = rawVariant === 'split-form-cards';

  if (isSplitFormCards) {
    return (
      <MarketplaceContactSplit
        title={typeof settings?.title === 'string' ? settings.title : undefined}
        helpTitle={typeof settings?.helpTitle === 'string' ? settings.helpTitle : undefined}
        phone={typeof settings?.phone === 'string' ? settings.phone : undefined}
        messenger={typeof settings?.messenger === 'string' ? settings.messenger : undefined}
        telegram={typeof settings?.telegram === 'string' ? settings.telegram : undefined}
        email={typeof settings?.email === 'string' ? settings.email : undefined}
        subscribeText={typeof settings?.subscribeText === 'string' ? settings.subscribeText : undefined}
        submitText={typeof settings?.submitText === 'string' ? settings.submitText : undefined}
        sidebarLinks={Array.isArray(settings?.sidebarLinks) ? (settings.sidebarLinks as any) : undefined}
      />
    );
  }

  const subtitle =
    typeof settings?.subtitle === 'string' ? settings.subtitle.trim() : '';
  const detailsTitle =
    typeof settings?.detailsTitle === 'string' ? settings.detailsTitle.trim() : '';
  const ctaText =
    typeof settings?.ctaText === 'string' ? settings.ctaText.trim() : '';
  const ctaLink =
    typeof settings?.ctaLink === 'string' ? settings.ctaLink.trim() : '';
  const contentAlign = resolveSectionContentAlign(
    settings?.contentAlign,
    theme.tokens?.layout?.contentAlign,
  );
  const isCentered = contentAlign === 'center';

  const resolvedCtaLink =
    ctaLink && !ctaLink.toLowerCase().startsWith('javascript:')
      ? isExternalHref(ctaLink)
        ? ctaLink
        : buildStorefrontPath(
            location.pathname,
            ctaLink.startsWith('/') ? ctaLink : `/${ctaLink}`,
            location.search,
          )
      : '';

  const contentColumnClassName = isSmartBazaar
    ? 'rounded-[2rem] border border-primary/10 bg-white/90 p-6 shadow-[0_28px_90px_-58px_hsl(var(--primary)/0.28)] backdrop-blur md:p-8'
    : 'rounded-[1.75rem] border border-border bg-card p-6 md:p-8';

  const isMarketplaceSimple = rawVariant === 'marketplace-simple';
  const isRtl = typeof document !== 'undefined' ? document.documentElement.dir === 'rtl' : false;

  if (rawVariant === 'farmison-specs') {
    const customColumns = Array.isArray((settings as any)?.columns)
      ? (settings as any).columns
      : [];
    const leftTitle =
      String((settings as any)?.leftTitle || customColumns[0]?.title || '').trim() ||
      (isRtl ? 'طريقة التحضير والطهي' : 'Cooking instructions');
    const leftBody =
      String(
        (settings as any)?.leftBody ||
          customColumns[0]?.body ||
          paragraphs[0] ||
          details[0]?.value ||
          '',
      ).trim() ||
      (isRtl
        ? 'تُخرج اللحوم من الثلاجة قبل الطهي بحوالي ٢٠–٣٠ دقيقة لتصل إلى درجة حرارة الغرفة. للطواجن والسلق البطيء، تُشوح القطع في سمن أو زيت ساخن حتى تكتسب لونًا ذهبيًا قبل إضافة المرق والخضروات وتُترك على نار هادئة حتى تمام النضج.'
        : 'Remove from the refrigerator 20–30 minutes before cooking. Sear over high heat to seal in juices before roasting or slow braising.');
    const rightTitle =
      String((settings as any)?.rightTitle || customColumns[1]?.title || '').trim() ||
      (isRtl ? 'المكونات ومسببات الحساسية' : 'Ingredients and allergens');
    const rightBody =
      String(
        (settings as any)?.rightBody ||
          customColumns[1]?.body ||
          paragraphs[1] ||
          details[1]?.value ||
          '',
      ).trim() ||
      (isRtl
        ? '١٠٠٪ لحم بقري بلدي طازج مختار بعناية، بدون أي إضافات صناعية أو مواد حافظة. لا يحتوي على أي من مسببات الحساسية الشائعة.'
        : '100% fresh heritage grass-fed beef. No preservatives or additives. Contains no declared allergens.');

    return (
      <section className="w-full border-t border-[#EAE5DC] bg-white py-14 text-[#1C2B45] md:py-20">
        <div className="mx-auto max-w-[1040px] px-4 md:px-8">
          <div className="grid grid-cols-1 gap-10 text-center md:grid-cols-2 md:gap-16">
            <div className="mx-auto max-w-md space-y-4">
              <h2 className="font-heading text-[24px] font-bold leading-[1.3] text-[#1C2B45] md:text-[28px]">
                {leftTitle}
              </h2>
              <p className="text-[15px] leading-[1.85] text-[#1C2B45]/90">
                {leftBody}
              </p>
            </div>
            <div className="mx-auto max-w-md space-y-4">
              <h2 className="font-heading text-[24px] font-bold leading-[1.3] text-[#1C2B45] md:text-[28px]">
                {rightTitle}
              </h2>
              <p className="text-[15px] leading-[1.85] text-[#1C2B45]/90">
                {rightBody}
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (isMarketplaceSimple) {
    return (
      <section className="w-full bg-[#f6f5f8] py-12">
        <div className="container px-4 md:px-6">
          <div className="mx-auto w-full max-w-[1235px] text-start">
            <h2 className="font-heading text-[24px] font-semibold leading-tight text-[#333333] md:text-[26px]">
              {title}
            </h2>
            <div className="mt-4 space-y-4 text-[15px] leading-6 text-[#777777]">
              {paragraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
              {expanded
                ? details.map((detail, index) => <p key={`detail-${index}`}>{detail.value}</p>)
                : null}
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-4">
              {details.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setExpanded((value) => !value)}
                  className="inline-flex h-[42px] items-center justify-center rounded-[35px] bg-[#333333] px-6 text-[13px] font-semibold uppercase tracking-[0.08em] text-white transition-colors hover:bg-[#e14a5c]"
                >
                  {isRtl ? (expanded ? 'إخفاء التفاصيل' : 'اقرأ المزيد') : (expanded ? 'Show less' : 'Read more')}
                </button>
              ) : null}
              {ctaText && resolvedCtaLink ? (
                <Link to={resolvedCtaLink} className="text-[13px] font-semibold text-[#e14a5c] underline-offset-4 hover:underline">
                  {ctaText}
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="w-full bg-background py-10 md:py-14">
      <div className="container px-4 md:px-6">
        <div className="mx-auto max-w-5xl space-y-8">
          <div className={`space-y-3 ${isCentered ? 'text-center' : 'text-start'}`}>
            <span className={`inline-flex w-fit rounded-full border border-primary/12 bg-primary/5 px-3 py-1 text-[11px] font-black uppercase tracking-[0.22em] text-primary ${isCentered ? 'mx-auto' : ''}`}>
              {badge}
            </span>
            <h2 className={`max-w-3xl font-heading text-3xl font-black tracking-tight text-foreground md:text-4xl ${isCentered ? 'mx-auto' : ''}`}>
              {title}
            </h2>
            {subtitle ? (
              <p className={`max-w-3xl text-sm leading-7 text-muted-foreground md:text-base ${isCentered ? 'mx-auto' : ''}`}>
                {subtitle}
              </p>
            ) : null}
          </div>

          {isSmartBazaar ? (
            <div className={`flex flex-wrap gap-3 ${isCentered ? 'justify-center' : ''}`}>
              {quickFacts.map((fact) => (
                <span
                  key={fact}
                  className="inline-flex rounded-full border border-primary/10 bg-white/88 px-4 py-2 text-xs font-black text-foreground shadow-[0_16px_34px_-26px_hsl(var(--primary)/0.32)]"
                >
                  {fact}
                </span>
              ))}
            </div>
          ) : null}

          <div className={`grid grid-cols-1 gap-5 ${isCentered ? 'lg:grid-cols-1' : 'lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.9fr)]'}`}>
            <div className={`${contentColumnClassName} space-y-5 ${isCentered ? 'text-center' : ''}`}>
              {paragraphs.length > 0 ? (
                paragraphs.map((paragraph, index) => (
                  <p
                    key={`${index}-${paragraph.slice(0, 24)}`}
                    className={`text-sm leading-8 text-foreground/90 md:text-[15px] ${isCentered ? 'mx-auto max-w-3xl' : ''}`}
                  >
                    {paragraph}
                  </p>
                ))
              ) : (
                <p className={`text-sm leading-8 text-muted-foreground md:text-[15px] ${isCentered ? 'mx-auto max-w-3xl' : ''}`}>
                  سيتم إضافة محتوى هذه الصفحة قريبًا.
                </p>
              )}

              {resolvedCtaLink && ctaText ? (
                isExternalHref(resolvedCtaLink) ? (
                  <a
                    href={resolvedCtaLink}
                    className={`inline-flex items-center justify-center rounded-full bg-primary px-6 py-3 text-sm font-black text-primary-foreground transition-opacity hover:opacity-90 ${isCentered ? 'mx-auto' : ''}`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {ctaText}
                  </a>
                ) : (
                  <Link
                    to={resolvedCtaLink}
                    className={`inline-flex items-center justify-center rounded-full bg-primary px-6 py-3 text-sm font-black text-primary-foreground transition-opacity hover:opacity-90 ${isCentered ? 'mx-auto' : ''}`}
                  >
                    {ctaText}
                  </Link>
                )
              ) : null}
            </div>

            {details.length > 0 ? (
              <aside
                className={`rounded-[1.75rem] border p-6 ${
                  isSmartBazaar
                    ? 'border-primary/10 bg-[linear-gradient(180deg,hsl(var(--secondary)/0.8),hsl(var(--background))_100%)]'
                    : 'border-border bg-card'
                } ${isCentered ? 'text-center' : ''}`}
              >
                {detailsTitle ? (
                  <h3 className="mb-4 font-heading text-xl font-black text-foreground">
                    {detailsTitle}
                  </h3>
                ) : null}
                <div className="space-y-4">
                  {details.map((item, index) => (
                    <div
                      key={`${item.label || 'detail'}-${index}`}
                      className="rounded-2xl border border-primary/10 bg-background/70 p-4"
                    >
                      {item.label ? (
                        <div className="mb-1 text-xs font-black uppercase tracking-[0.18em] text-primary">
                          {item.label}
                        </div>
                      ) : null}
                      <div className="text-sm leading-7 text-foreground/90">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              </aside>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
};

export default InfoContentSection;
