# T4 — جولة النمو والفريق وقرارات الأرباح (Growth, Team & Decisions Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-01..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T4` — `S4_F1_T4_growth-team-decisions-tour` |
| **الشريحة المستهدفة (Segment)** | مؤسسو العلامات التجارية ومديرو التسويق والفرق التي تجمع الإعلانات والمبيعات والمهام وقائمة الدخل في نظام واحد |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-01` (في النسخة القصيرة) · `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `raw_marketing_studio.mp4` · `raw_creative_studio.mp4` · `raw_leads_pipeline.mp4` · `raw_returns_and_pnl.mp4` · `raw_desktop_workspace.mp4` *(لقطة `MaxP Workspace Desktop`)* |
| **المسارات والواجهات الحقيقية** | `/advertising/marketing-studio` ← `/advertising/creative-studio` ← `/leads/pipeline` ← `/tasks` ← `MaxP Workspace Desktop` ← `/reports/profit-loss` |
| **الجملة الختامية المقفلة** | «نفس المنصة اللي بتاخد الأوردر بتدير اللي بيجهزه.» |
| **الأرقام المعتمدة فقط** | `144` تطبيق · `23` تطبيق مجاني · `9` مراحل · `11–12` حاسبة · `12` ثانية |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`نمو`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T4` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري حاد (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) · صفر ادعاء لإنشاء حملات Google/TikTok وصفر ادعاء لتصدير PDF/Excel.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`One Platform` — الأساسية) | توحيد التسويق والفريق وقائمة الأرباح | التسويق والفريق والأرباح. في نفس المنصة. | <span dir="rtl">التسويق والفريق <span style="color:#FF8A68">في نظام واحد</span></span> | ثلاث بطاقات متتالية على `#0E1A19` (استوديو التسويق ← المهام ← الأرباح والخسائر) يربطها شريط `#FF8A68` ينسحب `R→L` في `0.3s` · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Team Alignment`) | ربط من يأخذ الطلب بمن ينفذه | نفس المنصة اللي بتاخد الأوردر بتدير فريقك. | <span dir="rtl">أوردرك وفريقك <span style="color:#3EC8B7">مكان واحد</span></span> | أيقونة `MaxP Workspace Desktop` تتصل بمسار `R→L` مع بطاقة `/tasks` وتقرير `/reports/profit-loss` · `single_click @ 0.5s`. |
| **Hook C** (`Real Profit`) | قراءة صافي الربح الحي بدل التشتت | إعلانات شغالة وفريق شغال. فين صافي ربحك؟ | <span dir="rtl">صافي ربحك <span style="color:#FF8A68">قدامك لايف</span></span> | شريط مؤشر أرباح وخسائر `tabular-nums` ينكشف بمسح `R→L` بلون `#45C28E` على `#081110` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | التسويق والفريق والأرباح. في نفس المنصة. | التسويق والفريق في نظام واحد | `HookCard` (A/B/C) على `#081110` | مسح خط `#FF8A68` `R→L` عبر 3 بطاقات · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Marketing_Studio` | `3.0` | `17.0` | نبدأ دورة النمو من `/advertising/marketing-studio`. هنا بتخطط حملة Meta Ads وتجهز المسودة. وتستخدم 11–12 حاسبة تسويقية قبل الصرف. وتتابع تنبيهات الميزانية في مكان واحد. | استوديو التسويق والحاسبات | `raw_marketing_studio.mp4` (`/advertising/marketing-studio` — ويزارد مسودة Meta Ads + الحاسبات) + `AST-03` (`11–12`) | بداية الموسيقى `-18dB` عند `3.0s` · `RTL Slide` (`200ms`) · كبسولة `AST-03` لـ `11–12` حاسبة · `single_click @ 10.0s` |
| `S03_Creative_Studio` | `20.0` | `16.0` | محتاج صور إعلانية سريعة للمنتج؟ افتح `/advertising/creative-studio` في نفس المكان. بتجهز تصاميم إعلانية متناسقة لمنتجاتك. وتنزلها جاهزة لحملاتك من غير لف. | استوديو التصاميم الإعلانية | `raw_creative_studio.mp4` (`/advertising/creative-studio` — عرض نتيجة توليد صورة منتج محفوظة) + `AST-04` | انتقال `RTL Whip` (`200ms`) · كشف التصميم بمسح `R→L` بلون `#E2603F` في `12f` · `swoosh_200ms @ 20.0s` · `soft_tick @ 29.0s` |
| `S04_Leads_Pipeline` | `36.0` | `16.0` | العميل المهتم دخل من الإعلان؟ بينزل فوراً على كانبان `/leads/pipeline`. 9 مراحل واضحة من أول تواصل للإغلاق. فريق المبيعات بيتابع كل عميل في خطوته. مفيش ليد ينسى وسط الدردشة. | 9 مراحل لليدز | `raw_leads_pipeline.mp4` (`/leads/pipeline` — سحب بطاقة عميل محتمل بين المراحل) + `AST-03` (`9`) + `AST-04` | انتقال `2f white flash` (`0.08`) · `AST-04` يسحب بطاقة العميل `R→L` عبر الكانبان · عداد `AST-03` (`9`) · `single_click @ 44.0s` |
| `S05_Tasks_And_Desktop` | `52.0` | `22.0` | وكل خطوة تشغيل بتتوزع في `/tasks`. مين مسؤول عن إيه وميعاد التسليم إمتى. والموظفين شغالين على `MaxP Workspace Desktop`. تطبيق ديسكتوب مخصص يجمع المهام والتنبيهات. الشغل ماشي قدامك من غير فوضى جروبات. | المهام وتطبيق الديسكتوب | `raw_returns_and_pnl.mp4` (قسم `/tasks` — `11.0s`) + `raw_desktop_workspace.mp4` (`MaxP Workspace Desktop` — `11.0s`) + `AST-04` | `RTL Slide` (`200ms`) من `/tasks` إلى نافذة `MaxP Workspace Desktop` · تحديث حالة مهمة `#0F8A5F` · `single_click @ 59.0s` · `swoosh_200ms @ 63.0s` |
| `S06_Profit_Loss` | `74.0` | `20.0` | وفي الآخر كله بيصب في `/reports/profit-loss`. قائمة الأرباح والخسائر قدامك مباشرة على الشاشة. تشوف الإيرادات والمصروفات وصافي النتيجة لايف. قرارات النمو بتتاخد على أرقام حقيقية. مش إحساس آخر الشهر. | تقرير الأرباح والخسائر | `raw_returns_and_pnl.mp4` (قسم `/reports/profit-loss` — عرض الأرباح والخسائر على الشاشة) + `AST-03` | انتقال `2f white flash` (`0.08`) · أرقام `tabular-nums` تستقر `1.20 -> 1.00` + خط `1px #E2603F` `R→L` · `clean_coin @ 85.0s` |
| `S07_Closing_Line` | `94.0` | `8.0` | نفس المنصة اللي بتاخد الأوردر بتدير اللي بيجهزه. ابدأ بحساب مجاني بدون بطاقة. واكتب كلمة «نمو» في التعليقات. | اكتب كلمة نمو | بطاقة الجملة الختامية على `#081110` مع إبراز كلمة `نمو` بلون `#FF8A68` | خط اتصال نهائي `R→L` بلون `#3EC8B7` يجمع التسويق والفريق والأرباح · `soft_tick @ 96.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «نمو» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | التسويق والفريق والأرباح. في نفس المنصة. | التسويق والفريق في نظام واحد | `HookCard A/B/C` (`#081110` · Safe Zone) | مسح خط `#FF8A68` `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_AST01_Context` | `3.0` | `12.0` | رسالة وصلت. بقت طلب. اتأكدنا منه. خرج للشحن. رجع تاني. ووصلت الخزنة. | منصة واحدة متكاملة | **`AST-01` (`12.0s` المونتاج الثابت)** | بداية الموسيقى `-18dB` عند `3.0s` · حركة `AST-01` المقفلة `R→L` بدون لوجو |
| `R03_Marketing_Creative` | `15.0` | `11.0` | تجهز حملة Meta في `/advertising/marketing-studio`. وتطلع تصاميمها من `/advertising/creative-studio`. | استوديو التسويق والتصاميم | قصّ `9:16` لـ `raw_marketing_studio.mp4` + `raw_creative_studio.mp4` | `RTL Slide` (`200ms`) · كشف التصميم بمسح `R→L` · `single_click @ 20.0s` |
| `R04_Pipeline_Tasks_Desktop` | `26.0` | `13.0` | الليدز بتمشي في `/leads/pipeline` على 9 مراحل. والفريق بيتابع في `/tasks` و`MaxP Workspace Desktop`. | 9 مراحل وفريقك متصل | قصّ `9:16` لـ `raw_leads_pipeline.mp4` + `/tasks` + `raw_desktop_workspace.mp4` + `AST-03` (`9`) | `RTL Whip` (`200ms`) · سحب بطاقة كانبان `R→L` · `swoosh_200ms @ 26.0s` · `soft_tick @ 34.0s` |
| `R05_Profit_Loss` | `39.0` | `10.0` | والنتيجة كلها بتظهر في `/reports/profit-loss`. صافي ربحك قدامك على الشاشة لايف. | الأرباح والخسائر لايف | قصّ `9:16` لـ `raw_returns_and_pnl.mp4` (`/reports/profit-loss`) + `AST-03` | استقرار أرقام `tabular-nums` + خط `1px #E2603F` `R→L` · `clean_coin @ 45.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | نفس المنصة اللي بتاخد الأوردر بتدير اللي بيجهزه. اكتب «نمو» لحساب مجاني بدون بطاقة. | اكتب كلمة نمو | بطاقة الجملة الختامية على `#081110` + إبراز `نمو` `#FF8A68` | خط `R→L` نهائي · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «نمو» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. داخل `/advertising/marketing-studio` **إنشاء مسودات الحملات متاح لـ Meta Ads فقط**؛ تقارير Google Ads وTikTok Ads للقراءة والمتابعة فقط — **ممنوع تماماً ادعاء إنشاء حملات Google Ads أو TikTok Ads من المنصة**.
> 2. شاشة `/reports/profit-loss` تعرض قائمة الأرباح والخسائر التفاعلية مباشرة على الشاشة — **ممنوع تماماً ادعاء تصدير PDF أو Excel**.
> 3. استوديو التصاميم `/advertising/creative-studio` يستهلك رصيد كريدت صور حقيقي ويتطلب مفتاح AI نشط داخل `public.ai_keys`، لذا تُصوَّر اللقطة مرة واحدة وتُحفظ.
> 4. ممنوع ذكر أسعار أو فترات تجربة محددة بالأيام أو ضمانات أو نسب عائد إعلاني (ROAS) مخترعة.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية والكريدت والميزانية (Pre-Flight Critical Warnings):**
> - **PII Blur:** استخدم حساب ديمو ببيانات وهمية 100% فقط، وأضف `Blur (12px)` على أي معرّف حساب إعلاني، بريد إلكتروني، اسم موظف حقيقي، أو رقم عميل. أخفِ مؤشر النظام (`OS Cursor`).
> - **تحذير الميزانية (`marketing-studio`):** ممنوع إطلاق حملة Meta بميزانية حقيقية — صوّر **بناء المسودة وفتح الويزارد والحاسبات على حساب اختبار فقط** بدون الضغط على نشر حملة مدفوعة.
> - **تحذير الكريدت (`creative-studio`):** استهلاك كريدت الصور حقيقي — نفّذ توليداً واحداً لمنتج ديمو واحفظ ملف التسجيل فوراً.

