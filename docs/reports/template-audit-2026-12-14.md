# مراجعة القوالب على معيار «٩٠٪ عناصر جديدة» — ٢٠٢٦-١٢-١٤

**التاسك:** `37310ee1` — معيار القوالب الجديد · **المعيار:** `docs/reports/TEMPLATE_STANDARD_90.md`
**الأداة:** `scripts/storefront-element-audit.mjs` (تشغيل على `origin/main` = `b2abe9ded`)

## الملخص

| المجموعة | قوالب | عدّت ≥٩٠٪ | مردودة | المتوسط | أعلى | أقل |
|----------|------:|----------:|-------:|--------:|-----:|-----:|
| المكتبة كلها | 251 | 38 | 213 | 30.0٪ | 100.0٪ | 0.0٪ |
| ٠٠١–٠٣٧ (المسلّمة قبل التوجيه) | 33 | 13 | 20 | 50.4٪ | 100.0٪ | 0.0٪ |
| ٠٨٠–٠٩٩ (٣٦ ملف = ١٦ كارت × اسم + alias + ٤ ملفات قطع غيار ٠٨٥–٠٨٨) | 36 | 1 | 35 | 3.5٪ | 100.0٪ | 0.0٪ |

**الخلاصة:** الـ١٦ قالب المرجّعة كلها **٠٪ عناصر جديدة** (ما عدا ٠٩٠ = ١٢.٥٪) — كل قالب فيهم بيشارك تسلسل سكشنات الهوم **بالحرف** مع قالب تاني، وفي أغلب الحالات من كاتيجوري مختلف. ده يفسر الإرجاع المتكرر: المشكلة مش دليل ناقص، المشكلة إن الهيكل نفسه مُعاد استخدامه.

**تصحيح ٢٠٢٦-١٢-١٥ (بوابة ٤ — OpenCode):** الجدول فوق كان بيقول ٣٢ ملف و«٠ عدّوا» و«أعلى ١٢.٥٪»؛ ده كان غلط مقابل الـJSON المرفق نفسه: النطاق فيه **٣٦ ملف**، و**`tpl-087-souq-auto-market` عدّى ١٠٠٪** (سكشن واحد بس — راجع RISK بتاع المقياس)، والمتوسط **٣.٥٪** وأعلى نسبة **١٠٠٪**. الأرقام الصح من الـJSON المرفق في نفس الكوميت، ومفيش أي رقم اتغيّر في الـJSON.

> **تصحيح مسجّل:** سبب الإرجاع المكتوب على الكروت (٢٠٢٦-١٢-١٤ ١٣:٤٢) بيقول إنه «مفيش صف في `DYNAMIC_THEME_REGISTRY` للاسم ولا alias للمعرّف، والكوميت `bd05ca267` هو tip `origin/main`». ده مش صح على main الحالي: `bd05ca267` (٢٠٢٦-١٢-٠٩ ١١:٢٧) **أقدم** من كوميت التسجيل `a9e3a7400` (٢٠٢٦-١٢-٠٩ ١٣:٥٠)، وtip الحالي `b2abe9ded` فيه **٢٨٣ صف loader** و**٠ هدف مفقود**؛ ١٦/١٦ قالب لهم صف للاسم المسلّم + صف alias للمعرّف المطلوب، والملفات اللي بيشاوروا عليها موجودة. المشكلة الحقيقية هي التمييز (الجدول تحت)، مش التسجيل.

## ١) الـ١٦ قالب المرجّعة — ورقة تمييز لكل قالب

### `tpl-080-furn-al-hara` — قالب 080/120 · حلويات ومخبوزات · Original (مكوّنات اليوم)

سكشنات الهوم: **9** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-080-original-bakery`، `tpl-088-warsha-auto`، `tpl-092-khatwa-daily`، `tpl-092-original-sports` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | hero-banner · warm-cozy | 14 | `tpl-080-furn-al-hara` +1 | مُعاد |
| 2 | look-planner · chips | 7 | `tpl-076-wasla-cloud-kitchen` +8 | مُعاد |
| 3 | look-mosaic · bento | 5 | `tpl-052-riwaq-furniture` +13 | مُعاد |
| 4 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 5 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 6 | offer-bento · daily-picks | 4 | `tpl-038-lean-panel-electronics` +23 | مُعاد |
| 7 | reviews · compact | 3 | `tpl-050-marlin-furniture` +24 | مُعاد |
| 8 | features-bar · trust-strip | 3 | `tpl-055-daralbait-housewares` +18 | مُعاد |
| 9 | newsletter · minimal | 4 | `anjella-boutique` +42 | مُعاد |

### `tpl-080-original-bakery` — قالب 080/120 · حلويات ومخبوزات · Original (مكوّنات اليوم)

سكشنات الهوم: **9** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-080-furn-al-hara`، `tpl-088-warsha-auto`، `tpl-092-khatwa-daily`، `tpl-092-original-sports` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | hero-banner · warm-cozy | 14 | `tpl-080-furn-al-hara` +1 | مُعاد |
| 2 | look-planner · chips | 7 | `tpl-076-wasla-cloud-kitchen` +8 | مُعاد |
| 3 | look-mosaic · bento | 5 | `tpl-052-riwaq-furniture` +13 | مُعاد |
| 4 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 5 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 6 | offer-bento · daily-picks | 4 | `tpl-038-lean-panel-electronics` +23 | مُعاد |
| 7 | reviews · compact | 3 | `tpl-050-marlin-furniture` +24 | مُعاد |
| 8 | features-bar · trust-strip | 3 | `tpl-055-daralbait-housewares` +18 | مُعاد |
| 9 | newsletter · minimal | 4 | `anjella-boutique` +42 | مُعاد |

### `tpl-081-motion-story-pets` — قالب 081/120 · حيوانات أليفة · Shopify: Motion

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-077-conversion-fashion-bakery`، `tpl-081-rafiq-sunroom`، `tpl-085-nileline-parts`، `tpl-089-image-led-sports` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · elessi-pet-sunroom | 14 | `tpl-081-motion-story-pets` +1 | مُعاد |
| 3 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 4 | product-grid · minimal-card | 5 | `tpl-077-conversion-fashion-bakery` +15 | مُعاد |
| 5 | look-mosaic · masonry | 5 | `tpl-056-beit-housewares` +16 | مُعاد |
| 6 | reviews · compact | 3 | `tpl-050-marlin-furniture` +24 | مُعاد |
| 7 | features-bar · delivery-clarity | 3 | `tpl-057-baqala-grocery` +16 | مُعاد |
| 8 | newsletter · minimal | 4 | `anjella-boutique` +42 | مُعاد |

### `tpl-081-rafiq-sunroom` — قالب 081/120 · حيوانات أليفة · Shopify: Motion

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-077-conversion-fashion-bakery`، `tpl-081-motion-story-pets`، `tpl-085-nileline-parts`، `tpl-089-image-led-sports` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · elessi-pet-sunroom | 14 | `tpl-081-motion-story-pets` +1 | مُعاد |
| 3 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 4 | product-grid · minimal-card | 5 | `tpl-077-conversion-fashion-bakery` +15 | مُعاد |
| 5 | look-mosaic · masonry | 5 | `tpl-056-beit-housewares` +16 | مُعاد |
| 6 | reviews · compact | 3 | `tpl-050-marlin-furniture` +24 | مُعاد |
| 7 | features-bar · delivery-clarity | 3 | `tpl-057-baqala-grocery` +16 | مُعاد |
| 8 | newsletter · minimal | 4 | `anjella-boutique` +42 | مُعاد |

### `tpl-082-marketplace-multi-pets` — قالب 082/120 · حيوانات أليفة · WordPress: WoodMart

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-082-miao-playhouse`، `tpl-098-fast-blocks-gifts`، `tpl-098-sanaa-crafts`، `tpl-106-adasa-eyewear` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · sale-signal | 7 | `soft-graceful` +24 | مُعاد |
| 2 | hero-banner · playful-split | 14 | `tpl-082-marketplace-multi-pets` +1 | مُعاد |
| 3 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 4 | offer-bento · category-promo | 4 | `tpl-045-brightstage-gaming` +10 | مُعاد |
| 5 | product-grid · retail-air-grid | 5 | `tpl-082-marketplace-multi-pets` +6 | مُعاد |
| 6 | features-bar · service-clarity | 3 | `tpl-050-marlin-furniture` +21 | مُعاد |
| 7 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 8 | newsletter · split-panel | 4 | `airlume-ai` +25 | مُعاد |

### `tpl-082-miao-playhouse` — قالب 082/120 · حيوانات أليفة · WordPress: WoodMart

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-082-marketplace-multi-pets`، `tpl-098-fast-blocks-gifts`، `tpl-098-sanaa-crafts`، `tpl-106-adasa-eyewear` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · sale-signal | 7 | `soft-graceful` +24 | مُعاد |
| 2 | hero-banner · playful-split | 14 | `tpl-082-marketplace-multi-pets` +1 | مُعاد |
| 3 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 4 | offer-bento · category-promo | 4 | `tpl-045-brightstage-gaming` +10 | مُعاد |
| 5 | product-grid · retail-air-grid | 5 | `tpl-082-marketplace-multi-pets` +6 | مُعاد |
| 6 | features-bar · service-clarity | 3 | `tpl-050-marlin-furniture` +21 | مُعاد |
| 7 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 8 | newsletter · split-panel | 4 | `airlume-ai` +25 | مُعاد |

