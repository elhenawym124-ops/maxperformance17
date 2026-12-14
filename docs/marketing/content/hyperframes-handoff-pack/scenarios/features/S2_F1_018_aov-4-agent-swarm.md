# `S2_F1_018` — سرب الوكلاء الـ `4` لرفع متوسط السلة (`4-Agent Autonomous AOV Swarm`)

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات التعريفية (`Metadata Card`)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (`File Code`)** | `S2_F1_018_aov-4-agent-swarm` |
| **ملف الرندر النهائي** | `S2_F1_018_aov-4-agent-swarm_v1.mp4` |
| **الموسم (`Season`)** | `Season 2` |
| **الشريحة المستهدفة (`Segment`)** | `S2` — المتاجر النامية والبراندات عالية الطلبات ومديرو النمو (Growth / E-commerce Leads) |
| **المدة الكلية (`Duration`)** | `60.0s` (`3600 frames @ 60fps`) |
| **المقاسات (`Formats`)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة (`Shared Assets`)** | `AST-01` (`6.0–18.0s` ثابت `12.0s`) · `AST-02` (`57.0–60.0s` ثابت `3.0s`) · `AST-03..AST-07` |
| **مسارات الواجهة والوكلاء الموثّقة (`Verified Routes`)** | `/analytics/aov-cockpit` (`AovCockpitPage`: شريط مؤشرات AOV + `4` مسارات دورة الطلب) + سرب الوكلاء الـ `4`: `aov-analyst` (قراءة وتحليل فقط) · `aov-auditor` (تدقيق مستقل) · `aov-executor` (تنفيذ بعد موافقة صانع القرار) · `aov-specialist` (منسّق السرب) |
| **ملفات الشاشة الخام (`Raw Screen Files`)** | `assets/raw-screens/raw_aov_4_agent_swarm.mp4` + لقطات `AST-01` (`tour_01..tour_06.mp4`) |
| **الأرقام المعتمدة المستخدمة** | `4` (وكلاء سرب الـ AOV و`4` مسارات في `/analytics/aov-cockpit`) · `12` (ثانية المونتاج) · `144` / `23` (في الـ DM فقط) |
| **الكلمة المفتاحية (`Keyword CTA`)** | **`رفع_السلة`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط التسجيل (`DM UTM Link`)** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_018_aov-4-agent-swarm` |

---

## 2. متغيرات الهوك الـ 3 لاختبار A/B (`3 HookCard Variants` · `0.0–3.0s` · صفر موسيقى · صفر لوجو)

> **قاعدة التنفيذ:** خلفية `Night Canvas` (`#081110`) · أيقونات `Lucide SVG` نقية · خط `IBM Plex Sans Arabic Bold 58px` داخل Safe Zone `9:16` · **صفر موسيقى** · **صفر لوجو** · **صفر نسب مئوية مخترعة** · حركة `RTL (R→L)` حصراً.

| النسخة | الزاوية | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الحركة البصرية (`RTL R→L`) + الصوت |
|---|---|---|---|---|
| **Hook A** *(الأساسي — سرب الـ `4` وكلاء بحوكمة)* | `4` وكلاء متخصصين لرفع قيمة السلة | «مش وكيل واحد بيجتهد.<br>`4` وكلاء شغالين على رفع السلة.<br>ومفيش تنفيذ بدون موافقتك.» | **`4`** `وكلاء للـ AOV` / `والتنفيذ بموافقتك` *(رقم `4` في `.maxp-number-pill`)* | 4 عقد متصلة بخط `2px #3EC8B7` تتتبع `R→L` وتنتهي ببوابة موافقة `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.5s` |
| **Hook B** *(زاوية فصل الصلاحيات: محلل + مدقق + منفذ)* | مراجعة مستقلة قبل أي تعديل في المتجر | «وكيل بيحلل.<br>وكيل تاني بيدقق وراه.<br>والتالت ينفذ بس لما توافق.» | `محلل ثم مدقق` / `ثم تنفيذ بموافقة` | 3 بطاقات أدوار تصطف `R→L` مع ختم تدقيق `#45C28E` · `single_click @ 1.3s` |
| **Hook C** *(زاوية لوحة قيادة `/analytics/aov-cockpit`)* | كل أدوات رفع السلة في كوكبت واحد | «عندك أدوات عروض كتير.<br>بس مش عارف تشغّل إيه الأول؟<br>كوكبت الـ AOV بيرتبلك الصورة.» | `كوكبت الـ AOV` / `في شاشة واحدة` | خط مؤشر `2px #E2603F` يمسح `R→L` عبر `4` مسارات أفقية نظيفة · `soft_tick @ 1.1s` |

