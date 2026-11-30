import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Truck, ShieldCheck, ThermometerSnowflake, Scale, Scissors, PackageCheck, Flame, MessageSquare, Plus, Minus, Info } from 'lucide-react';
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
    bgToken === '0 0% 100%'
  );

  const isDark = !isLight && Boolean(
    theme?.id?.startsWith('tpl-06') ||
    theme?.id?.includes('noir') ||
    theme?.id?.includes('butcher') ||
    bgToken.includes('24 10%') ||
    bgToken.includes('0 0% 0%')
  );

  const [butcherWeight, setButcherWeight] = useState<number>(1);
  const [packQuantity, setPackQuantity] = useState<number>(1);
  const [butcherPrep, setButcherPrep] = useState<Record<string, string>>({
    cut: prefersArabicCopy ? 'مكعبات كباب حلة (وسط 3 سم)' : 'Cubes (3cm)',
    fat: prefersArabicCopy ? 'وسط متوازن (النسبة المثالية للطعم)' : 'Regular (Balanced)',
    bone: prefersArabicCopy ? 'مشفى صافي خالي من العظم' : 'Boneless',
    packaging: prefersArabicCopy ? 'تغليف فاكيوم مفرغ من الهواء' : 'Vacuum Sealed',
    marination: prefersArabicCopy ? 'طازة بلدي سادة بدون تتبيل' : 'Fresh Plain',
  });
  const [customNotes, setCustomNotes] = useState<string>('');

  if (!product) return null;

  const numericPrice = typeof product.price === 'number' && !isNaN(product.price) && product.price > 0
    ? product.price
    : parseFloat(String(displayPrice).replace(/[^\d.]/g, '')) || 385;

  const calculatedTotal = useMemo(() => {
    const raw = numericPrice * butcherWeight * packQuantity;
    return Math.round(raw);
  }, [numericPrice, butcherWeight, packQuantity]);

  const butcherBadge = prefersArabicCopy ? 'بلدي فاخر • ذبح يومي معتمد' : 'PRIME GRADE • DAILY FRESH';
  const pricePerKgLabel = prefersArabicCopy ? 'السعر للكيلو' : 'Price per KG';
  const weightSelectorLabel = prefersArabicCopy ? 'اختر الوزن المطلوب للقطعية' : 'Select Desired Weight';
  const prepRoomLabel = prefersArabicCopy ? 'تجهيز وتقطيع الطلب (معمل الجزارة)' : 'Prep Room & Cutting Specifications';
  const butcherBuyCta = prefersArabicCopy ? 'أضف اللحمة بالتقطيع المختار للسلة' : 'Add Custom Cut to Order';

  const primaryImage =
    (Array.isArray(product.images) && product.images[0]) ||
    (product as any).imageUrl ||
    (product as any).image ||
    'https://images.unsplash.com/photo-1544025162-d76694265947?w=800&q=80';

  const weightOptions = [
    { value: 0.5, label: prefersArabicCopy ? '0.5 كجم' : '0.5 KG', serves: prefersArabicCopy ? 'يكفي 1-2 فرد' : 'Serves 1-2' },
    { value: 1, label: prefersArabicCopy ? '1 كجم' : '1 KG', serves: prefersArabicCopy ? 'يكفي 3-4 أفراد • الأكثر طلباً' : 'Serves 3-4 • Butcher Pick', recommended: true },
    { value: 1.5, label: prefersArabicCopy ? '1.5 كجم' : '1.5 KG', serves: prefersArabicCopy ? 'يكفي 5-6 أفراد' : 'Serves 5-6' },
    { value: 2, label: prefersArabicCopy ? '2 كجم' : '2 KG', serves: prefersArabicCopy ? 'يكفي 7-8 أفراد' : 'Serves 7-8' },
    { value: 5, label: prefersArabicCopy ? '5 كجم' : '5 KG', serves: prefersArabicCopy ? 'باقة عزومات 15+ فرد' : 'Party / Feast 15+' },
  ];

  return (
    <section className={`w-full scroll-mt-20 py-8 ${isLight ? 'bg-[#faf8f5] text-[#1c1c1c]' : isDark ? 'bg-[#0b0908] text-[#f4ead8]' : 'bg-[#f9f5f2] text-[#2c1214]'}`}>
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        {/* Breadcrumb */}
        <nav className={`mb-8 flex flex-wrap items-center gap-3 text-[11px] font-black uppercase tracking-[0.2em] ${isLight ? 'text-[#6e6a64]' : isDark ? 'text-[#b7ab9c]' : 'text-[#3f0c0d]/60'}`}>
          <Link to={homePath} className={`transition-colors ${isLight ? 'hover:text-[#3e4f3a]' : isDark ? 'hover:text-[#d7b674]' : 'hover:text-[#3f0c0d]'}`}>{breadcrumbHomeLabel}</Link>
          <span className={`h-1 w-1 rounded-full ${isLight ? 'bg-[#3e4f3a]' : 'bg-[#c5a059]'}`} />
          <Link to={shopPath} className={`transition-colors ${isLight ? 'hover:text-[#3e4f3a]' : isDark ? 'hover:text-[#d7b674]' : 'hover:text-[#3f0c0d]'}`}>{breadcrumbShopLabel}</Link>
          <span className={`h-1 w-1 rounded-full ${isLight ? 'bg-[#3e4f3a]' : 'bg-[#c5a059]'}`} />
          <span className={`${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#3f0c0d]'}`}>{product.name}</span>
        </nav>

        <div className="grid gap-10 lg:grid-cols-12">
          {/* Left Column: Visual Gallery & Butcher Specs (5 cols) */}
          <div className="space-y-6 lg:col-span-5">
            <div className={`relative overflow-hidden rounded-2xl border p-2 shadow-sm ${isLight ? 'border-[#e5e3dc] bg-white' : isDark ? 'border-[#37312c] bg-[#15110f] shadow-2xl' : 'border-[#efe1da] bg-white shadow-2xl'}`}>
              <div className="absolute start-5 top-5 z-10">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[10px] font-black uppercase tracking-[0.2em] shadow-md backdrop-blur-md ${isLight ? 'bg-[#3e4f3a] text-white border-none' : 'border border-[#8b6b3e] bg-[#0e0a0a]/90 text-[#d7b674]'}`}>
                  <ShieldCheck size={13} className={isLight ? 'text-white' : 'text-[#d7b674]'} />
                  {butcherBadge}
                </span>
              </div>
              <div className={`aspect-[4/5] overflow-hidden rounded-xl ${isLight ? 'bg-[#faf8f5]' : 'bg-[#15110f]'}`}>
                <img
                  src={buildOptimizedStorefrontImageUrl(primaryImage, { width: 640, quality: 82 })}
                  loading="eager"
                  decoding="async"
                  alt={product.name}
                  className="h-full w-full object-cover transition-transform duration-1000 hover:scale-105"
                />
              </div>
            </div>

            {/* Master Butcher Notes & Cold-Chain Specs */}
            <div className={`rounded-2xl border p-6 backdrop-blur-sm ${isLight ? 'border-[#e5e3dc] bg-white text-[#1c1c1c] shadow-sm' : isDark ? 'border-[#37312c] bg-[#15110f]' : 'border-[#efe1da] bg-white/70'}`}>
              <h3 className={`mb-5 flex items-center gap-2 font-heading text-lg font-black ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#3f0c0d]'}`}>
                <Scale size={18} className={isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'}`} />
                {prefersArabicCopy ? 'مواصفات وضمانات الجزار المعتمد' : 'Master Butcher Specifications'}
              </h3>
              <div className="grid grid-cols-2 gap-4">
                {[
                  { label: prefersArabicCopy ? 'الذبح والإشراف' : 'Slaughter Supervision', value: prefersArabicCopy ? 'حلال تحت إشراف بيطري' : 'Certified Veterinary Halal' },
                  { label: prefersArabicCopy ? 'المصدر والتغذية' : 'Source & Feed', value: prefersArabicCopy ? 'مزارع بلدية أعلاف طبيعية' : 'Local Natural Feed Farms' },
                  { label: prefersArabicCopy ? 'سلسلة التبريد' : 'Cold Chain', value: prefersArabicCopy ? 'توصيل مبرد في 4° مئوية' : 'Refrigerated 4°C Transport' },
                  { label: prefersArabicCopy ? 'الضمان الذهبي' : 'Guarantee', value: prefersArabicCopy ? 'معاينة وفحص قبل الاستلام' : 'Inspect Quality on Arrival' },
                ].map((note) => (
                  <div key={note.label} className={`border-s-2 ps-3 ${isLight ? 'border-[#3e4f3a]' : 'border-[#d7b674]'}`}>
                    <p className={`text-[10px] font-black uppercase tracking-wider ${isLight ? 'text-[#6e6a64]' : isDark ? 'text-[#b7ab9c]' : 'text-[#3f0c0d]/60'}`}>{note.label}</p>
                    <p className={`mt-0.5 text-xs font-bold ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#3f0c0d]'}`}>{note.value}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Storage Advice */}
            <div className={`rounded-2xl border p-5 text-xs ${isLight ? 'border-[#e5e3dc] bg-white text-[#55433c] shadow-sm' : isDark ? 'border-[#37312c] bg-[#12100e] text-[#b7ab9c]' : 'border-[#efe1da] bg-[#fdfbf9] text-[#6d5f55]'}`}>
              <div className="flex items-start gap-3">
                <ThermometerSnowflake size={20} className={`shrink-0 ${isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'}`} />
                <div>
                  <p className={`font-bold ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#3f0c0d]'}`}>
                    {prefersArabicCopy ? 'إرشادات الحفظ والصلاحية:' : 'Storage & Freshness Advisory:'}
                  </p>
                  <p className="mt-1 leading-relaxed">
                    {prefersArabicCopy
                      ? 'صلاحية اللحم في الثلاجة (درجة 4° مئوية) حتى 4 أيام في كيس الفاكيوم المغلق دون فتح، وحتى 6 أشهر في الفريزر (-18° مئوية).'
                      : 'Keep chilled at 4°C for up to 4 days unopened in vacuum pack, or freeze at -18°C for up to 6 months.'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Custom Cutting Console & Buybox (7 cols) */}
          <div className="space-y-6 lg:col-span-7">
            {/* Title & Base Price */}
            <div className="space-y-3">
              <span className={`inline-block border-b pb-1 text-[11px] font-black uppercase tracking-[0.25em] ${isLight ? 'border-[#b68a58] text-[#b68a58]' : 'border-[#d7b674] text-[#d7b674]'}`}>
                {product.category?.name || (prefersArabicCopy ? 'قطعيات طازجة' : 'Fresh Prime Cut')}
              </span>
              <h1 className={`font-heading text-3xl font-black tracking-tight md:text-5xl ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#2c1214]'}`}>
                {product.name}
              </h1>
              <div className="flex flex-wrap items-baseline gap-3 pt-1">
                <div className="flex items-baseline gap-2">
                  <span className={`text-3xl font-black md:text-4xl ${isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'}`}>{displayPrice}</span>
                  <span className={`text-xs font-bold uppercase tracking-wider ${isLight ? 'text-[#6e6a64]' : isDark ? 'text-[#b7ab9c]' : 'text-[#8a6a3c]'}`}>
                    / {prefersArabicCopy ? 'كيلوجرام' : 'KG'}
                  </span>
                </div>
                {originalPrice && (
                  <span className={`text-lg line-through ${isLight ? 'text-black/30' : isDark ? 'text-[#706456]' : 'text-black/30'}`}>
                    {originalPrice}
                  </span>
                )}
              </div>
            </div>

            {/* Description */}
            <div className={`text-sm leading-relaxed ${isLight ? 'text-[#4a4a4a]' : isDark ? 'text-[#d6cbbb]' : 'text-[#55433c]'}`}>
              <ProductDescription safeDescription={safeDescription} emptyText={descriptionPreviewText} />
            </div>

            {/* Interactive Butcher Prep Console */}
            <div className={`space-y-6 rounded-2xl border p-6 md:p-8 shadow-sm ${isLight ? 'border-[#e5e3dc] bg-white text-[#1c1c1c]' : isDark ? 'border-[#37312c] bg-[#12100e]' : 'border-[#dfd0c5] bg-[#2a0809] text-white'}`}>
              
              {/* 1. Weight Selector with Servings */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className={`text-xs font-black uppercase tracking-[0.2em] ${isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'}`}>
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
                        className={`group relative flex flex-col items-center justify-center rounded-xl border-2 p-3 text-center transition-all ${
                          isSelected
                            ? isLight
                              ? 'border-[#3e4f3a] bg-[#3e4f3a] text-white shadow-md'
                              : 'border-[#d7b674] bg-[#d7b674] text-[#12100e] shadow-lg'
                            : isLight
                              ? 'border-[#dcd9d0] bg-[#faf8f5] text-[#1c1c1c] hover:border-[#3e4f3a]/50'
                              : isDark
                                ? 'border-[#37312c] bg-[#181311] text-[#f4ead8] hover:border-[#8b6b3e]'
                                : 'border-white/10 bg-white/5 text-white hover:border-[#d7b674]/50'
                        }`}
                      >
                        <span className="text-base font-black">{opt.label}</span>
                        <span className={`text-[9px] font-bold ${isSelected ? (isLight ? 'text-white/80' : 'text-[#120d0e]/80') : (isLight ? 'text-[#6e6a64]' : 'text-[#b7ab9c]')}`}>
                          {opt.value < 1 ? 'نصف كيلو' : `${opt.value} ك`}
                        </span>
                        {opt.recommended && (
                          <span className={`absolute -top-2.5 rounded-full px-2 py-0.5 text-[8px] font-black text-white shadow ${isLight ? 'bg-[#b68a58]' : 'bg-[#7a131d]'}`}>
                            الأكثر طلباً
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={`h-px ${isLight ? 'bg-[#e5e3dc]' : isDark ? 'bg-[#37312c]' : 'bg-white/10'}`} />

              {/* 2. Granular Cutting Style & Fat Level */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Scissors size={15} className={isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'} />
                  <label className="text-xs font-black uppercase tracking-[0.2em] text-[#d7b674]">
                    2. {prepRoomLabel}
                  </label>
                </div>
                
                <div className="grid gap-5 sm:grid-cols-2">
                  {/* Cutting Style */}
                  <div className="space-y-2">
                    <label className={`text-[11px] font-bold ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#b7ab9c]' : 'text-white/80'}`}>
                      {prefersArabicCopy ? 'طريقة التقطيع المخصصة:' : 'Cutting Style:'}
                    </label>
                    <select
                      value={butcherPrep['cut']}
                      onChange={(e) => setButcherPrep((prev) => ({ ...prev, cut: e.target.value }))}
                      className={`min-h-[46px] w-full rounded-xl border px-3 py-2 text-xs font-bold outline-none transition-colors ${
                        isLight
                          ? 'border-[#dcd9d0] bg-[#faf8f5] text-[#1c1c1c] focus:border-[#3e4f3a]'
                          : isDark
                            ? 'border-[#37312c] bg-[#181311] text-[#f4ead8] focus:border-[#d7b674]'
                            : 'border-white/15 bg-white/10 text-white focus:border-[#d7b674]'
                      }`}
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
                        <option key={c} value={c} className={isLight ? 'bg-white text-[#1c1c1c]' : 'bg-[#12100e] text-[#f4ead8]'}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Fat Level */}
                  <div className="space-y-2">
                    <label className={`text-[11px] font-bold ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#b7ab9c]' : 'text-white/80'}`}>
                      {prefersArabicCopy ? 'نسبة الدهن والدسم:' : 'Fat & Trim Level:'}
                    </label>
                    <select
                      value={butcherPrep['fat']}
                      onChange={(e) => setButcherPrep((prev) => ({ ...prev, fat: e.target.value }))}
                      className={`min-h-[46px] w-full rounded-xl border px-3 py-2 text-xs font-bold outline-none transition-colors ${
                        isLight
                          ? 'border-[#dcd9d0] bg-[#faf8f5] text-[#1c1c1c] focus:border-[#3e4f3a]'
                          : isDark
                            ? 'border-[#37312c] bg-[#181311] text-[#f4ead8] focus:border-[#d7b674]'
                            : 'border-white/15 bg-white/10 text-white focus:border-[#d7b674]'
                      }`}
                    >
                      {[
                        'أحمر صافي (خالي من الدهن تماماً)',
                        'وسط متوازن (النسبة المثالية للطعم)',
                        'بلدي دسم (دسم للمشويات والطواجن)',
                      ].map((f) => (
                        <option key={f} value={f} className={isLight ? 'bg-white text-[#1c1c1c]' : 'bg-[#12100e] text-[#f4ead8]'}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Bone & Packaging */}
                <div className="grid gap-5 sm:grid-cols-2 pt-2">
                  {/* Bone Option */}
                  <div className="space-y-2">
                    <label className={`text-[11px] font-bold ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#b7ab9c]' : 'text-white/80'}`}>
                      {prefersArabicCopy ? 'خيار العظم والتشفية:' : 'Bone / Deboning:'}
                    </label>
                    <select
                      value={butcherPrep['bone']}
                      onChange={(e) => setButcherPrep((prev) => ({ ...prev, bone: e.target.value }))}
                      className={`min-h-[46px] w-full rounded-xl border px-3 py-2 text-xs font-bold outline-none transition-colors ${
                        isLight
                          ? 'border-[#dcd9d0] bg-[#faf8f5] text-[#1c1c1c] focus:border-[#3e4f3a]'
                          : isDark
                            ? 'border-[#37312c] bg-[#181311] text-[#f4ead8] focus:border-[#d7b674]'
                            : 'border-white/15 bg-white/10 text-white focus:border-[#d7b674]'
                      }`}
                    >
                      {[
                        'مشفى صافي خالي من العظم',
                        'بالعظم للشوربة والصلصات',
                      ].map((b) => (
                        <option key={b} value={b} className={isLight ? 'bg-white text-[#1c1c1c]' : 'bg-[#12100e] text-[#f4ead8]'}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Packaging Option */}
                  <div className="space-y-2">
                    <label className={`text-[11px] font-bold ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#b7ab9c]' : 'text-white/80'}`}>
                      {prefersArabicCopy ? 'طريقة التغليف والحفظ:' : 'Packaging Method:'}
                    </label>
                    <select
                      value={butcherPrep['packaging']}
                      onChange={(e) => setButcherPrep((prev) => ({ ...prev, packaging: e.target.value }))}
                      className={`min-h-[46px] w-full rounded-xl border px-3 py-2 text-xs font-bold outline-none transition-colors ${
                        isLight
                          ? 'border-[#dcd9d0] bg-[#faf8f5] text-[#1c1c1c] focus:border-[#3e4f3a]'
                          : isDark
                            ? 'border-[#37312c] bg-[#181311] text-[#f4ead8] focus:border-[#d7b674]'
                            : 'border-white/15 bg-white/10 text-white focus:border-[#d7b674]'
                      }`}
                    >
                      {[
                        'تغليف فاكيوم مفرغ من الهواء (معقم)',
                        'تقسيم وجبات (كل 500 جم بكيس منفصل)',
                        'أطباق فوم استرتش مبردة',
                        'تغليف فريزر سميك للتجميد المباشر',
                      ].map((p) => (
                        <option key={p} value={p} className={isLight ? 'bg-white text-[#1c1c1c]' : 'bg-[#12100e] text-[#f4ead8]'}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Marination Option */}
                <div className="space-y-2 pt-2">
                  <label className={`text-[11px] font-bold ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#b7ab9c]' : 'text-white/80'}`}>
                    {prefersArabicCopy ? 'التتبيل والتجهيز المسبق:' : 'Marination & Seasoning:'}
                  </label>
                  <select
                    value={butcherPrep['marination']}
                    onChange={(e) => setButcherPrep((prev) => ({ ...prev, marination: e.target.value }))}
                    className={`min-h-[46px] w-full rounded-xl border px-3 py-2 text-xs font-bold outline-none transition-colors ${
                      isDark
                        ? 'border-[#37312c] bg-[#181311] text-[#f4ead8] focus:border-[#d7b674]'
                        : 'border-white/15 bg-white/10 text-white focus:border-[#d7b674]'
                    }`}
                  >
                    {[
                      'طازة بلدي سادة بدون أي إضافات',
                      'متبل بخلطة الشواء والباربيكيو الفاخرة',
                      'متبل بماء البصل والفلفل الأسود والبهارات السبعة',
                      'خلطة كفتة وحاتي بلدي جاهزة للشوي',
                    ].map((m) => (
                      <option key={m} value={m} className={isLight ? 'bg-white text-[#1c1c1c]' : 'bg-[#12100e] text-[#f4ead8]'}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className={`h-px ${isLight ? 'bg-[#e5e3dc]' : isDark ? 'bg-[#37312c]' : 'bg-white/10'}`} />

              {/* 3. Customer Butcher Notes Box */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <MessageSquare size={14} className={isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'} />
                  <label className="text-xs font-black uppercase tracking-[0.2em] text-[#d7b674]">
                    3. {prefersArabicCopy ? 'ملاحظات خاصة للمعلم الجزار (اختياري)' : 'Custom Notes for Master Butcher (Optional)'}
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  placeholder={prefersArabicCopy ? 'مثال: تقطيع مكعبات صغيرة للأطفال، إزالة كل الدهن، تجهيز للشوي فوراً...' : 'e.g. Extra lean, small cubes for kids, ready for grill...'}
                  className={`w-full rounded-xl border p-3 text-xs outline-none transition-colors ${
                    isLight
                      ? 'border-[#dcd9d0] bg-[#faf8f5] text-[#1c1c1c] placeholder-[#999] focus:border-[#3e4f3a]'
                      : isDark
                        ? 'border-[#37312c] bg-[#181311] text-[#f4ead8] placeholder-[#706456] focus:border-[#d7b674]'
                        : 'border-white/15 bg-white/10 text-white placeholder-white/40 focus:border-[#d7b674]'
                  }`}
                />
              </div>

              {/* 4. Quantity Stepper & Calculated Total Price */}
              <div className={`rounded-xl border p-4 ${isLight ? 'border-[#e5e3dc] bg-[#faf8f5]' : isDark ? 'border-[#37312c] bg-[#0c0a09]' : 'border-white/10 bg-black/20'}`}>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  {/* Stepper */}
                  <div className="flex items-center gap-3">
                    <span className={`text-xs font-bold ${isDark ? 'text-[#b7ab9c]' : 'text-white/70'}`}>
                      {prefersArabicCopy ? 'عدد الباقات:' : 'Quantity:'}
                    </span>
                    <div className={`flex items-center rounded-lg border ${isLight ? 'border-[#dcd9d0] bg-white' : 'border-[#37312c] bg-[#15110f]'}`}>
                      <button
                        type="button"
                        onClick={() => setPackQuantity((q) => Math.max(1, q - 1))}
                        disabled={packQuantity <= 1}
                        className={`p-2 hover:bg-black/5 disabled:opacity-30 ${isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'}`}
                      >
                        <Minus size={14} />
                      </button>
                      <span className={`min-w-[2rem] text-center text-sm font-black ${isLight ? 'text-[#1c1c1c]' : 'text-[#fff7e8]'}`}>
                        {packQuantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPackQuantity((q) => q + 1)}
                        className={`p-2 hover:bg-black/5 ${isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'}`}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Calculated Price */}
                  <div className="flex flex-col text-end">
                    <span className={`text-[10px] font-black uppercase tracking-wider ${isLight ? 'text-[#6e6a64]' : isDark ? 'text-[#b7ab9c]' : 'text-white/60'}`}>
                      {prefersArabicCopy ? `إجمالي التكلفة (${butcherWeight * packQuantity} كجم):` : `Total (${butcherWeight * packQuantity} KG):`}
                    </span>
                    <span className={`text-2xl font-black ${isLight ? 'text-[#3e4f3a]' : 'text-[#d7b674]'}`}>
                      {calculatedTotal} {prefersArabicCopy ? 'ج.م' : 'EGP'}
                    </span>
                  </div>
                </div>

                {/* Add To Cart CTA */}
                <button
                  type="button"
                  onClick={handleAddToCart}
                  className={`mt-4 group relative h-14 w-full overflow-hidden rounded-xl text-base font-black shadow-xl transition-all active:scale-[0.99] ${isLight ? 'border-none bg-[#3e4f3a] text-white hover:bg-[#4a5b44]' : 'border border-[#8f1d2b] bg-[#7a131d] text-[#fff4dc] hover:bg-[#9a1d2a]'}`}
                >
                  <span className="relative z-10 flex items-center justify-center gap-2">
                    <PackageCheck size={18} />
                    {butcherBuyCta}
                  </span>
                  <div className="absolute inset-0 -translate-x-full bg-white/10 transition-transform group-hover:translate-x-0" />
                </button>
              </div>

            </div>

            {/* Delivery Guarantee Pill */}
            <div className={`flex items-center gap-4 rounded-xl border p-4 ${isLight ? 'border-[#e5e3dc] bg-white text-[#1c1c1c]' : isDark ? 'border-[#37312c] bg-[#15110f]' : 'border-[#efe1da] bg-white'}`}>
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${isLight ? 'bg-[#3e4f3a]/10 text-[#3e4f3a]' : 'border border-[#8b6b3e]/40 bg-[#080706] text-[#d7b674]'}`}>
                <Truck size={20} />
              </div>
              <div className="text-xs">
                <p className={`font-black ${isLight ? 'text-[#1c1c1c]' : isDark ? 'text-[#fff7e8]' : 'text-[#3f0c0d]'}`}>
                  {prefersArabicCopy ? 'توصيل مبرد في سيارات مجهزة 4° مئوية' : 'Refrigerated Cold-Chain Delivery 4°C'}
                </p>
                <p className={`mt-0.5 ${isLight ? 'text-[#6e6a64]' : isDark ? 'text-[#b7ab9c]' : 'text-[#6d5f55]'}`}>
                  {prefersArabicCopy
                    ? 'طلبك يوصلك مفرغ من الهواء ومعقم مع حق فحص طراوة ولون اللحم قبل الاستلام والدفع.'
                    : 'Arrives vacuum sealed and fresh with right of inspection before payment.'}
                </p>
              </div>
            </div>

          </div>
        </div>
      </div>
    </section>
  );
};

export default ButcherAtelierBuybox;