### `tpl-083-anees-supply` — قالب 083/120 · حيوانات أليفة · Salla: مرجع يُثبَّت

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-083-gulf-market-pets`، `tpl-095-gulf-market-stationery`، `tpl-095-qalam-stationery`، `tpl-099-gulf-market-gifts` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · full-bleed | 14 | `tpl-083-anees-supply` +9 | مُعاد |
| 3 | featured-collections · standard-showcase | 4 | `tpl-052-riwaq-furniture` +18 | مُعاد |
| 4 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 5 | features-bar · trust-strip | 3 | `tpl-055-daralbait-housewares` +18 | مُعاد |
| 6 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 7 | collection-tab · pills | 8 | `tpl-067-dahab-meat` +3 | مُعاد |
| 8 | newsletter · standard | 4 | `academy-little-coders` +17 | مُعاد |

### `tpl-083-gulf-market-pets` — قالب 083/120 · حيوانات أليفة · Salla: مرجع يُثبَّت

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-083-anees-supply`، `tpl-095-gulf-market-stationery`، `tpl-095-qalam-stationery`، `tpl-099-gulf-market-gifts` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · full-bleed | 14 | `tpl-083-anees-supply` +9 | مُعاد |
| 3 | featured-collections · standard-showcase | 4 | `tpl-052-riwaq-furniture` +18 | مُعاد |
| 4 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 5 | features-bar · trust-strip | 3 | `tpl-055-daralbait-housewares` +18 | مُعاد |
| 6 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 7 | collection-tab · pills | 1 | `tpl-083-gulf-market-pets` +3 | مُعاد |
| 8 | newsletter · standard | 4 | `academy-little-coders` +17 | مُعاد |

### `tpl-084-kufuf-care` — قالب 084/120 · حيوانات أليفة · Original (مكوّنات اليوم)

سكشنات الهوم: **9** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-084-original-pets`، `tpl-096-original-stationery`، `tpl-096-raff-home-library` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | hero-banner · full-bleed | 14 | `tpl-083-anees-supply` +9 | مُعاد |
| 2 | look-planner · stepper | 7 | `tpl-084-kufuf-care` +6 | مُعاد |
| 3 | story-parallax · split-editorial | 6 | `tpl-084-kufuf-care` +8 | مُعاد |
| 4 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 5 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 6 | offer-bento · daily-picks | 4 | `tpl-038-lean-panel-electronics` +23 | مُعاد |
| 7 | reviews · voice-notes | 3 | `tpl-076-wasla-cloud-kitchen` +7 | مُعاد |
| 8 | features-bar · system-assurance | 3 | `tpl-052-riwaq-furniture` +19 | مُعاد |
| 9 | newsletter · editorial-strip | 4 | `atelier-nova` +27 | مُعاد |

### `tpl-084-original-pets` — قالب 084/120 · حيوانات أليفة · Original (مكوّنات اليوم)

سكشنات الهوم: **9** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-084-kufuf-care`، `tpl-096-original-stationery`، `tpl-096-raff-home-library` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | hero-banner · full-bleed | 14 | `tpl-083-anees-supply` +9 | مُعاد |
| 2 | look-planner · stepper | 7 | `tpl-084-kufuf-care` +6 | مُعاد |
| 3 | story-parallax · split-editorial | 6 | `tpl-084-kufuf-care` +8 | مُعاد |
| 4 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 5 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 6 | offer-bento · daily-picks | 4 | `tpl-038-lean-panel-electronics` +23 | مُعاد |
| 7 | reviews · voice-notes | 3 | `tpl-076-wasla-cloud-kitchen` +7 | مُعاد |
| 8 | features-bar · system-assurance | 3 | `tpl-052-riwaq-furniture` +19 | مُعاد |
| 9 | newsletter · editorial-strip | 4 | `atelier-nova` +27 | مُعاد |

### `tpl-089-image-led-sports` — قالب 089/120 · رياضة ولياقة · Shopify: Expanse

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-077-conversion-fashion-bakery`، `tpl-081-motion-story-pets`، `tpl-081-rafiq-sunroom`، `tpl-085-nileline-parts` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · speed-banner | 14 | `tpl-076-wasla-cloud-kitchen` +2 | مُعاد |
| 3 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 4 | product-grid · minimal-card | 5 | `tpl-077-conversion-fashion-bakery` +15 | مُعاد |
| 5 | look-mosaic · bento | 5 | `tpl-052-riwaq-furniture` +13 | مُعاد |
| 6 | reviews · compact | 3 | `tpl-050-marlin-furniture` +24 | مُعاد |
| 7 | features-bar · delivery-clarity | 3 | `tpl-057-baqala-grocery` +16 | مُعاد |
| 8 | newsletter · minimal | 4 | `anjella-boutique` +42 | مُعاد |

### `tpl-089-nafas-athletic` — قالب 089/120 · رياضة ولياقة · Shopify: Expanse

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-077-conversion-fashion-bakery`، `tpl-081-motion-story-pets`، `tpl-081-rafiq-sunroom`، `tpl-085-nileline-parts` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · speed-banner | 14 | `tpl-076-wasla-cloud-kitchen` +2 | مُعاد |
| 3 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 4 | product-grid · minimal-card | 5 | `tpl-077-conversion-fashion-bakery` +15 | مُعاد |
| 5 | look-mosaic · bento | 5 | `tpl-052-riwaq-furniture` +13 | مُعاد |
| 6 | reviews · compact | 3 | `tpl-050-marlin-furniture` +24 | مُعاد |
| 7 | features-bar · delivery-clarity | 3 | `tpl-057-baqala-grocery` +16 | مُعاد |
| 8 | newsletter · minimal | 4 | `anjella-boutique` +42 | مُعاد |

### `tpl-090-hadid-gym` — قالب 090/120 · رياضة ولياقة · WordPress: XStore

سكشنات الهوم: **8** · عناصر جديدة: **1** · النسبة: **12.5٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-078-lean-astra-bakery`، `tpl-090-multi-department-sports`، `tpl-094-commercial-grid-stationery`، `tpl-094-nile-library` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · sale-signal | 7 | `soft-graceful` +24 | مُعاد |
| 2 | hero-banner · neon-dark | 15 | — | جديد |
| 3 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 4 | offer-bento · campaign-stack | 4 | `tpl-046-forgebox-gaming` +8 | مُعاد |
| 5 | product-grid · spec-rack | 5 | `tpl-085-nileline-parts` +6 | مُعاد |
| 6 | features-bar · trust-strip | 3 | `tpl-055-daralbait-housewares` +18 | مُعاد |
| 7 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 8 | journal-strip · editorial-cards | 4 | `tpl-060-makhzan-grocery` +20 | مُعاد |

### `tpl-090-multi-department-sports` — قالب 090/120 · رياضة ولياقة · WordPress: XStore

سكشنات الهوم: **8** · عناصر جديدة: **1** · النسبة: **12.5٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-078-lean-astra-bakery`، `tpl-090-hadid-gym`، `tpl-094-commercial-grid-stationery`، `tpl-094-nile-library` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · sale-signal | 7 | `soft-graceful` +24 | مُعاد |
| 2 | hero-banner · neon-dark | 14 | — | جديد |
| 3 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 4 | offer-bento · campaign-stack | 4 | `tpl-046-forgebox-gaming` +8 | مُعاد |
| 5 | product-grid · spec-rack | 5 | `tpl-085-nileline-parts` +6 | مُعاد |
| 6 | features-bar · trust-strip | 3 | `tpl-055-daralbait-housewares` +18 | مُعاد |
| 7 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 8 | journal-strip · editorial-cards | 4 | `tpl-060-makhzan-grocery` +20 | مُعاد |

### `tpl-091-gulf-market-sports` — قالب 091/120 · رياضة ولياقة · Salla: مرجع يُثبَّت

