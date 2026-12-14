# T7 — جولة الكافيه والمطعم من الريسبي حتى الجرد والوردية (Café & Restaurant POS Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-01..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T7` — `S2_T7_cafe-restaurant-pos-tour` |
| **الموسم (Season)** | **الموسم الثاني (`Season 2`)** — جولات القطاعات والعمليات المتقدمة |
| **الشريحة المستهدفة (Segment)** | أصحاب الكافيهات والمطاعم ومديرو الفروع الذين يريدون ربط الريسبي والإضافات بالكاشير وحسابات الطاولات وأوامر المطبخ (KOT) وتقسيم الفاتورة بالهدر والجرد وتقرير الوردية |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-01` (في النسخة القصيرة) · `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `raw_t7_cafe_recipes.mp4` · `raw_t7_cafe_modifiers.mp4` · `raw_t7_pos_tabs_kot_split.mp4` · `raw_t7_cafe_waste.mp4` · `raw_t7_cafe_audits_shift.mp4` |
| **المسارات والواجهات الحقيقية** | `/cafe/recipes` ← `/cafe/modifiers` ← `/pos` (`حسابات الطاولات` + `KOT` + `تقسيم الفاتورة`) ← `/cafe/waste` ← `/cafe/audits` وتقرير الوردية |
| **الجملة الختامية المقفلة** | «كل كوب بيطلع. خامته وجرده متقفلين.» |
| **الأرقام المعتمدة فقط** | `5` محطات تشغيل للكافيه · `12` ثانية (`AST-01`) — صفر نسب مئوية مخترعة |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`كافيه`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T7` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري سريع وواضح (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`Cup-to-Audit` — الأساسية) | ربط الكوب المباع بالخامات والجرد والوردية | من الريسبي للكاشير للجرد. في شاشة واحدة. | <span dir="rtl">الريسبي والكاشير <span style="color:#FF8A68">والجرد مربوطين</span></span> | 5 عقد أفقية بلون `#1C2E2C` يمتد خط `#FF8A68` عبرها `R→L` في `0.35s` من «ريسبي» إلى «وردية» · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Missing Ingredients`) | لغز اختفاء الخامات في الكافيه آخر اليوم | المبيعات شغالة والخامات بتختفي؟ فين الفرق؟ | <span dir="rtl">اضبط خاماتك <span style="color:#3EC8B7">بالجرام لايف</span></span> | بطاقة ريسبي يميناً تتصل بخط hairline `#E2603F` ينسحب `R→L` إلى بطاقة الهدر والجرد يساراً على `#0E1A19` · `single_click @ 0.5s`. |
| **Hook C** (`Rush Hour POS`) | زحمة الطاولات وتقسيم الحساب وأوامر المطبخ | طاولات مفتوحة وتقسيم حساب ومطبخ مستعجل؟ | <span dir="rtl">كاشير ومطبخ <span style="color:#FF8A68">بدون زحمة</span></span> | بطاقة طاولة نشطة تنقسم بمسح `R→L` إلى إيصال `KOT` وتقسيم دفع نظيف بلون `#3EC8B7` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | من الريسبي للكاشير للجرد. في شاشة واحدة. | الريسبي والكاشير والجرد مربوطين | `HookCard` (A/B/C) على `#081110` | مسار 5 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Cafe_Recipes` | `3.0` | `17.0` | نبدأ من الأساس في `/cafe/recipes`. كل مشروب أو طبق متعرّف بخاماته الدقيقة. جرامات البن واللبن والسيرب متسجلة قدامك. أول ما يتباع كوب المخزون يتخصم لوحده. مفيش تقدير عشوائي للخامات. | 1 · الريسبي بالجرام | `raw_t7_cafe_recipes.mp4` (`/cafe/recipes`) + شريط تقدم `R→L` (`1/5`) + `AST-04` | بداية الموسيقى `-18dB` عند `3.0s` · زووم `1.00 -> 1.10` على مكونات الوصفة · `swoosh_200ms @ 3.0s` · `single_click @ 10.0s` |
| `S03_Cafe_Modifiers` | `20.0` | `15.0` | والعميل طلب لبن شوفان أو شوت زيادة؟ في `/cafe/modifiers` بتضبط كل الإضافات والاختيارات. الكاشير بيختارها بضغطة واحدة من غير كتابة. والإضافة كمان ليها خامتها وحسابها المظبوط. | 2 · الإضافات والتعديلات | `raw_t7_cafe_modifiers.mp4` (`/cafe/modifiers`) + `AST-04` | `RTL Slide` (`200ms`) · تظليل خيارات الإضافات بمسح `R→L` بلون `#3EC8B7` · `single_click @ 27.0s` |
| `S04_POS_Tabs_KOT_Split` | `35.0` | `25.0` | ندخل وقت الزحمة على `/pos`. بتفتح حساب لكل طاولة وتضيف طلباتها. وبضغطة بيطلع أمر التحضير `KOT` للمطبخ والبار. ولما الطاولة تحاسب تقدر تقسم الفاتورة بسهولة. كاش أو فيزا بين الأصحاب في ثواني. الشغل ماشي بسرعة ومن غير لخبطة. | 3 · طاولات وKOT وتقسيم | `raw_t7_pos_tabs_kot_split.mp4` (`/pos` — فتح طاولة + إرسال `KOT` + تقسيم الدفع `Split Payment`) + `AST-04` + `AST-03` | انتقال `RTL Whip` (`200ms`) · تسلسل 3 خطوات `R→L`: فتح طاولة ← إرسال `KOT` `#0F8A5F` ← نافذة تقسيم الدفع · `swoosh_200ms @ 35.0s` · `single_click @ 43.0s, 52.0s` |
| `S05_Cafe_Waste` | `60.0` | `16.0` | حصل هالك أو كوب اتكب في البار؟ مش بيتساب في الهوا. في `/cafe/waste` بتسجل الهدر بالصنف والكمية والسبب. عشان الفرق في المخزن يبقى واضح ومفسّر. وتعرف الهالك رايح فين بالضبط. | 4 · تسجيل الهدر | `raw_t7_cafe_waste.mp4` (`/cafe/waste`) + `AST-04` | انتقال `2f white flash` (`0.08`) · شريط تسجيل الهالك يمسح `R→L` بلون `#E2603F` · `single_click @ 68.0s` · `soft_tick @ 72.0s` |
| `S06_Audits_And_Shift` | `76.0` | `18.0` | وآخر اليوم نروح على `/cafe/audits` وتقرير الوردية. بتدخل الجرد الفعلي وتشوف الفارق فوراً. وتقفل الوردية بمطابقة الكاش والفيزا والمبيعات. كل وردية بتتسلم بأرقام واضحة وصريحة. | 5 · الجرد وتقرير الوردية | `raw_t7_cafe_audits_shift.mp4` (`/cafe/audits` + تقرير الوردية) + `AST-03` | انتقال `2f white flash` (`0.08`) · أرقام مطابقة الوردية `tabular-nums` تستقر `1.20 -> 1.00` + خط `1px #E2603F` `R→L` · `clean_coin @ 86.0s` |
| `S07_Closing_Manifesto` | `94.0` | `8.0` | كل كوب بيطلع. خامته وجرده متقفلين. ابدأ بحساب مجاني بدون بطاقة. واكتب كلمة «كافيه» في التعليقات. | اكتب كلمة كافيه | شريط الـ 5 محطات مضاء `#3EC8B7` على `#081110` مع إبراز الجملة الختامية و`كافيه` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر المحطات الخمس · `soft_tick @ 96.0s, 99.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «كافيه» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | من الريسبي للكاشير للجرد. في شاشة واحدة. | الريسبي والكاشير والجرد مربوطين | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 5 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_AST01_Context` | `3.0` | `12.0` | رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة. | تشغيل متكامل للكافيه | **`AST-01` (`12.0s` المونتاج الثابت)** | بداية الموسيقى `-18dB` عند `3.0s` · حركة `AST-01` المقفلة `R→L` بدون لوجو |
| `R03_Recipes_Modifiers` | `15.0` | `10.0` | عرّف خاماتك في `/cafe/recipes`. واضبط إضافاتك في `/cafe/modifiers`. | ريسبي وإضافات دقيقة | قصّ `9:16` لـ `raw_t7_cafe_recipes.mp4` + `raw_t7_cafe_modifiers.mp4` | `RTL Slide` (`200ms`) · تظليل خامات الكوب `R→L` · `single_click @ 20.0s` |
| `R04_POS_KOT_Split` | `25.0` | `13.0` | في `/pos` تفتح طاولات وتبعت `KOT` للمطبخ. وتقسم الفاتورة في ثواني. | طاولات وKOT وتقسيم | قصّ `9:16` لـ `raw_t7_pos_tabs_kot_split.mp4` + `AST-04` | `RTL Whip` (`200ms`) · إرسال `KOT` وتقسيم الدفع · `swoosh_200ms @ 25.0s` · `single_click @ 33.0s` |
| `R05_Waste_Audits_Shift` | `38.0` | `11.0` | تسجل الهالك في `/cafe/waste`. وتقفل الجرد والوردية في `/cafe/audits`. | هدر وجرد ووردية | قصّ `9:16` لـ `raw_t7_cafe_waste.mp4` + `raw_t7_cafe_audits_shift.mp4` + `AST-03` | أرقام الجرد `tabular-nums` + خط `1px #E2603F` `R→L` · `clean_coin @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | كل كوب بيطلع. خامته وجرده متقفلين. اكتب «كافيه» لحساب مجاني بدون بطاقة. | اكتب كلمة كافيه | بطاقة الجملة الختامية على `#081110` + إبراز `كافيه` بلون `#FF8A68` | خط `R→L` نهائي · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «كافيه» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. خصم الخامات التلقائي يعتمد على تعريف الوصفات (`/cafe/recipes`) والإضافات (`/cafe/modifiers`) مسبقاً داخل الحساب؛ الأرقام والمشروبات والطاولات المعروضة في الفيديو من حساب كافيه ديمو تجريبي.
> 2. طباعة إيصال `KOT` أو الفاتورة الحرارية تتطلب طابعة متصلة ومضبوطة على جهاز نقطة البيع (أو عبر تطبيق الديسكتوب).
> 3. لا يُعرض أي ادعاء بنسبة توفير محددة في الهدر، وممنوع ذكر أسعار أو فترات تجربة بالأيام أو وعود ضمان أو تصدير PDF/Excel غير مفعّل.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** استخدم قائمة مشروبات وموظفين ديمو 100% فقط. طبّق `Blur (12px)` على أي بريد إلكتروني، رقم هاتف عميل، أو اسم كاشير حقيقي إن ظهر في سجل الوردية. أخفِ مؤشر النظام (`OS Cursor`).

