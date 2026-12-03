import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Minus,
  Globe,
  Sprout,
  Heart,
  Users,
  Clock,
  Utensils,
  Package,
  Calendar,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import type { Product } from '../../../hooks/useProducts';
import { buildStorefrontPath } from '../../../utils/paths';

/**
 * Horizontal Category Pills Rail matching Organic Butchery ("SHOP CHRISTMAS BY CATEGORY")
 * with circular < > navigation arrows and black active pill.
 */
export const OrganicCategoryPillsRail: React.FC<{
  prefersArabicCopy: boolean;
  eyebrow?: string;
}> = ({ prefersArabicCopy, eyebrow }) => {
  const location = useLocation();
  const [activeKey, setActiveKey] = useState<string>('broth');

  const categoryPills = [
    { key: 'centrepieces', label: prefersArabicCopy ? 'مختارات العزومات' : 'Seasonal Centrepieces', to: '/shop?category=butchery-specials' },
    { key: 'boxes', label: prefersArabicCopy ? 'بوكسات اللحوم' : 'Organic Meat Boxes', to: '/collections' },
    { key: 'poultry', label: prefersArabicCopy ? 'دواجن وبط حرة' : 'Turkey, Duck & Free-Range', to: '/shop?category=poultry' },
    { key: 'beef', label: prefersArabicCopy ? 'لحوم بقري' : 'Beef', to: '/shop?category=beef' },
    { key: 'lamb', label: prefersArabicCopy ? 'ضأن وبرقي' : 'Lamb', to: '/shop?category=lamb' },
    { key: 'minced', label: prefersArabicCopy ? 'مفروم وتجهيزات' : 'Mince & Prepared', to: '/shop?category=minced-beef' },
    { key: 'steaks', label: prefersArabicCopy ? 'ستيك وشواء' : 'Steaks & Grill', to: '/shop?category=ribeye' },
    { key: 'specials', label: prefersArabicCopy ? 'سجق ومشويات' : 'Sausages & Trimmings', to: '/shop?category=butchery-specials' },
    { key: 'broth', label: prefersArabicCopy ? 'شوربة العظم والمرق' : 'Broth, Gravy & Jus', to: '/shop?category=broth' },
  ];

  const activeIdx = Math.max(0, categoryPills.findIndex((p) => p.key === activeKey));

  const stepActive = (delta: number) => {
    const nextIdx = (activeIdx + delta + categoryPills.length) % categoryPills.length;
    setActiveKey(categoryPills[nextIdx]!.key);
  };

  return (
    <div className="mx-auto max-w-[1160px] px-4 pb-10 text-center">
      <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.22em] text-[#7a6b55]">
        {eyebrow || (prefersArabicCopy ? 'تسوق حسب التصنيف العضوي' : 'SHOP BY CATEGORY')}
      </p>
      <div className="flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => stepActive(-1)}
          aria-label={prefersArabicCopy ? 'التصنيف السابق' : 'Previous category'}
          className="hidden sm:inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#dfd9cc] bg-white text-[#524e48] transition-colors hover:border-[#1c1c1c] hover:text-[#1c1c1c]"
        >
          {prefersArabicCopy ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
        </button>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {categoryPills.map((pill) => {
            const isSelected = activeKey === pill.key;
            return (
              <Link
                key={pill.key}
                to={buildStorefrontPath(location.pathname, pill.to, location.search)}
                onClick={() => setActiveKey(pill.key)}
                className={`inline-flex items-center rounded-full border px-3.5 py-1.5 text-[11px] font-bold transition-all ${
                  isSelected
                    ? 'border-[#1c1c1c] bg-[#1c1c1c] text-white shadow-sm ring-2 ring-[#1c1c1c]/20'
                    : 'border-[#dcd6c8] bg-white text-[#2b2a27] hover:border-[#464e32] hover:text-[#1c1c1c]'
                }`}
              >
                {pill.label}
              </Link>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => stepActive(1)}
          aria-label={prefersArabicCopy ? 'التصنيف التالي' : 'Next category'}
          className="hidden sm:inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#dfd9cc] bg-white text-[#524e48] transition-colors hover:border-[#1c1c1c] hover:text-[#1c1c1c]"
        >
          {prefersArabicCopy ? <ChevronLeft size={13} /> : <ChevronRight size={13} />}
        </button>
      </div>
    </div>
  );
};

export const OrganicCategoryPillsBand: React.FC<{
  prefersArabicCopy: boolean;
  eyebrow?: string;
}> = ({ prefersArabicCopy, eyebrow }) => (
  <section className="w-full border-b border-[#e5dfd2] bg-[#f4f1ea] pt-4">
    <OrganicCategoryPillsRail prefersArabicCopy={prefersArabicCopy} eyebrow={eyebrow} />
  </section>
);

export const OrganicRecipesSection: React.FC<{
  prefersArabicCopy: boolean;
  shopPath?: string;
}> = ({ prefersArabicCopy, shopPath = '/shop' }) => {
  const recipesList = [
    {
      title: prefersArabicCopy ? 'هوت دوج السجق البلدي المشوي بالبصل المكرمل' : 'Bacon-Wrapped Cumberland Hot Dogs',
      serves: prefersArabicCopy ? 'يكفي 6–8 أفراد' : 'Serves 6 to 8',
      time: prefersArabicCopy ? 'ساعة واحدة' : '1 hour total',
      image: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=300&q=80',
    },
    {
      title: prefersArabicCopy ? 'طاجن البريسكت المدخن بالصوص الغني والبهارات' : 'Smoked Brisket Chilli',
      serves: prefersArabicCopy ? 'يكفي 8 أفراد' : 'Serves 8',
      time: prefersArabicCopy ? '3 ساعات ونصف' : '3½ hours total',
      image: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=300&q=80',
    },
    {
      title: prefersArabicCopy ? 'كتف ضاني مطهو ببطء مع أعشاب الروزماري' : 'Slow-Roast Pulled Lamb Shoulder',
      serves: prefersArabicCopy ? 'يكفي 6 أفراد' : 'Serves 6',
      time: prefersArabicCopy ? '4 ساعات ونصف' : '4½ hours total',
      image: 'https://images.unsplash.com/photo-1558030006-450675393462?auto=format&fit=crop&w=300&q=80',
    },
    {
      title: prefersArabicCopy ? 'كفتة الحاتي البلدي المتبلة بالفلفل الأسود والشمر' : 'Herb & Pepper Kofta Skewers',
      serves: prefersArabicCopy ? 'يكفي 12 فرداً' : 'Serves 12',
      time: prefersArabicCopy ? 'ساعة و15 دقيقة' : '1 hr 15 mins total',
      image: 'https://images.unsplash.com/photo-1588347818036-558601350947?w=300&q=80',
    },
  ];

  return (
    <section className="w-full bg-[#f4efe6] py-9 text-[#1c1c1c]">
      <div className="mx-auto max-w-[1440px] px-6 md:px-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div className="text-start">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#8d683b]">
              {prefersArabicCopy ? 'اطبخها باحتراف' : 'COOK IT WELL'}
            </p>
            <h2 className="mt-1.5 font-heading text-3xl font-semibold leading-[1.08] text-[#1a1714] md:text-[38px]" style={{ fontWeight: 600 }}>
              {prefersArabicCopy ? 'وصفات ستحب تحضيرها' : 'Recipes you’ll love creating'}
            </h2>
            <p className="mt-1.5 text-xs text-[#524e48] md:text-sm">
              {prefersArabicCopy
                ? 'وصفات سهلة ومتقنة لأجود قطعيات اللحم البلدي العضوي من مطبخنا لسفرتك.'
                : 'Simple, elegant recipes for the finest organic meat, from gatherings to every day.'}
            </p>
          </div>

          <Link
            to={shopPath}
            className="inline-flex h-12 items-center justify-center bg-[#4a5338] px-6 text-[13px] font-bold uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#586344]"
          >
            {prefersArabicCopy ? 'كل الوصفات ←' : 'ALL RECIPES >'}
          </Link>
        </div>

        <div className="grid gap-8 lg:grid-cols-12">
          <div className="relative overflow-hidden bg-[#1e1b17] lg:col-span-7">
            <img
              src="https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=1000&q=85"
              alt={prefersArabicCopy ? 'وصفة كتف ضاني مطهو ببطء' : 'Slow-roast lamb shoulder'}
              loading="lazy"
              className="h-full min-h-[480px] w-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-6 text-start text-white md:p-8">
              <span className="inline-block bg-black/50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#f3ead8]">
                {prefersArabicCopy ? 'وصفة الجزار' : 'RECIPE'}
              </span>
              <h3 className="mt-3 font-heading text-2xl font-bold leading-snug text-white md:text-[28px]">
                {prefersArabicCopy
                  ? 'طاجن فخذة وريش ضاني مطهو ببطء بالأعشاب والتوابل'
                  : 'Kashmiri Slow-Roast Lamb Shoulder'}
              </h3>
              <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-white/85">
                <span className="inline-flex items-center gap-1.5">
                  <Utensils size={13} />
                  {prefersArabicCopy ? 'يكفي 6 أفراد' : 'Serves 6'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock size={13} />
                  {prefersArabicCopy ? '5 ساعات طهي هادئ وتتبيل' : '5 hrs, plus marinating total'}
                </span>
              </div>
              <Link
                to={shopPath}
                className="mt-5 inline-flex h-10 items-center justify-center bg-[#464e32] px-6 text-xs font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-[#586344]"
              >
                {prefersArabicCopy ? 'عرض الوصفة والمكونات ←' : 'VIEW RECIPE →'}
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-between divide-y divide-[#ece8df] border-y border-[#ece8df] lg:col-span-5">
            {recipesList.map((recipe) => (
              <Link
                key={recipe.title}
                to={shopPath}
                className="group flex items-center justify-between gap-4 py-6 text-start transition-colors hover:bg-[#faf8f5] sm:px-3"
              >
                <div className="flex items-center gap-4">
                  <img
                    src={recipe.image}
                    alt={recipe.title}
                    loading="lazy"
                    className="h-20 w-28 shrink-0 object-cover"
                  />
                  <div>
                    <h4 className="font-heading text-sm font-bold text-[#1a1714] transition-colors group-hover:text-[#464e32] md:text-base">
                      {recipe.title}
                    </h4>
                    <div className="mt-1 flex items-center gap-4 text-[11px] text-[#6e6a64]">
                      <span className="inline-flex items-center gap-1">
                        <Utensils size={11} />
                        {recipe.serves}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock size={11} />
                        {recipe.time}
                      </span>
                    </div>
                  </div>
                </div>
                <span className="shrink-0 text-[#6e6a64] transition-transform group-hover:translate-x-[-4px] group-hover:text-[#1a1714]">
                  {prefersArabicCopy ? <ArrowLeft size={16} /> : <ArrowRight size={16} />}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

/**
 * Categorized Organic Butchery FAQ Block matching the beige/cream grouped table
 * (ORDERING, DELIVERY, STORING & FREEZING, OUR MEAT, SUBSCRIPTIONS) + Category Pills strip.
 */
export const OrganicCategorizedFaqSection: React.FC<{
  prefersArabicCopy: boolean;
  showCategoryPills?: boolean;
  showHeading?: boolean;
}> = ({ prefersArabicCopy, showCategoryPills = true, showHeading = true }) => {
  const [openFaqs, setOpenFaqs] = useState<Record<string, boolean>>({ 'ord-0': false });

  const faqCategories = [
    {
      title: prefersArabicCopy ? 'الطلب والحجز' : 'ORDERING',
      items: [
        {
          id: 'ord-0',
          q: prefersArabicCopy
            ? 'هل يمكنني الطلب الآن لتوصيل العزومات والمناسبات؟'
            : 'Can I place an order now for seasonal delivery?',
          a: prefersArabicCopy
            ? 'نعم بكل سهولة، يمكنك تأكيد طلبك الآن واختيار يوم التوصيل المناسب لك عند إتمام الشراء مع ضمان التقطيع الطازج في صباح يوم التوصيل.'
            : 'Yes, you can reserve your order now and pick your preferred chilled delivery date at checkout.',
        },
        {
          id: 'ord-1',
          q: prefersArabicCopy
            ? 'هل يمكنني إضافة قطعيات أخرى بعد تأكيد الطلب؟'
            : 'Can I add items to my order after placing it?',
          a: prefersArabicCopy
            ? 'يمكنك تعديل طلبك أو إضافة أصناف جديدة عبر التواصل المباشر معنا على واتساب قبل بدء تجهيز الطلب بـ 24 ساعة.'
            : 'Yes, message our butcher team before your cut-off window and we can amend your box.',
        },
        {
          id: 'ord-2',
          q: prefersArabicCopy
            ? 'هل يمكنني تغيير موعد التوصيل بعد إتمام الطلب؟'
            : 'Can I change my delivery date once my order is placed?',
          a: prefersArabicCopy
            ? 'نعم، ما دام الطلب لم يدخل مرحلة التقطيع الصباحي في المعمل يمكنك تعديل التاريخ مجاناً.'
            : 'Yes, just contact customer support prior to dispatch day to reschedule.',
        },
        {
          id: 'ord-3',
          q: prefersArabicCopy
            ? 'هل يمكنني إرسال طلب أو بوكس هدية لشخص آخر؟'
            : 'Can I order a parcel for someone else?',
          a: prefersArabicCopy
            ? 'بالتأكيد! يمكنك إدخال عنوان المستلم ورقمه في صفحة الدفع ليصله البوكس مبرداً ومغلفاً بعناية.'
            : 'Yes — enter the recipient’s delivery details at checkout.',
        },
        {
          id: 'ord-4',
          q: prefersArabicCopy
            ? 'هل تتوفر قسائم وهدايا لعزومات الجزارة العضوية؟'
            : 'Do you offer seasonal gift vouchers?',
          a: prefersArabicCopy
            ? 'نعم تتوفر بوكسات الهدايا وقسائم الشراء، تواصل مع المعلم الجزار لتجهيز الباقة حسب ذوقك.'
            : 'Yes, contact our team or explore Butcher’s Boxes for gifting.',
        },
        {
          id: 'ord-5',
          q: prefersArabicCopy ? 'هل يتاح الاستلام المباشر من المعمل؟' : 'Can I collect?',
          a: prefersArabicCopy
            ? 'نعم، نوفر التوصيل المبرد لباب البيت أو الاستلام بالموعد من معمل التجهيز.'
            : 'Scheduled chilled doorstep delivery and click-and-collect windows are both available.',
        },
      ],
    },
    {
      title: prefersArabicCopy ? 'التوصيل وسلسلة التبريد' : 'DELIVERY',
      items: [
        {
          id: 'del-0',
          q: prefersArabicCopy
            ? 'كيف يتم تغليف وتجهيز طلب اللحوم أثناء التوصيل؟'
            : 'How will my order be packaged?',
          a: prefersArabicCopy
            ? 'كل قطعية تُغلف فاكيوم مفرغ من الهواء وتوضع في صندوق معزول حرارياً مع عبوات جل تبريد تحافظ على درجة 4° مئوية طوال الرحلة.'
            : 'Each cut is vacuum-sealed and packed in an insulated box with chilled gel packs keeping temperature below 4°C.',
        },
        {
          id: 'del-1',
          q: prefersArabicCopy
            ? 'ماذا يحدث إذا لم أكن في المنزل عند وصول المندوب؟'
            : 'What if I’m not home when my delivery arrives?',
          a: prefersArabicCopy
            ? 'يتواصل معك المندوب هاتفياً قبل الوصول بـ 30 دقيقة ويمكن التنسيق لتسليم الطلب في مكان آمن أو لأحد أفراد الأسرة.'
            : 'Our driver calls ahead and insulated packaging stays chilled safely for several hours.',
        },
        {
          id: 'del-2',
          q: prefersArabicCopy
            ? 'تأخر طلبي عن الموعد؛ ماذا أفعل؟'
            : 'My order did not arrive; what should I do?',
          a: prefersArabicCopy
            ? 'تواصل معنا فوراً عبر الواتساب أو الهاتف لمتابعة السيارة المبردة معك لحظة بلحظة.'
            : 'Reach out immediately to our support line so we can track the chilled courier.',
        },
        {
          id: 'del-3',
          q: prefersArabicCopy
            ? 'هل تظل اللحوم آمنة إذا استغرق التوصيل وقتاً إضافياً؟'
            : 'If my delivery is delayed, is it still safe?',
          a: prefersArabicCopy
            ? 'نعم، صناديق التبريد المعزولة بالفاكيوم مصممة للحفاظ على برودة 4° مئوية بأمان تام مع حق الفحص الكامل قبل الدفع.'
            : 'Yes, vacuum sealing plus thermal liners keep everything chilled safely well past standard transit.',
        },
        {
          id: 'del-4',
          q: prefersArabicCopy
            ? 'ماذا لو لم أكن راضياً بنسبة 100% عن طلبي؟'
            : 'What if I am not happy with my order?',
          a: prefersArabicCopy
            ? 'نضمن لك حق المعاينة والفحص الكامل عند الاستلام، وفي حال وجود أي ملاحظة نلتزم بالاستبدال الفوري أو استرداد المبلغ.'
            : 'Inspect your order on arrival — we offer full peace-of-mind replacement or refund.',
        },
      ],
    },
    {
      title: prefersArabicCopy ? 'الحفظ والتخزين والتجميد' : 'STORING & FREEZING',
      items: [
        {
          id: 'store-0',
          q: prefersArabicCopy
            ? 'كيف أحفظ اللحوم الطازجة أو أجمدها بطريقة صحيحة؟'
            : 'How do I store my organic meat?',
          a: prefersArabicCopy
            ? 'يمكن حفظ أكياس الفاكيوم المغلقة في الثلاجة (4° مئوية) من 4 إلى 6 أيام طازجة تماماً، أو حفظها في الفريزر (-18° مئوية) حتى 6 أشهر.'
            : 'Store unopened vacuum packs in your refrigerator below 4°C for 4–6 days, or freeze for up to 6 months.',
        },
        {
          id: 'store-1',
          q: prefersArabicCopy
            ? 'هل اللحوم تصلكم طازجة لم تُجمد من قبل؟'
            : 'Does the meat arrive fresh and never frozen?',
          a: prefersArabicCopy
            ? 'نعم 100% — جميع طلباتنا تُقطع صباح يوم التوصيل وتصلك مبردة ولم تُجمد أبداً، لذا يمكنك تجميدها في منزلك بكل أمان.'
            : 'Yes — cut fresh on the morning of dispatch, arriving chilled and ready for fridge or freezer.',
        },
      ],
    },
  ];

  return (
    <section className="w-full bg-[#f5f2eb] py-9 text-[#1c1c1c]">
      {showCategoryPills ? (
        <OrganicCategoryPillsRail prefersArabicCopy={prefersArabicCopy} />
      ) : null}

      <div className="mx-auto max-w-[920px] px-6">
        {showHeading ? (
          <h2 className="mb-8 text-center font-heading text-3xl font-semibold leading-[1.08] text-[#1a1714] md:text-[38px]" style={{ fontWeight: 600 }}>
            {prefersArabicCopy ? 'الأسئلة الشائعة' : 'FAQs'}
          </h2>
        ) : null}

        <div className="border border-[#e3ddd0] bg-white">
          {faqCategories.map((cat) => (
            <div key={cat.title}>
              <div className="border-b border-[#e3ddd0] bg-[#f2eee4] px-5 py-3 text-start">
                <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#6d6250]">
                  {cat.title}
                </h3>
              </div>
              <div className="divide-y divide-[#ece7db]">
                {cat.items.map((faq) => {
                  const isOpen = Boolean(openFaqs[faq.id]);
                  return (
                    <div key={faq.id} className="px-5">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenFaqs((prev) => ({ ...prev, [faq.id]: !prev[faq.id] }))
                        }
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between py-6 text-start text-[13px] font-semibold text-[#1c1c1c] transition-colors hover:text-[#464e32] md:text-sm"
                      >
                        <span>{faq.q}</span>
                        <span className="shrink-0 text-[#524e48]">
                          {isOpen ? <Minus size={14} /> : <Plus size={14} />}
                        </span>
                      </button>
                      {isOpen && (
                        <p className="pb-4 text-start text-xs leading-6 text-[#524e48] md:text-sm">
                          {faq.a}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

/**
 * Gallery Proof Mosaic rendered directly underneath the primary PDP photo
 * matching The Organic Butchery UK (Trustpilot quote tile, Burgundy Awards tile,
 * and "Butchered to order" box lifestyle tile).
 */
export const OrganicProofMosaic: React.FC<{ prefersArabicCopy: boolean }> = ({
  prefersArabicCopy,
}) => {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        {/* Tile 1: Warm Cream Trustpilot Quote Tile */}
        <div className="flex flex-col items-center justify-between border border-[#e6e0d2] bg-[#f4efe6] p-4 text-center sm:p-5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-center gap-1 text-xs font-bold text-[#1c1c1c]">
              <span className="text-[#00b67a]">★</span>
              <span>Trustpilot</span>
            </div>
            <div className="flex items-center justify-center gap-[2px]" aria-label="Rated Excellent">
              {[0, 1, 2, 3, 4].map((idx) => (
                <span
                  key={idx}
                  className="inline-flex h-4 w-4 items-center justify-center bg-[#00b67a] text-[10px] leading-none text-white"
                >
                  ★
                </span>
              ))}
            </div>
            <p className="text-[10px] font-semibold text-[#524e48]">
              {prefersArabicCopy ? 'تقييم ممتاز' : 'Rated Excellent'}
            </p>
          </div>

          <p className="my-3 font-heading text-sm font-medium leading-snug text-[#1c1c1c] sm:text-[15px]">
            {prefersArabicCopy
              ? '«طعم رائع وطراوة لا مثيل لها... لا نشتري لحوماً من أي مكان آخر الآن.»'
              : '“Juicy, tender, delicious, cooks beautifully. One I’d buy on repeat.”'}
          </p>

          <div className="space-y-1.5">
            <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#6e6a64]">
              {prefersArabicCopy ? 'سميرة ع. · عميلة موثقة' : 'PATRICIA · VERIFIED CUSTOMER'}
            </p>
            <p className="font-heading text-[10px] font-black tracking-[0.14em] text-[#1c1c1c]">
              THE ORGANIC BUTCHERY
            </p>
          </div>
        </div>

        {/* Tile 2: Deep Burgundy Awards Collage Tile */}
        <div className="flex flex-col items-center justify-between bg-[#4a1424] p-4 text-center text-white sm:p-5">
          <p className="font-heading text-[10px] font-bold uppercase tracking-[0.18em] text-[#f3ead8]">
            THE ORGANIC BUTCHERY
          </p>

          <h4 className="my-2 font-heading text-sm font-bold leading-snug text-white sm:text-base">
            {prefersArabicCopy ? 'حائزون على جوائز التميز عاماً بعد عام' : 'Award-winning, year after year'}
          </h4>

          {/* 7 Circular Award Seals Grid */}
          <div className="my-2 flex flex-wrap items-center justify-center gap-1.5">
            {[
              { top: 'BEST ONLINE', bottom: '2022/23', bg: 'bg-[#7c9b3e] text-white' },
              { top: 'TASTE WEST', bottom: 'GOLD', bg: 'bg-[#d4a843] text-[#1c1c1c]' },
              { top: 'TASTE WEST', bottom: 'GOLD', bg: 'bg-[#2a5c8d] text-white' },
              { top: 'TASTE WEST', bottom: 'GOLD', bg: 'bg-[#d4a843] text-[#1c1c1c]' },
              { top: 'great taste', bottom: '★★★', bg: 'bg-[#111111] text-white' },
              { top: 'great taste', bottom: '★★', bg: 'bg-[#111111] text-white' },
              { top: 'great taste', bottom: '★★★', bg: 'bg-[#111111] text-white' },
            ].map((seal, idx) => (
              <div
                key={idx}
                className={`flex h-9 w-9 flex-col items-center justify-center rounded-full border border-white/60 text-center leading-none shadow-sm ${seal.bg}`}
              >
                <span className="text-[6px] font-black tracking-tight">{seal.top}</span>
                <span className="mt-0.5 text-[7px] font-bold text-[#e6b83b]">{seal.bottom}</span>
              </div>
            ))}
          </div>

          <p className="text-[10px] font-medium text-[#e9dce0]">
            {prefersArabicCopy ? 'شهادة التوثيق العضوي المعتمدة' : 'Soil Association certified organic'}
          </p>
        </div>
      </div>

      {/* Tile 3: Full-Width Delivery Box Photo + Dark Espresso Bar */}
      <div className="overflow-hidden border border-[#e5e1d8] bg-[#26211b] text-white">
        <div className="relative h-48 w-full overflow-hidden bg-[#1e1914]">
          <img
            src="https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?auto=format&fit=crop&w=900&q=80"
            alt={prefersArabicCopy ? 'تغليف الجزارة العضوية المبرد' : 'Butchered to order chilled box'}
            loading="lazy"
            className="h-full w-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#26211b] via-[#26211b]/20 to-transparent" />
        </div>
        <div className="space-y-3 px-5 pb-5 pt-2 text-center">
          <h4 className="font-heading text-lg font-bold leading-snug text-white">
            {prefersArabicCopy
              ? 'يُقطع بالطلب. ويصل في الموعد الذي تختاره.'
              : 'Butchered to order. Delivered on your date.'}
          </h4>
          <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3 text-start text-[11px]">
            <div className="flex items-start gap-2">
              <Package size={15} className="mt-0.5 shrink-0 text-[#c9a96e]" />
              <div>
                <p className="font-bold text-white">
                  {prefersArabicCopy ? 'تقطيع طازج يومياً' : 'Freshly butchered'}
                </p>
                <p className="text-[10px] text-[#c7bfb5]">
                  {prefersArabicCopy ? 'بالطلب وبأيدي خبرائنا' : 'To order, by our expert team'}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Calendar size={15} className="mt-0.5 shrink-0 text-[#c9a96e]" />
              <div>
                <p className="font-bold text-white">
                  {prefersArabicCopy ? 'اختر يوم التوصيل' : 'Choose your delivery date'}
                </p>
                <p className="text-[10px] text-[#c7bfb5]">
                  {prefersArabicCopy ? 'تُحدد الموعد عند الدفع' : 'Delivery picked at checkout'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Centered Product Description + Good To Know accordions + Dark "Perfection" Trustpilot Carousel.
 */
export const OrganicPdpStoryMiddle: React.FC<{
  product: Product;
  prefersArabicCopy: boolean;
}> = ({ product, prefersArabicCopy }) => {
  const [openItems, setOpenItems] = useState<Record<string, boolean>>({});
  const [slideIdx, setSlideIdx] = useState(0);

  const toggleItem = (id: string) => {
    setOpenItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const goodToKnowItems = [
    {
      id: 'how-to-store',
      title: prefersArabicCopy ? 'طريقة الحفظ والتبريد' : 'How To Store',
      body: prefersArabicCopy
        ? 'تُقطع كل قطعة طازجة في يوم الشحن وتصلك مبردة داخل عبوات معزولة ومفرغة من الهواء (فاكيوم). تحفظ في الثلاجة تحت 4° مئوية لمدة تصل إلى 6 أيام، أو في الفريزر حتى 6 أشهر مع الاحتفاظ بكامل الطراوة والعصارة.'
        : 'Delivered fresh in an insulated chilled box with vacuum-sealed packs, butchered fresh to order with a 6+ day chilled shelf life below 4°C, or freeze for up to 6 months.',
    },
    {
      id: 'serving-suggestions',
      title: prefersArabicCopy ? 'اقتراحات التقديم والأوزان' : 'Serving Suggestions',
      body: prefersArabicCopy
        ? 'لوزن 1 كجم: يكفي 3 إلى 4 أفراد (حوالي 250–300 جم للفرد). ولوزن 2 كجم: يكفي 6 إلى 8 أفراد. يُنصح بإخراج اللحم قبل الطهي بـ 20 دقيقة ليتساوى مع حرارة الغرفة قبل الشواء أو الطاجن.'
        : 'For 1kg: Serves 3 to 4 people (about 250g–300g per person). For 2.4kg: Serves 5 to 7 people. Bring meat to room temperature 20 minutes before cooking.',
    },
    {
      id: 'our-farms',
      title: prefersArabicCopy ? 'مزارعنا ومصادرنا البلدية' : 'Our Farms & Suppliers',
      body: prefersArabicCopy
        ? 'نتعاون حصرياً مع مزارع بلدية موثوقة تتبع التربية الطبيعية الحرة والتغذية العشبية 100% بدون أي هرمونات أو مضادات حيوية، مع تعتيق طبيعي لتحقيق أقصى طراوة ونكهة أصيلة.'
        : 'Sourced directly from trusted partner organic farms raising heritage breeds on natural pasture grasses and herbs, dry-aged with care for tenderness and flavour.',
    },
  ];

  const trustpilotQuotes = [
    {
      quote: prefersArabicCopy
        ? 'اللحمة لذيذة جداً وطازجة؛ التوصيل في ميعاده تماماً وخدمة العملاء متعاونة دائماً في أي وقت.'
        : 'Their meat is so tasty; they deliver when they say they will and their customer service is always available to help',
      author: prefersArabicCopy ? 'سها م.' : 'Sue',
    },
    {
      quote: prefersArabicCopy
        ? 'لحم طازج مغلف بإحكام ونظافة مبهرة. طعم بلدي أصلي ممتاز وتغليف مبرد احترافي.'
        : 'Lovely fresh well packed meat. Really good flavour. Great customer service.',
      author: prefersArabicCopy ? 'د. نيفين ع.' : 'Merline B.',
    },
    {
      quote: prefersArabicCopy
        ? 'نحب كل القطعيات وخصوصاً اللحم المفروم والستيك والريش، كل الطلبات تصل ممتازة دائماً.'
        : 'We love the meat especially the steak mince & chicken legs, but all of it is gorgeous',
      author: prefersArabicCopy ? 'مريم ب.' : 'Marie B.',
    },
    {
      quote: prefersArabicCopy
        ? 'تقطيع احترافي بالمللي ووزن صادق بالجرام بدون نقطة دم واحدة. يستحق التجربة فعلاً.'
        : 'Butchered accurately to order, arrives ice-cold and vacuum packed every time.',
      author: prefersArabicCopy ? 'أحمد ش.' : 'Oliver T.',
    },
  ];

  const visibleQuotes = [0, 1, 2].map(
    (offset) => trustpilotQuotes[(slideIdx + offset) % trustpilotQuotes.length]!,
  );

  return (
    <div className="w-full">
      {/* Section 1: Centered Product Description + Good To Know */}
      <div className="w-full bg-white py-12 md:py-16">
        <div className="mx-auto max-w-[740px] px-6 text-start">
          <h2 className="font-heading text-3xl font-bold text-[#1a1714] md:text-[38px]">
            {prefersArabicCopy ? 'وصف القطعية' : 'Product Description'}
          </h2>
          <div className="mt-5 space-y-4 text-sm leading-7 text-[#4f4b45] md:text-[15px]">
            <p>
              {product.description
                ? product.description.replace(/<[^>]+>/g, '').trim()
                : prefersArabicCopy
                  ? `${product.name} من أجود القطعيات البلدية العضوية المعتقة بعناية فائقة لتعزيز الطراوة والنكهة الغنية، ومجهزة يدوياً على أيدي أمهر الجزارين لدينا.`
                  : 'An eye-catching and delicious centrepiece. Dry-aged next to a Himalayan salt wall to maximise flavour and tenderness, this organic grass-fed cut is trimmed to perfection by our master butchers.'}
            </p>
            <p>
              {prefersArabicCopy
                ? 'تبّلها بسخاء بملح البحر والفلفل الأسود المجروش، واطهِها على نار عالية لحبس العصارة أو على نار هادئة للحصول على قوام يذوب في الفم.'
                : 'Season generously with sea salt and flash sear or slow roast for melt-in-the-mouth succulence every time.'}
            </p>
            <p>
              {prefersArabicCopy
                ? 'قطعية استثنائية ترفع مستوى سفرة الغداء والعزومات وتمنحك طعم اللحم البلدي الأصلي الذي تبحث عنه.'
                : 'A show-stopping cut to elevate your family table and weekend gatherings.'}
            </p>
          </div>

          <h3 className="mt-10 font-heading text-lg font-bold text-[#1a1714]">
            {prefersArabicCopy ? 'معلومات تهمك' : 'Good To Know'}
          </h3>
          <div className="mt-3 divide-y divide-[#e6e1d6] border-y border-[#e6e1d6]">
            {goodToKnowItems.map((item) => {
              const isOpen = Boolean(openItems[item.id]);
              return (
                <div key={item.id}>
                  <button
                    type="button"
                    onClick={() => toggleItem(item.id)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between py-4 text-start transition-colors hover:text-[#464e32]"
                  >
                    <span className="font-heading text-sm font-bold text-[#1a1714] md:text-base">
                      {item.title}
                    </span>
                    <span className="text-[#4f4b45]">
                      {isOpen ? <Minus size={16} /> : <Plus size={16} />}
                    </span>
                  </button>
                  {isOpen && (
                    <p className="pb-4 text-xs leading-relaxed text-[#524e48] md:text-sm">
                      {item.body}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Section 2: Dark Espresso Trustpilot "Perfection" Carousel */}
      <div className="w-full bg-[#191511] py-14 text-white md:py-16">
        <div className="mx-auto max-w-[1440px] px-6 md:px-10">
          <div className="mb-8 text-start">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#b5a25b]">
              {prefersArabicCopy ? 'تقييم ممتاز على TRUSTPILOT' : 'RATED EXCELLENT ON TRUSTPILOT'}
            </p>
            <h2 className="mt-2 font-heading text-3xl font-bold text-white md:text-[42px]">
              {prefersArabicCopy ? '«جودة استثنائية»' : '“Perfection”'}
            </h2>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setSlideIdx((prev) => (prev - 1 + trustpilotQuotes.length) % trustpilotQuotes.length)
              }
              aria-label="التقييم السابق"
              className="hidden xl:flex absolute -start-5 top-1/2 z-10 h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-[#231e19] text-white/80 transition-colors hover:border-[#b5a25b] hover:text-white"
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              onClick={() => setSlideIdx((prev) => (prev + 1) % trustpilotQuotes.length)}
              aria-label="التقييم التالي"
              className="hidden xl:flex absolute -end-5 top-1/2 z-10 h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-[#231e19] text-white/80 transition-colors hover:border-[#b5a25b] hover:text-white"
            >
              <ChevronLeft size={16} />
            </button>

            <div className="grid gap-8 md:grid-cols-3">
              {visibleQuotes.map((q, idx) => (
                <div
                  key={`${q.author}-${idx}`}
                  className="border-t border-white/15 pt-5 text-start"
                >
                  <div className="mb-3 flex items-center gap-1 text-[#b5a25b]">
                    {[0, 1, 2, 3, 4].map((s) => (
                      <span key={s} className="text-xs leading-none">
                        ★
                      </span>
                    ))}
                  </div>
                  <p className="font-heading text-base font-medium leading-relaxed text-[#f7f2e8] md:text-lg">
                    {q.quote}
                  </p>
                  <p className="mt-3 text-xs font-semibold text-[#b8afa4]">{q.author}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Lower Organic Butchery PDP Story Bands:
 * 1. Farm to block dark split carousel (#191511)
 * 2. Know what you're eating 3-column USP band (#eae6d7)
 * 3. We're proud to be organic 7 seals + Why organic? 4 pillars (#eae6d7)
 * 4. Recipes you'll love creating 1+4 editorial section (#ffffff)
 * 5. Category Pills Rail + Categorized FAQs (#f5f2eb)
 */
export const OrganicPdpLowerStory: React.FC<{
  prefersArabicCopy: boolean;
  shopPath?: string;
}> = ({ prefersArabicCopy, shopPath = '/shop' }) => {
  const [farmSlide, setFarmSlide] = useState(0);

  const farmImages = [
    'https://images.unsplash.com/photo-1500595046743-cd271d694d30?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1558030006-450675393462?auto=format&fit=crop&w=1000&q=80',
  ];

  const recipesList = [
    {
      title: prefersArabicCopy ? 'هوت دوج السجق البلدي المشوي بالبصل المكرمل' : 'Bacon-Wrapped Cumberland Hot Dogs',
      serves: prefersArabicCopy ? 'يكفي 6–8 أفراد' : 'Serves 6 to 8',
      time: prefersArabicCopy ? 'ساعة واحدة' : '1 hour total',
      image: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=300&q=80',
    },
    {
      title: prefersArabicCopy ? 'طاجن البريسكت المدخن بالصوص الغني والبهارات' : 'Smoked Brisket Chilli',
      serves: prefersArabicCopy ? 'يكفي 8 أفراد' : 'Serves 8',
      time: prefersArabicCopy ? '3 ساعات ونصف' : '3½ hours total',
      image: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=300&q=80',
    },
    {
      title: prefersArabicCopy ? 'كتف ضاني مطهو ببطء مع أعشاب الروزماري' : 'Slow-Roast Pulled Lamb Shoulder',
      serves: prefersArabicCopy ? 'يكفي 6 أفراد' : 'Serves 6',
      time: prefersArabicCopy ? '4 ساعات ونصف' : '4½ hours total',
      image: 'https://images.unsplash.com/photo-1558030006-450675393462?auto=format&fit=crop&w=300&q=80',
    },
    {
      title: prefersArabicCopy ? 'كفتة الحاتي البلدي المتبلة بالفلفل الأسود والشمر' : 'Herb & Pepper Kofta Skewers',
      serves: prefersArabicCopy ? 'يكفي 12 فرداً' : 'Serves 12',
      time: prefersArabicCopy ? 'ساعة و15 دقيقة' : '1 hr 15 mins total',
      image: 'https://images.unsplash.com/photo-1588347818036-558601350947?w=300&q=80',
    },
  ];

  return (
    <div className="w-full">
      {/* 5. Farm to Block Dark Split Band */}
      <section className="w-full bg-[#191511] text-white">
        <div className="mx-auto grid max-w-[1440px] lg:grid-cols-2">
          <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#26211b] lg:aspect-auto lg:min-h-[460px]">
            <img
              src={farmImages[farmSlide]}
              alt={prefersArabicCopy ? 'من المزرعة إلى المائدة' : 'Farm to block'}
              loading="lazy"
              className="h-full w-full object-cover transition-opacity duration-500"
            />
            <div className="absolute inset-x-0 bottom-5 flex items-center justify-center gap-2">
              {farmImages.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setFarmSlide(idx)}
                  aria-label={`صورة ${idx + 1}`}
                  className={`h-1 rounded-full transition-all ${
                    farmSlide === idx ? 'w-12 bg-white' : 'w-8 bg-white/40 hover:bg-white/70'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-center px-8 py-12 text-start md:px-14 md:py-16">
            <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#b5a25b]">
              {prefersArabicCopy ? 'من المزرعة إلى كتلة الجزار' : 'FARM TO BLOCK'}
            </span>
            <h2 className="mt-3 font-heading text-3xl font-bold leading-snug text-white md:text-[38px]">
              {prefersArabicCopy
                ? 'نعرف كل مزرعة، وكل مرعى، وكل مربّي بالاسم.'
                : 'We know every farm, every field, and every farmer by name.'}
            </h2>
            <p className="mt-4 max-w-lg text-sm leading-7 text-[#cfc6ba]">
              {prefersArabicCopy
                ? 'نختار كل رأس ماشية يدوياً من مزارع بلدية مفتوحة نعمل معها منذ سنوات طويلة: حيوانات ترعى في الهواء الطلق وتنمو ببطء طبيعي على الأعشاب والأعلاف النظيفة، لتصلك أطرى وأشهى قطعيات اللحوم العضوية الحقيقية.'
                : 'Everything we sell is sourced from British organic farms that we have built trusted relationships with: animals reared slowly outdoors on native grasses, and master butchery every single morning.'}
            </p>
          </div>
        </div>
      </section>

      {/* 6. Know What You're Eating + 7. Proud to Be Organic + Why Organic */}
      <section className="w-full border-t border-[#ddd7c7] bg-[#eae6d7] py-14 text-[#1c1c1c]">
        <div className="mx-auto max-w-[1440px] px-6 md:px-10">
          <div className="text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#8d683b]">
              {prefersArabicCopy ? 'الفرق العضوي الحقيقي' : 'The Organic Difference'}
            </p>
            <h2 className="mt-2 font-heading text-3xl font-bold text-[#1a1714] md:text-[36px]">
              {prefersArabicCopy ? 'اعرف جودة ما تأكله.' : 'Know what you’re eating.'}
            </h2>
            <p className="mt-2 text-xs text-[#524e48] md:text-sm">
              {prefersArabicCopy
                ? 'ثلاثة مبادئ لا نتهاون فيها مهما كان الموسم.'
                : 'Three things we won’t compromise on, whatever the season.'}
            </p>
          </div>

          <div className="mt-10 grid gap-8 border-b border-[#d5cebc] pb-14 text-center md:grid-cols-3">
            {[
              {
                title: prefersArabicCopy ? 'مزارع بلدية نعرفها ونثق بها' : 'Farms we know and trust',
                body: prefersArabicCopy
                  ? 'لحوم عضوية موثقة المصدر بالكامل من مزارع بلدية اختيرت لأعلى معايير الرعاية.'
                  : 'Certified organic and fully traceable from partner family farms chosen for high welfare.',
                icon: (
                  <svg viewBox="0 0 48 48" className="mx-auto h-10 w-10 text-[#3a362f]" fill="none" stroke="currentColor" strokeWidth="1.4">
                    <circle cx="24" cy="24" r="17" />
                    <path d="M18 28c0-6 5-10 12-10-1 7-4 12-10 12-1 0-2-.8-2-2z" />
                  </svg>
                ),
              },
              {
                title: prefersArabicCopy ? 'ذبح شرعي حلال وإشراف بيطري' : 'Veterinary & Ethical Standard',
                body: prefersArabicCopy
                  ? 'التزام تام بالذبح الشرعي تحت إشراف بيطري مباشر، بشفافية واضحة وصريحة لعملائنا.'
                  : 'Clear, straightforward veterinary standards and ethical care with zero shortcuts.',
                icon: (
                  <svg viewBox="0 0 64 40" className="mx-auto h-10 w-12 text-[#3a362f]" fill="none" stroke="currentColor" strokeWidth="1.4">
                    <path d="M14 28V16c0-2 2-4 5-4h24l6-4 3 4v12c0 2-2 4-4 4h-2v6h-4v-6H22v6h-4v-6h-4z" />
                    <line x1="6" y1="34" x2="58" y2="34" />
                  </svg>
                ),
              },
              {
                title: prefersArabicCopy ? 'تقطيع طازج بأيدي الجزارين' : 'Cut fresh by real butchers',
                body: prefersArabicCopy
                  ? 'كل طلب يُقطع ويُجهز يدوياً يوم التوصيل، ثم يُغلف فاكيوم ليصلك مبرداً.'
                  : 'Every order is cut and prepared by hand each morning, then packed fresh for chilled delivery.',
                icon: (
                  <svg viewBox="0 0 56 44" className="mx-auto h-10 w-12 text-[#3a362f]" fill="none" stroke="currentColor" strokeWidth="1.4">
                    <ellipse cx="28" cy="20" rx="20" ry="9" />
                    <path d="M8 20v6c0 5 9 9 20 9s20-4 20-9v-6" />
                    <line x1="20" y1="15" x2="36" y2="25" />
                  </svg>
                ),
              },
            ].map((item) => (
              <div key={item.title} className="space-y-3 px-4">
                {item.icon}
                <h3 className="font-heading text-base font-bold text-[#1a1714]">{item.title}</h3>
                <p className="mx-auto max-w-xs text-xs leading-6 text-[#524e48]">{item.body}</p>
              </div>
            ))}
          </div>

          {/* 7. Proud to be Organic 7 Seals + Why Organic? */}
          <div className="pt-12 text-start">
            <h2 className="font-heading text-2xl font-bold text-[#1a1714] md:text-[32px]">
              {prefersArabicCopy ? 'نفخر بأننا عضويون 100%' : 'We’re proud to be organic'}
            </h2>
            <p className="mt-1.5 max-w-lg text-xs text-[#524e48] md:text-sm">
              {prefersArabicCopy
                ? 'لحوم بلدية عضوية تتغذى على الأعشاب الطبيعية ومقطعة يدوياً بأيدي أمهر الجزارين لدينا.'
                : 'Certified organic and pasture-fed, 100% grass-fed beef cut by our own skilled butchers.'}
            </p>

            <div className="my-8 flex flex-wrap items-center justify-between gap-5">
              {[
                { label: prefersArabicCopy ? 'عضوي معتمد' : 'ORGANIC CERTIFIED', sub: 'SOIL ASSOC.', style: 'border-2 border-[#1c1c1c] text-[#1c1c1c] bg-white' },
                { label: 'PASTURE', sub: 'FOR LIFE', style: 'border-2 border-[#6a8e3f] text-[#6a8e3f] bg-white' },
                { label: 'great taste', sub: '★★★ 2023', style: 'bg-[#111111] text-white border border-[#111111]' },
                { label: 'Taste of the West', sub: 'GOLD', style: 'bg-[#2a5c8d] text-white border-2 border-[#e6b83b]' },
                { label: 'Taste of the West', sub: 'GOLD', style: 'bg-[#2a5c8d] text-white border-2 border-[#e6b83b]' },
                { label: 'Taste of the West', sub: 'GOLD', style: 'bg-[#2a5c8d] text-white border-2 border-[#e6b83b]' },
                { label: 'BEST ONLINE', sub: '2022/23', style: 'bg-white border-2 border-[#c9a959] text-[#4a6b2f]' },
              ].map((badge, idx) => (
                <div
                  key={idx}
                  className={`flex h-20 w-20 flex-col items-center justify-center rounded-full p-2 text-center shadow-sm ${badge.style}`}
                >
                  <span className="text-[9px] font-black leading-tight">{badge.label}</span>
                  <span className="mt-1 text-[9px] font-bold text-[#d4a843]">{badge.sub}</span>
                </div>
              ))}
            </div>

            <div className="grid items-center gap-6 border-t border-[#d5cebc] pt-8 md:grid-cols-5">
              <div className="text-start">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8d683b]">
                  {prefersArabicCopy ? 'لماذا العضوي؟' : 'WHY ORGANIC?'}
                </p>
                <p className="mt-1 font-heading text-base font-bold italic text-[#1a1714]">
                  {prefersArabicCopy ? 'بل: ولماذا لا يكون عضوي؟' : 'Or rather: why not?'}
                </p>
              </div>
              {[
                { icon: <Globe size={18} />, text: prefersArabicCopy ? 'أفضل للبيئة والكوكب' : 'Better for the planet' },
                { icon: <Sprout size={18} />, text: prefersArabicCopy ? 'أفضل للتربة والمراعي' : 'Better for the soil' },
                { icon: <Heart size={18} />, text: prefersArabicCopy ? 'أفضل لرعاية الحيوان والحياة الطبيعية' : 'Better for animal welfare & wildlife' },
                { icon: <Users size={18} />, text: prefersArabicCopy ? 'أفضل لصحتك وصحة عائلتك' : 'Better for you & your family' },
              ].map((pillar) => (
                <div key={pillar.text} className="flex items-center gap-2.5 text-xs font-semibold text-[#2b2a27]">
                  <span className="shrink-0 text-[#464e32]">{pillar.icon}</span>
                  <span>{pillar.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 8. Recipes You'll Love Creating (1 Featured + 4 List Rows) */}
      <OrganicRecipesSection prefersArabicCopy={prefersArabicCopy} shopPath={shopPath} />

      {/* 9. Categorized FAQs Section (Category pills stay at the top) */}
      <OrganicCategorizedFaqSection
        prefersArabicCopy={prefersArabicCopy}
        showCategoryPills={false}
        showHeading={true}
      />
    </div>
  );
};
