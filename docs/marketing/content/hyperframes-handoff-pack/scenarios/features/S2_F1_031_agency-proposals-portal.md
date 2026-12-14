# `S2_F1_031` — نظام وكالات التسويق: عروض تفاعلية بحاسبة Funnel + بوابة عملاء بهويتك

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S2_F1_031_agency-proposals-portal` |
| **ملف الرندر النهائي** | `S2_F1_031_agency-proposals-portal_v1.mp4` |
| **الموسم (Season)** | الموسم الثالث (`Season 3`) |
| **الشريحة المستهدفة (Segment)** | `S2` — وكالات التسويق، الميديا بايرز المستقلين، وفرق النمو وإدارة الحسابات |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_agency_proposals_portal.mp4` + لقطات `AST-01` (`tour_01_unified_inbox.mp4` .. `tour_06_treasury.mp4`) |
| **المسارات المعتمدة (Verified Routes)** | `/agency` (لوحة الوكالة) + `/agency/proposal/:slug` (عرض تفاعلي عام مع Funnel Calculator واعتماد باقة) + `/agency/client-portal/:token` (بوابة العميل للموافقات والتقارير) |
| **الأرقام المعتمدة المستخدمة** | `12` (ثانية المونتاج الثابت `AST-01`) · `3` (محطات عمل الوكالة: لوحة ← عرض تفاعلي ← بوابة عميل) |
| **الكلمة المفتاحية (Keyword CTA)** | **`وكالة`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_031` |
| **تحذير خصوصية ومصداقية (PII & TRUTH GUARD)** | **كل أسماء عملاء الوكالة، ميزانيات الحملات، والروابط الرمزية (`slug`/`token`) في التسجيل وهمية بالكامل مع Blur `12px` على أي رقم هاتف أو بريد. حاسبة الـ Funnel أداة محاكاة تقديرية فقط — ممنوع ادعاء عائد مضمون.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قاعدة التنفيذ:** خلفية Night Canvas (`#081110`)، خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zones، شريط تقدم `R→L` بلون Persimmon (`#FF8A68`). **صفر موسيقى نهائياً في أول `3.0` ثوانٍ** — تعليق مصري صافٍ + نقرة `single_click` واحدة فقط.

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(كسر الـ PDF الممل — توصية أولى)* | **بطّل تبعت PDF**<br>**ابعت عرض تفاعلي** | لسه بتبعت للعميل عرض PDF؟<br>ابعتله رابط عرض تفاعلي.<br>يحسب فيه خطته ويعتمدها. | بطاقة عرض استراتيجي تفاعلي تنزلق `R→L` على `#0E1A19`، ومؤشر حاسبة `Funnel` يتحرك `R→L` بلون `#FF8A68`. |
| **Hook B** *(زاوية بوابة العميل)* | **بوابة لكل عميل**<br>**موافقات وتقارير فورية** | عميلك بيضيع الموافقات في الواتساب؟<br>افتحله بوابة خاصة بيه.<br>يشوف تقاريره ويعتمد في لحظة. | بطاقتا «موافقات» و«تقارير» تصطفان `R→L` بإطار `#1C2E2C` وشارة اعتماد Mint (`#45C28E`). |
| **Hook C** *(زاوية غرفة عمليات الوكالة)* | **عملاء وكالتك كلها**<br>**في لوحة واحدة** | بتدير أكتر من عميل تسويق؟<br>عروض، موافقات، وفواتير.<br>كلهم في شاشة واحدة. | شريط `2px` بلون `#3EC8B7` يمسح `R→L` ليكشف 3 أيقونات Lucide (`Briefcase`, `Sliders`, `CheckCircle2`). |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط ومسح وحركة `RTL (R→L)` حصراً · ألوان Petrol & Persimmon فقط · صفر لوجو قبل `AST-02` · صفر بيانات عملاء حقيقية.

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | لسه بتبعت للعميل عرض PDF؟<br>ابعتله رابط عرض تفاعلي.<br>يحسب فيه خطته ويعتمدها. | **بطّل تبعت PDF**<br>**ابعت عرض تفاعلي** | `HookCard` (النسخة A/B/C) · Night Canvas `#081110` · أيقونة Lucide `SlidersHorizontal` بلون `#3EC8B7` | دخول البطاقة `R→L` (`220ms`) + شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.3s` |
| **B — المشكلة والجسر** | `3.0` | `3.0s` | وكالتك شغالة على نفس المنظومة.<br>عروض، تنفيذ، وفواتير مربوطة.<br>شوف الأساس الأول. | **وكالتك مربوطة**<br>**بنظام تشغيل كامل** | بطاقة جسر `#0E1A19` بإطار `#1C2E2C` ومسار أفقي `R→L` يقود لـ `AST-01` | دخول موسيقى `100 BPM` (`-18dB`) عند `3.0s` · `RTL Slide` (`200ms`) · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** (`6` محطات × `2.0s`) كما في `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` · صفر لوجو | تنفيذ مطابق لـ `AST-01` بحركة `R→L` لكل محطة + `SFX` المعتمدة |
| **D — عمق الميزة 1 (لوحة إدارة الوكالة `/agency`)** | `18.0` | `10.0s` | دي لوحة إدارة الوكالة.<br>عملاؤك، العروض، والموافقات.<br>والمتابعة والفواتير في مكان واحد.<br>من هنا بتجهّز العرض برابط خاص. | **لوحة الوكالة**<br>**عملاء وعروض وفواتير** | `/agency` (`raw_agency_proposals_portal.mp4` جزء 1) · تبويبات العملاء، العروض التفاعلية، الموافقات، والفواتير ← زر نسخ رابط العرض العام | زووم ناعم `1.00 → 1.12` على شريط التبويبات (`220ms`) · `AST-04` يضغط تبويب «العروض» ثم «نسخ الرابط» · خط `#013735` يمتد `R→L` · `single_click` @ `21.5s` + `soft_tick` @ `25.5s` |
| **E — عمق الميزة 2 (العرض التفاعلي + Funnel Calculator)** | `28.0` | `12.0s` | العميل بيفتح رابط العرض.<br>يجرّب حاسبة الـ Funnel بنفسه.<br>يغيّر الميزانية ويشوف التقدير.<br>ويقارن الباقات ويضغط اعتماد.<br>فيسجّل موافقته فوراً في النظام. | **حاسبة Funnel**<br>**واعتماد فوري** | `/agency/proposal/:slug` (`raw_agency_proposals_portal.mp4` جزء 2) · سحب سلايدر `ProposalFunnelCalculator` ← عرض الباقات ← فتح `ProposalAcceptModal` ببيانات تجريبية | انتقال `RTL Whip` (`200ms`) + فلاش أبيض `2f` (شفافية `0.08`) · سلايدر الحاسبة يتحرك `R→L` وتحدث الأرقام بـ `IBM Plex Mono tabular-nums` · `AST-04` ينقر «اعتماد الخطة» فتضيء شارة `#0F8A5F` · `swoosh_200ms` @ `28.0s` + `single_click` @ `36.0s` |
| **F — عمق الميزة 3 (بوابة العميل بهويتك `/agency/client-portal/:token`)** | `40.0` | `10.0s` | وبعد التعاقد بيدخل بوابته.<br>باسم وهوية وكالتك.<br>يراجع التصميمات والمحتوى ويوافق.<br>ويتابع تقارير الأداء والأنشطة.<br>بدون زحمة جروبات الواتساب. | **بوابة العميل**<br>**موافقات وتقارير** | `/agency/client-portal/:token` (`raw_agency_proposals_portal.mp4` جزء 3) · شاشة بوابة العميل بهوية الوكالة ← اعتماد بند تصميم/محتوى ← عرض بطاقة تقرير الأداء | انتقال `RTL Slide` (`200ms`) · `AST-04` يضغط «موافقة» على عنصر محتوى فتتحول الحالة إلى `#0F8A5F` بانزلاق `R→L` · `single_click` @ `43.5s` + `soft_tick` @ `47.8s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا مهم.**<br>حاسبة الـ Funnel للمحاكاة التقديرية بس.<br>مش وعد أو ضمان نتائج.<br>والعميل بيشوف اللي انت بتشاركه.<br>ابدأ بحساب مجاني بدون بطاقة. | **محاكاة تقديرية**<br>**ومشاركة بتحكمك**<br>*(ثم)*<br>**حساب مجاني**<br>**بدون بطاقة** | بطاقة «الحد الصريح» بنظام Night Surface `#0E1A19` وإطار `#1C2E2C` مع أيقونتي `Info` (`#FF8A68`) و`ShieldCheck` (`#45C28E`) — صفر أسعار، صفر نسب | قطع نظيف (`Clean Cut`) · ظهور السطور متتابعة `R→L` (`180ms`) · `soft_tick` @ `53.6s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة وكالة.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «وكالة»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة **`وكالة`** بلون `#FF8A68` · رابط `maxp.online` بخط `IBM Plex Mono` بلون `#3EC8B7` | ظهور اللوجو (`0–0.2s`) ← CTA (`0.25–0.5s`) ← خط فاصل `1px` يمتد `R→L` مع `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام الموحد:** `assets/raw-screens/raw_agency_proposals_portal.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` داخل اللوحة والوضع المعتمد في غرفة العرض · بدون مؤشر نظام OS · بيانات وكالة وعملاء وهمية بالكامل).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة (PII & Safety) |
|---|---|---|---|---|
| **1** | `/agency` | استعراض لوحة الوكالة الرئيسية: بطاقات العملاء النشطين، الانتقال لتبويب «العروض» (`Proposals`)، وإظهار حالة عرض تفاعلي جاهز وزر نسخ الرابط. | `9–10ث` | أسماء براندات تجريبية فقط («علامة أفق التجريبية») · Blur `12px` على أي رقم هاتف أو بريد تواصل للعميل. |
| **2** | `/agency/proposal/:slug` | فتح صفحة العرض العام التفاعلي: التمرير بسلاسة إلى **حاسبة الـ Funnel** (`ProposalFunnelCalculator`) وتحريك السلايدر لتحديث الأرقام التقديرية، ثم عرض الباقات وفتح نافذة اعتماد الخطة. | `11–13ث` | **حماية المصداقية:** استخدام أرقام محاكاة تجريبية واضحة · عدم إظهار أسعار اشتراك MaxP · طمس `slug` الحقيقي في شريط العنوان إن كان مرتبطاً بعميل فعلي. |
| **3** | `/agency/client-portal/:token` | فتح بوابة العميل الخاصة: إظهار الهوية البصرية للوكالة، النقر على موافقة بند تصميم/حملة، ثم عرض قسم التقارير والملخصات المتاحة للعميل. | `9–11ث` | **طمس PII والـ Token:** إخفاء شريط URL (أو Blur `12px` على الـ `:token`) وطمس أي معرف حساب إعلاني (`Ad Account ID`) أو بيانات مالية حقيقية. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F031_D_AgencyDashboard_Hub
FORMAT: 1080x1920 @ 60fps (responsive presets for 1:1 and 16:9)
DURATION: 10.0s (data-start="18.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_agency_proposals_portal.mp4 [00:00.0 - 00:10.0]
PALETTE: Day UI (#F4F6F5 paper, #FFFFFF surface, #013735 Deep Petrol, #E2603F Persimmon, #0F8A5F Mint) framed inside Night Canvas (#081110). Zero legacy purple/gold accents.
RTL_RULE: <html lang="ar" dir="rtl">. Tab transitions and copy-link confirmation toast glide strictly Right-to-Left (R->L).
CAMERA: Smooth ease-maxp zoom 1.00 -> 1.12 focusing on /agency workspace tabs (Clients, Proposals, Approvals, Invoices) and public proposal link action.
SUBJECT: Marketing agency operations dashboard managing client roster, interactive proposals, and deliverables.
MOTION:
  - AST-04 custom cursor (24px #E2603F ring, zero OS arrow) clicks Proposals tab -> #013735 underline traces R->L in 10f.
  - AST-04 clicks Copy Proposal Link -> clean #0E1A19 confirmation pill slides in R->L with #45C28E check icon.
CAPTION_OVERLAY (AST-06 inside safe zones): "لوحة الوكالة" / "عملاء وعروض وفواتير" (highlight "لوحة الوكالة" in #3EC8B7).
CONSTRAINTS: Synthetic demo clients only; no OS cursor; no faces/hands; no glitch effects; zero logo.
```

```text
SHOT: F031_E_PublicProposal_FunnelCalculator
FORMAT: 1080x1920 @ 60fps
DURATION: 12.0s (data-start="28.0" data-duration="12.0")
REFERENCE: assets/raw-screens/raw_agency_proposals_portal.mp4 [00:10.0 - 00:22.0]
PALETTE: Petrol & Persimmon treatment (#081110 / #0E1A19 / #3EC8B7 / #FF8A68 / #45C28E). Ensure zero banned gold or purple accents appear in overlays or highlights.
RTL_RULE: Slider progression, metric highlight sweep, and accept modal reveal move strictly Right-to-Left (R->L).
CAMERA: RTL whip slide (200ms) + 2f white micro-flash (opacity 0.08) into /agency/proposal/:slug; macro focus (1.10) on ProposalFunnelCalculator slider and live tabular-nums forecast readout, shifting to ProposalAcceptModal.
SUBJECT: Interactive client proposal room featuring live Funnel Calculator simulation and one-click plan acceptance.
MOTION:
  - AST-04 drags calculator slider R->L -> numeric projections roll cleanly in IBM Plex Mono tabular-nums (14f).
  - AST-04 clicks Accept Plan -> status badge fills #0F8A5F R->L in 8f.
CAPTION_OVERLAY (AST-06): "حاسبة Funnel" / "واعتماد فوري" (highlight "Funnel" in #FF8A68, "اعتماد فوري" in #45C28E).
CONSTRAINTS: Do not claim guaranteed ROAS or ad performance; blur URL token; no OS cursor; no glitch effects; zero logo.
```

```text
SHOT: F031_F_AgencyClientPortal_ApprovalsReports
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_agency_proposals_portal.mp4 [00:22.0 - 00:32.0]
PALETTE: Day UI (#F4F6F5 / #013735 / #E2603F / #0F8A5F) framed in Night Canvas (#081110) with #1C2E2C hairline border.
RTL_RULE: Approval confirmation fill and report card wipe animate strictly Right-to-Left (R->L).
CAMERA: Clean RTL slide (200ms) into /agency/client-portal/:token; gentle glide from branded header to deliverable approval card and client reports section.
SUBJECT: Branded client portal allowing agency clients to approve creative assets and view shared performance reports without chat clutter.
MOTION:
  - AST-04 clicks Approve button -> deliverable row badge transitions to #0F8A5F R->L (8f).
  - Subtle 2px #3EC8B7 scan hairline sweeps R->L across the report summary card (12f).
CAPTION_OVERLAY (AST-06): "بوابة العميل" / "موافقات وتقارير" (highlight "بوابة العميل" in #3EC8B7).
CONSTRAINTS: Blur token and client contact info; zero invented percentages; no OS cursor; no glitch effects; zero logo.
```

---

## 6. حزمة النشر (Publishing Pack)

- **عنوان SEO عربي (YouTube / Reels / Shorts):**
  `بدل عروض الـ PDF — عرض تفاعلي بحاسبة Funnel وبوابة عملاء بهوية وكالتك | MaxP`

- **كابشن النشر (4 سطور جاهزة):**
  ```text
  لو عندك وكالة تسويق أو بتدير عملاء ميديا باينج، سيبك من ملفات PDF الجامدة وموافقات الواتساب اللي بتتوه.
  في MaxP بتبعت للعميل رابط عرض تفاعلي فيه حاسبة Funnel يجربها بنفسه ويعتمد الباقة بضغطة.
  وبعد التعاقد بيدخل بوابة بهوية وكالتك يوافق على المحتوى ويتابع تقاريره في مكان واحد منظم.
  اكتب كلمة «وكالة» في التعليقات وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسائل التلقائي (DM Auto-Reply عند كتابة `وكالة`):**
  ```text
  أهلاً بيك! 👋
  ده رابط فتح حساب مجاني بدون بطاقة على MaxP عشان تجرب لوحة الوكالة، العروض التفاعلية بحاسبة Funnel، وبوابة العملاء بهويتك:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_031
  ابعتلنا هنا نوع خدمات وكالتك وهنساعدك تجهّز أول عرض تفاعلي في دقائق.
  ```

- **الهاشتاجات (Hashtags):**
  `#MaxP #وكالة_تسويق #ميديا_باير #عروض_الأسعار #إدارة_العملاء #تسويق_رقمي #ريادة_أعمال #مصر`

- **فكرة الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بدون وجوه بشرية. شاشة عرض تفاعلي أنيقة في الوسط بحدود `#1C2E2C` يظهر فيها سلايدر حاسبة Funnel بلون Persimmon (`#FF8A68`) يتحرك `R→L` وشارة «تم الاعتماد» بلون Mint (`#45C28E`) مع أيقونة Lucide `Briefcase` (`#3EC8B7`). عنوان علوي كبير `IBM Plex Sans Arabic Bold`: **«عرض تفاعلي»** والسطر الثاني بلون `#FF8A68`: **«وبوابة لعميلك»**.

---

## 7. أمر التنفيذ الجاهز للنسخ (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S2_F1_031_agency-proposals-portal.md` to build and render the complete MaxP feature video (`60.0s` @ `60fps`) using `assets/tokens.css` and pre-built shared assets `AST-01..AST-07`.

Strict Specifications:
1. Composition Settings: `<html lang="ar" dir="rtl">`, fonts `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs only.
2. Palette Lock (Petrol & Persimmon ONLY): Day `#F4F6F5` / `#FFFFFF` / `#013735` / `#E2603F` / `#0F8A5F`; Night `#081110` / `#0E1A19` / `#3EC8B7` / `#FF8A68` / `#45C28E`. Zero legacy purple/gold accents, zero glitch effects, zero spin/bounce.
3. Timeline (`60.0s` total):
   - Segment A (`0.0–3.0s`): Render 3 HookCard variants (`Hook A`, `Hook B`, `Hook C` from Section 2). Mute music for `0.0–3.0s` strictly.
   - Segment B (`3.0–6.0s`): Bridge card connecting agency delivery to the full operational core + fade in `100 BPM` music (`-18dB`).
   - Segment C (`6.0–18.0s`): Embed shared `AST-01` (`12.0s` 6-station tour montage) verbatim. Zero logo.
   - Segment D (`18.0–28.0s`): Implement `F031_D_AgencyDashboard_Hub` referencing `assets/raw-screens/raw_agency_proposals_portal.mp4` (`00:00–00:10`) showing `/agency` workspace and copying the public proposal link.
   - Segment E (`28.0–40.0s`): Implement `F031_E_PublicProposal_FunnelCalculator` referencing `raw_agency_proposals_portal.mp4` (`00:10–00:22`) showing `/agency/proposal/:slug`, interactive Funnel Calculator slider, and plan acceptance modal.
   - Segment F (`40.0–50.0s`): Implement `F031_F_AgencyClientPortal_ApprovalsReports` referencing `raw_agency_proposals_portal.mp4` (`00:22–00:32`) showing `/agency/client-portal/:token` branded client approvals and reports.
   - Segment G (`50.0–57.0s`): Explicit Limit (`الحد الصريح`) Night card stating the Funnel Calculator is an estimation simulator (not guaranteed ad outcomes) and clients only see agency-shared items + "حساب مجاني بدون بطاقة".
   - Segment H (`57.0–60.0s`): Embed shared `AST-02` (`3.0s` End Card) on `#013735` with `maxp-logo-petrol-dark.svg`, CTA keyword `"وكالة"` highlighted `#FF8A68`, and `maxp.online` in `#3EC8B7`.
4. Truth & Safety Guard: Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration link MUST use `/auth/register` only, zero OS cursor, zero faces/hands. Blur all client PII and URL tokens.
5. QA & Render: Run `npx hyperframes check` verifying RTL ligatures, R->L motion direction, and 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`). Render `S2_F1_031_agency-proposals-portal_v1.mp4` in `9:16` (`1080x1920` + Hook A/B/C exports), `1:1` (`1080x1080`), and `16:9` (`1920x1080`).
```