---

## 3. جدول المشاهد التنفيذي لـ HyperFrames (`8-Segment Scene Sheet` · `A`–`H` · الإجمالي `60.0s`)

> **ملاحظات إلزامية:** كل جملة VO ≤ `8` كلمات · كل سطر شاشة ≤ `4` كلمات · اتجاه كل شريط وعدّاد ومسح `RTL (R→L)` · ألوان Petrol & Persimmon فقط · صفر نسب مئوية مخترعة · صفر لوجو قبل `AST-02`.

| المقطع | `data-start` | `data-duration` | التعليق الصوتي المصري (`VO` · ≤ 8 كلمات/جملة) | نص الشاشة (`AST-06` · ≤ 4 كلمات/سطر) | الواجهة / المكون الحقيقي (`UI / Component`) | الحركة (`RTL R→L`) + المؤثر الصوتي (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0` | «مش وكيل واحد بيجتهد.<br>`4` وكلاء شغالين على رفع السلة.<br>ومفيش تنفيذ بدون موافقتك.» *(أو Hook B/C)* | **`4`** `وكلاء للـ AOV` / `والتنفيذ بموافقتك` | `HookCard` (`#081110` + `AST-03` للرقم `4` + مخطط 4 عقد بحد `#3EC8B7` و`#FF8A68`) | مسار إشارة `2px #3EC8B7` يمر عبر الـ 4 عقد `R→L` في `18f` · **صفر موسيقى** · **صفر لوجو** · `soft_tick @ 0.5s` |
| **B — الجسر للمنظومة** | `3.0` | `3.0` | «رفع قيمة الطلب بيقرأ من أوردراتك الحقيقية.<br>شوف رحلة الأوردر الكاملة في MaxP.» | `بياناتك الحقيقية` / `في نظام واحد` | بطاقة جسر `#0E1A19` بحد `#1C2E2C` + خط `#E2603F` يمتد `R→L` | `RTL Slide / Whip` (`200ms`) · بدء الموسيقى `-18dB` عند `3.0s` · `swoosh_200ms @ 3.0s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0` | «رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة.» | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | استدعاء المكون الثابت **`AST-01_TourMontage_12s`** (`6` محطات × `2.0s` · صفر لوجو) | حركة `AST-01` المقفلة (`R→L`) + مؤثرات `AST-01` الأصلية |
| **D — كوكبت الـ AOV (`4` مسارات قيادة)** | `18.0` | `11.0` | «في `/analytics/aov-cockpit` بتشوف الصورة كاملة.<br>شريط مؤشرات متوسط الطلب فوق.<br>وتحته `4` مسارات منظمة لأدوات رفع السلة.<br>تفعّل أو توقف كل أداة من مكانها.» | `/analytics/aov-cockpit` / **`4`** `مسارات قيادة` | `/analytics/aov-cockpit` (`AovTelemetryHeader` + `AovLaneSection` · `raw_aov_4_agent_swarm.mp4` جزء 1) | `Zoom` `1.00→1.14` على شريط KPIs (`tabular-nums`) ثم تمرير عمودي هادئ على الـ `4` مسارات · `AST-04` يستعرض مفاتيح الأدوات · `single_click @ 23.0s`, `soft_tick @ 27.0s` |
| **E — المحلل والمدقق المستقل (`aov-analyst` + `aov-auditor`)** | `29.0` | `11.0` | «ورا الكوكبت شغال سرب من `4` وكلاء.<br>`aov-specialist` بينسّق المهمة.<br>`aov-analyst` يقرأ بياناتك فقط بدون تعديل.<br>و`aov-auditor` يدقق التوصية بشكل مستقل.» | `محلل يقرأ فقط` / `ومدقق مستقل` | مخطط سرب الوكلاء + سجل الفحص والتوصيات (`aov-specialist` → `aov-analyst [Read-Only]` → `aov-auditor [Independent Check]` · `raw_aov_4_agent_swarm.mp4` جزء 2) | `RTL Whip` (`200ms`) + فلاش أبيض `2f` (`0.08`) · بطاقة `aov-analyst` (شارة «قراءة فقط» `#3EC8B7`) تتصل `R→L` ببطاقة `aov-auditor` (شارة «فحص مستقل» `#45C28E`) · `swoosh_200ms @ 29.0s`, `soft_tick @ 36.0s` |
| **F — بوابة التنفيذ بموافقة صانع القرار (`aov-executor`)** | `40.0` | `10.0` | «ولما التوصية تعدي التدقيق.<br>`aov-executor` يجهّز خطة التفعيل.<br>لكن مفيش أي تعديل يتنفذ تلقائياً.<br>غير بعد ضغطة موافقة من صانع القرار.» | `بوابة موافقة` / `قبل أي تنفيذ` | واجهة اعتماد التوصية + تفعيل الأداة على `/analytics/aov-cockpit` (`aov-executor` + `toggleTool` · `raw_aov_4_agent_swarm.mp4` جزء 3) | `Zoom` `1.00→1.16` على زر «اعتماد وتنفيذ» · `AST-04` يقف `6f` وينقر الموافقة ← شريط `2px #0F8A5F` يمتد `R→L` ويحوّل المفتاح إلى `مفعّل` · `single_click @ 44.5s`, `clean_coin @ 47.5s` |
| **G — الحد الصريح + الـ CTA** | `50.0` | `7.0` | «**الحد الصريح:** السرب بيحتاج بيانات طلبات كافية ومفتاح AI نشط.<br>ومبنوعدش بنسبة رفع ثابتة للسلة.<br>القرار النهائي دايماً في إيدك.<br>ابدأ **حساب مجاني بدون بطاقة** واكتب **`رفع_السلة`**.» | `الحد الصريح` / `القرار دايماً في إيدك` *(ثم)* `اكتب:` **`رفع_السلة`** | شريحة `Night Surface` (`#0E1A19`) بحد `#1C2E2C` + بطاقة «الحد الصريح» بحد أيمن `#E2603F` + شارة **`رفع_السلة`** (`#FF8A68`) | شريط `2px #3EC8B7` يرسم `R→L` · `2f 8% white flash` قبل `AST-02` · `soft_tick @ 50.6s`, `swoosh_200ms @ 56.8s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0` | «اكتب **`رفع_السلة`** والرابط يوصلك فوراً.» | `حساب مجاني بدون بطاقة` / `اكتب` **`رفع_السلة`** + `maxp.online` | استدعاء المكون الثابت **`AST-02_EndCard_3s`** (`#013735` · `maxp-logo-petrol-dark.svg` · `maxp.online` بـ `#3EC8B7`) | ظهور اللوجو (`0.0–0.2s`) ← CTA وتمييز **`رفع_السلة`** بـ `#FF8A68` (`0.25–0.5s`) ← `maxp.online` + خط `1px` `R→L` · `low_boom @ 57.0s` |

---

## 4. قائمة تصوير الشاشة الخام (`Screen-Record Shot List`)

- **اسم ملف التسجيل الموحد:** `assets/raw-screens/raw_aov_4_agent_swarm.mp4` (`1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء مؤشر النظام الحقيقي · بيانات متجر ديمو وهمية).
- **تحذير بيانات ومفاتيح (`AI KEY & TRUTH GUARD`):**
  - تشغيل سرب وكلاء الـ AOV يتطلب مفتاح AI نشطاً داخل `public.ai_keys` وبيانات طلبات تجريبية كافية حتى تظهر المؤشرات حقيقية في `/analytics/aov-cockpit`.
- **ضوابط الخصوصية (`PII Blur` الإلزامي):**
  - طمس أي اسم شركة حقيقي أو أرقام مبيعات عملاء فعليين (`12px Blur`) أو التصوير حصراً على حساب ديمو نظيف بأرقام تجريبية.

| # | المسار (`Route`) | العناصر والأزرار المطلوب تصويرها بدقة | المدة الخام |
|---|---|---|---|
| **1** | `/analytics/aov-cockpit` *(الشريط العلوي والمسارات الـ `4`)* | فتح `/analytics/aov-cockpit`، استعراض `AovTelemetryHeader` واختيار الفترة الزمنية، ثم التمرير الهادئ لإظهار المسارات الـ `4` (`AovLaneSection`) وأدوات كل مسار. | `11s` |
| **2** | `/analytics/aov-cockpit` + لوحة الوكلاء *(المحلل والمدقق)* | استعراض مخرجات التحليل (`aov-analyst` بصلاحية قراءة فقط) وملاحظة المراجعة المستقلة (`aov-auditor`) بإشراف `aov-specialist`. | `10s` |
| **3** | `/analytics/aov-cockpit` *(اعتماد المنفذ وتفعيل الأداة)* | إظهار طلب موافقة صانع القرار قبل تنفيذ `aov-executor`، ثم الضغط على تفعيل أداة داخل الكوكبت وإظهار تغيّر حالتها فوراً. | `10s` |

---

## 5. برومبتات الحركة الإنجليزية لـ HyperFrames (`SHOT:` Motion Prompts)

```text
SHOT: F018_D_AovCockpit_4Lanes_RTL
FORMAT: 1080x1920 @ 60fps (responsive 1:1 and 16:9 presets)
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_aov_4_agent_swarm.mp4 [00:00.0 - 00:11.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI (#F4F6F5 / #FFFFFF / #013735 Deep Petrol / #3EC8B7 / #E2603F Persimmon) inside #081110 Night framing
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Macro zoom 1.00 -> 1.14 onto AovTelemetryHeader numeric KPI strip (IBM Plex Mono tabular-nums), then smooth vertical glide across the 4 single-surface lifecycle lanes
SUBJECT: Unified /analytics/aov-cockpit showing live AOV telemetry and 4 lifecycle tool lanes
MOTION:
  - AST-03 Number Pill displays "4" in IBM Plex Mono tabular-nums (16f rollup).
  - 1px #013735 divider highlights sweep strictly R->L as each of the 4 lanes comes into focus.
CAPTION_OVERLAY (AST-06 inside safe zones): "/analytics/aov-cockpit" / "4 مسارات قيادة"
CONSTRAINTS: Zero invented AOV uplift percentages; zero OS cursor; zero faces; zero banned purple/gold colors; zero glitch effects.
```

```text
SHOT: F018_E_4AgentSwarm_AnalystAuditor_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="29.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_aov_4_agent_swarm.mp4 [00:11.0 - 00:21.0]
TOKENS: import assets/tokens.css
PALETTE: Night Canvas #081110 + Night Surface #0E1A19 + #1C2E2C hairline + #3EC8B7 Night Petrol + #45C28E Mint + #FF8A68 Persimmon
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Crisp RTL whip slide (200ms) + 2f 8% white flash into clean architectural overlay showing the 4-agent governance chain above the real cockpit capture
SUBJECT: Governance flow: aov-specialist coordinator -> aov-analyst (read-only) -> aov-auditor (independent verification)
MOTION:
  - Clean 2px #3EC8B7 signal line animates strictly R->L from aov-specialist -> aov-analyst ("قراءة فقط" pill) -> aov-auditor ("فحص مستقل" #45C28E check).
  - No cartoon robots, no glowing neon mesh — strict hairline enterprise cards only.
CAPTION_OVERLAY (AST-06): "محلل يقرأ فقط" / "ومدقق مستقل"
CONSTRAINTS: Exact 4-agent roles only; zero exaggerated autonomy claims; zero OS cursor; zero logo.
```

```text
SHOT: F018_F_Executor_HumanApprovalGate_RTL
FORMAT: 1080x1920 @ 60fps
DURATION: 10.0s (data-start="40.0" data-duration="10.0")
REFERENCE: assets/raw-screens/raw_aov_4_agent_swarm.mp4 [00:21.0 - 00:31.0]
TOKENS: import assets/tokens.css
PALETTE: Day UI #FFFFFF + #013735 + #E2603F Persimmon (approval gate) + #0F8A5F Signal Mint (activated state)
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight zoom 1.02 -> 1.16 onto the decision-maker approval prompt and tool activation toggle in /analytics/aov-cockpit
SUBJECT: aov-executor waiting at an explicit human approval gate before toggling an AOV tool live
MOTION:
  - AST-04 24px #E2603F ring pauses 6f on the Approval button, clicks cleanly -> 2px #0F8A5F hairline sweeps R->L turning the tool toggle active.
CAPTION_OVERLAY (AST-06): "بوابة موافقة" / "قبل أي تنفيذ"
CONSTRAINTS: Emphasize human-in-the-loop governance; zero invented percentages; zero prices; zero logo before AST-02.
```

---

## 6. حزمة النشر (`Publishing Pack`)

- **عنوان SEO عربي (YouTube / Reels / TikTok):**
  `سرب من 4 وكلاء ذكاء اصطناعي لرفع متوسط السلة (AOV) بحوكمة كاملة في MaxP`

- **كابشن النشر (4 أسطر جاهزة):**
  ```text
  إدارة أدوات رفع قيمة السلة بالتخمين بتضيع فرص حقيقية في متجرك كل يوم.
  في /analytics/aov-cockpit داخل MaxP عندك كوكبت بـ 4 مسارات قيادة، ووراه سرب من 4 وكلاء: منسّق، محلل قراءة فقط، مدقق مستقل، ومنفّذ.
  والأهم: مفيش أي تعديل بيتنفذ تلقائياً إلا بعد موافقة صانع القرار (يحتاج بيانات طلبات كافية ومفتاح AI نشط، وبدون وعود بنسب ثابتة).
  اكتب كلمة «رفع_السلة» في تعليق وهنبعتلك رابط فتح حساب مجاني بدون بطاقة فوراً.
  ```

- **رد الرسالة التلقائي (`DM Auto-Reply` عند التعليق بكلمة `رفع_السلة`):**
  ```text
  أهلاً بك في MaxP! ده رابط فتح حسابك المجاني بدون بطاقة عشان تستكشف كوكبت رفع قيمة السلة (/analytics/aov-cockpit) وسرب الوكلاء الـ 4 بحوكمة الموافقة المسبقة (ضمن 144 تطبيق منهم 23 تطبيق مجاني):
  https://maxp.online/auth/register?utm_source=social&utm_campaign=S2_F1_018_aov-4-agent-swarm
  لو حابب تعرف أي أدوات في المسارات الـ 4 تناسب متجرك الأول ابعتلنا هنا.
  ```

- **الهاشتاجات (`Hashtags`):**
  `#MaxP #رفع_السلة #AOV #وكلاء_الذكاء_الاصطناعي #نمو_المتاجر #التجارة_الإلكترونية #مصر`

- **فكرة الصورة المصغرة (`Thumbnail Concept`):**
  خلفية `Night Canvas` (`#081110`) بدون وجوه أو روبوتات كرتونية. مخطط نظيف بحدود رفيعة `1px #1C2E2C` يربط `4` بطاقات من اليمين لليسار (`R→L`): `منسّق` ← `محلل` ← `مدقق` ← `منفّذ` (وعليها قفل موافقة `#FF8A68`). عنوان عريض (`IBM Plex Sans Arabic Bold`): **`4 وكلاء للـ AOV`** (`#3EC8B7`) / **`والتنفيذ بموافقتك`** (`#FFFFFF`).

---

## 7. أمر التنفيذ الجاهز للنسخ (`Copy-Paste HYPERFRAMES EXECUTION PROMPT`)

```markdown
Build and render MaxP Season 2 feature video `S2_F1_018_aov-4-agent-swarm` (`60.0s` / `3600 frames @ 60fps`) strictly from `scenarios/features/S2_F1_018_aov-4-agent-swarm.md`, importing `assets/tokens.css` and shared assets `AST-01` through `AST-07`.

Mandatory Execution Spec:
1. Composition & Direction: `<html lang="ar" dir="rtl">`. Fonts: `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate`) for numbers/URLs. Every governance connector, divider sweep, slide, and underline MUST animate strictly Right-to-Left (`R->L`).
2. Palette Lock (Petrol & Persimmon ONLY): `#081110`, `#0E1A19`, `#1C2E2C`, `#013735`, `#3EC8B7`, `#E2603F`, `#FF8A68`, `#0F8A5F`, `#45C28E`, `#C92A2A`, `#F4F6F5`, `#FFFFFF`. Zero banned legacy purple/gold colors, zero glitch effects, zero spin/bounce, zero OS cursor, zero faces, zero cartoon robots.
3. Exact 8-Segment Timeline (`60.0s`):
   - Segment A (`data-start="0.0" data-duration="3.0"`): Render 3 A/B `HookCard` variants (`Hook A` default, `Hook B`, `Hook C`). Strictly ZERO music and ZERO logo.
   - Segment B (`data-start="3.0" data-duration="3.0"`): Bridge card into full lifecycle + enter `-18dB` music at `3.0s`.
   - Segment C (`data-start="6.0" data-duration="12.0"`): Embed shared **`AST-01_TourMontage_12s`** verbatim (`6` stations x `2.0s`, zero logo, R->L motion).
   - Segment D (`data-start="18.0" data-duration="11.0"`): Implement `F018_D_AovCockpit_4Lanes_RTL` using `assets/raw-screens/raw_aov_4_agent_swarm.mp4` (`00:00–00:11`) showing `/analytics/aov-cockpit` + `AST-03` pill (`4`).
   - Segment E (`data-start="29.0" data-duration="11.0"`): Implement `F018_E_4AgentSwarm_AnalystAuditor_RTL` (`00:11–00:21`) illustrating `aov-specialist`, `aov-analyst` (read-only), and `aov-auditor` (independent check) cleanly R->L.
   - Segment F (`data-start="40.0" data-duration="10.0"`): Implement `F018_F_Executor_HumanApprovalGate_RTL` (`00:21–00:31`) showing `aov-executor` human-approval gate before toggling an AOV tool active.
   - Segment G (`data-start="50.0" data-duration="7.0"`): Explicit Limit (`الحد الصريح`) Night Surface card (`#0E1A19`) clarifying sufficient order data + active AI key are required, zero fixed AOV uplift promises, and human decision-maker always approves, plus "حساب مجاني بدون بطاقة" and keyword pill `رفع_السلة` (`#FF8A68`).
   - Segment H (`data-start="57.0" data-duration="3.0"`): Embed shared **`AST-02_EndCard_3s`** (`#013735` bg, `assets/logos/maxp-logo-petrol-dark.svg`, CTA keyword `رفع_السلة` in `#FF8A68`, URL `maxp.online` in `#3EC8B7`).
4. Truth & Privacy Guard: Only approved number `4` (plus `AST-01` 12s) in copy. Zero prices, zero trial-day claims, zero money-back claims, zero invented percentages, registration URL strictly `/auth/register`. Blur any live tenant identifiers. Keep all `AST-06` captions inside 9:16 safe zones (`top:180px, bottom:360px, right:120px, left:60px`). Render labeled RTL placeholders if raw clip is absent.
5. QA & Render: Run `npx hyperframes check` and confirm zero errors and exact `60.0s` duration, then export `out/S2_F1_018_aov-4-agent-swarm_v1.mp4` (`9:16` + Hook B/C variants), `out/S2_F1_018_aov-4-agent-swarm_1x1_v1.mp4`, and `out/S2_F1_018_aov-4-agent-swarm_16x9_v1.mp4`.
```