سكشنات الهوم: **7** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-091-midan-sports` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · full-bleed | 14 | `tpl-083-anees-supply` +9 | مُعاد |
| 3 | featured-collections · standard-showcase | 4 | `tpl-052-riwaq-furniture` +18 | مُعاد |
| 4 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 5 | features-bar · service-clarity | 3 | `tpl-050-marlin-furniture` +21 | مُعاد |
| 6 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 7 | newsletter · standard | 4 | `academy-little-coders` +17 | مُعاد |

### `tpl-091-midan-sports` — قالب 091/120 · رياضة ولياقة · Salla: مرجع يُثبَّت

سكشنات الهوم: **7** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-091-gulf-market-sports` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · full-bleed | 14 | `tpl-083-anees-supply` +9 | مُعاد |
| 3 | featured-collections · standard-showcase | 4 | `tpl-052-riwaq-furniture` +18 | مُعاد |
| 4 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 5 | features-bar · service-clarity | 3 | `tpl-050-marlin-furniture` +21 | مُعاد |
| 6 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 7 | newsletter · standard | 4 | `academy-little-coders` +17 | مُعاد |

### `tpl-092-khatwa-daily` — قالب 092/120 · رياضة ولياقة · Original (مكوّنات اليوم)

سكشنات الهوم: **9** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-080-furn-al-hara`، `tpl-080-original-bakery`، `tpl-088-warsha-auto`، `tpl-092-original-sports` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | hero-banner · cinematic-plinth | 14 | `tpl-079-gulf-luxurious-bakery` +3 | مُعاد |
| 2 | look-planner · stepper | 7 | `tpl-084-kufuf-care` +6 | مُعاد |
| 3 | look-mosaic · bento | 5 | `tpl-052-riwaq-furniture` +13 | مُعاد |
| 4 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 5 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 6 | offer-bento · daily-picks | 4 | `tpl-038-lean-panel-electronics` +23 | مُعاد |
| 7 | reviews · compact | 3 | `tpl-050-marlin-furniture` +24 | مُعاد |
| 8 | features-bar · system-assurance | 3 | `tpl-052-riwaq-furniture` +19 | مُعاد |
| 9 | newsletter · editorial-strip | 4 | `atelier-nova` +27 | مُعاد |

### `tpl-092-original-sports` — قالب 092/120 · رياضة ولياقة · Original (مكوّنات اليوم)

سكشنات الهوم: **9** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-080-furn-al-hara`، `tpl-080-original-bakery`، `tpl-088-warsha-auto`، `tpl-092-khatwa-daily` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | hero-banner · cinematic-plinth | 14 | `tpl-079-gulf-luxurious-bakery` +3 | مُعاد |
| 2 | look-planner · stepper | 7 | `tpl-084-kufuf-care` +6 | مُعاد |
| 3 | look-mosaic · bento | 5 | `tpl-052-riwaq-furniture` +13 | مُعاد |
| 4 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 5 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 6 | offer-bento · daily-picks | 4 | `tpl-038-lean-panel-electronics` +23 | مُعاد |
| 7 | reviews · compact | 3 | `tpl-050-marlin-furniture` +24 | مُعاد |
| 8 | features-bar · system-assurance | 3 | `tpl-052-riwaq-furniture` +19 | مُعاد |
| 9 | newsletter · editorial-strip | 4 | `atelier-nova` +27 | مُعاد |

### `tpl-093-friendly-craft-stationery` — قالب 093/120 · كتب وأدوات مكتبية · Shopify: Be Yours

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-093-waraq-books`، `tpl-101-shatla-plants`، `tpl-105-nazra-optical` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · centered | 14 | `tpl-093-friendly-craft-stationery` +1 | مُعاد |
| 3 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 4 | product-grid · minimal-card | 5 | `tpl-077-conversion-fashion-bakery` +15 | مُعاد |
| 5 | story-parallax · split-editorial | 6 | `tpl-084-kufuf-care` +8 | مُعاد |
| 6 | reviews · editorial | 3 | `tpl-056-beit-housewares` +4 | مُعاد |
| 7 | features-bar · trust-strip | 3 | `tpl-055-daralbait-housewares` +18 | مُعاد |
| 8 | newsletter · minimal | 4 | `anjella-boutique` +42 | مُعاد |

### `tpl-093-waraq-books` — قالب 093/120 · كتب وأدوات مكتبية · Shopify: Be Yours

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-093-friendly-craft-stationery`، `tpl-101-shatla-plants`، `tpl-105-nazra-optical` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · centered | 14 | `tpl-093-friendly-craft-stationery` +1 | مُعاد |
| 3 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 4 | product-grid · minimal-card | 5 | `tpl-077-conversion-fashion-bakery` +15 | مُعاد |
| 5 | story-parallax · split-editorial | 6 | `tpl-084-kufuf-care` +8 | مُعاد |
| 6 | reviews · editorial | 3 | `tpl-056-beit-housewares` +4 | مُعاد |
| 7 | features-bar · trust-strip | 3 | `tpl-055-daralbait-housewares` +18 | مُعاد |
| 8 | newsletter · minimal | 4 | `anjella-boutique` +42 | مُعاد |

### `tpl-094-commercial-grid-stationery` — قالب 094/120 · كتب وأدوات مكتبية · WordPress: Porto

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-078-lean-astra-bakery`، `tpl-090-hadid-gym`، `tpl-090-multi-department-sports`، `tpl-094-nile-library` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · sale-signal | 7 | `soft-graceful` +24 | مُعاد |
| 2 | hero-banner · split-panel | 14 | `tpl-070-afia-pharmacy` +4 | مُعاد |
| 3 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 4 | offer-bento · category-promo | 4 | `tpl-045-brightstage-gaming` +10 | مُعاد |
| 5 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 6 | features-bar · service-clarity | 3 | `tpl-050-marlin-furniture` +21 | مُعاد |
| 7 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 8 | journal-strip · editorial-cards | 4 | `tpl-060-makhzan-grocery` +20 | مُعاد |

### `tpl-094-nile-library` — قالب 094/120 · كتب وأدوات مكتبية · WordPress: Porto

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-078-lean-astra-bakery`، `tpl-090-hadid-gym`، `tpl-090-multi-department-sports`، `tpl-094-commercial-grid-stationery` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · sale-signal | 7 | `soft-graceful` +24 | مُعاد |
| 2 | hero-banner · split-panel | 14 | `tpl-070-afia-pharmacy` +4 | مُعاد |
| 3 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 4 | offer-bento · category-promo | 4 | `tpl-045-brightstage-gaming` +10 | مُعاد |
| 5 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 6 | features-bar · service-clarity | 3 | `tpl-050-marlin-furniture` +21 | مُعاد |
| 7 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 8 | journal-strip · editorial-cards | 4 | `tpl-060-makhzan-grocery` +20 | مُعاد |

### `tpl-095-gulf-market-stationery` — قالب 095/120 · كتب وأدوات مكتبية · Salla: مرجع يُثبَّت

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-083-anees-supply`، `tpl-083-gulf-market-pets`، `tpl-095-qalam-stationery`، `tpl-099-gulf-market-gifts` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · full-bleed | 14 | `tpl-083-anees-supply` +9 | مُعاد |
| 3 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 4 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 5 | features-bar · delivery-clarity | 3 | `tpl-057-baqala-grocery` +16 | مُعاد |
| 6 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 7 | collection-tab · pills | 1 | `tpl-083-gulf-market-pets` +3 | مُعاد |
| 8 | newsletter · standard | 4 | `academy-little-coders` +17 | مُعاد |

### `tpl-095-qalam-stationery` — قالب 095/120 · كتب وأدوات مكتبية · Salla: مرجع يُثبَّت

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-083-anees-supply`، `tpl-083-gulf-market-pets`، `tpl-095-gulf-market-stationery`، `tpl-099-gulf-market-gifts` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · full-bleed | 14 | `tpl-083-anees-supply` +9 | مُعاد |
| 3 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 4 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 5 | features-bar · delivery-clarity | 3 | `tpl-057-baqala-grocery` +16 | مُعاد |
| 6 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 7 | collection-tab · pills | 8 | `tpl-067-dahab-meat` +3 | مُعاد |
| 8 | newsletter · standard | 4 | `academy-little-coders` +17 | مُعاد |

### `tpl-096-original-stationery` — قالب 096/120 · كتب وأدوات مكتبية · Original (مكوّنات اليوم)

