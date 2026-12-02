# مقارنة قالب سلامة (MaxP) وقالب شوفاي (Zid)

آخر تحديث: 2026-12-02

- **سلامة:** <https://bto3-e3lanat.maxp.online/store?previewTheme=tpl-071-salama-pharmacy&previewSource=marketplace&preview=1>
- **شوفاي:** <https://72djzk.zid.store/>

> ملاحظة: المقارنة ليست بين قالبين من نفس النوع. سلامة قالب صيدلية متخصص داخل MaxP، وشوفاي ديمو لقالب متجر عام على Zid يعرض 35+ عنصرًا. الأرقام الخاصة بشوفاي تمثل صفحة عرض كاملة وليست صفحة متجر حقيقي.

## جدول المقارنة

| البند | سلامة — MaxP | شوفاي — Zid |
|---|---|---|
| المنصة | MaxP (قالب React داخل معاينة المتجر) | Zid (قالب Vitrin v1.0.1536) |
| المجال | صيدلية وصحة | متجر عام: إلكترونيات، أزياء، منزل، عطور |
| السوق والعملة | مصر — ج.م | السعودية — ر.س |
| اللغة | عربي RTL فقط | عربي + إنجليزي + تبديل دولة |
| طول الصفحة | ~9,300px بعد التطبيق | ~34,300px |
| عدد أقسام الرئيسية | 15 قسمًا بعد التطبيق | 63 قسمًا (ديمو لكل العناصر) |
| الهوية اللونية | أخضر طبي داكن + كريمي + عنابي خفيف | عنابي `#922b3c` + أبيض + أحمر أسعار |
| الخطوط | Tajawal للعناوين + IBM Plex Sans Arabic | Ping AR LT |
| الهيدر | شريط ثقة + لوجو/بحث/سلة/روشتة + تصنيفات | شريط عروض متحرك + هيدر زجاجي + ميجا منيو |
| الهيرو | صورة + عنوان تحريري + CTA واتساب | سلايدر بانرات إعلانية |
| كروت المنتجات | بسيطة، 4 أعمدة، زر أخضر | كثيفة، 6 أعمدة، بادجات وتقييمات وسواتشات |
| الدفع | COD + فيزا/ماستركارد/ميزة/إنستاباي | مدى/تمارا/تابي + الدفع الإلكتروني |
| الحساب والمفضلة | غير ظاهرين في الواجهة | حساب + مفضلة + تعدد لغات |
| المحتوى | صور عملاء + تقييمات + نشرة | مدونة + ماركات + قصص + فيديو + FAQ + فروع |
| الأداء التقريبي | 7 سكربتات، 26 صورة، 0 فيديو | 118 سكربت، 520 صورة، 9 فيديوهات |
| التخصيص | قالب واحد بتكوين ثابت + وضع تخصيص | 35+ سكشن بستايلات متعددة |

## الفروقات الجوهرية

1. **الغرض:** سلامة مبني حول مسار واحد: روشتة على واتساب ← مراجعة الصيدلي ← توصيل ← دفع عند الاستلام. شوفاي مبني حول تشكيلة واسعة وعروض تجارية.
2. **حجم الصفحة:** سلامة صفحة بيع مركزة، شوفاي ديمو يستعرض كل عناصر القالب الممكنة.
3. **الثقة:** سلامة تراهن على الثقة الطبية (مرخص، صيدلي، فحص الصلاحية). شوفاي يراهن على الثقة التجارية (أصلي 100%، تم بيعه 1382 مرة، متبقي 10 قطع).
4. **الإلحاح:** الاثنان يستخدمان العدادات، لكن سلامة يربطها بالشحن المجاني، وشوفاي يربطها بالخصومات والندرة.
5. **اللغة:** سلامة لهجة مصرية مباشرة، شوفاي نبرة خليجية تسويقية مع نسخة إنجليزية.
6. **التقنية:** سلامة SPA خفيف نسبيًا، شوفاي صفحة ثقيلة لأنها ديمو شامل.

## التغييرات المطبقة على سلامة

| # | التغيير | مصدره من شوفاي | القيمة المتوقعة | الحالة |
|---|---|---|---|---|
| 1 | صف «تسوق حسب القسم» (`shofy-quick-links`) | Quick links | تنقل أسرع للأقسام بشكل شوفاي | تم |
| 2 | بانر «خصومات تصل إلى 70%» بعدّاد (`shofy-offers-banner`) | Offers banner | إبراز العرض الرئيسي فورًا | تم |
| 3 | كاروسيل منتجات أفقي (`product-grid` — pharmacy-carousel) | Product carousel | كثافة منتجات أعلى بنفس الشاشة | تم |
| 4 | قسم «نصائح الصيدلي» (`journal-strip`) | المدونة/القصص | سلطة محتوى + SEO + ربط الأصناف | تم |
| 5 | قسم «الأسئلة الشائعة» (`affiliate-faq`) | FAQ | تقليل أسئلة الدعم + FAQPage schema | تم |
| 6 | قسم «فروع الصيدلية» (`pharmacy-branches`) | الفروع/الخريطة | ثقة محلية + Directions link | تم |
| 7 | عدم نسخ زحمة الكروت الزائدة | Product cards | كثافة مناسبة للصيدلية | جزئيًا |
| 8 | عدم إضافة تقسيط/لغة إنجليزية | BNPL / EN | غير مناسبين للسوق المصري الحالي | لم نطبقه |

