import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Truck,
  ShieldCheck,
  ThermometerSnowflake,
  Scale,
  Scissors,
  PackageCheck,
  MessageSquare,
  Plus,
  Minus,
  Check,
  Star,
} from 'lucide-react';
import type { ProductInfoController } from '../productInfoTypes';
import ProductDescription from '../components/ProductDescription';
import { buildOptimizedStorefrontImageUrl } from '../../../utils/productImages';

export interface ButcherAtelierBuyboxProps {
  ctrl: ProductInfoController;
}

export const ButcherAtelierBuybox: React.FC<ButcherAtelierBuyboxProps> = ({ ctrl }) => {
  const {
    product,
    prefersArabicCopy,
    homePath,
    shopPath,
    breadcrumbHomeLabel,
    breadcrumbShopLabel,
    displayPrice,
    originalPrice,
    handleAddToCart,
    safeDescription,
    descriptionPreviewText,
    theme,
  } = ctrl;

  const bgToken = theme?.tokens?.colors?.background || '';
  const isLight = Boolean(
    bgToken.includes('100%') ||
      bgToken.includes('98%') ||
      bgToken.includes('95%') ||
      bgToken === '0 0% 100%',
  );

  const isDark =
    !isLight &&
    Boolean(
      theme?.id?.startsWith('tpl-06') ||
        theme?.id?.includes('noir') ||
        theme?.id?.includes('butcher') ||
        bgToken.includes('24 10%') ||
        bgToken.includes('0 0% 0%'),
    );

  const [butcherWeight, setButcherWeight] = useState<number>(1);
  const [packQuantity, setPackQuantity] = useState<number>(1);
  const [butcherPrep, setButcherPrep] = useState<Record<string, string>>({
    cut: prefersArabicCopy ? 'مكعبات كباب حلة (وسط 3 سم)' : 'Cubes (3cm)',
    fat: prefersArabicCopy ? 'وسط متوازن (النسبة المثالية للطعم)' : 'Regular (Balanced)',
    bone: prefersArabicCopy ? 'مشفى صافي خالي من العظم' : 'Boneless',
    packaging: prefersArabicCopy ? 'تغليف فاكيوم مفرغ من الهواء (معقم)' : 'Vacuum Sealed',
    marination: prefersArabicCopy ? 'طازة بلدي سادة بدون أي إضافات' : 'Fresh Plain',
  });
  const [customNotes, setCustomNotes] = useState<string>('');
  const [openAccordion, setOpenAccordion] = useState<string | null>('ingredients');

  if (!product) return null;

  const numericPrice =
    typeof product.price === 'number' && !isNaN(product.price) && product.price > 0
      ? product.price
      : parseFloat(String(displayPrice).replace(/[^\d.]/g, '')) || 385;

  const calculatedTotal = useMemo(() => {
    const raw = numericPrice * butcherWeight * packQuantity;
    return Math.round(raw);
  }, [numericPrice, butcherWeight, packQuantity]);

  const butcherBadge = prefersArabicCopy ? 'بلدي فاخر • ذبح يومي معتمد' : 'PRIME GRADE • DAILY FRESH';
  const weightSelectorLabel = prefersArabicCopy ? 'اختر الوزن المطلوب للقطعية' : 'Select Desired Weight';
  const prepRoomLabel = prefersArabicCopy ? 'تجهيز وتقطيع الطلب (معمل الجزارة)' : 'Prep Room & Cutting Specifications';
  const butcherBuyCta = prefersArabicCopy ? 'أضف للسلة بالتقطيع المختار' : 'ADD TO CART';

  const primaryImage =
    (Array.isArray(product.images) && product.images[0]) ||
    (product as any).imageUrl ||
    (product as any).image ||
    'https://images.unsplash.com/photo-1544025162-d76694265947?w=800&q=80';

  const weightOptions = [
    {
      value: 0.5,
      label: prefersArabicCopy ? '0.5 كجم' : '0.5 KG',
      serves: prefersArabicCopy ? 'يكفي 1-2 فرد' : 'Serves 1-2',
    },
    {
      value: 1,
      label: prefersArabicCopy ? '1 كجم' : '1 KG',
      serves: prefersArabicCopy ? 'يكفي 3-4 أفراد • الأكثر طلباً' : 'Serves 3-4 • Butcher Pick',
      recommended: true,
    },
    {
      value: 1.5,
      label: prefersArabicCopy ? '1.5 كجم' : '1.5 KG',
      serves: prefersArabicCopy ? 'يكفي 5-6 أفراد' : 'Serves 5-6',
    },
    {
      value: 2,
      label: prefersArabicCopy ? '2 كجم' : '2 KG',
      serves: prefersArabicCopy ? 'يكفي 7-8 أفراد' : 'Serves 7-8',
    },
    {
      value: 5,
      label: prefersArabicCopy ? '5 كجم' : '5 KG',
      serves: prefersArabicCopy ? 'باقة عزومات 15+ فرد' : 'Party / Feast 15+',
      badge: prefersArabicCopy ? 'وفر 10%' : 'Save 10%',
    },
  ];

  const selectClassName = isLight
    ? 'h-[44px] w-full rounded-[2px] border border-[#c9c3b8] bg-white px-3 py-2 text-xs font-bold text-[#1c1c1c] shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] outline-none transition-colors focus:border-[#3a462f]'
    : isDark
      ? 'min-h-[44px] w-full rounded-xl border border-[#37312c] bg-[#181311] px-3 py-2 text-xs font-bold text-[#f4ead8] outline-none transition-colors focus:border-[#d7b674]'
      : 'min-h-[44px] w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-white outline-none transition-colors focus:border-[#d7b674]';

  const optionClassName = isLight ? 'bg-white text-[#1c1c1c]' : 'bg-[#12100e] text-[#f4ead8]';
  const fieldLabelClassName = isLight
    ? 'text-xs font-bold text-[#2b2a27]'
    : isDark
      ? 'text-[11px] font-bold text-[#b7ab9c]'
      : 'text-[11px] font-bold text-white/80';

  const accordionItems = [
    {
      id: 'ingredients',
      title: prefersArabicCopy ? 'المكونات والمصدر العضوي' : 'Ingredients & Origin',
      body: prefersArabicCopy
        ? '100% لحم بلدي عضوي صافي من مزارع مفتوحة تتغذى على الأعشاب الطبيعية بدون أي هرمونات أو مضادات حيوية أو مواد حافظة.'
        : '100% certified organic grass-fed meat from partner family farms. Free from hormones, antibiotics, and additives.',
    },
    {
      id: 'nutrition',
      title: prefersArabicCopy ? 'القيمة الغذائية (لكل 100 جرام)' : 'Nutritional Content (per 100g)',
      body: prefersArabicCopy
        ? 'بروتين عالي الجودة: 26 جم · دهون صحية طبيعية (أوميجا 3): 9 جم · كربوهيدرات: 0 جم · غني بالحديد والزنك وفيتامين B12.'
        : 'Protein: 26g · Natural Grass-Fed Fats (Omega-3 rich): 9g · Carbs: 0g · Rich in Iron, Zinc & Vitamin B12.',
    },
    {
      id: 'serving',
      title: prefersArabicCopy ? 'نصائح الشيف وطريقة التحضير' : 'Serving & Cooking Suggestions',
      body: prefersArabicCopy
        ? 'أخرج القطعية من الثلاجة قبل الطهي بـ 20 دقيقة لتصل لدرجة حرارة الغرفة. تُطهى على نار متوسطة إلى عالية لحفظ العصارة الطبيعية والطراوة.'
        : 'Bring to room temperature 20 minutes before cooking. Sear over medium-high heat to lock in natural juices and tenderness.',
    },
    {
      id: 'delivery',
      title: prefersArabicCopy ? 'سلسلة التبريد وضمان الاستلام' : 'Cold-Chain Delivery & Guarantee',
      body: prefersArabicCopy
        ? 'تُقطع وتُغلف بالفاكيوم المفرغ من الهواء في نفس يوم التوصيل، وتُنقل في سيارات مبردة بدرجة 4° مئوية مع حق المعاينة الكاملة قبل الدفع.'
        : 'Cut to order and vacuum sealed on dispatch day. Delivered chilled at 4°C with full inspection guarantee on arrival.',
    },
  ];

  return (
    <section
      className={`w-full scroll-mt-20 py-6 md:py-10 ${
        isLight
          ? 'bg-white text-[#1c1c1c]'
          : isDark
            ? 'bg-[#0b0908] text-[#f4ead8]'
            : 'bg-[#f9f5f2] text-[#2c1214]'
      }`}
    >
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        {/* Render internal breadcrumb ONLY on dark/non-light variants; light PDP uses StorefrontProductPageBreadcrumbs */}
        {!isLight && (
          <nav
            className={`mb-8 flex flex-wrap items-center gap-3 text-[11px] font-black uppercase tracking-[0.2em] ${
              isDark ? 'text-[#b7ab9c]' : 'text-[#3f0c0d]/60'
            }`}
          >
            <Link
              to={homePath}
              className={`transition-colors ${isDark ? 'hover:text-[#d7b674]' : 'hover:text-[#3f0c0d]'}`}
            >
              {breadcrumbHomeLabel}
            </Link>
            <span className="h-1 w-1 rounded-full bg-[#c5a059]" />
            <Link
              to={shopPath}
              className={`transition-colors ${isDark ? 'hover:text-[#d7b674]' : 'hover:text-[#3f0c0d]'}`}
            >
              {breadcrumbShopLabel}
            </Link>
            <span className="h-1 w-1 rounded-full bg-[#c5a059]" />
            <span className={isDark ? 'text-[#fff7e8]' : 'text-[#3f0c0d]'}>{product.name}</span>
          </nav>
        )}

        <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Gallery & Editorial Proof Column (5 cols) */}
          <div className="space-y-5 lg:col-span-5">
            <div
              className={`relative overflow-hidden border ${
                isLight
                  ? 'rounded-[2px] border-[#e5e1d8] bg-[#faf8f5]'
                  : isDark
                    ? 'rounded-2xl border-[#37312c] bg-[#15110f] p-2 shadow-2xl'
                    : 'rounded-2xl border-[#efe1da] bg-white p-2 shadow-2xl'
              }`}
            >
              <div className="absolute start-4 top-4 z-10">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] shadow-sm ${
                    isLight
                      ? 'rounded-[2px] bg-[#4a5338] text-white'
                      : 'rounded-full border border-[#8b6b3e] bg-[#0e0a0a]/90 text-[#d7b674] backdrop-blur-md'
                  }`}
                >
                  <ShieldCheck size={13} className={isLight ? 'text-[#e7dfc8]' : 'text-[#d7b674]'} />
                  {butcherBadge}
                </span>
              </div>
              <div className={`aspect-[4/4] overflow-hidden ${isLight ? 'bg-[#f4f1ea]' : 'rounded-xl bg-[#15110f]'}`}>
                <img
                  src={buildOptimizedStorefrontImageUrl(primaryImage, { width: 720, quality: 84 })}
                  loading="eager"
                  decoding="async"
                  alt={product.name}
                  className="h-full w-full object-cover transition-transform duration-700 hover:scale-105"
                />
              </div>
            </div>

            {/* 2-Column Editorial Proof Grid matching The Organic Butchery */}
            {isLight && (
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col justify-between rounded-[2px] border border-[#e5e1d8] bg-[#f5f1e8] p-4">
                  <div className="flex items-center gap-1 text-[#d4a853]">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star key={n} size={13} fill="currentColor" />
                    ))}
                  </div>
                  <p className="mt-2.5 text-xs font-medium leading-relaxed text-[#2b2a27]">
                    {prefersArabicCopy
                      ? '"أفضل لحم بلدي طازج جربته، التقطيع مظبوط بالمللي ووصل مبرد ونظيف جداً."'
                      : '"Best organic meat we have ever ordered. Cut accurately and arrived ice-cold."'}
                  </p>
                  <span className="mt-3 text-[10px] font-bold uppercase tracking-wider text-[#6e6a64]">
                    {prefersArabicCopy ? 'سارة م. · شراء موثق' : 'Zoe M. · Verified Buyer'}
                  </span>
                </div>

                <div className="flex flex-col justify-between rounded-[2px] border border-[#3a462f]/20 bg-[#3a462f] p-4 text-white">
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#d8ccb8]">
                    {prefersArabicCopy ? 'ضمان الجودة العضوية' : 'ORGANIC STANDARD'}
                  </span>
                  <p className="mt-2 font-heading text-base font-bold leading-snug text-white">
                    {prefersArabicCopy
                      ? 'تغذية عشبية طبيعية 100% من مزارع نعرفها بالاسم'
                      : '100% Grass-fed from farms we know by name'}
                  </p>
                  <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-[#e7dfc8]">
                    <ShieldCheck size={13} />
                    {prefersArabicCopy ? 'إشراف بيطري يومي' : 'Certified Organic'}
                  </span>
                </div>
              </div>
            )}

            {/* Master Butcher Notes & Cold-Chain Specs */}
            <div
              className={`border p-5 ${
                isLight
                  ? 'rounded-[2px] border-[#e5e1d8] bg-[#faf8f5] text-[#1c1c1c]'
                  : isDark
                    ? 'rounded-2xl border-[#37312c] bg-[#15110f]'
                    : 'rounded-2xl border-[#efe1da] bg-white/70'
              }`}
            >
              <h3
                className={`mb-4 flex items-center gap-2 font-heading text-base font-bold ${
                  isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#3f0c0d]'
                }`}
              >
                <Scale size={16} className={isLight ? 'text-[#4a5338]' : 'text-[#d7b674]'} />
                {prefersArabicCopy ? 'مواصفات وضمانات الجزار المعتمد' : 'Master Butcher Specifications'}
              </h3>
              <div className="grid grid-cols-2 gap-3.5">
                {[
                  {
                    label: prefersArabicCopy ? 'الذبح والإشراف' : 'Slaughter Supervision',
                    value: prefersArabicCopy ? 'حلال تحت إشراف بيطري' : 'Certified Veterinary Halal',
                  },
                  {
                    label: prefersArabicCopy ? 'المصدر والتغذية' : 'Source & Feed',
                    value: prefersArabicCopy ? 'مزارع بلدية أعلاف طبيعية' : 'Local Natural Feed Farms',
                  },
                  {
                    label: prefersArabicCopy ? 'سلسلة التبريد' : 'Cold Chain',
                    value: prefersArabicCopy ? 'توصيل مبرد في 4° مئوية' : 'Refrigerated 4°C Transport',
                  },
                  {
                    label: prefersArabicCopy ? 'الضمان الذهبي' : 'Guarantee',
                    value: prefersArabicCopy ? 'معاينة وفحص قبل الاستلام' : 'Inspect Quality on Arrival',
                  },
                ].map((note) => (
                  <div
                    key={note.label}
                    className={`border-s-2 ps-3 ${isLight ? 'border-[#4a5338]' : 'border-[#d7b674]'}`}
                  >
                    <p
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        isLight ? 'text-[#6e6a64]' : isDark ? 'text-[#b7ab9c]' : 'text-[#3f0c0d]/60'
                      }`}
                    >
                      {note.label}
                    </p>
                    <p
                      className={`mt-0.5 text-xs font-bold ${
                        isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#3f0c0d]'
                      }`}
                    >
                      {note.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Storage Advice */}
            <div
              className={`border p-4 text-xs ${
                isLight
                  ? 'rounded-[2px] border-[#e5e1d8] bg-white text-[#524e48]'
                  : isDark
                    ? 'rounded-2xl border-[#37312c] bg-[#12100e] text-[#b7ab9c]'
                    : 'rounded-2xl border-[#efe1da] bg-[#fdfbf9] text-[#6d5f55]'
              }`}
            >
              <div className="flex items-start gap-3">
                <ThermometerSnowflake
                  size={18}
                  className={`shrink-0 ${isLight ? 'text-[#4a5338]' : 'text-[#d7b674]'}`}
                />
                <div>
                  <p className={`font-bold ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#3f0c0d]'}`}>
                    {prefersArabicCopy ? 'إرشادات الحفظ والصلاحية:' : 'Storage & Freshness Advisory:'}
                  </p>
                  <p className="mt-1 leading-relaxed">
                    {prefersArabicCopy
                      ? 'صلاحية اللحم في الثلاجة (4° مئوية) حتى 4 أيام في كيس الفاكيوم المغلق، وحتى 6 أشهر في الفريزر (-18° مئوية).'
                      : 'Keep chilled at 4°C for up to 4 days unopened in vacuum pack, or freeze at -18°C for up to 6 months.'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Buybox & Custom Cutting Console Column (7 cols) */}
          <div className="space-y-5 lg:col-span-7">
            {/* Title, Trustpilot Rating & Price */}
            <div className="space-y-2.5">
              <span
                className={`inline-block border-b pb-1 text-[11px] font-bold uppercase tracking-[0.2em] ${
                  isLight ? 'border-[#b68a58] text-[#8d683b]' : 'border-[#d7b674] text-[#d7b674]'
                }`}
              >
                {product.category?.name || (prefersArabicCopy ? 'قطعيات بلدية طازجة' : 'Fresh Prime Cut')}
              </span>

              <h1
                className={`font-heading text-3xl font-bold leading-tight tracking-tight md:text-[42px] ${
                  isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#2c1214]'
                }`}
              >
                {product.name}
              </h1>

              {/* Trustpilot 5-Star Rating Line matching The Organic Butchery */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                <div className="flex items-center gap-0.5 text-[#d4a853]" aria-label="4.6 out of 5 stars">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} size={14} fill="currentColor" />
                  ))}
                </div>
                <span className={`font-bold ${isLight ? 'text-[#1c1c1c]' : 'text-[#fff7e8]'}`}>
                  {prefersArabicCopy ? 'تقييم ممتاز 4.6/5 على Trustpilot' : 'Rated Excellent 4.6/5 on Trustpilot'}
                </span>
                <span className={isLight ? 'text-[#6e6a64]' : 'text-[#b7ab9c]'}>
                  {prefersArabicCopy ? '· (299 تقييم موثق)' : '· (299 verified reviews)'}
                </span>
              </div>

              <div className="flex flex-wrap items-baseline gap-3 pt-1">
                <div className="flex items-baseline gap-2">
                  <span className={`text-3xl font-black md:text-4xl ${isLight ? 'text-[#3a462f]' : 'text-[#d7b674]'}`}>
                    {displayPrice}
                  </span>
                  <span
                    className={`text-xs font-bold uppercase tracking-wider ${
                      isLight ? 'text-[#6e6a64]' : isDark ? 'text-[#b7ab9c]' : 'text-[#8a6a3c]'
                    }`}
                  >
                    / {prefersArabicCopy ? 'كيلوجرام' : 'KG'}
                  </span>
                </div>
                {originalPrice && (
                  <span className={`text-lg line-through ${isLight ? 'text-black/35' : isDark ? 'text-[#706456]' : 'text-black/30'}`}>
                    {originalPrice}
                  </span>
                )}
              </div>
            </div>

            {/* Organic Seasonal Callout + 3 Checkmarks matching The Organic Butchery */}
            {isLight && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] bg-[#3a462f] px-4 py-3 text-xs text-white">
                  <span className="font-bold">
                    {prefersArabicCopy
                      ? 'عروض الجمعة الخضراء · توصيل مبرد مجاني للطلبات فوق 1500 ج.م'
                      : 'Season Sale · Free chilled delivery on orders over £125'}
                  </span>
                  <span className="rounded-[2px] bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#f3ead8]">
                    {prefersArabicCopy ? 'يُطبق تلقائياً' : 'Applied automatically'}
                  </span>
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-[#2b2a27]">
                  {[
                    prefersArabicCopy ? 'ذبح يومي حلال 100%' : '100% Organic & Certified',
                    prefersArabicCopy ? 'تغليف فاكيوم مفرغ ومعقم' : 'Vacuum Sealed Fresh',
                    prefersArabicCopy ? 'خالي تماماً من الهرمونات' : 'Zero Hormones or Additives',
                  ].map((item) => (
                    <span key={item} className="inline-flex items-center gap-1.5">
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#4a5338]/12 text-[#4a5338]">
                        <Check size={11} strokeWidth={3} />
                      </span>
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Description */}
            <div className={`text-sm leading-relaxed ${isLight ? 'text-[#4a4a4a]' : isDark ? 'text-[#d6cbbb]' : 'text-[#55433c]'}`}>
              <ProductDescription safeDescription={safeDescription} emptyText={descriptionPreviewText} />
            </div>

            {/* Interactive Butcher Prep Console */}
            <div
              className={`space-y-6 border p-5 md:p-6 ${
                isLight
                  ? 'rounded-[2px] border-[#e5e1d8] bg-[#faf8f5] text-[#1c1c1c]'
                  : isDark
                    ? 'rounded-2xl border-[#37312c] bg-[#12100e] shadow-2xl'
                    : 'rounded-2xl border-[#dfd0c5] bg-[#2a0809] text-white shadow-2xl'
              }`}
            >
              {/* 1. Weight Selector with Servings */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className={`text-xs font-black uppercase tracking-[0.16em] ${isLight ? 'text-[#3a462f]' : 'text-[#d7b674]'}`}>
                    1. {weightSelectorLabel}
                  </label>
                  <span className={`text-[11px] font-bold ${isLight ? 'text-[#6e6a64]' : 'text-[#d7b674]/90'}`}>
                    {weightOptions.find((o) => o.value === butcherWeight)?.serves}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  {weightOptions.map((opt) => {
                    const isSelected = butcherWeight === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setButcherWeight(opt.value)}
                        className={`group relative flex flex-col items-center justify-center border-2 p-3 text-center transition-all ${
                          isLight ? 'rounded-[2px]' : 'rounded-xl'
                        } ${
                          isSelected
                            ? isLight
                              ? 'border-[#3a462f] bg-[#3a462f] text-white shadow-sm'
                              : 'border-[#d7b674] bg-[#d7b674] text-[#12100e] shadow-lg'
                            : isLight
                              ? 'border-[#dcd7cc] bg-white text-[#1c1c1c] hover:border-[#3a462f]/60'
                              : isDark
                                ? 'border-[#37312c] bg-[#181311] text-[#f4ead8] hover:border-[#8b6b3e]'
                                : 'border-white/10 bg-white/5 text-white hover:border-[#d7b674]/50'
                        }`}
                      >
                        <span className="text-sm font-black sm:text-base">{opt.label}</span>
                        <span
                          className={`mt-0.5 text-[10px] font-bold ${
                            isSelected
                              ? isLight
                                ? 'text-white/85'
                                : 'text-[#120d0e]/80'
                              : isLight
                                ? 'text-[#6e6a64]'
                                : 'text-[#b7ab9c]'
                          }`}
                        >
                          {opt.value < 1 ? 'نصف كيلو' : `${opt.value} ك`}
                        </span>
                        {(opt.recommended || opt.badge) && (
                          <span
                            className={`absolute -top-2.5 rounded-[2px] px-2 py-0.5 text-[9px] font-black text-white shadow ${
                              opt.recommended
                                ? isLight
                                  ? 'bg-[#8f2631]'
                                  : 'bg-[#7a131d]'
                                : 'bg-[#b68a58]'
                            }`}
                          >
                            {opt.badge || (prefersArabicCopy ? 'الأكثر طلباً' : 'Popular')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={`h-px ${isLight ? 'bg-[#e5e1d8]' : isDark ? 'bg-[#37312c]' : 'bg-white/10'}`} />

              {/* 2. Granular Cutting Style, Fat, Bone, Packaging & Marination */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Scissors size={15} className={isLight ? 'text-[#3a462f]' : 'text-[#d7b674]'} />
                  <label className={`text-xs font-black uppercase tracking-[0.16em] ${isLight ? 'text-[#3a462f]' : 'text-[#d7b674]'}`}>
                    2. {prepRoomLabel}
                  </label>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {/* Cutting Style */}
                  <div className="space-y-1.5">
                    <label className={fieldLabelClassName}>
                      {prefersArabicCopy ? 'طريقة التقطيع المخصصة:' : 'Cutting Style:'}
                    </label>
                    <select
                      value={butcherPrep['cut']}
                      onChange={(e) => setButcherPrep((prev) => ({ ...prev, cut: e.target.value }))}
                      className={selectClassName}
                    >
                      {[
                        'مكعبات كباب حلة (وسط 3 سم)',
                        'شرائح بفتيك / إسكالوب رفيعة',
                        'شرائح ستيك سميكة للشواء (3 سم)',
                        'شاورما بلدي رفيعة بالسكين',
                        'مفروم خشن وش واحد',
                        'مفروم ناعم وشين للكفتة والبرجر',
                        'قطع كبيرة للسلق والشوربة',
                        'قطعة كاملة بدون تقطيع',
                      ].map((c) => (
                        <option key={c} value={c} className={optionClassName}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Fat Level */}
                  <div className="space-y-1.5">
                    <label className={fieldLabelClassName}>
                      {prefersArabicCopy ? 'نسبة الدهن والدسم:' : 'Fat & Trim Level:'}
                    </label>
                    <select
                      value={butcherPrep['fat']}
                      onChange={(e) => setButcherPrep((prev) => ({ ...prev, fat: e.target.value }))}
                      className={selectClassName}
                    >
                      {[
                        'أحمر صافي (خالي من الدهن تماماً)',
                        'وسط متوازن (النسبة المثالية للطعم)',
                        'بلدي دسم (دسم للمشويات والطواجن)',
                      ].map((f) => (
                        <option key={f} value={f} className={optionClassName}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Bone Option */}
                  <div className="space-y-1.5">
                    <label className={fieldLabelClassName}>
                      {prefersArabicCopy ? 'خيار العظم والتشفية:' : 'Bone / Deboning:'}
                    </label>
                    <select
                      value={butcherPrep['bone']}
                      onChange={(e) => setButcherPrep((prev) => ({ ...prev, bone: e.target.value }))}
                      className={selectClassName}
                    >
                      {['مشفى صافي خالي من العظم', 'بالعظم للشوربة والصلصات'].map((b) => (
                        <option key={b} value={b} className={optionClassName}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Packaging Option */}
                  <div className="space-y-1.5">
                    <label className={fieldLabelClassName}>
                      {prefersArabicCopy ? 'طريقة التغليف والحفظ:' : 'Packaging Method:'}
                    </label>
                    <select
                      value={butcherPrep['packaging']}
                      onChange={(e) => setButcherPrep((prev) => ({ ...prev, packaging: e.target.value }))}
                      className={selectClassName}
                    >
                      {[
                        'تغليف فاكيوم مفرغ من الهواء (معقم)',
                        'تقسيم وجبات (كل 500 جم بكيس منفصل)',
                        'أطباق فوم استرتش مبردة',
                        'تغليف فريزر سميك للتجميد المباشر',
                      ].map((p) => (
                        <option key={p} value={p} className={optionClassName}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Marination Option — full width with guaranteed visible border & contrast */}
                <div className="space-y-1.5">
                  <label className={fieldLabelClassName}>
                    {prefersArabicCopy ? 'التتبيل والتجهيز المسبق:' : 'Marination & Seasoning:'}
                  </label>
                  <select
                    value={butcherPrep['marination']}
                    onChange={(e) => setButcherPrep((prev) => ({ ...prev, marination: e.target.value }))}
                    className={selectClassName}
                  >
                    {[
                      'طازة بلدي سادة بدون أي إضافات',
                      'متبل بخلطة الشواء والباربيكيو الفاخرة',
                      'متبل بماء البصل والفلفل الأسود والبهارات السبعة',
                      'خلطة كفتة وحاتي بلدي جاهزة للشوي',
                    ].map((m) => (
                      <option key={m} value={m} className={optionClassName}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className={`h-px ${isLight ? 'bg-[#e5e1d8]' : isDark ? 'bg-[#37312c]' : 'bg-white/10'}`} />

              {/* 3. Customer Butcher Notes Box */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <MessageSquare size={14} className={isLight ? 'text-[#3a462f]' : 'text-[#d7b674]'} />
                  <label className={`text-xs font-black uppercase tracking-[0.16em] ${isLight ? 'text-[#3a462f]' : 'text-[#d7b674]'}`}>
                    3. {prefersArabicCopy ? 'ملاحظات خاصة للمعلم الجزار (اختياري)' : 'Custom Notes for Master Butcher (Optional)'}
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  placeholder={
                    prefersArabicCopy
                      ? 'مثال: تقطيع مكعبات صغيرة للأطفال، إزالة كل الدهن، تجهيز للشوي فوراً...'
                      : 'e.g. Extra lean, small cubes for kids, ready for grill...'
                  }
                  className={`w-full border p-3 text-xs outline-none transition-colors ${
                    isLight
                      ? 'rounded-[2px] border-[#d5d1c7] bg-white text-[#1c1c1c] placeholder-[#8c867c] focus:border-[#4a5338]'
                      : isDark
                        ? 'rounded-xl border-[#37312c] bg-[#181311] text-[#f4ead8] placeholder-[#706456] focus:border-[#d7b674]'
                        : 'rounded-xl border-white/15 bg-white/10 text-white placeholder-white/40 focus:border-[#d7b674]'
                  }`}
                />
              </div>

              {/* 4. Total Line + Inline Quantity Stepper + Add to Cart CTA matching The Organic Butchery */}
              <div
                className={`space-y-3 border p-4 ${
                  isLight
                    ? 'rounded-[2px] border-[#e5e1d8] bg-white'
                    : isDark
                      ? 'rounded-xl border-[#37312c] bg-[#0c0a09]'
                      : 'rounded-xl border-white/10 bg-black/20'
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className={`text-xs font-bold ${isLight ? 'text-[#2b2a27]' : isDark ? 'text-[#b7ab9c]' : 'text-white/80'}`}>
                    {prefersArabicCopy
                      ? `إجمالي التكلفة (${butcherWeight * packQuantity} كجم):`
                      : `Total (${butcherWeight * packQuantity} KG):`}
                  </span>
                  <span className={`text-2xl font-black tabular-nums ${isLight ? 'text-[#3a462f]' : 'text-[#d7b674]'}`}>
                    {calculatedTotal} {prefersArabicCopy ? 'ج.م' : 'EGP'}
                  </span>
                </div>

                {/* Inline Row: Quantity Stepper + Full-Width Olive CTA */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
                  <div
                    className={`flex h-12 shrink-0 items-center justify-between border px-1 sm:w-32 ${
                      isLight
                        ? 'rounded-[2px] border-[#d5d1c7] bg-[#faf8f5]'
                        : 'rounded-xl border-[#37312c] bg-[#15110f]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setPackQuantity((q) => Math.max(1, q - 1))}
                      disabled={packQuantity <= 1}
                      aria-label={prefersArabicCopy ? 'تقليل الكمية' : 'Decrease quantity'}
                      className={`inline-flex h-10 w-10 items-center justify-center transition-colors disabled:opacity-30 ${
                        isLight ? 'text-[#1c1c1c] hover:bg-black/5' : 'text-[#d7b674] hover:bg-white/5'
                      }`}
                    >
                      <Minus size={14} />
                    </button>
                    <span
                      className={`min-w-[2rem] text-center text-sm font-black tabular-nums ${
                        isLight ? 'text-[#1c1c1c]' : 'text-[#fff7e8]'
                      }`}
                    >
                      {packQuantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPackQuantity((q) => q + 1)}
                      aria-label={prefersArabicCopy ? 'زيادة الكمية' : 'Increase quantity'}
                      className={`inline-flex h-10 w-10 items-center justify-center transition-colors ${
                        isLight ? 'text-[#1c1c1c] hover:bg-black/5' : 'text-[#d7b674] hover:bg-white/5'
                      }`}
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddToCart}
                    className={`group relative flex h-12 flex-1 items-center justify-center gap-2 overflow-hidden text-sm font-black uppercase tracking-wider shadow-sm transition-all active:scale-[0.99] ${
                      isLight
                        ? 'rounded-[2px] bg-[#3a462f] text-white hover:bg-[#4a583b]'
                        : 'rounded-xl border border-[#8f1d2b] bg-[#7a131d] text-[#fff4dc] hover:bg-[#9a1d2a]'
                    }`}
                  >
                    <span className="relative z-10 flex items-center justify-center gap-2">
                      <PackageCheck size={17} />
                      <span>
                        {calculatedTotal} {prefersArabicCopy ? 'ج.م' : 'EGP'} · {butcherBuyCta}
                      </span>
                    </span>
                    <div className="absolute inset-0 -translate-x-full bg-white/10 transition-transform group-hover:translate-x-0" />
                  </button>
                </div>

                {/* Payment Method Badges Strip matching The Organic Butchery */}
                {isLight && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2 text-[10px] font-bold text-[#6e6a64]">
                    {['VISA', 'Mastercard', 'Apple Pay', 'Meeza', prefersArabicCopy ? 'الدفع عند الاستلام' : 'Cash on Delivery'].map(
                      (method) => (
                        <span
                          key={method}
                          className="rounded-[2px] border border-[#e5e1d8] bg-[#faf8f5] px-2.5 py-1 text-[#2b2a27]"
                        >
                          {method}
                        </span>
                      ),
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 2 Warm Cream Delivery Tiles matching The Organic Butchery */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div
                className={`flex items-center gap-3 border p-4 ${
                  isLight
                    ? 'rounded-[2px] border-[#e5e1d8] bg-[#f5f1e8] text-[#1c1c1c]'
                    : isDark
                      ? 'rounded-xl border-[#37312c] bg-[#15110f]'
                      : 'rounded-xl border-[#efe1da] bg-white'
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                    isLight ? 'bg-[#3a462f]/12 text-[#3a462f]' : 'border border-[#8b6b3e]/40 bg-[#080706] text-[#d7b674]'
                  }`}
                >
                  <Truck size={18} />
                </div>
                <div className="text-xs">
                  <p className={`font-black ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#3f0c0d]'}`}>
                    {prefersArabicCopy ? 'توصيل مجاني فوق 1500 ج.م' : 'Free Delivery Over £125'}
                  </p>
                  <p className={`mt-0.5 ${isLight ? 'text-[#524e48]' : isDark ? 'text-[#b7ab9c]' : 'text-[#6d5f55]'}`}>
                    {prefersArabicCopy ? 'يُطبق تلقائياً عند إتمام الطلب' : 'Applied automatically at checkout'}
                  </p>
                </div>
              </div>

              <div
                className={`flex items-center gap-3 border p-4 ${
                  isLight
                    ? 'rounded-[2px] border-[#e5e1d8] bg-[#f5f1e8] text-[#1c1c1c]'
                    : isDark
                      ? 'rounded-xl border-[#37312c] bg-[#15110f]'
                      : 'rounded-xl border-[#efe1da] bg-white'
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                    isLight ? 'bg-[#3a462f]/12 text-[#3a462f]' : 'border border-[#8b6b3e]/40 bg-[#080706] text-[#d7b674]'
                  }`}
                >
                  <ThermometerSnowflake size={18} />
                </div>
                <div className="text-xs">
                  <p className={`font-black ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#3f0c0d]'}`}>
                    {prefersArabicCopy ? 'يصل مبرداً 4° مئوية' : 'Arrives Chilled, Never Frozen'}
                  </p>
                  <p className={`mt-0.5 ${isLight ? 'text-[#524e48]' : isDark ? 'text-[#b7ab9c]' : 'text-[#6d5f55]'}`}>
                    {prefersArabicCopy ? 'سيارات مبردة + حق الفحص قبل الدفع' : 'Insulated cold-chain box'}
                  </p>
                </div>
              </div>
            </div>

            {/* Interactive + Accordions matching The Organic Butchery */}
            <div
              className={`divide-y border-y ${
                isLight ? 'divide-[#e5e1d8] border-[#e5e1d8]' : 'divide-[#37312c] border-[#37312c]'
              }`}
            >
              {accordionItems.map((item) => {
                const isOpen = openAccordion === item.id;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      onClick={() => setOpenAccordion(isOpen ? null : item.id)}
                      className="flex w-full items-center justify-between py-4 text-start transition-colors"
                      aria-expanded={isOpen}
                    >
                      <span
                        className={`font-heading text-sm font-bold sm:text-base ${
                          isLight ? 'text-[#1c1c1c]' : 'text-[#fff7e8]'
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className={isLight ? 'text-[#3a462f]' : 'text-[#d7b674]'}>
                        {isOpen ? <Minus size={16} /> : <Plus size={16} />}
                      </span>
                    </button>
                    {isOpen && (
                      <p
                        className={`pb-4 text-xs leading-relaxed sm:text-sm ${
                          isLight ? 'text-[#524e48]' : 'text-[#b7ab9c]'
                        }`}
                      >
                        {item.body}
                      </p>
                    )}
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

export default ButcherAtelierBuybox;
