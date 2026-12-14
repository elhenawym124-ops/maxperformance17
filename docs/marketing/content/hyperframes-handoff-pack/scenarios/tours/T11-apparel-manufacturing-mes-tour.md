# T11 — جولة تصنيع الملابس وإدارة الإنتاج MES الكاملة (Apparel Manufacturing & MES Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-02..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T11` — `S2_F1_T11_apparel-manufacturing-mes-tour` |
| **الشريحة المستهدفة (Segment)** | مصانع الملابس والبراندات المحلية التي تدير خطوط الإنتاج والمصانع الشريكة بالورق وجروبات واتساب وتعاني من هالك القماش وفروق التكلفة |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `t11_01_tech_packs.mp4` · `t11_02_fabric_calculator.mp4` · `t11_03_sample_share.mp4` · `t11_04_orders_factory_portal.mp4` · `t11_05_manufacturing_reports.mp4` |
| **المسارات والواجهات الحقيقية** | `/manufacturing/tech-packs` ← `/manufacturing/fabric-calculator` ← `/share/sample/:token` ← `/manufacturing/orders` و`/factory-portal/:token` ← `/manufacturing/reports` |
| **الجملة الختامية المقفلة** | «من التيك باك للقطعة الجاهزة. كل متر قماش محسوب.» |
| **الأرقام المعتمدة فقط** | `5` محطات إنتاج · `12` ثانية *(ممنوع أي نسب مئوية مخترعة لتقليل الهالك أو أرقام أسعار)* |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`مصنع`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T11` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري مباشر (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`Every Meter Counted` — الأساسية) | ضبط استهلاك القماش والهالك من أول خطوة | كل متر قماش بيطلع من مصنعك محسوب. | <span dir="rtl">كل متر قماش <span style="color:#FF8A68">محسوب بدقة</span></span> | مسار نقطي أفقي من 5 عقد بلون `#1C2E2C` يضيء خط `#FF8A68` عبره `R→L` في `0.35s` من «تيك باك» إلى «تقرير الهالك» · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Zero WhatsApp Chaos`) | إنهاء فوضى متابعة المصانع الشريكة والعينات | بتابع عيناتك ومصانعك على جروبات واتساب؟ | <span dir="rtl">شغل مصنعك <span style="color:#3EC8B7">بدون فوضى</span></span> | بطاقتان على `#0E1A19`: يميناً رابط اعتماد العينة العام ويساراً بوابة المصنع الشريك؛ خط hairline `#E2603F` يربطهما `R→L` مع `single_click @ 0.5s`. |
| **Hook C** (`Cost Variance Alert`) | كشف فرق التكلفة قبل تسعير الكولكشن | عارف فرق التكلفة الفعلي في آخر تشغيلة؟ | <span dir="rtl">فرق التكلفة <span style="color:#FF8A68">قدامك لايف</span></span> | شريط مقارنة «مخطط / فعلي» على `#081110` ينكشف بمسح `R→L` بلون `#3EC8B7` و`#FF8A68` بـ `tabular-nums` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | كل متر قماش بيطلع من مصنعك محسوب. | كل متر قماش محسوب بدقة | `HookCard` (A/B/C) على `#081110` | مسار 5 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Station1_TechPacks` | `3.0` | `18.0` | نبدأ من المحطة الأولى: ملف التيك باك. جوه `/manufacturing/tech-packs` بتبني مواصفات الموديل. جدول المقاسات والخامات والإكسسوارات في ملف واحد. كل تفصيلة واضحة قبل ما تقطع أول قطعة. | 1 · ملف التيك باك | `t11_01_tech_packs.mp4` (`/manufacturing/tech-packs`) + شريط تقدم `R→L` (1/5) | بداية الموسيقى `-18dB` عند `3.0s` · زووم `1.00 -> 1.10` على جدول المقاسات والخامات · `swoosh_200ms @ 3.0s` |
| `S03_Station2_FabricCalc` | `21.0` | `18.0` | المحطة التانية: حاسبة القماش في `/manufacturing/fabric-calculator`. بتدخل كميات كل مقاس وعرض التوب. الحاسبة بتطلعلك إجمالي الأمتار المطلوبة للقص. قرار شراء الخامة بيتاخد على حسابات مش تخمين. | 2 · حاسبة القماش | `t11_02_fabric_calculator.mp4` (`/manufacturing/fabric-calculator`) + `AST-03` + `AST-04` | `RTL Slide` (`200ms`) · `AST-04` ينقر «احسب الاستهلاك» · أرقام الأمتار تستقر `tabular-nums` · `single_click @ 28.0s` |
| `S04_Station3_SampleShare` | `39.0` | `17.0` | العينة جهزت ومحتاج موافقة العميل؟ ابعتله رابط `/share/sample/:token` المباشر. يفتح صور العينة والمقاسات من غير تسجيل دخول. ويضغط اعتماد أو يكتب تعديلاته في لحظتها. | 3 · اعتماد العينة برابط | `t11_03_sample_share.mp4` (`/share/sample/:token`) + `AST-04` | انتقال `2f white flash` (`0.08`) · `AST-04` ينقر زر «اعتماد العينة» · شارة `#0F8A5F` تكتمل `R→L` · `single_click @ 48.0s` |
| `S05_Station4_Orders_Portal` | `56.0` | `20.0` | نفتح أمر التشغيل في `/manufacturing/orders`. ولو شغال مع مصنع خارجي بتبعتله `/factory-portal/:token`. المصنع الشريك بيحدّث مراحل القص والحياكة والتشطيب. وإنت بتتابع التقدم لحظة بلحظة من شاشتك. | 4 · بوابة المصنع الشريك | `t11_04_orders_factory_portal.mp4` (`/manufacturing/orders` ← `/factory-portal/:token`) + `AST-04` | `RTL Whip` (`200ms`) بين أمر التشغيل وبوابة المصنع الشريك · شريط مراحل الإنتاج يمتلئ `R→L` بلون `#3EC8B7` · `swoosh_200ms @ 65.0s` |
| `S06_Station5_Scrap_Variance` | `76.0` | `18.0` | وفي المحطة الخامسة: `/manufacturing/reports`. بتشوف تقرير الهالك الفعلي لكل أمر تشغيل. وفرق التكلفة بين المخطط والفعلي قدامك بالأرقام. عشان تعرف تكلفة القطعة الحقيقية قبل البيع. | 5 · الهالك وفروق التكلفة | `t11_05_manufacturing_reports.mp4` (`/manufacturing/reports`) + `AST-03` | انتقال `2f white flash` (`0.08`) · أرقام الهالك وفروق التكلفة تستقر `1.20 -> 1.00` + خط `1px #E2603F` `R→L` · `clean_coin @ 86.0s` |
| `S07_Closing_Manifesto` | `94.0` | `8.0` | من التيك باك للقطعة الجاهزة. كل متر قماش محسوب. ابدأ بحساب مجاني بدون بطاقة واكتب «مصنع». | كل متر قماش محسوب | شريط الـ 5 محطات مضاء `#3EC8B7` على `#081110` مع إبراز كلمة `مصنع` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر المحطات الخمس · `soft_tick @ 96.0s, 99.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «مصنع» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | كل متر قماش بيطلع من مصنعك محسوب. | كل متر قماش محسوب بدقة | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 5 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_TechPack_And_Fabric` | `3.0` | `12.0` | بتجهز الموديل في `/manufacturing/tech-packs`. وتحسب أمتار التوب في `/manufacturing/fabric-calculator`. | تيك باك وحاسبة قماش | قصّ `9:16` لـ `t11_01_tech_packs.mp4` + `t11_02_fabric_calculator.mp4` + `AST-03` | بداية الموسيقى `-18dB` عند `3.0s` · `RTL Slide` · عداد الأمتار `tabular-nums` · `single_click @ 9.0s` |
| `R03_Sample_Approval` | `15.0` | `11.0` | تبعت رابط `/share/sample/:token` للعميل. يراجع العينة ويعتمدها بضغطة واحدة. | اعتماد العينة برابط | قصّ `9:16` لـ `t11_03_sample_share.mp4` + `AST-04` | انتقال `2f white flash` (`0.08`) · نقر اعتماد `#0F8A5F` · `single_click @ 20.0s` |
| `R04_Orders_PartnerPortal` | `26.0` | `12.0` | أمر التشغيل في `/manufacturing/orders`. والمصنع الشريك بيحدّث المراحل من `/factory-portal/:token`. | بوابة المصنع الشريك | قصّ `9:16` لـ `t11_04_orders_factory_portal.mp4` + `AST-04` | `RTL Whip` (`200ms`) · شريط التقدم `#3EC8B7` `R→L` · `swoosh_200ms @ 26.0s` |
| `R05_Scrap_And_Variance` | `38.0` | `11.0` | وفي `/manufacturing/reports` الهالك وفرق التكلفة قدامك. بتعرف تكلفة القطعة الحقيقية لايف. | الهالك وفروق التكلفة | قصّ `9:16` لـ `t11_05_manufacturing_reports.mp4` + `AST-03` | استقرار أرقام `tabular-nums` + خط `1px #E2603F` `R→L` · `clean_coin @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | من التيك باك للقطعة الجاهزة. اكتب «مصنع» لحساب مجاني بدون بطاقة. | اكتب كلمة مصنع | بطاقة الجملة الختامية على `#081110` + إبراز `مصنع` `#FF8A68` | مسح خط نهائي `R→L` · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «مصنع» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. روابط `/share/sample/:token` و`/factory-portal/:token` تعمل عبر توكن وصول مخصص لكل عينة أو مصنع شريك بدون كشف بيانات حساب المصنع الرئيسي.
> 2. حاسبة القماش `/manufacturing/fabric-calculator` تحسب الاستهلاك بناءً على مدخلات الموديل وجدول المقاسات وعرض القماش المدخلة في النظام، ولا تُقدَّم كبديل لبرامج الرسم الصناعي (CAD Marker) الخارجية.
> 3. تقارير الهالك (`Scrap`) وفروق التكلفة (`Cost Variance`) في `/manufacturing/reports` تعتمد على إدخال الكميات والتكاليف الفعلية لكل أمر تشغيل على الشاشة التفاعلية — ممنوع تماماً ادعاء نسب مئوية مخترعة لتقليل الهالك أو أرقام أسعار أو وعود ضمان.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** كل أسماء البراندات، المصانع الشريكة، أرقام الهواتف، عناوين التسليم، وروابط التوكن في اللقطات يجب أن تكون من **حساب ديمو وهمي 100%** مع قناع `Blur (12px)` إضافي على شريط العنوان (`:token`) وأرقام الهواتف والتفاصيل المالية الحقيقية. أخفِ مؤشر النظام (`OS Cursor`).