1. **`raw_marketing_studio.mp4` (`25–30s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/advertising/marketing-studio`**، استعرض الـ `11–12` حاسبة التسويقية وويزارد إعداد مسودة حملة Meta Ads (حساب اختبار فقط — بدون إطلاق)، ثم لقطة سريعة من `/advertising/facebook-ads/budget-alerts`.
2. **`raw_creative_studio.mp4` (`25–30s`):**
   - افتح **`/advertising/creative-studio`**، أظهر اختيار منتج ديمو وعرض التصميم الإعلاني المُنتَج بوضوح (تجنب إعادة التوليد حفاظاً على الكريدت).
3. **`raw_leads_pipeline.mp4` (`25–30s`):**
   - افتح **`/leads/pipeline`** وأظهر أعمدة الكانبان الـ `9` مراحل، واسحب بطاقة عميل محتمل تجريبي بسلاسة من مرحلة إلى التالية.
4. **`raw_returns_and_pnl.mp4` (`25s` — أجزاء `/tasks` و`/reports/profit-loss` لـ `T4`):**
   - **الجزء A:** افتح **`/tasks`** وأظهر قائمة المهام المسندة للفريق التجريبي وتغيير حالة مهمة إلى مكتملة.
   - **الجزء B:** افتح **`/reports/profit-loss`** وأظهر جدول ومؤشرات الأرباح والخسائر التفاعلية على الشاشة (بدون النقر على أي زر تصدير).
5. **`raw_desktop_workspace.mp4` (`15–20s`):**
   - افتح تطبيق **`MaxP Workspace Desktop`** على سطح المكتب ببيانات حساب الديمو (خلفية نظيفة بدون إشعارات شخصية)، وأظهر شاشة المهام والتنبيهات المتزامنة مع الويب.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T4_Shot01_Marketing_To_Creative_Studio
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_marketing_studio.mp4 + ../../assets/raw-screens/raw_creative_studio.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Clean 16:9 crop on `/advertising/marketing-studio` Meta Ads draft wizard & calculators with AST-03 pill ("11–12"), followed by 6f RTL whip into `/advertising/creative-studio` rendered product ad.
SUBJECT: Marketing calculator telemetry transitioning into finished ad creative reveal inside Creative Studio.
MOTION: AST-03 pill pops to "11–12" (tabular-nums) in 14f; RTL whip reveals Creative Studio canvas where a 2px #E2603F wipe sweeps R->L across the generated product creative in 12f ease-maxp.
CONSTRAINTS: Meta Ads draft UI only (zero Google/TikTok campaign creation claims), blur ad account IDs 12px, zero OS cursor, zero faces, zero glitch.
AUDIO: single_click on calculator select, swoosh_200ms on whip, soft_tick on creative reveal.
```

```text
SHOT: T4_Shot02_Leads_Pipeline_9_Stages
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Night Petrol #3EC8B7, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_leads_pipeline.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Smooth horizontal tracking pan R->L following a demo lead card moving across Kanban columns in `/leads/pipeline`.
SUBJECT: 9-stage RTL sales Kanban board with AST-03 badge displaying "9" ("9 مراحل") as a lead card advances from right column to left column.
MOTION: AST-04 24px #E2603F ring cursor locks onto the lead card (6f settle), drags it cleanly R->L in 16f cubic-bezier(0.16, 1, 0.3, 1); target column header flashes a 2px #013735 top border R->L.
CONSTRAINTS: Strict R->L progression, blur demo lead phone/email 12px, zero OS cursor, zero invented conversion rates.
AUDIO: single_click on card drop, soft_tick on stage advance.
```

```text
SHOT: T4_Shot03_Tasks_To_Desktop_Workspace
PALETTE: Day #F4F6F5 transitioning via RTL Slide into crisp framed desktop window of MaxP Workspace Desktop on Night #081110 canvas
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_returns_and_pnl.mp4 (/tasks) + ../../assets/raw-screens/raw_desktop_workspace.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Macro zoom 1.00 -> 1.10 on task completion check in `/tasks`, then clean RTL Slide (200ms) revealing the framed `MaxP Workspace Desktop` app window with hairline `#1C2E2C` bezel.
SUBJECT: Synchronized team task status turning complete (#0F8A5F) in web `/tasks` and reflected cleanly inside `MaxP Workspace Desktop`.
MOTION: AST-04 clicks task check; #0F8A5F checkmark strokes in 6f; desktop window glides R->L into frame in 14f ease-maxp with subtle 1px #3EC8B7 sync beam pulsing R->L.
CONSTRAINTS: Hide OS taskbar/personal notifications, zero OS cursor, zero faces, zero purple/gold.
AUDIO: single_click on task check, swoosh_200ms on desktop reveal.
```

```text
SHOT: T4_Shot04_PnL_Live_And_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_returns_and_pnl.mp4 (/reports/profit-loss) + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight settle on net result row in `/reports/profit-loss`, then centered locked composition for the exact closing line and AST-02.
SUBJECT: On-screen Profit & Loss summary figures in IBM Plex Mono tabular-nums, followed by closing manifesto "نفس المنصة اللي بتاخد الأوردر بتدير اللي بيجهزه." and AST-02 End Card with keyword "نمو" in #FF8A68.
MOTION: Net figure settles 1.20 -> 1.00 in 6f with 1px #E2603F underline drawing R->L in 10f; 2f white flash brings Night #081110 closing card with #3EC8B7 R->L hairline, then AST-02 runs exact 3.0s choreography with `assets/logos/maxp-logo-petrol-dark.svg`.
CONSTRAINTS: Zero PDF/Excel export icons or claims, logo ONLY inside final 3.0s AST-02, zero prices, zero invented %, zero emojis.
AUDIO: clean_coin on P&L settle, soft_tick on manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `من الإعلان إلى قائمة الأرباح والخسائر: كيف تجمع MaxP التسويق والليدز والفريق وتطبيق الديسكتوب في منصة واحدة؟`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  نفس المنصة اللي بتاخد الأوردر بتدير اللي بيجهزه.
  في MaxP تجهز مسودات حملات Meta Ads والحاسبات التسويقية في استوديو التسويق، وتنتج صور المنتجات في استوديو التصاميم، وتتابع الليدز عبر 9 مراحل واضحة.
  وفريقك ينفّذ المهام من /tasks وتطبيق MaxP Workspace Desktop، بينما تظهر النتيجة الحقيقية أمامك مباشرة في تقرير الأرباح والخسائر.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «نمو» في التعليقات وسنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «نمو»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة استوديو التسويق وكانبان الليدز والمهام وتقرير الأرباح والخسائر:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T4
  ابدأ من /advertising/marketing-studio وتابع فريقك ونتائجك عبر /leads/pipeline و/tasks و/reports/profit-loss.
  ```
- **الهاشتاجات:**
  `#MaxP #نمو_الأعمال #إدارة_الفريق #الأرباح_والخسائر #التسويق_الرقمي #كانبان_المبيعات #التجارة_الإلكترونية`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بفاصل hairline `#1C2E2C`: يميناً نص أبيض جريء `التسويق والفريق` وتحتها بلون `#FF8A68` `في نظام واحد` مع كبسولة `AST-03` برقم `9` مراحل، ويساراً تركيبة نظيفة مترابطة بمسار `R→L` بلون `#3EC8B7` بين نافذة `MaxP Workspace Desktop` ومؤشر `/reports/profit-loss` باللون `#45C28E` بدون أي وجوه أو أرقام أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce the Full-Cycle Authority Tour `T4` (`S4_F1_T4_growth-team-decisions-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T4-growth-team-decisions-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-01` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `raw_marketing_studio.mp4`, `raw_creative_studio.mp4`, `raw_leads_pipeline.mp4`, `raw_returns_and_pnl.mp4`, `raw_desktop_workspace.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for figures/URLs.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`, injecting `AST-01` at `3.0s–15.0s`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) transitions, Kanban drag, desktop window slide, and P&L underline using `AST-04` 24px Persimmon ring cursor (blur PII & ad IDs 12px; hide OS cursor).
5. Preserve the exact closing line «نفس المنصة اللي بتاخد الأوردر بتدير اللي بيجهزه.» and end with `AST-02` (`3.0s` End Card) displaying `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة نمو — حساب مجاني بدون بطاقة» (`نمو` in `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Truth & Brand Guardrails: DO NOT claim Google Ads or TikTok Ads campaign creation (Meta Ads draft only), DO NOT claim PDF or Excel export, ZERO prices, ZERO trial-day claims, ZERO guarantees, ZERO invented percentages, ZERO purple/gold colors, ZERO glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`. Only approved numbers (`144`, `23`, `9`, `11–12`, `12`).
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S4_F1_T4_growth-team-decisions-tour_16x9_v1.mp4`
   - `output/S4_F1_T4_growth-team-decisions-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S4_F1_T4_growth-team-decisions-tour_1x1_v1.mp4`
```