## طبقة الهوية البصرية (Shofy-inspired)

| العنصر | قبل | بعد |
|---|---|---|
| اللون الأساسي | أخضر `158 44% 26%` | عنابي `350 54% 37%` |
| الخلفية | كريمي `44 42% 98%` | أبيض `0 0% 100%` |
| اللمسة الثانية | ذهبي/كريمي | وردي فاتح `0 75% 95%` + أصفر CTA `47 100% 62%` |
| الخط | Tajawal + IBM Plex Sans Arabic | Cairo (بديل قريب من Ping AR LT) |
| الهيدر | أخضر طبي ثابت | عنابي/أبيض عبر tokens القالب |
| الهيرو | بانر تقسيمي ثابت | `shofy-banner`: صورة كاملة + overlay + CTA أصفر + سلايدر |
| كروت المنتجات | شبكة 4 أعمدة | كاروسيل أفقي + عنابي/أبيض + badge وردي + زر عنابي |
| شريط المزايا | تدرج برتقالي | باستيل وردي/أبيض |
| الأقسام | شبكة صور مربعة | كروت أقسام سريعة مضغوطة |
| العروض | باقات نصية | بانر عنابي كبير بعدّاد وCTA أصفر |

## تفاصيل التنفيذ

- الملفات المعدلة:
  - `apps/frontend/src/storefront/themes/tpl-071-salama-pharmacy.json`
  - `apps/frontend/src/storefront/sections/PharmacyBranches.tsx`
  - `apps/frontend/src/storefront/sections/manifest.ts`
  - `apps/frontend/src/storefront/engine/sectionComponentMap.ts`
  - `apps/frontend/src/storefront/engine/ComponentRegistry.ts`
  - `apps/frontend/src/storefront/sections/JournalStrip.tsx` (تحسين شبكة 3 أعمدة عند 1024px)
  - `apps/frontend/src/storefront/components/header/subheaders/PharmacyHeader.tsx`
  - `apps/frontend/src/storefront/components/product-card/variants/PharmacyProductCard.tsx`
  - `apps/frontend/src/storefront/sections/hero-banner/ShofyBannerHero.tsx`
  - `apps/frontend/src/storefront/sections/HeroBanner.tsx`
  - `apps/frontend/src/storefront/variants/registry.ts`
  - `apps/frontend/src/storefront/sections/ShofyQuickLinks.tsx`
  - `apps/frontend/src/storefront/sections/ShofyOffersBanner.tsx`
  - `apps/frontend/src/storefront/sections/product-grid/gridTypes.ts`
  - `apps/frontend/src/storefront/sections/product-grid/gridHelpers.ts`
  - `apps/frontend/src/storefront/sections/product-grid/useProductGridController.ts`
- ترتيب الرئيسية بعد التعديل:
  1. promo-strip
  2. hero-banner (shofy-banner)
  3. **shofy-quick-links**
  4. **shofy-offers-banner**
  5. product-grid (pharmacy-carousel)
  6. story-parallax (oceanwp-banner)
  7. story-parallax (oceanwp-split)
  8. features-bar (store-advantages-pastel)
  9. social-gallery
  10. **journal-strip**
  11. whatsapp-cta
  12. reviews
  13. **affiliate-faq**
  14. **pharmacy-branches**
  15. newsletter
- قسم الفروع يستخدم روابط خرائط خارجية ولا يحمّل iframe، لتجنب تكلفة تحميل الخريطة داخل الصفحة.
- الأسئلة الشائعة تولّد `FAQPage` JSON-LD تلقائيًا من مكوّن `AffiliateFaq`.
- أقسام `story-parallax` (OceanWP) كانت مضافة على القالب قبل هذه الجولة وتم الحفاظ عليها بدون تعديل.

## ما لم نأخذه من شوفاي

- الستوريز والفيديوهات: تكلفتها عالية ولا تخدم قرار شراء دواء.
- كثافة البادجات والعدادات داخل كل كارت: تزيد التشتيت في صفحة صيدلية.
- تبديل اللغة والعملة: خارج نطاق السوق الحالي لسلامة.
- التقسيط (تمارا/تابي): غير مطلوب لسوق الدفع عند الاستلام المصري.
