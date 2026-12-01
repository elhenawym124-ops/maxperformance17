import React, { useState, useMemo, useEffect } from 'react';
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
  Gift,
  Star,
} from 'lucide-react';
import type { ProductInfoController } from '../productInfoTypes';
import ProductDescription from '../components/ProductDescription';
import { buildOptimizedStorefrontImageUrl } from '../../../utils/productImages';
import {
  OrganicProofMosaic,
  OrganicPdpStoryMiddle,
} from './ButcherOrganicPdpExtras';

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

  const resolveDefaultCutForProduct = (productName: string, arabic: boolean) => {
    const lower = productName.toLowerCase();
    if (lower.includes('مفروم') || lower.includes('mince')) {
      return arabic ? 'مفروم ناعم وشين للكفتة والبرجر' : 'Fine Mince (Double Ground)';
    }
    if (lower.includes('ريش') || lower.includes('rib') || lower.includes('ستيك')) {
      return arabic ? 'شرائح ستيك سميكة للشواء (3 سم)' : 'Thick Grill Cuts (3cm)';
    }
    if (lower.includes('سجق') || lower.includes('sausage')) {
      return arabic ? 'قطعة كاملة بدون تقطيع' : 'Whole Uncut Joint';
    }
    return arabic ? 'مكعبات كباب حلة (وسط 3 سم)' : 'Cubes (3cm) for Stew & Kebabs';
  };

  const [butcherWeight, setButcherWeight] = useState<number>(1);
  const [packQuantity, setPackQuantity] = useState<number>(1);
  const [buyingOption, setBuyingOption] = useState<'one-time' | 'subscribe'>('one-time');
  const [deliveryCadence, setDeliveryCadence] = useState<string>(
    prefersArabicCopy ? 'كل 4 أسابيع' : 'Every 4 Weeks',
  );
  const [showCustomPrep, setShowCustomPrep] = useState<boolean>(false);
  const [butcherPrep, setButcherPrep] = useState<Record<string, string>>(() => ({
    cut: resolveDefaultCutForProduct(product?.name || '', prefersArabicCopy),
    fat: prefersArabicCopy ? 'وسط متوازن (النسبة المثالية للطعم)' : 'Regular (Balanced)',
    bone: prefersArabicCopy ? 'مشفى صافي خالي من العظم' : 'Boneless',
    packaging: prefersArabicCopy ? 'تغليف فاكيوم مفرغ من الهواء (معقم)' : 'Vacuum Sealed Pack',
    marination: prefersArabicCopy ? 'طازة بلدي سادة بدون أي إضافات' : 'Fresh Plain (No Seasoning)',
  }));

  useEffect(() => {
    setDeliveryCadence(prefersArabicCopy ? 'كل 4 أسابيع' : 'Every 4 Weeks');
    setButcherPrep({
      cut: resolveDefaultCutForProduct(product?.name || '', prefersArabicCopy),
      fat: prefersArabicCopy ? 'وسط متوازن (النسبة المثالية للطعم)' : 'Regular (Balanced)',
      bone: prefersArabicCopy ? 'مشفى صافي خالي من العظم' : 'Boneless',
      packaging: prefersArabicCopy ? 'تغليف فاكيوم مفرغ من الهواء (معقم)' : 'Vacuum Sealed Pack',
      marination: prefersArabicCopy ? 'طازة بلدي سادة بدون أي إضافات' : 'Fresh Plain (No Seasoning)',
    });
  }, [prefersArabicCopy, product?.name]);
  const [customNotes, setCustomNotes] = useState<string>('');
  const [openAccordion, setOpenAccordion] = useState<string | null>('ingredients');
  const [openLightAccordions, setOpenLightAccordions] = useState<Record<string, boolean>>({});

  const numericPrice =
    typeof product?.price === 'number' && !isNaN(product.price) && product.price > 0
      ? product.price
      : parseFloat(String(displayPrice).replace(/[^\d.]/g, '')) || 385;

  const calculatedTotal = useMemo(() => {
    const baseRaw = numericPrice * butcherWeight * packQuantity;
    const discounted = buyingOption === 'subscribe' ? baseRaw * 0.9 : baseRaw;
    return Math.round(discounted);
  }, [numericPrice, butcherWeight, packQuantity, buyingOption]);

  const oneTimeTotal = useMemo(() => Math.round(numericPrice * butcherWeight * packQuantity), [
    numericPrice,
    butcherWeight,
    packQuantity,
  ]);
  const subscribeTotal = useMemo(() => Math.round(oneTimeTotal * 0.9), [oneTimeTotal]);

  if (!product) return null;

  const compareAtBasePrice =
    typeof product.comparePrice === 'number' && product.comparePrice > numericPrice
      ? Math.round(product.comparePrice * butcherWeight * packQuantity)
      : Math.round(oneTimeTotal * 1.15);
  const oneTimeSavePct =
    compareAtBasePrice > oneTimeTotal
      ? Math.round(((compareAtBasePrice - oneTimeTotal) / compareAtBasePrice) * 100)
      : 15;
  const subscribeSavePct =
    compareAtBasePrice > subscribeTotal
      ? Math.round(((compareAtBasePrice - subscribeTotal) / compareAtBasePrice) * 100)
      : 25;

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

  const currencyLabel = prefersArabicCopy ? 'ج.م' : 'EGP';

  const scrollToReviews = () => {
    const el = document.getElementById('storefront-reviews-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (isLight) {
    const lightAccordions = [
      {
        id: 'ingredients',
        title: prefersArabicCopy ? 'المكونات والمصدر العضوي' : 'Ingredients',
        body: prefersArabicCopy
          ? '100% لحم بلدي عضوي صافي متغذٍ على الأعشاب الطبيعية طوال فترة تربيته، بدون أي هرمونات أو مضادات حيوية أو إضافات صناعية.'
          : '100% Certified Organic and Pasture-Fed for Life Meat. Raised outdoors on natural herbs and grasses.',
      },
      {
        id: 'nutrition',
        title: prefersArabicCopy ? 'القيمة الغذائية (لكل 100 جرام)' : 'Nutritional Content',
        body: prefersArabicCopy
          ? 'السعرات الحرارية: 280 سعرة (1170 كيلوجول) · الدهون: 22 جم (منها دهون مشبعة 9 جم) · الكربوهيدرات: 0 جم · الألياف: 0 جم · البروتين: 19 جم · الملح: 0.1 جم.'
          : 'Calories: 280 kcal / 1170 kJ · Fat: 22g (of which Saturates 9g) · Carbohydrates: 0g (of which Sugars 0g) · Fibre: 0g · Protein: 19g · Salt: 0.1g.',
      },
    ];

    const lightSizeCards = weightOptions.slice(0, 4);

    return (
      <section className="w-full scroll-mt-20 bg-white text-[#1c1c1c]">
        <div className="mx-auto max-w-[1440px] px-6 py-6 md:px-10 md:py-10">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start lg:gap-12">
            {/* Gallery & 3-Tile Editorial Proof Column (6 cols matching Organic Butchery) */}
            <div className="space-y-4 lg:col-span-6">
              <div className="overflow-hidden border border-[#e6e1d6] bg-[#faf8f5]">
                <div className="aspect-[4/3] overflow-hidden bg-[#f4f1ea]">
                  <img
                    src={buildOptimizedStorefrontImageUrl(primaryImage, { width: 960, quality: 86 })}
                    loading="eager"
                    decoding="async"
                    alt={product.name}
                    className="h-full w-full object-cover transition-transform duration-700 hover:scale-[1.03]"
                  />
                </div>
              </div>

              <OrganicProofMosaic prefersArabicCopy={prefersArabicCopy} />
            </div>

            {/* Buybox Column (6 cols matching Organic Butchery) */}
            <div className="space-y-5 lg:col-span-6">
              {/* H1 Serif Title */}
              <h1 className="font-heading text-3xl font-bold leading-tight text-[#1a1714] md:text-[42px]">
                {product.name}
              </h1>

              {/* Boxed Gold Trustpilot Rating Row */}
              <button
                type="button"
                onClick={scrollToReviews}
                className="flex flex-wrap items-center gap-2 text-xs text-[#524e48] transition-colors hover:text-[#1a1714]"
              >
                <span className="inline-flex items-center gap-[2px]" aria-label="4.6 out of 5 stars">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <span
                      key={idx}
                      className="inline-flex h-[17px] w-[17px] items-center justify-center rounded-[1px] bg-[#b5a25b] text-[11px] leading-none text-white"
                    >
                      ★
                    </span>
                  ))}
                </span>
                <span className="font-semibold text-[#1a1714]">
                  {prefersArabicCopy ? '4.6 / 5 · 61 تقييم ▾' : '4.6 / 5 · 61 reviews ▾'}
                </span>
              </button>

              {/* Hairline Editorial Customer Quote Block */}
              <div className="border-y border-[#e6e1d6] py-3.5 text-start">
                <div className="flex items-start gap-2.5">
                  <span className="font-heading text-2xl font-bold leading-none text-[#d4a843]">“</span>
                  <div className="space-y-1">
                    <p className="font-heading text-sm font-medium italic leading-relaxed text-[#2b2a27] md:text-[15px]">
                      {prefersArabicCopy
                        ? 'لحم بطعم زمان الأصلي... ممتاز وطازج لدرجة لن تشتري لحوماً من السوبر ماركت بعد الآن.'
                        : 'Meat that tastes like meat used to taste years ago.. superb... I never buy from supermarkets now.'}
                    </p>
                    <p className="text-[11px] font-medium text-[#6e6a64]">
                      {prefersArabicCopy ? 'سارة م. · عميلة موثقة' : 'Zoe M · Verified buyer'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Olive Seasonal Banner Card with White Button */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#464e32] px-5 py-3.5 text-white">
                <div className="flex items-center gap-3 text-start">
                  <Gift size={22} strokeWidth={1.6} className="shrink-0 text-[#f3ead8]" />
                  <div>
                    <p className="font-heading text-sm font-bold leading-tight text-white">
                      {prefersArabicCopy ? 'لا تفوت عروض الموسم' : 'Don’t forget seasonal offers'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#e5e9dc]">
                      {prefersArabicCopy
                        ? 'تسوق الآن للتوصيل المبرد قبل العزومات والمناسبات.'
                        : 'Shop now for fresh chilled delivery before the holidays.'}
                    </p>
                  </div>
                </div>
                <Link
                  to={shopPath}
                  className="inline-flex h-9 shrink-0 items-center justify-center bg-white px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#1a1714] transition-colors hover:bg-[#f5f1e8]"
                >
                  {prefersArabicCopy ? 'تسوق العروض' : 'SHOP OFFERS'}
                </Link>
              </div>

              {/* 3 Clean Checkmarks */}
              <div className="space-y-1.5 text-xs font-medium text-[#2b2a27]">
                {[
                  prefersArabicCopy
                    ? 'عضوي معتمد وتغذية عشبية طبيعية 100%'
                    : 'Soil Association certified organic',
                  prefersArabicCopy
                    ? 'موثق المصدر بالكامل من مزارع بلدية نعرفها بالاسم'
                    : 'Fully traceable to partner family organic farms',
                  prefersArabicCopy
                    ? 'يُقطع طازجاً بالطلب بأيدي أمهر الجزارين لدينا'
                    : 'Cut fresh to order by our butchers',
                ].map((item) => (
                  <div key={item} className="flex items-center gap-2">
                    <Check size={14} strokeWidth={2.5} className="shrink-0 text-[#464e32]" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>

              {/* Crimson Urgency Sale Strip */}
              <div className="bg-[#8b151e] px-4 py-2 text-start text-xs font-semibold text-white">
                {prefersArabicCopy
                  ? `عرض الموسم · خصم حتى ${oneTimeSavePct}% — سارع بالطلب، العرض ينتهي قريباً`
                  : `Season Sale · Save ${oneTimeSavePct}% — hurry, ends soon`}
              </div>

              {/* 1. CHOOSE YOUR SIZE */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#1a1714]">
                    1. {prefersArabicCopy ? 'اختر الحجم / الوزن المطلوب' : 'CHOOSE YOUR SIZE'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCustomPrep((prev) => !prev)}
                    className="text-[11px] font-bold text-[#464e32] underline underline-offset-4 hover:text-[#1a1714]"
                  >
                    {showCustomPrep
                      ? prefersArabicCopy
                        ? 'إخفاء خيارات الجزار'
                        : 'Hide prep options'
                      : prefersArabicCopy
                        ? '+ تخصيص التقطيع للجزار'
                        : '+ Butcher prep options'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {lightSizeCards.map((opt) => {
                    const isSelected = butcherWeight === opt.value;
                    const activeSavePct =
                      buyingOption === 'subscribe' ? subscribeSavePct : oneTimeSavePct;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setButcherWeight(opt.value)}
                        className={`relative mt-2 flex flex-col items-center justify-center border px-3 py-4 text-center transition-all ${
                          isSelected
                            ? 'border-2 border-[#1a1714] bg-[#f4efe6]'
                            : 'border-[#d8d2c6] bg-white hover:border-[#8c8577]'
                        }`}
                      >
                        <span
                          className={`absolute -top-2.5 px-2 py-0.5 text-[9px] font-bold text-white ${
                            buyingOption === 'subscribe' ? 'bg-[#4e6b48]' : 'bg-[#8b151e]'
                          }`}
                        >
                          {prefersArabicCopy ? `وفر ${activeSavePct}%` : `Save ${activeSavePct}%`}
                        </span>

                        <span className="font-heading text-base font-bold text-[#1a1714]">
                          {opt.label}
                        </span>
                        <span className="mt-0.5 text-[10px] text-[#6e6a64]">
                          {opt.serves.split('•')[0]!.trim()}
                        </span>

                        {opt.recommended ? (
                          <span className="mt-2 bg-[#e6b83b] px-2 py-0.5 text-[8px] font-black uppercase tracking-wider text-[#1a1714]">
                            {prefersArabicCopy ? 'اختيار الجزار' : "BUTCHER'S PICK"}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {/* Optional Collapsible Butcher Prep Controls */}
                {showCustomPrep ? (
                  <div className="space-y-4 border border-[#e5e1d8] bg-[#faf8f4] p-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className={fieldLabelClassName}>
                          {prefersArabicCopy ? 'طريقة التقطيع المخصصة:' : 'Cutting Style:'}
                        </label>
                        <select
                          value={butcherPrep['cut']}
                          onChange={(e) => setButcherPrep((prev) => ({ ...prev, cut: e.target.value }))}
                          className={selectClassName}
                        >
                          {(prefersArabicCopy
                            ? [
                                'مكعبات كباب حلة (وسط 3 سم)',
                                'شرائح بفتيك / إسكالوب رفيعة',
                                'شرائح ستيك سميكة للشواء (3 سم)',
                                'شاورما بلدي رفيعة بالسكين',
                                'مفروم خشن وش واحد',
                                'مفروم ناعم وشين للكفتة والبرجر',
                                'قطع كبيرة للسلق والشوربة',
                                'قطعة كاملة بدون تقطيع',
                              ]
                            : [
                                'Cubes (3cm) for Stew & Kebabs',
                                'Thin Escalope Slices',
                                'Thick Grill Cuts (3cm)',
                                'Fine Shawarma Strips',
                                'Coarse Ground (Single Pass)',
                                'Fine Mince (Double Ground)',
                                'Large Broth & Braising Chunks',
                                'Whole Uncut Joint',
                              ]
                          ).map((c) => (
                            <option key={c} value={c} className={optionClassName}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className={fieldLabelClassName}>
                          {prefersArabicCopy ? 'نسبة الدهن والدسم:' : 'Fat Level:'}
                        </label>
                        <select
                          value={butcherPrep['fat']}
                          onChange={(e) => setButcherPrep((prev) => ({ ...prev, fat: e.target.value }))}
                          className={selectClassName}
                        >
                          {(prefersArabicCopy
                            ? [
                                'أحمر صافي (خالي من الدهن تماماً)',
                                'وسط متوازن (النسبة المثالية للطعم)',
                                'بلدي دسم (دسم للمشويات والطواجن)',
                              ]
                            : [
                                'Extra Lean (Trimmed)',
                                'Regular (Balanced)',
                                'Rich Marbling (Best for Grill)',
                              ]
                          ).map((f) => (
                            <option key={f} value={f} className={optionClassName}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className={fieldLabelClassName}>
                          {prefersArabicCopy ? 'طريقة التغليف والحفظ:' : 'Packaging:'}
                        </label>
                        <select
                          value={butcherPrep['packaging']}
                          onChange={(e) =>
                            setButcherPrep((prev) => ({ ...prev, packaging: e.target.value }))
                          }
                          className={selectClassName}
                        >
                          {(prefersArabicCopy
                            ? [
                                'تغليف فاكيوم مفرغ من الهواء (معقم)',
                                'تقسيم وجبات (كل 500 جم بكيس منفصل)',
                                'أطباق فوم استرتش مبردة',
                              ]
                            : [
                                'Vacuum Sealed Pack',
                                'Portioned (500g per bag)',
                                'Chilled Butcher Tray',
                              ]
                          ).map((p) => (
                            <option key={p} value={p} className={optionClassName}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className={fieldLabelClassName}>
                          {prefersArabicCopy ? 'التتبيل المسبق:' : 'Marination:'}
                        </label>
                        <select
                          value={butcherPrep['marination']}
                          onChange={(e) =>
                            setButcherPrep((prev) => ({ ...prev, marination: e.target.value }))
                          }
                          className={selectClassName}
                        >
                          {(prefersArabicCopy
                            ? [
                                'طازة بلدي سادة بدون أي إضافات',
                                'متبل بخلطة الشواء والباربيكيو الفاخرة',
                                'متبل بماء البصل والفلفل الأسود والبهارات السبعة',
                              ]
                            : [
                                'Fresh Plain (No Seasoning)',
                                'BBQ & Grill Signature Marinade',
                                'Classic Onion & Peppercorns',
                              ]
                          ).map((m) => (
                            <option key={m} value={m} className={optionClassName}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={customNotes}
                      onChange={(e) => setCustomNotes(e.target.value)}
                      placeholder={
                        prefersArabicCopy
                          ? 'ملاحظات خاصة للمعلم الجزار (اختياري)...'
                          : 'Optional notes for our master butchers...'
                      }
                      className="w-full border border-[#d5d1c7] bg-white p-2.5 text-xs text-[#1c1c1c] placeholder-[#8c867c] outline-none focus:border-[#464e32]"
                    />
                  </div>
                ) : null}
              </div>

              {/* 2. BUYING OPTIONS (One-time purchase vs Subscribe & save) */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#1a1714]">
                  2. {prefersArabicCopy ? 'خيارات الشراء' : 'BUYING OPTIONS'}
                </p>

                {/* One-time purchase radio card */}
                <button
                  type="button"
                  onClick={() => setBuyingOption('one-time')}
                  className={`flex w-full items-center justify-between gap-3 border p-4 text-start transition-colors ${
                    buyingOption === 'one-time'
                      ? 'border-2 border-[#1a1714] bg-[#f4efe6]/50'
                      : 'border-[#d8d2c6] bg-white hover:border-[#8c8577]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        buyingOption === 'one-time' ? 'border-[#1a1714]' : 'border-[#8c8577]'
                      }`}
                    >
                      {buyingOption === 'one-time' ? (
                        <span className="h-2.5 w-2.5 rounded-full bg-[#1a1714]" />
                      ) : null}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#1a1714]">
                          {prefersArabicCopy ? 'شراء لمرة واحدة' : 'One-time purchase'}
                        </span>
                        <span className="bg-[#8b151e] px-2 py-0.5 text-[9px] font-bold uppercase text-white">
                          {prefersArabicCopy
                            ? `عرض الموسم | خصم ${oneTimeSavePct}%`
                            : `SEASON SALE | SAVE ${oneTimeSavePct}%`}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#6e6a64]">
                        {prefersArabicCopy
                          ? 'البطاقة البنكية، ميزة، Apple Pay أو الدفع عند الاستلام'
                          : 'Card, PayPal, Apple Pay & Cash on Delivery'}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-end">
                    <p className="text-[11px] text-[#8c8577] line-through tabular-nums">
                      {compareAtBasePrice} {currencyLabel}
                    </p>
                    <p className="font-heading text-lg font-bold text-[#1a1714] tabular-nums">
                      {oneTimeTotal} {currencyLabel}
                    </p>
                  </div>
                </button>

                {/* Subscribe & save radio card */}
                <div
                  className={`border transition-colors ${
                    buyingOption === 'subscribe'
                      ? 'border-2 border-[#1a1714] bg-[#f4efe6]'
                      : 'border-[#d8d2c6] bg-white hover:border-[#8c8577]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setBuyingOption('subscribe')}
                    className="flex w-full items-center justify-between gap-3 p-4 text-start"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          buyingOption === 'subscribe' ? 'border-[#1a1714]' : 'border-[#8c8577]'
                        }`}
                      >
                        {buyingOption === 'subscribe' ? (
                          <span className="h-2.5 w-2.5 rounded-full bg-[#1a1714]" />
                        ) : null}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#1a1714]">
                            {prefersArabicCopy ? 'اشترك ووفّر' : 'Subscribe & save'}
                          </span>
                          <span className="bg-[#56744e] px-2 py-0.5 text-[9px] font-bold text-white">
                            {prefersArabicCopy ? `وفر ${subscribeSavePct}%` : `Save ${subscribeSavePct}%`}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#6e6a64]">
                          {prefersArabicCopy
                            ? 'تخطي أو إيقاف مؤقت أو إلغاء في أي وقت'
                            : 'Skip, pause or cancel anytime'}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-end">
                      <p className="text-[11px] text-[#8c8577] line-through tabular-nums">
                        {compareAtBasePrice} {currencyLabel}
                      </p>
                      <p className="font-heading text-lg font-bold text-[#1a1714] tabular-nums">
                        {subscribeTotal} {currencyLabel}
                      </p>
                    </div>
                  </button>

                  {buyingOption === 'subscribe' ? (
                    <div className="space-y-3 border-t border-[#dfd9cc] px-4 pb-4 pt-3 text-start">
                      <ul className="space-y-1 text-[11px] font-medium text-[#2b2a27]">
                        {(prefersArabicCopy
                          ? [
                              'وفر تلقائياً على كل شحنة دورية',
                              'بدّل ونسّق بين مختلف القطعيات بحرية',
                              'سهولة الإيقاف المؤقت أو الإلغاء بأي وقت',
                            ]
                          : [
                              'Save on every order, automatically',
                              'Mix and match products across the range',
                              'Easy to swap, pause, skip or cancel',
                            ]
                        ).map((perk) => (
                          <li key={perk} className="flex items-center gap-2">
                            <span className="font-bold text-[#4e6b48]">+</span>
                            <span>{perk}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold uppercase tracking-[0.16em] text-[#524e48]">
                          {prefersArabicCopy ? 'التوصيل' : 'DELIVERY'}
                        </label>
                        <select
                          value={deliveryCadence}
                          onChange={(e) => setDeliveryCadence(e.target.value)}
                          className="h-10 w-full border border-[#cfc9bc] bg-white px-3 text-xs font-bold text-[#1a1714] outline-none focus:border-[#464e32]"
                        >
                          {(prefersArabicCopy
                            ? ['كل أسبوع', 'كل أسبوعين', 'كل 3 أسابيع', 'كل 4 أسابيع', 'كل 8 أسابيع']
                            : ['Every 1 Week', 'Every 2 Weeks', 'Every 3 Weeks', 'Every 4 Weeks', 'Every 8 Weeks']
                          ).map((cadence) => (
                            <option key={cadence} value={cadence}>
                              {cadence}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Total Row */}
              <div className="flex items-baseline justify-between pt-2">
                <span className="text-xs font-medium text-[#524e48]">
                  {prefersArabicCopy ? 'الإجمالي' : 'Total'}
                </span>
                <div className="flex items-baseline gap-2.5">
                  <span className="text-sm text-[#8c8577] line-through tabular-nums">
                    {compareAtBasePrice} {currencyLabel}
                  </span>
                  <span className="font-heading text-2xl font-bold text-[#1a1714] tabular-nums md:text-[26px]">
                    {calculatedTotal} {currencyLabel}
                  </span>
                </div>
              </div>

              {/* Quantity Stepper + Full-Width Olive CTA */}
              <div className="flex items-stretch gap-3">
                <div className="flex h-12 w-28 shrink-0 items-center justify-between border border-[#d5d1c7] bg-white px-1">
                  <button
                    type="button"
                    onClick={() => setPackQuantity((q) => Math.max(1, q - 1))}
                    disabled={packQuantity <= 1}
                    aria-label={prefersArabicCopy ? 'تقليل الكمية' : 'Decrease quantity'}
                    className="inline-flex h-10 w-8 items-center justify-center text-[#1c1c1c] transition-colors hover:bg-[#f4efe6] disabled:opacity-30"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="text-sm font-bold text-[#1c1c1c] tabular-nums">{packQuantity}</span>
                  <button
                    type="button"
                    onClick={() => setPackQuantity((q) => q + 1)}
                    aria-label={prefersArabicCopy ? 'زيادة الكمية' : 'Increase quantity'}
                    className="inline-flex h-10 w-8 items-center justify-center text-[#1c1c1c] transition-colors hover:bg-[#f4efe6]"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleAddToCart}
                  className="flex h-12 flex-1 items-center justify-center bg-[#464e32] px-6 text-xs font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#56603d]"
                >
                  {calculatedTotal} {currencyLabel} | {prefersArabicCopy ? 'أضف للسلة' : 'ADD TO CART'}
                </button>
              </div>

              {/* Flexible Payment Logos Row */}
              <div className="space-y-2 pt-1 text-center">
                <p className="text-[11px] font-medium text-[#524e48]">
                  {prefersArabicCopy ? 'طرق دفع مرنة ومتعددة الآن:' : 'Now with more flexible ways to pay:'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {[
                    { name: 'Klarna', bg: 'bg-[#ffb3c7] text-[#111]' },
                    { name: 'PayPal', bg: 'bg-[#f4f7fb] text-[#003087] border border-[#dce3ee]' },
                    { name: 'VISA', bg: 'bg-[#1a1f71] text-white' },
                    { name: 'Mastercard', bg: 'bg-[#222] text-[#ff5f00]' },
                    { name: 'Apple Pay', bg: 'bg-white text-[#111] border border-[#d4d0c7]' },
                    { name: 'G Pay', bg: 'bg-white text-[#3c4043] border border-[#d4d0c7]' },
                    { name: 'AMEX', bg: 'bg-[#006fcf] text-white' },
                    { name: prefersArabicCopy ? 'ميزة' : 'Meeza', bg: 'bg-[#5c2d91] text-white' },
                  ].map((badge) => (
                    <span
                      key={badge.name}
                      className={`inline-flex h-6 items-center justify-center rounded-[2px] px-2 text-[9px] font-black tracking-tight shadow-[0_1px_1px_rgba(0,0,0,0.06)] ${badge.bg}`}
                    >
                      {badge.name}
                    </span>
                  ))}
                </div>
              </div>

              {/* 2 Warm Beige Delivery Tiles */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="flex flex-col items-center justify-center gap-1.5 bg-[#e9e4d8] px-4 py-4 text-center">
                  <Truck size={18} strokeWidth={1.6} className="text-[#2b2a27]" />
                  <p className="text-xs font-bold text-[#1a1714]">
                    {prefersArabicCopy ? 'توصيل مجاني فوق 1500 ج.م' : 'Free over 1500 EGP'}
                  </p>
                </div>
                <div className="flex flex-col items-center justify-center gap-1.5 bg-[#e9e4d8] px-4 py-4 text-center">
                  <ThermometerSnowflake size={18} strokeWidth={1.6} className="text-[#2b2a27]" />
                  <p className="text-xs font-bold text-[#1a1714]">
                    {prefersArabicCopy ? 'يصل مبرداً (4° م)' : 'Arrives chilled'}
                  </p>
                </div>
              </div>

              {/* 2 Independent Multi-Open Buybox Accordions */}
              <div className="divide-y divide-[#e6e1d6] border-y border-[#e6e1d6]">
                {lightAccordions.map((item) => {
                  const isOpen = Boolean(openLightAccordions[item.id]);
                  return (
                    <div key={item.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenLightAccordions((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                        }
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between py-4 text-start transition-colors hover:text-[#464e32]"
                      >
                        <span className="font-heading text-sm font-bold text-[#1a1714]">
                          {item.title}
                        </span>
                        <span className="text-[#4f4b45]">
                          {isOpen ? <Minus size={15} /> : <Plus size={15} />}
                        </span>
                      </button>
                      {isOpen ? (
                        <p className="pb-4 text-start text-xs leading-relaxed text-[#524e48]">
                          {item.body}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Section 1 (Product Description + Good To Know) & Section 2 (Dark "Perfection" Carousel) */}
        <OrganicPdpStoryMiddle product={product} prefersArabicCopy={prefersArabicCopy} />
      </section>
    );
  }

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
                      : 'Season Sale · Free chilled delivery on orders over 1500 EGP'}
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
                    {prefersArabicCopy ? 'توصيل مجاني فوق 1500 ج.م' : 'Free Delivery Over 1500 EGP'}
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