سكشنات الهوم: **9** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-084-kufuf-care`، `tpl-084-original-pets`، `tpl-096-raff-home-library` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | hero-banner · style-ledger | 14 | `tpl-096-original-stationery` +1 | مُعاد |
| 2 | look-planner · chips | 7 | `tpl-076-wasla-cloud-kitchen` +8 | مُعاد |
| 3 | story-parallax · split-editorial | 6 | `tpl-084-kufuf-care` +8 | مُعاد |
| 4 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 5 | product-grid · minimal-card | 5 | `tpl-077-conversion-fashion-bakery` +15 | مُعاد |
| 6 | offer-bento · daily-picks | 4 | `tpl-038-lean-panel-electronics` +23 | مُعاد |
| 7 | reviews · voice-notes | 3 | `tpl-076-wasla-cloud-kitchen` +7 | مُعاد |
| 8 | features-bar · system-assurance | 3 | `tpl-052-riwaq-furniture` +19 | مُعاد |
| 9 | newsletter · editorial-strip | 4 | `atelier-nova` +27 | مُعاد |

### `tpl-096-raff-home-library` — قالب 096/120 · كتب وأدوات مكتبية · Original (مكوّنات اليوم)

سكشنات الهوم: **9** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-084-kufuf-care`، `tpl-084-original-pets`، `tpl-096-original-stationery` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | hero-banner · style-ledger | 14 | `tpl-096-original-stationery` +1 | مُعاد |
| 2 | look-planner · chips | 7 | `tpl-076-wasla-cloud-kitchen` +8 | مُعاد |
| 3 | story-parallax · split-editorial | 6 | `tpl-084-kufuf-care` +8 | مُعاد |
| 4 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 5 | product-grid · minimal-card | 5 | `tpl-077-conversion-fashion-bakery` +15 | مُعاد |
| 6 | offer-bento · daily-picks | 4 | `tpl-038-lean-panel-electronics` +23 | مُعاد |
| 7 | reviews · voice-notes | 3 | `tpl-076-wasla-cloud-kitchen` +7 | مُعاد |
| 8 | features-bar · system-assurance | 3 | `tpl-052-riwaq-furniture` +19 | مُعاد |
| 9 | newsletter · editorial-strip | 4 | `atelier-nova` +27 | مُعاد |

### `tpl-097-hadiya-boxes` — قالب 097/120 · هدايا وحرف يدوية · Shopify: Symmetry

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-097-symmetric-clean-gifts` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · graceful-banner | 14 | `tpl-077-conversion-fashion-bakery` +5 | مُعاد |
| 3 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 4 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 5 | look-mosaic · masonry | 5 | `tpl-056-beit-housewares` +16 | مُعاد |
| 6 | reviews · compact | 3 | `tpl-050-marlin-furniture` +24 | مُعاد |
| 7 | features-bar · trust-strip | 3 | `tpl-055-daralbait-housewares` +18 | مُعاد |
| 8 | journal-strip · editorial-cards | 4 | `tpl-060-makhzan-grocery` +20 | مُعاد |

### `tpl-097-symmetric-clean-gifts` — قالب 097/120 · هدايا وحرف يدوية · Shopify: Symmetry

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-097-hadiya-boxes` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · graceful-banner | 14 | `tpl-077-conversion-fashion-bakery` +5 | مُعاد |
| 3 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 4 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 5 | look-mosaic · masonry | 5 | `tpl-056-beit-housewares` +16 | مُعاد |
| 6 | reviews · compact | 3 | `tpl-050-marlin-furniture` +24 | مُعاد |
| 7 | features-bar · trust-strip | 3 | `tpl-055-daralbait-housewares` +18 | مُعاد |
| 8 | journal-strip · editorial-cards | 4 | `tpl-060-makhzan-grocery` +20 | مُعاد |

### `tpl-098-fast-blocks-gifts` — قالب 098/120 · هدايا وحرف يدوية · WordPress: Kadence

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-082-marketplace-multi-pets`، `tpl-082-miao-playhouse`، `tpl-098-sanaa-crafts`، `tpl-106-adasa-eyewear` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · sale-signal | 7 | `soft-graceful` +24 | مُعاد |
| 2 | hero-banner · soft-showcase | 14 | `tpl-057-baqala-grocery` +2 | مُعاد |
| 3 | featured-collections · standard-showcase | 4 | `tpl-052-riwaq-furniture` +18 | مُعاد |
| 4 | offer-bento · campaign-stack | 4 | `tpl-046-forgebox-gaming` +8 | مُعاد |
| 5 | product-grid · retail-air-grid | 5 | `tpl-082-marketplace-multi-pets` +6 | مُعاد |
| 6 | features-bar · service-clarity | 3 | `tpl-050-marlin-furniture` +21 | مُعاد |
| 7 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 8 | newsletter · split-panel | 4 | `airlume-ai` +25 | مُعاد |

### `tpl-098-sanaa-crafts` — قالب 098/120 · هدايا وحرف يدوية · WordPress: Kadence

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-082-marketplace-multi-pets`، `tpl-082-miao-playhouse`، `tpl-098-fast-blocks-gifts`، `tpl-106-adasa-eyewear` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · sale-signal | 7 | `soft-graceful` +24 | مُعاد |
| 2 | hero-banner · soft-showcase | 14 | `tpl-057-baqala-grocery` +2 | مُعاد |
| 3 | featured-collections · standard-showcase | 4 | `tpl-052-riwaq-furniture` +18 | مُعاد |
| 4 | offer-bento · campaign-stack | 4 | `tpl-046-forgebox-gaming` +8 | مُعاد |
| 5 | product-grid · retail-air-grid | 5 | `tpl-082-marketplace-multi-pets` +6 | مُعاد |
| 6 | features-bar · service-clarity | 3 | `tpl-050-marlin-furniture` +21 | مُعاد |
| 7 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 8 | newsletter · split-panel | 4 | `airlume-ai` +25 | مُعاد |