1. **`raw_t7_cafe_recipes.mp4` (`18–22s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/cafe/recipes`**، افتح وصفة مشروب تجريبي (مثل لاتيه) وأظهر قائمة الخامات بالجرامات والمللي المرتبطة بالمخزون.
2. **`raw_t7_cafe_modifiers.mp4` (`15–20s`):**
   - افتح **`/cafe/modifiers`**، أظهر مجموعات الإضافات (نوع الحليب، درجة السكر، إضافات إكسترا) وربطها بالأصناف.
3. **`raw_t7_pos_tabs_kot_split.mp4` (`28–35s`):**
   - افتح **`/pos`**، افتح حساب طاولة (`Table Tab`)، أضف مشروبات مع Modifiers، انقر إرسال أمر التحضير للمطبخ/البار (`KOT`)، ثم افتح خيار **تقسيم الفاتورة (`Split Payment`)** بين وسيلتي دفع.
4. **`raw_t7_cafe_waste.mp4` (`15–20s`):**
   - افتح **`/cafe/waste`**، سجّل حركة هالك تجريبية بصنف وكمية وسبب واضح لتظهر في جدول الهدر.
5. **`raw_t7_cafe_audits_shift.mp4` (`20–25s`):**
   - افتح **`/cafe/audits`** وأظهر مطابقة الرصيد الدفتري مع الجرد الفعلي، ثم استعرض ملخص **تقرير الوردية** بمطابقة المبيعات وطرق الدفع على الشاشة.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T7_Shot01_Recipes_To_Modifiers_Precision
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Night Petrol #3EC8B7, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t7_cafe_recipes.mp4 + ../../assets/raw-screens/raw_t7_cafe_modifiers.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Macro zoom 1.00 -> 1.10 on ingredient gram rows in `/cafe/recipes`, then clean 200ms RTL Slide into modifier groups in `/cafe/modifiers`.
SUBJECT: Recipe bill-of-materials table in IBM Plex Mono tabular-nums transitioning cleanly to selectable modifier chips.
MOTION: 1px #3EC8B7 highlight sweeps R->L across recipe gram rows in 14f; AST-04 24px #E2603F ring cursor selects a modifier option with 6f click pulse.
CONSTRAINTS: Strict R->L motion, zero prices emphasized as platform pricing, zero OS cursor, zero faces, zero #9F59FF or #F5D48A.
AUDIO: single_click on recipe & modifier select, swoosh_200ms on RTL Slide.
```

```text
SHOT: T7_Shot02_POS_Table_Tabs_KOT_And_Split
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t7_pos_tabs_kot_split.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Dynamic architectural three-beat crop on `/pos`: active table tab -> KOT dispatch confirmation -> Split Payment modal.
SUBJECT: Open table tab adding modified items, KOT status turning dispatched (#0F8A5F), and bill split cleanly across two payment lines.
MOTION: AST-04 clicks "KOT" (badge fills #013735 in 8f, #0F8A5F checkmark strokes in 6f); 2px #E2603F divider sweeps R->L across the split-payment columns in 12f ease-maxp.
CONSTRAINTS: Blur any demo customer/cashier PII 12px, tabular-nums on bill split amounts, zero OS cursor, zero RGB Glitch.
AUDIO: single_click on KOT and split confirm, soft_tick on payment split balance.
```

```text
SHOT: T7_Shot03_Waste_Log_To_Inventory_Audit
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t7_cafe_waste.mp4 + ../../assets/raw-screens/raw_t7_cafe_audits_shift.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Clean 1.00 -> 1.08 zoom on waste entry submission in `/cafe/waste`, followed by 2f 0.08 white flash into variance comparison in `/cafe/audits`.
SUBJECT: Logged waste row with reason tag connecting into the inventory audit variance column.
MOTION: AST-04 clicks save on waste entry; 2px #E2603F accent bar wipes R->L; white flash lands on `/cafe/audits` where actual vs. expected numbers settle cleanly.
CONSTRAINTS: Strict R->L progression, zero invented waste-reduction %, zero OS cursor, zero spin/bounce.
AUDIO: single_click on waste log, soft_tick on audit variance settle.
```

```text
SHOT: T7_Shot04_Shift_Close_And_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_t7_cafe_audits_shift.mp4 (Shift Report) + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight settle on shift reconciliation totals, then locked center frame for the closing manifesto and AST-02.
SUBJECT: Shift reconciliation summary in IBM Plex Mono tabular-nums, followed by "كل كوب بيطلع. خامته وجرده متقفلين." and AST-02 End Card with keyword "كافيه".
MOTION: Shift summary totals settle 1.20 -> 1.00 in 6f with 1px #E2603F underline drawing R->L in 10f; 2f white flash brings Night #081110 closing card, then AST-02 runs its exact 3.0s choreography.
CONSTRAINTS: Logo ONLY inside final 3.0s AST-02, zero prices, zero invented %, zero emojis, zero faces.
AUDIO: clean_coin on shift settle, soft_tick on manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `نظام كاشير وإدارة الكافيهات والمطاعم في MaxP: من الريسبي والإضافات إلى أوامر المطبخ KOT والجرد وتقرير الوردية`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  كل كوب بيطلع. خامته وجرده متقفلين.
  في MaxP تضبط الريسبي بالجرام في /cafe/recipes والإضافات في /cafe/modifiers، وتدير حسابات الطاولات وأوامر المطبخ KOT وتقسيم الفاتورة من /pos.
  ومع تسجيل الهدر في /cafe/waste والجرد وتقرير الوردية في /cafe/audits تغلق كل وردية بأرقام واضحة ومطابقة.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «كافيه» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «كافيه»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة منظومة الكافيه والمطاعم الكاملة:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T7
  ابدأ بتعريف وصفاتك في /cafe/recipes وإضافاتك في /cafe/modifiers وجرّب الطاولات وKOT وتقسيم الفاتورة من /pos.
  ```
- **الهاشتاجات:**
  `#MaxP #كاشير_كافيه #إدارة_المطاعم #نظام_POS #إدارة_الريسبي #جرد_المطاعم #تقارير_الوردية`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) يتوسطها مسار `RTL (R→L)` مضيء باللون `#FF8A68` يربط بطاقة ريسبي بالجرام يميناً بشاشة طاولة و`KOT` وتقرير وردية رقمي (`IBM Plex Mono`) يساراً، وفوق المسار عنوان أبيض جريء: `الريسبي والكاشير` وتحته بلون `#FF8A68`: `والجرد مربوطين` بدون وجوه أو أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce Season 2 Full-Cycle Authority Tour `T7` (`S2_T7_cafe-restaurant-pos-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T7-cafe-restaurant-pos-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-01` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `raw_t7_cafe_recipes.mp4`, `raw_t7_cafe_modifiers.mp4`, `raw_t7_pos_tabs_kot_split.mp4`, `raw_t7_cafe_waste.mp4`, `raw_t7_cafe_audits_shift.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for weights, KOT numbers, shift totals, and URLs.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact contiguous `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`, injecting `AST-01` at `3.0s–15.0s`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) transitions, KOT confirmation, split-payment wipe, and shift underline using `AST-04` 24px Persimmon ring cursor (blur any staff/customer PII 12px; hide OS cursor).
5. Preserve the exact closing line «كل كوب بيطلع. خامته وجرده متقفلين.» and finish with `AST-02` (`3.0s` End Card) displaying `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة كافيه — حساب مجاني بدون بطاقة» (`كافيه` in `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Truth & Brand Guardrails: ZERO prices, ZERO 14-day trial claims, ZERO guarantees, ZERO invented waste/profit percentages, ZERO `/register/merchant`, ZERO `#9F59FF`/`#F5D48A`, ZERO RGB Glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S2_T7_cafe-restaurant-pos-tour_16x9_v1.mp4`
   - `output/S2_T7_cafe-restaurant-pos-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S2_T7_cafe-restaurant-pos-tour_1x1_v1.mp4`
```
