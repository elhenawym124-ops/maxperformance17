# Storefront Theme IP Policy

## ALLOWED

**مسموح**:
- دراسة أي واجهة متجر عامة (public storefront) وإعادة بناء **النمط التصميمي (pattern)** من الصفر بأسلوبنا: ترتيب الأقسام (section order)، منطق الشبكة (grid logic)، إيقاع المسافات (spacing rhythm).
- إعادة تنفيذ التفاعلات العامة الشائعة مثل زر الإضافة الثابت (sticky add-to-cart) وفلاتر التبويبات (tab filters).
- استلهام اختيارات الألوان والخطوط (colour/typography choices) مع كتابة نصوص عربية أصلية مملوكة بالكامل لمنصتنا.

## FORBIDDEN

**ممنوع**:
- نسخ أي أصول جاهزة من أي متجر أو قالب منافس (صور، أيقونات، خطوط مملوكة، شعارات، أو ملفات SVG).
- نسخ كود HTML/markup أو CSS بشكل كامل أو شبه حرفي (wholesale or near-verbatim).
- إعادة استخدام نصوص أو محتوى تسويقي (text/copy) خاص بمنافس.
- إبقاء اسم براند منافس داخل الكود أو الملفات أو معرفات القوالب (`theme ids`) أو أسماء الملفات أو التعليقات البرمجية أو واجهة المستخدم.
- شحن أي ملف قالب مُصدَّر مباشرة من منصة أخرى.

## Naming Convention & Legacy Compatibility

- **تسمية القوالب والـvariants الداخلية**: نستخدم الصيغة `<arabic-root>-<family>-<variant>` (أو `<arabic-root>-eg` لقوالب السوق المصري)، مثل `tpl-083-anees-supply` و `saree-eg`، حتى لا يحمل أي قالب مستقبلي اسم براند منافس.
- **طبقة التوافق للمعرفات القديمة**: أي معرف قديم يجب أن يستمر مؤقتًا لتوافق بيانات التجار المحفوظة يعيش **فقط** داخل الملف [`apps/frontend/src/storefront/themes/legacyBrandAliases.ts`](../apps/frontend/src/storefront/themes/legacyBrandAliases.ts)، ويجب حذفه فور التأكد من عدم وجود أي بيانات تجار تشير إليه.

## قبل ما تبدأ / قبل الـmerge

1. تأكد أن فكرة القالب تعتمد على النمط (layout/pattern) فقط وأن كل النصوص والأصول أصلية أو مرخصة بالكامل.
2. تأكد أن اسم القالب ومعرّفاته والـvariants وأسماء الملفات تتبع الصيغة `<arabic-root>-<family>-<variant>` بدون أي اسم براند منافس.
3. تأكد أن أي ربط توافقي لمعرّف قديم محصور حصريًا داخل `apps/frontend/src/storefront/themes/legacyBrandAliases.ts` ولا يتكرر في أي ملف آخر.
4. شغّل فحص `git grep` على `apps/frontend/src/storefront` قبل الـmerge وتأكد من عدم وجود أي اسم براند منافس خارج ملف الـaliases.