### `tpl-099-gulf-market-gifts` — قالب 099/120 · هدايا وحرف يدوية · Salla: مرجع يُثبَّت

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-083-anees-supply`، `tpl-083-gulf-market-pets`، `tpl-095-gulf-market-stationery`، `tpl-095-qalam-stationery` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · graceful-banner | 14 | `tpl-077-conversion-fashion-bakery` +5 | مُعاد |
| 3 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 4 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 5 | features-bar · service-clarity | 3 | `tpl-050-marlin-furniture` +21 | مُعاد |
| 6 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 7 | collection-tab · pills | 1 | `tpl-083-gulf-market-pets` +3 | مُعاد |
| 8 | newsletter · standard | 4 | `academy-little-coders` +17 | مُعاد |

### `tpl-099-zeina-gifts` — قالب 099/120 · هدايا وحرف يدوية · Salla: مرجع يُثبَّت

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0.0٪** · البالِت مشترك مع **1** قالب · نفس تسلسل الهوم عند: `tpl-083-anees-supply`، `tpl-083-gulf-market-pets`، `tpl-095-gulf-market-stationery`، `tpl-095-qalam-stationery` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · graceful-banner | 14 | `tpl-077-conversion-fashion-bakery` +5 | مُعاد |
| 3 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 4 | product-grid · standard | 5 | `tpl-078-lean-astra-bakery` +25 | مُعاد |
| 5 | features-bar · service-clarity | 3 | `tpl-050-marlin-furniture` +21 | مُعاد |
| 6 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 7 | collection-tab · pills | 8 | `tpl-067-dahab-meat` +3 | مُعاد |
| 8 | newsletter · standard | 4 | `academy-little-coders` +17 | مُعاد |

## ٢) مراجعة القوالب المسلّمة قبل التوجيه (٠٠١–٠٣٧)

| # | القالب | سكشنات | جديد | النسبة | البالِت مشترك | نفس التسلسل مع | الحكم | درجة المطابقة (≥٩٥٪) |
|---|--------|-------:|-----:|-------:|-------------:|----------------|-------|------------------------|
| 001 | `tpl-001-bulk-commerce-women-fashion` | 1 | 1 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 002 | `tpl-002-marketplace-multi-women-fashion` | 7 | 7 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 003 | `tpl-003-local-market-women-fashion` | 11 | 11 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 004 | `tpl-004-original-women-fashion` | 10 | 2 | 20.0٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 009 | `tpl-009-modular-catalog-kids-fashion` | 10 | 10 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 010 | `tpl-010-multi-department-kids-fashion` | 1 | 1 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 011 | `tpl-011-local-market-kids-fashion` | 1 | 1 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 012 | `tpl-012-original-kids-fashion` | 10 | 3 | 30.0٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 013 | `tpl-013-modest-warehouse-atelier` | 17 | 15 | 88.2٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 014 | `tpl-014-modest-porto-editorial` | 9 | 3 | 33.3٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 015 | `tpl-015-modest-souq-cod` | 9 | 0 | 0.0٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 016 | `tpl-016-modest-veil-story` | 9 | 2 | 22.2٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 017 | `tpl-017-shoes-impulse-grid` | 8 | 2 | 25.0٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 018 | `tpl-018-shoes-kadence-clean` | 1 | 1 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 019 | `tpl-019-shoes-cairo-cod` | 9 | 2 | 22.2٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 020 | `tpl-020-shoes-sole-atelier` | 9 | 1 | 11.1٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 021 | `tpl-021-bags-motion-rail` | 1 | 1 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 022 | `tpl-022-bags-blocksy-mosaic` | 1 | 1 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 023 | `tpl-023-bags-souq-bazaar` | 9 | 2 | 22.2٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 024 | `tpl-024-bags-maison-story` | 9 | 2 | 22.2٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 025 | `tpl-025-cinematic-fragrance-perfume` | 1 | 1 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 026 | `tpl-026-paper-fragrance-perfume` | 9 | 0 | 0.0٪ | 0 | tpl-027-attar-market-perfume، tpl-028-ritual-apothecary-perfume | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 027 | `tpl-027-attar-market-perfume` | 9 | 0 | 0.0٪ | 0 | tpl-026-paper-fragrance-perfume، tpl-028-ritual-apothecary-perfume | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 028 | `tpl-028-ritual-apothecary-perfume` | 9 | 0 | 0.0٪ | 0 | tpl-026-paper-fragrance-perfume، tpl-027-attar-market-perfume | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 029 | `tpl-029-beauty-expanse-editorial` | 1 | 1 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 030 | `tpl-030-beauty-neve-light` | 8 | 0 | 0.0٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 031 | `tpl-031-beauty-ritual-cod` | 1 | 1 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 032 | `tpl-032-beauty-glow-lab` | 9 | 1 | 11.1٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 033 | `tpl-033-skincare-derme-editorial` | 1 | 1 | 100.0٪ | 0 | — | صالح | غير مقاسة — لقطة المرجع مش متاحة |
| 034 | `tpl-034-skincare-pure-neve` | 8 | 1 | 12.5٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 035 | `tpl-035-skincare-ritual-cod` | 9 | 2 | 22.2٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 036 | `tpl-036-skincare-atelier-origin` | 9 | 2 | 22.2٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |
| 037 | `tpl-037-bilateral-contrast-electronics` | 10 | 0 | 0.0٪ | 0 | — | مردود | غير مقاسة — لقطة المرجع مش متاحة |

أرقام مالهاش ملف ثيم على main: 005، 006، 007، 008

**عمود «درجة المطابقة»:** كله **غير مقاس** لحد ما لقطة المرجع بتاعة كل قالب تتوفر — المطلوب من المالك (٤٩ لقطة مرجع عند ١٤٤٠ و٣٩٠). من غيرها أي رقم مطابقة = تخمين، ومش هيتكتب.

## ٣) المكتبة كلها على main (251 ثيم)

| القالب | سكشنات | جديد | النسبة | الحكم |
|--------|-------:|-----:|-------:|-------|
| `couture-atelier-eg` | 7 | 7 | 100.0٪ | صالح |
| `fastly-eg` | 3 | 3 | 100.0٪ | صالح |
| `fitting-room-studio` | 4 | 4 | 100.0٪ | صالح |
| `marketplace-avenue` | 8 | 8 | 100.0٪ | صالح |
| `menswear-bazaar` | 1 | 1 | 100.0٪ | صالح |
| `menswear-noor` | 1 | 1 | 100.0٪ | صالح |
| `menswear-prime` | 6 | 6 | 100.0٪ | صالح |
| `pc-hub-eg` | 3 | 3 | 100.0٪ | صالح |
| `prime-butcher-luxe` | 3 | 3 | 100.0٪ | صالح |
| `tpl-001-bulk-commerce-women-fashion` | 1 | 1 | 100.0٪ | صالح |
| `tpl-002-marketplace-multi-women-fashion` | 7 | 7 | 100.0٪ | صالح |
| `tpl-003-local-market-women-fashion` | 11 | 11 | 100.0٪ | صالح |
| `tpl-009-modular-catalog-kids-fashion` | 10 | 10 | 100.0٪ | صالح |
| `tpl-010-multi-department-kids-fashion` | 1 | 1 | 100.0٪ | صالح |
| `tpl-011-local-market-kids-fashion` | 1 | 1 | 100.0٪ | صالح |
| `tpl-018-shoes-kadence-clean` | 1 | 1 | 100.0٪ | صالح |
| `tpl-021-bags-motion-rail` | 1 | 1 | 100.0٪ | صالح |
| `tpl-022-bags-blocksy-mosaic` | 1 | 1 | 100.0٪ | صالح |
| `tpl-025-cinematic-fragrance-perfume` | 1 | 1 | 100.0٪ | صالح |
| `tpl-029-beauty-expanse-editorial` | 1 | 1 | 100.0٪ | صالح |
| `tpl-031-beauty-ritual-cod` | 1 | 1 | 100.0٪ | صالح |
| `tpl-033-skincare-derme-editorial` | 1 | 1 | 100.0٪ | صالح |
| `tpl-041-chroma-drop-mobiles` | 1 | 1 | 100.0٪ | صالح |
| `tpl-042-depot-grid-mobiles` | 1 | 1 | 100.0٪ | صالح |
| `tpl-049-oakline-furniture` | 1 | 1 | 100.0٪ | صالح |
| `tpl-064-mazra3a-produce` | 11 | 11 | 100.0٪ | صالح |
| `tpl-065-qassab-noir` | 12 | 12 | 100.0٪ | صالح |
| `tpl-066-lahma-fresh` | 8 | 8 | 100.0٪ | صالح |
| `tpl-074-sabah-cafe` | 11 | 11 | 100.0٪ | صالح |
| `tpl-075-layali-dining` | 1 | 1 | 100.0٪ | صالح |
| `tpl-077-volt-sports` | 1 | 1 | 100.0٪ | صالح |
| `tpl-078-rafiq-pets` | 1 | 1 | 100.0٪ | صالح |
| `tpl-079-hadiya-gifts` | 1 | 1 | 100.0٪ | صالح |
| `tpl-087-souq-auto-market` | 1 | 1 | 100.0٪ | صالح |
| `tpl-123-luxury-fashion` | 1 | 1 | 100.0٪ | صالح |
| `tpl-124-oceanwp-store` | 1 | 1 | 100.0٪ | صالح |
| `tpl-125-chantilly-swimwear` | 1 | 1 | 100.0٪ | صالح |
| `vanguard-premium` | 3 | 3 | 100.0٪ | صالح |
| `mono-jewel-atelier` | 9 | 8 | 88.9٪ | مردود |
| `tpl-013-modest-warehouse-atelier` | 17 | 15 | 88.2٪ | مردود |
| `tpl-053-haven-housewares` | 7 | 6 | 85.7٪ | مردود |
| `allure` | 13 | 11 | 84.6٪ | مردود |
| `kids-play` | 6 | 5 | 83.3٪ | مردود |
| `soft-graceful` | 17 | 14 | 82.4٪ | مردود |
| `butcher-counter-eg` | 5 | 4 | 80.0٪ | مردود |
| `nova-mobile` | 5 | 4 | 80.0٪ | مردود |
| `vela-fashion-eg` | 10 | 8 | 80.0٪ | مردود |
| `dental-lab-elite` | 8 | 6 | 75.0٪ | مردود |
| `max-care-go` | 4 | 3 | 75.0٪ | مردود |
| `mens-grooming-pro` | 4 | 3 | 75.0٪ | مردود |
| `perfume-eg` | 4 | 3 | 75.0٪ | مردود |
| `menswear-dapper` | 7 | 5 | 71.4٪ | مردود |
| `tpl-071-salama-pharmacy` | 14 | 10 | 71.4٪ | مردود |
| `academy-stage-3d` | 3 | 2 | 66.7٪ | مردود |
| `aura-chic` | 3 | 2 | 66.7٪ | مردود |
| `baladi-market-eg` | 6 | 4 | 66.7٪ | مردود |
| `edu-academy-pro` | 3 | 2 | 66.7٪ | مردود |
| `rose-boutique-eg` | 6 | 4 | 66.7٪ | مردود |
| `tpl-068-baladi-butchery` | 8 | 5 | 62.5٪ | مردود |
| `creative-portfolio` | 10 | 6 | 60.0٪ | مردود |
| `legacy-default-old` | 5 | 3 | 60.0٪ | مردود |
| `restaurant-demo` | 7 | 4 | 57.1٪ | مردود |
| `look-atelier-eg` | 9 | 5 | 55.6٪ | مردود |
| `academy-little-coders` | 10 | 5 | 50.0٪ | مردود |
| `menswear-oxford` | 8 | 4 | 50.0٪ | مردود |
| `women-fashion-eg` | 4 | 2 | 50.0٪ | مردود |
| `junior-ai-lab` | 9 | 4 | 44.4٪ | مردود |
| `tpl-073-bulk-warehouse-restaurants` | 9 | 4 | 44.4٪ | مردود |
| `anjella-boutique` | 7 | 3 | 42.9٪ | مردود |
| `redline-auto` | 7 | 3 | 42.9٪ | مردود |
| `zen-organic` | 7 | 3 | 42.9٪ | مردود |
| `tech-forge-academy` | 10 | 4 | 40.0٪ | مردود |
| `khemet-luxe-v2` | 8 | 3 | 37.5٪ | مردود |
| `modern-minimal` | 8 | 3 | 37.5٪ | مردود |
| `tpl-067-dahab-meat` | 8 | 3 | 37.5٪ | مردود |
| `atelier-nova` | 6 | 2 | 33.3٪ | مردود |
| `butcher-shop-eg` | 6 | 2 | 33.3٪ | مردود |
| `closet-os` | 6 | 2 | 33.3٪ | مردود |
| `mystic-desert` | 6 | 2 | 33.3٪ | مردود |
| `opulence` | 6 | 2 | 33.3٪ | مردود |
| `rihla-resort-eg` | 6 | 2 | 33.3٪ | مردود |
| `solea-femme` | 6 | 2 | 33.3٪ | مردود |
| `tpl-014-modest-porto-editorial` | 9 | 3 | 33.3٪ | مردود |
| `tpl-012-original-kids-fashion` | 10 | 3 | 30.0٪ | مردود |
| `tpl-043-gilded-boutique-mobiles` | 10 | 3 | 30.0٪ | مردود |
| `tpl-048-loadout-arena-gaming` | 10 | 3 | 30.0٪ | مردود |
| `cairo-stride` | 7 | 2 | 28.6٪ | مردود |
| `district-market` | 7 | 2 | 28.6٪ | مردود |
| `nile-bistro` | 7 | 2 | 28.6٪ | مردود |
| `pawsome` | 7 | 2 | 28.6٪ | مردود |
| `men-shoes-eg` | 4 | 1 | 25.0٪ | مردود |
| `smart-bazaar` | 8 | 2 | 25.0٪ | مردود |
| `tpl-017-shoes-impulse-grid` | 8 | 2 | 25.0٪ | مردود |
| `menswear-bespoke` | 9 | 2 | 22.2٪ | مردود |
| `tpl-016-modest-veil-story` | 9 | 2 | 22.2٪ | مردود |
| `tpl-019-shoes-cairo-cod` | 9 | 2 | 22.2٪ | مردود |
| `tpl-023-bags-souq-bazaar` | 9 | 2 | 22.2٪ | مردود |
| `tpl-024-bags-maison-story` | 9 | 2 | 22.2٪ | مردود |
| `tpl-035-skincare-ritual-cod` | 9 | 2 | 22.2٪ | مردود |
| `tpl-036-skincare-atelier-origin` | 9 | 2 | 22.2٪ | مردود |
| `tpl-038-lean-panel-electronics` | 9 | 2 | 22.2٪ | مردود |
| `tpl-039-souq-counter-electronics` | 9 | 2 | 22.2٪ | مردود |
| `tpl-046-forgebox-gaming` | 9 | 2 | 22.2٪ | مردود |
| `tpl-074-flex-store-restaurants` | 9 | 2 | 22.2٪ | مردود |
| `electronics-demo` | 5 | 1 | 20.0٪ | مردود |
| `hayah-modest-eg` | 5 | 1 | 20.0٪ | مردود |
| `layali-edit-eg` | 5 | 1 | 20.0٪ | مردود |
| `shop-orbit` | 5 | 1 | 20.0٪ | مردود |
| `tpl-004-original-women-fashion` | 10 | 2 | 20.0٪ | مردود |
| `tpl-060-makhzan-grocery` | 10 | 2 | 20.0٪ | مردود |
| `tpl-040-circuit-atelier-electronics` | 12 | 2 | 16.7٪ | مردود |
| `women-fashion-noor` | 6 | 1 | 16.7٪ | مردود |
| `airlume-ai` | 7 | 1 | 14.3٪ | مردود |
| `crafted` | 7 | 1 | 14.3٪ | مردود |
| `ink-paper` | 7 | 1 | 14.3٪ | مردود |
| `iron-forge` | 7 | 1 | 14.3٪ | مردود |
| `khemet-general-eg` | 7 | 1 | 14.3٪ | مردود |
| `khemet-luxe-eg` | 7 | 1 | 14.3٪ | مردود |
| `bags-bazaar` | 8 | 1 | 12.5٪ | مردود |
| `khemet-fashion-eg` | 8 | 1 | 12.5٪ | مردود |
| `kids-fashion-bazaar` | 8 | 1 | 12.5٪ | مردود |
| `menswear-regent` | 8 | 1 | 12.5٪ | مردود |
| `modest-wear-bazaar` | 8 | 1 | 12.5٪ | مردود |
| `shoes-bazaar` | 8 | 1 | 12.5٪ | مردود |
| `tpl-034-skincare-pure-neve` | 8 | 1 | 12.5٪ | مردود |
| `tpl-090-hadid-gym` | 8 | 1 | 12.5٪ | مردود |
| `tpl-090-multi-department-sports` | 8 | 1 | 12.5٪ | مردود |
| `tpl-101-shatla-plants` | 8 | 1 | 12.5٪ | مردود |
| `tpl-102-khadra-nursery` | 8 | 1 | 12.5٪ | مردود |
| `women-fashion-bazaar` | 8 | 1 | 12.5٪ | مردود |
| `bags-maison` | 9 | 1 | 11.1٪ | مردود |
| `kids-fashion-maison` | 9 | 1 | 11.1٪ | مردود |
| `menswear-maison` | 9 | 1 | 11.1٪ | مردود |
| `modest-wear-maison` | 9 | 1 | 11.1٪ | مردود |
| `shoes-maison` | 9 | 1 | 11.1٪ | مردود |
| `tpl-020-shoes-sole-atelier` | 9 | 1 | 11.1٪ | مردود |
| `tpl-032-beauty-glow-lab` | 9 | 1 | 11.1٪ | مردود |
| `tpl-047-nocturne-gaming` | 9 | 1 | 11.1٪ | مردود |
| `tpl-054-culina-housewares` | 9 | 1 | 11.1٪ | مردود |
| `tpl-055-daralbait-housewares` | 9 | 1 | 11.1٪ | مردود |
| `tpl-104-aseesa-decor` | 9 | 1 | 11.1٪ | مردود |
| `tpl-112-atelier-jewelry` | 9 | 1 | 11.1٪ | مردود |
| `women-fashion-maison` | 9 | 1 | 11.1٪ | مردود |
| `tpl-050-marlin-furniture` | 10 | 1 | 10.0٪ | مردود |
| `tpl-058-souq-grocery` | 10 | 1 | 10.0٪ | مردود |
| `tpl-076-wasla-cloud-kitchen` | 10 | 1 | 10.0٪ | مردود |
| `tpl-044-orbit-motion-mobiles` | 11 | 1 | 9.1٪ | مردود |
| `tpl-052-riwaq-furniture` | 11 | 1 | 9.1٪ | مردود |
| `tpl-056-beit-housewares` | 11 | 1 | 9.1٪ | مردود |
| `ai-nexus-institute` | 10 | 0 | 0.0٪ | مردود |
| `bags-lumiere` | 2 | 0 | 0.0٪ | مردود |
| `bags-noor` | 6 | 0 | 0.0٪ | مردود |
| `bloom-studio` | 6 | 0 | 0.0٪ | مردود |
| `bold-fashion` | 3 | 0 | 0.0٪ | مردود |
| `cafe-demo` | 4 | 0 | 0.0٪ | مردود |
| `code-camp-junior` | 10 | 0 | 0.0٪ | مردود |
| `craft-demo` | 1 | 0 | 0.0٪ | مردود |
| `cyber-shield-academy` | 10 | 0 | 0.0٪ | مردود |
| `elegant-luxe` | 7 | 0 | 0.0٪ | مردود |
| `fakhama-elite` | 7 | 0 | 0.0٪ | مردود |
| `fresh-cart` | 7 | 0 | 0.0٪ | مردود |
| `frontend-craft-studio` | 10 | 0 | 0.0٪ | مردود |
| `furniture-demo` | 5 | 0 | 0.0٪ | مردود |
| `kids-fashion-lumiere` | 2 | 0 | 0.0٪ | مردود |
| `kids-fashion-noor` | 6 | 0 | 0.0٪ | مردود |
| `kwrsat` | 7 | 0 | 0.0٪ | مردود |
| `kwrsat-2026` | 7 | 0 | 0.0٪ | مردود |
| `marketplace-avenue-ar` | 1 | 0 | 0.0٪ | مردود |
| `menswear-lumiere` | 2 | 0 | 0.0٪ | مردود |
| `modest-wear-lumiere` | 2 | 0 | 0.0٪ | مردود |
| `modest-wear-noor` | 6 | 0 | 0.0٪ | مردود |
| `nile-elegance-eg` | 7 | 0 | 0.0٪ | مردود |
| `shoes-lumiere` | 2 | 0 | 0.0٪ | مردود |
| `shoes-noor` | 6 | 0 | 0.0٪ | مردود |
| `skill-lab` | 8 | 0 | 0.0٪ | مردود |
| `tpl-015-modest-souq-cod` | 9 | 0 | 0.0٪ | مردود |
| `tpl-026-paper-fragrance-perfume` | 9 | 0 | 0.0٪ | مردود |
| `tpl-027-attar-market-perfume` | 9 | 0 | 0.0٪ | مردود |
| `tpl-028-ritual-apothecary-perfume` | 9 | 0 | 0.0٪ | مردود |
| `tpl-030-beauty-neve-light` | 8 | 0 | 0.0٪ | مردود |
| `tpl-037-bilateral-contrast-electronics` | 10 | 0 | 0.0٪ | مردود |
| `tpl-045-brightstage-gaming` | 9 | 0 | 0.0٪ | مردود |
| `tpl-051-sadou-furniture` | 1 | 0 | 0.0٪ | مردود |
| `tpl-057-baqala-grocery` | 9 | 0 | 0.0٪ | مردود |
| `tpl-059-khayr-grocery` | 9 | 0 | 0.0٪ | مردود |
| `tpl-061-bustan-produce` | 10 | 0 | 0.0٪ | مردود |
| `tpl-062-khudra-produce` | 10 | 0 | 0.0٪ | مردود |
| `tpl-063-rawda-produce` | 9 | 0 | 0.0٪ | مردود |
| `tpl-069-noor-pharmacy` | 11 | 0 | 0.0٪ | مردود |
| `tpl-070-afia-pharmacy` | 11 | 0 | 0.0٪ | مردود |
| `tpl-072-original-pharmacy` | 10 | 0 | 0.0٪ | مردود |
| `tpl-072-sehaty-pharmacy` | 11 | 0 | 0.0٪ | مردود |
| `tpl-077-conversion-fashion-bakery` | 8 | 0 | 0.0٪ | مردود |
| `tpl-078-lean-astra-bakery` | 8 | 0 | 0.0٪ | مردود |
| `tpl-079-gulf-luxurious-bakery` | 8 | 0 | 0.0٪ | مردود |
| `tpl-080-furn-al-hara` | 9 | 0 | 0.0٪ | مردود |
| `tpl-080-original-bakery` | 9 | 0 | 0.0٪ | مردود |
| `tpl-081-motion-story-pets` | 8 | 0 | 0.0٪ | مردود |
| `tpl-081-rafiq-sunroom` | 8 | 0 | 0.0٪ | مردود |
| `tpl-082-marketplace-multi-pets` | 8 | 0 | 0.0٪ | مردود |
| `tpl-082-miao-playhouse` | 8 | 0 | 0.0٪ | مردود |
| `tpl-083-anees-supply` | 8 | 0 | 0.0٪ | مردود |
| `tpl-083-gulf-market-pets` | 8 | 0 | 0.0٪ | مردود |
| `tpl-084-kufuf-care` | 9 | 0 | 0.0٪ | مردود |
| `tpl-084-original-pets` | 9 | 0 | 0.0٪ | مردود |
| `tpl-085-nileline-parts` | 8 | 0 | 0.0٪ | مردود |
| `tpl-086-flexbay-parts` | 9 | 0 | 0.0٪ | مردود |
| `tpl-088-warsha-auto` | 9 | 0 | 0.0٪ | مردود |
| `tpl-089-image-led-sports` | 8 | 0 | 0.0٪ | مردود |
| `tpl-089-nafas-athletic` | 8 | 0 | 0.0٪ | مردود |
| `tpl-091-gulf-market-sports` | 7 | 0 | 0.0٪ | مردود |
| `tpl-091-midan-sports` | 7 | 0 | 0.0٪ | مردود |
| `tpl-092-khatwa-daily` | 9 | 0 | 0.0٪ | مردود |
| `tpl-092-original-sports` | 9 | 0 | 0.0٪ | مردود |
| `tpl-093-friendly-craft-stationery` | 8 | 0 | 0.0٪ | مردود |
| `tpl-093-waraq-books` | 8 | 0 | 0.0٪ | مردود |
| `tpl-094-commercial-grid-stationery` | 8 | 0 | 0.0٪ | مردود |
| `tpl-094-nile-library` | 8 | 0 | 0.0٪ | مردود |
| `tpl-095-gulf-market-stationery` | 8 | 0 | 0.0٪ | مردود |
| `tpl-095-qalam-stationery` | 8 | 0 | 0.0٪ | مردود |
| `tpl-096-original-stationery` | 9 | 0 | 0.0٪ | مردود |
| `tpl-096-raff-home-library` | 9 | 0 | 0.0٪ | مردود |
| `tpl-097-hadiya-boxes` | 8 | 0 | 0.0٪ | مردود |
| `tpl-097-symmetric-clean-gifts` | 8 | 0 | 0.0٪ | مردود |
| `tpl-098-fast-blocks-gifts` | 8 | 0 | 0.0٪ | مردود |
| `tpl-098-sanaa-crafts` | 8 | 0 | 0.0٪ | مردود |
| `tpl-099-gulf-market-gifts` | 8 | 0 | 0.0٪ | مردود |
| `tpl-099-zeina-gifts` | 8 | 0 | 0.0٪ | مردود |
| `tpl-100-box-gifting` | 9 | 0 | 0.0٪ | مردود |
| `tpl-103-waha-plants` | 7 | 0 | 0.0٪ | مردود |
| `tpl-105-nazra-optical` | 8 | 0 | 0.0٪ | مردود |
| `tpl-106-adasa-eyewear` | 8 | 0 | 0.0٪ | مردود |
| `tpl-107-bareq-sunglasses` | 8 | 0 | 0.0٪ | مردود |
| `tpl-108-atar-daily` | 9 | 0 | 0.0٪ | مردود |
| `tpl-109-horizon-gold-jewelry` | 8 | 0 | 0.0٪ | مردود |
| `tpl-110-neve-jewelry` | 9 | 0 | 0.0٪ | مردود |
| `tpl-111-souq-jewelry` | 8 | 0 | 0.0٪ | مردود |
| `tpl-113-calm-clean-tools` | 8 | 0 | 0.0٪ | مردود |
| `tpl-114-flex-store-tools` | 9 | 0 | 0.0٪ | مردود |
| `tpl-115-gulf-market-tools` | 8 | 0 | 0.0٪ | مردود |
| `tpl-116-original-tools` | 9 | 0 | 0.0٪ | مردود |
| `tpl-117-bazaar-editorial` | 9 | 0 | 0.0٪ | مردود |
| `tpl-118-marsa-department` | 9 | 0 | 0.0٪ | مردود |
| `tpl-119-waha-market` | 8 | 0 | 0.0٪ | مردود |
| `tpl-120-plaza-market` | 10 | 0 | 0.0٪ | مردود |
| `tpl-121-classic` | 1 | 0 | 0.0٪ | مردود |
| `tpl-122-layan-beauty` | 1 | 0 | 0.0٪ | مردود |
| `tpl-126-classic-clean` | 1 | 0 | 0.0٪ | مردود |
| `turbo-parts` | 6 | 0 | 0.0٪ | مردود |
| `velvet-glow` | 8 | 0 | 0.0٪ | مردود |
| `women-fashion-lumiere` | 2 | 0 | 0.0٪ | مردود |

## ٣-ب) ملفات ٠٨٥–٠٨٨ (قطع غيار سيارات) — ورقة تمييز

أربع ملفات ثيم في نطاق ٠٨٠–٠٩٩ مالهاش كارت في البرنامج؛ اتضافت هنا عشان «ورقة تمييز لكل قالب»
تكون كاملة قبل أي اعتماد. عمود «مكوّنات» = عدد مفاتيح `settings` بتاعة السكشن.

### `tpl-085-nileline-parts` — ملف ثيم 085/120 · قطع غيار سيارات · نايل لاين — قطع غيار

سكشنات الهوم: **8** · عناصر جديدة: **0** · النسبة: **0٪** · البالِت مشترك مع **0** قالب · نفس تسلسل الهوم عند: `tpl-077-conversion-fashion-bakery`، `tpl-081-motion-story-pets`، `tpl-081-rafiq-sunroom`، `tpl-089-image-led-sports` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · benefit-ribbon | 7 | `elegant-luxe` +40 | مُعاد |
| 2 | hero-banner · dawn-image-banner | 13 | `tpl-074-flex-store-restaurants` +4 | مُعاد |
| 3 | featured-collections · editorial-categories | 4 | `tpl-081-motion-story-pets` +22 | مُعاد |
| 4 | product-grid · spec-rack | 5 | `tpl-085-nileline-parts` +6 | مُعاد |
| 5 | look-mosaic · masonry | 5 | `tpl-056-beit-housewares` +16 | مُعاد |
| 6 | reviews · compact | 3 | `tpl-050-marlin-furniture` +24 | مُعاد |
| 7 | features-bar · delivery-clarity | 3 | `tpl-057-baqala-grocery` +16 | مُعاد |
| 8 | newsletter · minimal | 4 | `anjella-boutique` +42 | مُعاد |

### `tpl-086-flexbay-parts` — ملف ثيم 086/120 · قطع غيار سيارات · فلكس باي — قطع وخدمة

سكشنات الهوم: **9** · عناصر جديدة: **0** · النسبة: **0٪** · البالِت مشترك مع **0** قالب · نفس تسلسل الهوم عند: `tpl-110-neve-jewelry`، `tpl-114-flex-store-tools` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | promo-strip · sale-signal | 7 | `soft-graceful` +24 | مُعاد |
| 2 | hero-banner · split-panel | 13 | `tpl-086-flexbay-parts` +3 | مُعاد |
| 3 | featured-collections · standard-showcase | 4 | `tpl-052-riwaq-furniture` +18 | مُعاد |
| 4 | offer-bento · campaign-stack | 4 | `tpl-046-forgebox-gaming` +8 | مُعاد |
| 5 | product-grid · retail-air-grid | 5 | `tpl-082-marketplace-multi-pets` +6 | مُعاد |
| 6 | features-bar · trust-strip | 3 | `tpl-055-daralbait-housewares` +18 | مُعاد |
| 7 | social-gallery · grid | 5 | `tpl-038-lean-panel-electronics` +40 | مُعاد |
| 8 | journal-strip · editorial-cards | 4 | `tpl-060-makhzan-grocery` +20 | مُعاد |
| 9 | newsletter · split-panel | 4 | `airlume-ai` +25 | مُعاد |

### `tpl-087-souq-auto-market` — ملف ثيم 087/120 · قطع غيار سيارات · سوق قطع الغيار

سكشنات الهوم: **1** · عناصر جديدة: **1** · النسبة: **100٪** · البالِت مشترك مع **3** قالب · نفس تسلسل الهوم عند: `tpl-121-classic`، `tpl-126-classic-clean` → **صالح**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | dawn-home | 20 | — | جديد |

### `tpl-088-warsha-auto` — ملف ثيم 088/120 · قطع غيار سيارات · ورشتك — قطع وميكانيكا

سكشنات الهوم: **9** · عناصر جديدة: **0** · النسبة: **0٪** · البالِت مشترك مع **0** قالب · نفس تسلسل الهوم عند: `tpl-080-furn-al-hara`، `tpl-080-original-bakery`، `tpl-092-khatwa-daily`، `tpl-092-original-sports` → **مردود**

| # | العنصر | مكوّنات | موجود قبل كده في | جديد؟ |
|---|--------|--------:|------------------|-------|
| 1 | hero-banner · speed-banner | 13 | `tpl-055-daralbait-housewares` +4 | مُعاد |
| 2 | look-planner · chips | 7 | `tpl-076-wasla-cloud-kitchen` +8 | مُعاد |
| 3 | look-mosaic · bento | 5 | `tpl-052-riwaq-furniture` +13 | مُعاد |
| 4 | featured-collections · fast-nav-grid | 4 | `tpl-050-marlin-furniture` +20 | مُعاد |
| 5 | product-grid · spec-rack | 5 | `tpl-085-nileline-parts` +6 | مُعاد |
| 6 | offer-bento · daily-picks | 4 | `tpl-038-lean-panel-electronics` +23 | مُعاد |
| 7 | reviews · voice-notes | 3 | `tpl-076-wasla-cloud-kitchen` +7 | مُعاد |
| 8 | features-bar · system-assurance | 3 | `tpl-052-riwaq-furniture` +19 | مُعاد |
| 9 | newsletter · editorial-strip | 4 | `atelier-nova` +27 | مُعاد |

## ٤) اللي لسه مش مقاس (بصراحة)

| البند | الحالة | المطلوب |
|-------|--------|---------|
| نسبة «المطابقة للمطلوب» (≥٩٥٪) | **غير مقاسة** | لقطة مرجع لكل قالب + سكرين القالب عند ١٤٤٠/٣٩٠ — المرجع مش متسجل في كارت أي قالب لحد الآن |
| حكم تصميم Antigravity | **غير موجود** | مراجعة تصميم لكل قالب قبل الاعتماد |
| `pageUrl` لكل قالب | **متحقق حي ٢٠٢٦-١٢-١٥** | ١٦/١٦ كارت + ٣٣/٣٣ تسليم قديم فتحوا بالقالب الصح (DOM + سكرين ١٤٤٠/٣٩٠) — اللينكات والقياسات في `docs/reports/template-live-links-2026-12-15.md` |

## ٥) خطة إعادة العمل

زي ما هي في `docs/reports/TEMPLATE_STANDARD_90.md` §٦: ٢ قالب/يوم من ٢٠٢٦-١٢-١٥ لـ٢٠٢٦-١٢-٢٤، وكل قالب مايتقفلش غير بالأربعة (لينك لايف + ورقة تمييز + ورقة مقارنة + حكم Antigravity).

## ٦) عطل اتصلح في نفس الجولة — المعاينة كانت بتعرض كتالوج تاني

قبل أي كلام عن «٩٠٪ عناصر جديدة»: المعاينة الحية للـ١٦ قالب كانت **بتعرض منتجات متجر تاني**. الدليل من الصفحة نفسها (`tpl-093-friendly-craft-stationery` = قالب مكتبة/قرطاسية):

```
featured-collections  ← أدوات المطبخ · المائدة والضيافة · التخزين والتنظيم · التنظيف والعناية
product-grid          ← طقم عشاء سيراميك ١٢ قطعة · طقم ملاعق ستانلس ١٦ قطعة · كوبايات كريستال ٦ قطع
```

مصدرها `apps/frontend/src/storefront/preview/archetypeDatasets.ts` → `resolveArchetypeCatalog`:

- السطر ٢٤١٩ قبل التعديل: `tid.includes('craft')` كان بيمسك `tpl-093-friendly-craft-stationery` ويرجّع `HOUSEWARES_CATALOG` — مكتبة بتعرض أدوات مطبخ.
- آخر الدالة كان `return FASHION_CATALOG` — فأي قالب مش متطابق بالاسم بيرجع كتالوج ملابس نسائية (`tpl-002`)، وده اللي كان بيخلي الـ١٦ كلهم يبانوا نفس المتجر.

الإصلاح: خريطة صريحة لأرقام ٠٨٠–٠٩٩ قبل أي مطابقة نصية:

| المجموعة | الكتالوج |
|----------|----------|
| ٠٨٠ حلويات ومخبوزات | `CAFE_CATALOG` (فيه قسم مخبوزات) |
| ٠٨١–٠٨٤ حيوانات أليفة | `PETS_CATALOG` |
| ٠٨٩–٠٩٢ رياضة ولياقة | `SPORTS_CATALOG` |
| ٠٩٣–٠٩٦ كتب وأدوات مكتبية | `STATIONERY_CATALOG` (**جديد**: كتب/دفاتر/أقلام/مستلزمات مدرسية) |
| ٠٩٧–٠٩٩ هدايا وحرف يدوية | `GIFTS_CATALOG` |

**اللي لسه بايظ ومش في نطاق الجولة:** `tpl-085..088` (قطع سيارات) لسه بيرجع `FASHION_CATALOG` لأن مفيش كتالوج قطع غيار في المكتبة — محتاج كتالوج جديد في جولة تانية.
