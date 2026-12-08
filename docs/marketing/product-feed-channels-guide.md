# دليل ربط خلاصة المنتجات (Product Feed) مع TikTok Catalog وGoogle Merchant Center

## رابط خلاصة المنتجات الجاهز في MaxP

يوفر كل متجر على منصة MaxP رابط خلاصة XML قياسي متوافق مع Google Shopping (`xmlns:g="http://base.google.com/ns/1.0"`) يعمل مباشرة دون أي إعداد إضافي:

```text
https://<store-subdomain>.maxp.online/api/v1/public/products/feed
```

مثال حي (متجر تجريبي رسمي):
- `https://swfy.maxp.online/api/v1/public/products/feed` (XML صالح · 20 منتجًا)
- `https://swan.maxp.online/api/v1/public/products/feed` (XML صالح · 19 منتجًا)

> تم التحقق من صلاحية الـXML وتوفر عناصر `<item>` القياسية (`g:id`، `g:title`، `g:description`، `g:link`، `g:image_link`، `g:price`، `g:availability`) — لا حاجة لبناء feed جديد.

---

## أولًا: ربط الخلاصة مع TikTok Catalog (5 خطوات للتاجر)

1. افتح **TikTok Business Center** ثم انتقل إلى **Assets → Catalogs** واضغط **Create Catalog** واختر نوع الكتالوج **E-commerce** مع عملة متجرك (مثل `EGP`) والدولة المستهدفة.
2. بعد إنشاء الكتالوج، افتح تبويب **Products → Add Products** واختر طريقة الإضافة **Data Feed Schedule** (جدولة رابط XML تلقائي).
3. الصق رابط خلاصة متجرك: `https://<store-subdomain>.maxp.online/api/v1/public/products/feed` في خانة **Data Feed URL** (اترك المصادقة فارغة لأن الرابط عام).
4. حدد تكرار التحديث التلقائي (يُنصح بـ **Daily** أو **Hourly** لمتابعة تغير الأسعار والمخزون) ثم اضغط **Import** لبدء السحب الأول.
5. اربط الكتالوج بـ **TikTok Pixel** الخاص بمتجرك من **Event Sources → Link Event Source** لضمان مطابقة `content_id` مع `<g:id>` وتشغيل إعلانات Dynamic Showcase Ads.

---

## ثانيًا: ربط الخلاصة مع Google Merchant Center (5 خطوات للتاجر)

1. افتح **Google Merchant Center** وأكمل التحقق من ملكية نطاق متجرك (`https://<store-subdomain>.maxp.online` أو الدومين المخصص) عبر **Settings → Business info → Website**.
2. من القائمة الجانبية افتح **Products → Data sources** (أو **Feeds**) واضغط **Add product source**.
3. اختر **Add products from a file** ثم **Enter a link to your file** والصق رابط الخلاصة: `https://<store-subdomain>.maxp.online/api/v1/public/products/feed`.
4. اضبط جدول السحب التلقائي (**Fetch schedule**) على **Daily** وحدد الدولة واللغة (`Arabic`) والعملة المطابقة لمتجرك، ثم اضغط **Continue** لبدء الفحص الأول.
5. راجع تبويب **Needs attention** بعد انتهاء المعالجة للتأكد من اعتماد جميع عناصر `<item>` وخلوها من أخطاء الصور أو الأسعار، ثم فعّل **Free listings** و**Shopping ads**.
