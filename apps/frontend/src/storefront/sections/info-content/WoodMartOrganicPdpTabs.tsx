import React, { useState } from 'react';
import { Check, Star, Truck, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

interface ReviewEntry {
  id: string;
  author: string;
  date: string;
  rating: number;
  comment: string;
}

const DEFAULT_AR_REVIEWS: ReviewEntry[] = [
  {
    id: 'wm-rev-1',
    author: 'نور الهدى',
    date: 'منذ يومين',
    rating: 5,
    comment: 'جودة ممتازة وطعم طبيعي غني جداً، التغليف محكم ووصل مبرد وطازج في نفس اليوم.',
  },
  {
    id: 'wm-rev-2',
    author: 'كريم محمود',
    date: 'منذ 5 أيام',
    rating: 5,
    comment: 'منتج عضوي أصلي بدون أي إضافات صناعية، هذه ثالث مرة أطلبه من المتجر.',
  },
  {
    id: 'wm-rev-3',
    author: 'سلمى أحمد',
    date: 'منذ أسبوع',
    rating: 4,
    comment: 'النكهة رائعة جداً ومناسب للتحضير الصحي اليومي، أنصح به بشدة.',
  },
];

const DEFAULT_EN_REVIEWS: ReviewEntry[] = [
  {
    id: 'wm-rev-1',
    author: 'Nour H.',
    date: '2 days ago',
    rating: 5,
    comment: 'Exceptional quality and rich natural flavor. Arrived fresh and well-packed.',
  },
  {
    id: 'wm-rev-2',
    author: 'Karim M.',
    date: '5 days ago',
    rating: 5,
    comment: 'Authentic organic taste with zero artificial additives. My third reorder.',
  },
  {
    id: 'wm-rev-3',
    author: 'Salma A.',
    date: '1 week ago',
    rating: 4,
    comment: 'Great aroma and texture for daily healthy recipes.',
  },
];

export interface WoodMartOrganicPdpTabsProps {
  isRtl?: boolean;
}

export const WoodMartOrganicPdpTabs: React.FC<WoodMartOrganicPdpTabsProps> = ({
  isRtl = true,
}) => {
  const [activeTab, setActiveTab] = useState<'description' | 'reviews' | 'shipping'>(
    'description',
  );
  const [reviews, setReviews] = useState<ReviewEntry[]>(
    isRtl ? DEFAULT_AR_REVIEWS : DEFAULT_EN_REVIEWS,
  );
  const [reviewerName, setReviewerName] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewRating, setReviewRating] = useState(5);

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewerName.trim() || !reviewComment.trim()) {
      toast.error(isRtl ? 'يرجى كتابة الاسم والتقييم' : 'Please enter your name and review');
      return;
    }
    setReviews((prev) => [
      {
        id: `wm-rev-${Date.now()}`,
        author: reviewerName.trim(),
        date: isRtl ? 'الآن' : 'Just now',
        rating: reviewRating,
        comment: reviewComment.trim(),
      },
      ...prev,
    ]);
    setReviewerName('');
    setReviewComment('');
    setReviewRating(5);
    toast.success(isRtl ? 'شكراً لك! تم نشر تقييمك بنجاح' : 'Thank you! Your review has been posted');
  };

  const tabs: Array<{ id: 'description' | 'reviews' | 'shipping'; label: string }> = [
    { id: 'description', label: isRtl ? 'الوصف' : 'DESCRIPTION' },
    {
      id: 'reviews',
      label: isRtl ? `التقييمات (${reviews.length})` : `REVIEWS (${reviews.length})`,
    },
    { id: 'shipping', label: isRtl ? 'الشحن والتوصيل' : 'SHIPPING & DELIVERY' },
  ];

  return (
    <section className="w-full border-t border-[#EFEFEF] bg-white py-12">
      <div className="mx-auto max-w-[1220px] px-4 sm:px-6">
        {/* Centered WoodMart Top-Bordered Tabs */}
        <div
          role="tablist"
          className="mb-10 flex flex-wrap items-center justify-center gap-6 border-b border-[#EFEFEF] sm:gap-10"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`relative -mt-[1px] cursor-pointer border-0 bg-transparent pb-4 pt-4 text-[13px] font-bold tracking-wider transition-colors sm:text-[14px] ${
                  isActive
                    ? 'text-[#242424]'
                    : 'text-[#767676] hover:text-[#242424]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[2px] bg-[#83AC2B]"
                  />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: 3-Column Description */}
        {activeTab === 'description' && (
          <div className="grid grid-cols-1 gap-8 text-start md:grid-cols-3 lg:gap-12">
            <div>
              <h3 className="mb-4 text-[16px] font-bold text-[#242424]">
                {isRtl ? 'الجودة والمصدر' : 'Craftsmanship & heritage'}
              </h3>
              <p className="mb-4 text-[14px] leading-[1.8] text-[#767676]">
                {isRtl
                  ? 'نختار محاصيلنا من مزارع عضوية معتمدة تلتزم بالزراعة النظيفة دون مبيدات كيميائية، مع قطف يومي يحفظ القيمة الغذائية والنكهة الأصيلة.'
                  : 'Sourced directly from certified organic farms committed to clean cultivation without synthetic pesticides, harvested daily for peak flavor.'}
              </p>
              <ul className="space-y-2 text-[14px] text-[#767676]">
                <li className="flex items-start gap-2">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-[#83AC2B]" />
                  <span>{isRtl ? 'مكونات طبيعية وعضوية 100%' : '100% certified organic ingredients'}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-[#83AC2B]" />
                  <span>{isRtl ? 'خالٍ من المواد الحافظة والألوان الصناعية' : 'Zero preservatives or artificial colors'}</span>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mb-4 text-[16px] font-bold text-[#242424]">
                {isRtl ? 'أهم الفوائد والمميزات' : 'Key benefits & features'}
              </h3>
              <p className="mb-4 text-[14px] leading-[1.8] text-[#767676]">
                {isRtl
                  ? 'غني بالفيتامينات ومضادات الأكسدة الطبيعية لدعم المناعة والطاقة اليومية، ومناسب لتحضير المشروبات والوجبات الصحية لجميع أفراد الأسرة.'
                  : 'Rich in natural vitamins and antioxidants to support daily energy and wellness, ideal for nutritious meals and drinks.'}
              </p>
              <ul className="space-y-2 text-[14px] text-[#767676]">
                <li className="flex items-start gap-2">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-[#83AC2B]" />
                  <span>{isRtl ? 'تعبئة محكمة تحافظ على الطزاجة' : 'Airtight packaging locks in freshness'}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-[#83AC2B]" />
                  <span>{isRtl ? 'مفحوص مخبرياً لضمان أعلى معايير النقاء' : 'Lab-tested for purity and quality'}</span>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="mb-4 text-[16px] font-bold text-[#242424]">
                {isRtl ? 'الحفظ والتخزين' : 'Storage & care guide'}
              </h3>
              <p className="mb-4 text-[14px] leading-[1.8] text-[#767676]">
                {isRtl
                  ? 'للحفاظ على أفضل مذاق وجودة بعد الفتح، يُنصح بإغلاق العبوة بإحكام وحفظها في مكان بارد وجاف أو داخل الثلاجة بعيداً عن أشعة الشمس المباشرة.'
                  : 'For optimal taste and longevity after opening, reseal tightly and store in a cool, dry place or refrigerate away from direct sunlight.'}
              </p>
              <div className="border-t border-[#EFEFEF] pt-3 text-[13px] text-[#767676]">
                <div className="flex justify-between py-1">
                  <span className="font-semibold text-[#242424]">
                    {isRtl ? 'الصلاحية:' : 'Shelf life:'}
                  </span>
                  <span>{isRtl ? '12 شهراً من تاريخ الإنتاج' : '12 months from production'}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="font-semibold text-[#242424]">
                    {isRtl ? 'التصنيف:' : 'Grade:'}
                  </span>
                  <span>{isRtl ? 'نخب أول عضوي' : 'Premium Organic Grade A'}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Interactive Reviews */}
        {activeTab === 'reviews' && (
          <div className="grid grid-cols-1 gap-10 text-start lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <h3 className="text-[16px] font-bold text-[#242424]">
                {isRtl ? `آراء العملاء (${reviews.length})` : `Customer Reviews (${reviews.length})`}
              </h3>
              {reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="border-b border-[#EFEFEF] pb-5 last:border-b-0"
                >
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-bold text-[#242424]">
                        {rev.author}
                      </span>
                      <span className="text-[12px] text-[#999999]">— {rev.date}</span>
                    </div>
                    <div className="flex items-center gap-0.5 text-[#F4B400]">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`h-3.5 w-3.5 ${
                            i < rev.rating ? 'fill-current' : 'text-[#E0E0E0]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-[14px] leading-relaxed text-[#767676]">
                    {rev.comment}
                  </p>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleReviewSubmit}
              className="space-y-4 bg-[#F8F8F8] p-6 lg:col-span-5"
            >
              <h3 className="text-[16px] font-bold text-[#242424]">
                {isRtl ? 'أضف تقييمك' : 'Add a review'}
              </h3>
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-[#767676]">
                  {isRtl ? 'التقييم:' : 'Your rating:'}
                </span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className="cursor-pointer text-[#F4B400]"
                      aria-label={`${star} stars`}
                    >
                      <Star
                        className={`h-4 w-4 ${
                          star <= reviewRating ? 'fill-current' : 'text-[#CCCCCC]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="text"
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
                placeholder={isRtl ? 'الاسم *' : 'Your name *'}
                className="w-full border border-[#E6E6E6] bg-white px-3.5 py-2.5 text-[14px] text-[#242424] focus:border-[#83AC2B] focus:outline-none"
              />
              <textarea
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder={isRtl ? 'اكتب تجربتك مع المنتج *' : 'Your review *'}
                className="w-full border border-[#E6E6E6] bg-white px-3.5 py-2.5 text-[14px] text-[#242424] focus:border-[#83AC2B] focus:outline-none"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-[35px] bg-[#83AC2B] px-6 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#729723]"
              >
                {isRtl ? 'إرسال التقييم' : 'SUBMIT REVIEW'}
              </button>
            </form>
          </div>
        )}

        {/* Tab 3: Shipping & Delivery */}
        {activeTab === 'shipping' && (
          <div className="grid grid-cols-1 gap-8 text-start md:grid-cols-2 lg:gap-12">
            <div className="flex items-start gap-4 bg-[#F8F8F8] p-6">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#83AC2B]/15 text-[#83AC2B]">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="mb-2 text-[16px] font-bold text-[#242424]">
                  {isRtl ? 'التوصيل المبرد السريع' : 'Chilled Express Delivery'}
                </h3>
                <p className="text-[14px] leading-[1.8] text-[#767676]">
                  {isRtl
                    ? 'يتم شحن جميع المنتجات العضوية في عبوات مخصصة تحافظ على درجة الحرارة المثالية، مع توصيل في نفس اليوم أو اليوم التالي داخل المدن الرئيسية.'
                    : 'All organic items ship in temperature-controlled packaging with same-day or next-day delivery across major cities.'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 bg-[#F8F8F8] p-6">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#83AC2B]/15 text-[#83AC2B]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="mb-2 text-[16px] font-bold text-[#242424]">
                  {isRtl ? 'سياسة الاستبدال والاسترجاع' : 'Freshness Guarantee & Returns'}
                </h3>
                <p className="text-[14px] leading-[1.8] text-[#767676]">
                  {isRtl
                    ? 'نضمن طزاجة كل طلب 100%. في حال وجود أي ملاحظة على جودة المنتج أو التغليف، يمكنك طلب الاستبدال الفوري أو استرداد المبلغ خلال 24 ساعة.'
                    : 'We guarantee 100% freshness on every order. If anything arrives less than perfect, contact support within 24 hours for an instant replacement or refund.'}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