1. **`t11_01_tech_packs.mp4` (`20–25s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/manufacturing/tech-packs`**، اختر ملف تيك باك لموديل ديمو (مثلاً: سويتشيرت قطن)، استعرض المواصفات الفنية وجدول المقاسات وقائمة الخامات والإكسسوارات.
2. **`t11_02_fabric_calculator.mp4` (`18–25s`):**
   - افتح **`/manufacturing/fabric-calculator`**، أدخل كميات تجريبية للمقاسات وعرض القماش، واضغط الحساب لإظهار إجمالي الأمتار المطلوبة بوضوح بـ `tabular-nums`.
3. **`t11_03_sample_share.mp4` (`18–22s`):**
   - افتح رابط العينة العام **`/share/sample/:token`** في نافذة نظيفة بدون تسجيل دخول (مع تمويه التوكن في شريط العنوان بـ `Blur 12px`)، استعرض بطاقة العينة وانقر زر اعتماد العينة.
4. **`t11_04_orders_factory_portal.mp4` (`25–30s`):**
   - **الجزء A:** افتح **`/manufacturing/orders`** وأظهر أمر تشغيل نشطاً بمراحله وحالة المصنع الشريك.
   - **الجزء B:** افتح **`/factory-portal/:token`** وحدّث مرحلة تنفيذ (قص ← حياكة ← تشطيب) لتظهر علامة التحديث المباشر.
5. **`t11_05_manufacturing_reports.mp4` (`20–25s`):**
   - افتح **`/manufacturing/reports`** وأظهر مؤشرات الهالك (`Scrap`) وجدول مقارنة التكلفة المخططة مقابل الفعلية (`Cost Variance`) ببيانات ديمو واضحة.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T11_Shot01_Five_Station_MES_RTL_Rail
PALETTE: Night #081110 backdrop, Petrol #013735 / #3EC8B7, Persimmon #E2603F / #FF8A68, Hairline #1C2E2C
TOKENS: import ../../assets/tokens.css
REFERENCE: Persistent top progress rail overlaid across all 5 MES stations in T11
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked architectural header bar inside top safe zone (16:9 top 32px; 9:16 top 180px).
SUBJECT: 5 minimalist nodes connected by a 2px hairline rail labeled Right-to-Left: "تيك باك" -> "حاسبة القماش" -> "اعتماد العينة" -> "بوابة المصنع" -> "التقارير".
MOTION: On each station entry, active 2px #E2603F bar wipes R->L in 16f cubic-bezier(0.16, 1, 0.3, 1); completed nodes turn #3EC8B7; current node pulses once with a 1px ring.
CONSTRAINTS: Strict R->L direction, IBM Plex Sans Arabic Bold, letter-spacing normal, zero emojis, zero logo, zero purple/gold.
AUDIO: soft_tick on each station unlock.
```

```text
SHOT: T11_Shot02_TechPack_To_FabricCalculator
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t11_01_tech_packs.mp4 + ../../assets/raw-screens/t11_02_fabric_calculator.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Macro zoom 1.00 -> 1.10 on Tech Pack size-spec table, then 200ms RTL Slide into `/manufacturing/fabric-calculator`.
SUBJECT: Structured garment spec sheet transitioning into live fabric consumption calculation with AST-03 meter readout.
MOTION: AST-04 24px #E2603F ring cursor hovers 6f over the calculate action, clicks (scale 1.00 -> 0.84 -> 1.00 + 48px ring fade), AST-03 tabular-nums output rolls up in 14f with a 2px #E2603F underline drawing R->L.
CONSTRAINTS: Blur any brand phone/contact at 12px, tabular-nums on meter figures, zero OS cursor, zero faces, zero glitch.
AUDIO: swoosh_200ms on RTL Slide, single_click on calculate, soft_tick on meter settle.
```

```text
SHOT: T11_Shot03_PublicSampleApproval_To_FactoryPortal
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Night Petrol #3EC8B7, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t11_03_sample_share.mp4 + ../../assets/raw-screens/t11_04_orders_factory_portal.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Static punch 1.00 -> 1.06 on public sample approve button in `/share/sample/:token`, followed by 6f RTL Whip into `/factory-portal/:token` stage progress.
SUBJECT: No-login client sample approval flipping to approved #0F8A5F, then external partner factory updating sewing/finishing stage on `/factory-portal/:token`.
MOTION: AST-04 clicks approve; #0F8A5F badge fills R->L in 8f with 6f checkmark stroke; RTL Whip lands on factory portal where stage bar advances R->L in 14f ease-maxp in #3EC8B7.
CONSTRAINTS: Blur URL `:token` segment at 12px, strict R->L stage progression, zero OS cursor, zero spin/bounce.
AUDIO: single_click on sample approve, swoosh_200ms on whip, soft_tick on stage sync.
```

```text
SHOT: T11_Shot04_ScrapVariance_And_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t11_05_manufacturing_reports.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight settle on scrap and cost-variance summary row in `/manufacturing/reports`, then locked center frame for closing manifesto and AST-02.
SUBJECT: Planned vs. actual cost variance and scrap figures in IBM Plex Mono tabular-nums, followed by "من التيك باك للقطعة الجاهزة. كل متر قماش محسوب." and AST-02 End Card with keyword "مصنع".
MOTION: Variance readout settles 1.20 -> 1.00 in 6f with 1px #E2603F underline drawing R->L in 10f; 2f white flash brings Night #081110 closing card lighting all 5 nodes R->L in #3EC8B7, then AST-02 runs exact 3.0s choreography.
CONSTRAINTS: Logo appears ONLY inside final 3.0s AST-02; zero prices; zero invented %; zero emojis.
AUDIO: clean_coin on report settle, soft_tick on manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `نظام تصنيع الملابس MES في MaxP: من التيك باك وحاسبة القماش حتى بوابة المصنع الشريك وتقارير الهالك وفروق التكلفة`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  من التيك باك للقطعة الجاهزة. كل متر قماش محسوب.
  في MaxP تبني ملف التيك باك وتحدّد استهلاك القماش من حاسبة المقاسات قبل القص، وترسل رابط اعتماد العينة المباشر للعميل بدون تسجيل دخول.
  وتتابع أوامر التشغيل مع المصانع الشريكة عبر بوابة المصنع المخصصة، ثم تقرأ الهالك وفروق التكلفة بين المخطط والفعلي من شاشة التقارير مباشرة.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «مصنع» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «مصنع»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة منظومة تصنيع الملابس وإدارة الإنتاج MES:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T11
  ابدأ بإنشاء أول ملف في /manufacturing/tech-packs وجرّب /manufacturing/fabric-calculator ورابط اعتماد العينة وبوابة المصنع الشريك وتقارير الهالك.
  ```
- **الهاشتاجات:**
  `#MaxP #تصنيع_الملابس #إدارة_المصانع #تيك_باك #حاسبة_القماش #براندات_ملابس #إدارة_الإنتاج`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بفاصل hairline `#1C2E2C`: يميناً عنوان أبيض جريء `كل متر قماش` وتحته بلون `#FF8A68` `محسوب بدقة`، ويساراً مسار `RTL (R→L)` مضيء باللون `#3EC8B7` يربط بطاقة التيك باك وحاسبة القماش ببطاقة تقرير الهالك وفروق التكلفة (`IBM Plex Mono tabular-nums`) بدون أي وجوه بشرية أو أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce the Full-Cycle Authority Tour `T11` (`S2_F1_T11_apparel-manufacturing-mes-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T11-apparel-manufacturing-mes-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-02` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `t11_01_tech_packs.mp4`, `t11_02_fabric_calculator.mp4`, `t11_03_sample_share.mp4`, `t11_04_orders_factory_portal.mp4`, `t11_05_manufacturing_reports.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for numeric telemetry and routes.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) rail progression, calculator rollup, public sample approval, partner factory stage sync, and scrap/cost-variance underline using `AST-04` 24px Persimmon ring cursor (blur `:token` URLs & PII 12px; hide OS cursor).
5. Preserve the exact closing line «من التيك باك للقطعة الجاهزة. كل متر قماش محسوب.» and finish with `AST-02` (`3.0s` End Card) featuring `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة مصنع — حساب مجاني بدون بطاقة» (`مصنع` highlighted `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Guardrails: ZERO prices, ZERO trial-day claims, ZERO guarantees, ZERO invented percentages, ZERO purple/gold colors, ZERO glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S2_F1_T11_apparel-manufacturing-mes-tour_16x9_v1.mp4`
   - `output/S2_F1_T11_apparel-manufacturing-mes-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S2_F1_T11_apparel-manufacturing-mes-tour_1x1_v1.mp4`
```
