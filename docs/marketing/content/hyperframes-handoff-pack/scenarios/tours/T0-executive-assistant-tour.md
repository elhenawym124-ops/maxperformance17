# T0 — جولة المساعد التنفيذي وبوابة الموافقات البشرية (Hero Authority Episode)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-01..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T0` — `S0_F1_T0_executive-assistant-tour` |
| **الشريحة المستهدفة (Segment)** | أصحاب المتاجر والعلامات التجارية ومديرو التشغيل (Hero Authority Episode — الحلقة التأسيسية للموسم الأول) |
| **المدة** | النسخة الطويلة (YouTube / LinkedIn): **`5:15` (`315.0s`)** · النسخة القصيرة (Reels / Shorts / TikTok): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-01` (في النسخة القصيرة أو المونتاج السريع) · `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `raw_homepage_and_register.mp4` · `tour_01_unified_inbox.mp4` · `raw_storefront_editor.mp4` · `raw_copilot_and_approvals.mp4` |
| **المسارات والواجهات الحقيقية** | `maxp.online` · `/auth/register` · `Ctrl+J` (`سليم — المساعد التنفيذي`) · `تبديل وكيل الذكاء الاصطناعي` · `/admin/agent-approvals` (`مركز موافقات الوكلاء`) · `بانتظار الاعتماد` · `اعتماد وتطبيق` · `رفض الإجراء` |
| **الأرقام المعتمدة فقط** | `144` تطبيق · `23` تطبيق مجاني · `4` قنوات · `57` أداة كتابة بموافقة بشرية · `12` ثانية |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`مساعد`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T0` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** طوال أول `3.0` ثوانٍ · **صفر لوجو** · تعليق صوتي مصري واضح وحاسم (أقل من 8 كلمات/جملة) · النص على الشاشة بحد أقصى 4 كلمات بالخط `IBM Plex Sans Arabic Bold` و`AST-03` للرقم `57`.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`Control Angle` — الأساسية) | أمان التنفيذ والموافقة البشرية | الذكاء الاصطناعي بيقترح. بس إنت اللي بتوافق. | <span dir="rtl">يقترح... وإنت <span style="color:#FF8A68">بتوافق</span></span> | بطاقة Night Surface (`#0E1A19`) وحدود `#1C2E2C` تظهر فيها كبسولة `AST-03` برقم `57` أداة كتابة؛ شريط `#FF8A68` بسمك `2px` ينسحب `R→L` في `0.25s` مع صوت `soft_tick` فقط. |
| **Hook B** (`Shortcut Angle`) | الاختصار الفوري `Ctrl+J` | زرار واحد بيفتح مساعدك التنفيذي. جوه شغلك. | <span dir="rtl">اختصار <span style="color:#3EC8B7">Ctrl+J</span> للتنفيذ</span> | مفتاحان هندسيان `Ctrl` + `J` بلون `#013735` وحدود `#FF8A68` ينضغطان بلمسة `AST-04` (`scale 1.00 -> 0.84 -> 1.00`)، لتنزلق بعدها نافذة «سليم — المساعد التنفيذي» من اليمين لليسار (`R→L`) مع صوت `single_click`. |
| **Hook C** (`Chaos vs OS Angle`) | بديل التشتت بين المنصات | بلاش بوت يعدّل شغلك من وراك. شوف الحل. | <span dir="rtl">مساعدك <span style="color:#FF8A68">تحت أمرك</span></span> | حالتان متجاورتان بفاصل hairline `#1C2E2C`: يميناً حالة `بانتظار الاعتماد` بنقطة `#FF8A68`، ويساراً زرا `اعتماد وتطبيق` (`#0F8A5F`) و`رفض الإجراء` (`#C92A2A`)؛ شريط مراجعة يتحرك `R→L` دون أي موسيقى. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الطويلة: Hero Authority Tour (`5:15` = `315.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | الذكاء الاصطناعي بيقترح. بس إنت اللي بتوافق. | يقترح... وإنت بتوافق | `HookCard` (A/B/C) على `#081110` + `AST-03` (`57`) | دخول خط `#FF8A68` `R→L` في `15f` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Problem_Map` | `3.0` | `15.0` | أي بيزنس النهاردة شغال على برامج كتير. رسائل في حتة. أوردرات في حتة. ومخزن في إكسيل. المشكلة مش في الذكاء الاصطناعي. المشكلة إنه معزول عن شغلك. | برامج متفرقة. قرارات متأخرة | جرافيك خريطة تشغيلية نظيفة على `#081110` ببطاقات `#0E1A19` وأيقونات `Lucide SVG` (`4` قنوات + طلبات + خزنة) | بداية الموسيقى `-18dB` عند `3.0s` · انزلاق البطاقات `R→L` ثم توحيدها في سطح واحد · `swoosh_200ms @ 3.0s` |
| `S03_Platform_Scope` | `18.0` | `24.0` | هنا بتيجي MaxP كنظام تشغيل واحد. المنصة فيها 144 تطبيق مترابطين. منهم 23 تطبيق مجاني تبدأ بيهم. من أول الرسالة لحد الخزنة. والتسجيل مجاني بدون بطاقة. | 144 تطبيق مترابط | `raw_homepage_and_register.mp4` (`maxp.online` → `/auth/register`) + `AST-03` (`144` ثم `23`) | انتقال `AST-05` `RTL Slide` (`200ms`) · عداد `AST-03` `tabular-nums` لـ `144` و`23` · `soft_tick @ 24.0s, 30.0s` |
| `S04_Context_Tour` | `42.0` | `28.0` | قبل ما نشوف المساعد. بص على البيانات اللي بيقراها. دي رسائل 4 قنوات في مكان واحد. وده متجرك وأوردراتك شغالين لايف. كل حاجة متسجلة في نفس النظام. | 4 قنوات. نظام واحد | `tour_01_unified_inbox.mp4` (`14.0s`) + `raw_storefront_editor.mp4` (`14.0s`) | زووم `1.00 -> 1.10` على شارات القنوات الـ `4` · انتقال `RTL Whip` (`200ms`) إلى المتجر · `swoosh_200ms @ 56.0s` |
| `S05_Open_Salim` | `70.0` | `32.0` | دلوقتي اضغط Ctrl+J من أي شاشة. بيفتحلك «سليم — المساعد التنفيذي». مش شات منفصل تنسخله أرقام. سليم قاعد جوه شغلك. وشايف حالة الأوردرات والمخزن والرسائل. | سليم — المساعد التنفيذي | `raw_copilot_and_approvals.mp4` (الجزء 1: فتح لوحة `Ctrl+J`) + شارة اختصار `Ctrl+J` | انتقال `2f white flash` (`0.08` opacity) · انزلاق لوحة سليم `R→L` في `18f` (`ease-maxp`) · `single_click @ 71.0s` |
| `S06_Agent_Switch` | `102.0` | `28.0` | ومن فوق تقدر تضغط «تبديل وكيل الذكاء الاصطناعي». تختار الوكيل المناسب للمهمة. مبيعات أو تشغيل أو مراجعة بيانات. كل وكيل ليه صلاحيات محددة. ومقيد بحدود شغلك بس. | تبديل وكيل الذكاء | `raw_copilot_and_approvals.mp4` (الجزء 2: قائمة `تبديل وكيل الذكاء الاصطناعي`) + `AST-04` | مؤشر `AST-04` ينقر القائمة · زووم `1.00 -> 1.14` على خيارات الوكلاء · خط `#3EC8B7` يمسح الاختيار `R→L` · `single_click @ 104.5s` |
| `S07_Read_vs_Write_Rule` | `130.0` | `30.0` | طب فين الأمان هنا؟ في MaxP القاعدة واضحة ومقفولة. القراءة والتحليل فوريين. لكن أي تعديل فعلي ليه بوابة. عندنا 57 أداة كتابة بموافقة بشرية. مفيش حاجة بتتنفذ من وراك. | 57 أداة بموافقة بشرية | موشن توضيحي على `#081110` يقسم المسار `R→L`: «قراءة فورية» (`#3EC8B7`) مقابل «57 أداة كتابة» (`#FF8A68`) + `AST-03` (`57`) | انتقال `RTL Slide` · عداد `AST-03` يلف حتى `57` في `16f` · قفل بوابة `Lucide Lock` يضيء بلون `#E2603F` · `soft_tick @ 145.0s` |
| `S08_Live_Prompt_Action` | `160.0` | `40.0` | تعال نجرب أمر حقيقي مع سليم. بنطلب منه يجهز إجراء تعديل. سليم بيفهم السياق ويجهز التفاصيل. بدل ما يطبق التعديل على طول. بيبعت الطلب لحالة «بانتظار الاعتماد». ويديك ملخص واضح باللي هيتغير. | بانتظار الاعتماد | `raw_copilot_and_approvals.mp4` (الجزء 3: كتابة الأمر وظهور بطاقة الطلب `بانتظار الاعتماد`) + `AST-04` | زووم `1.00 -> 1.12` على مربع الإدخال ثم تتبع `R→L` لبطاقة `بانتظار الاعتماد` بحدود `#E2603F` · `single_click @ 164.0s` · `soft_tick @ 186.0s` |
| `S09_Approvals_Center` | `200.0` | `42.0` | ندخل دلوقتي على «مركز موافقات الوكلاء». المسار واضح: `/admin/agent-approvals`. هنا بتشوف كل إجراء مقترح. مين الوكيل اللي طلبه. وإيه البيانات اللي هتتأثر بالتحديد. مفيش صندوق أسود هنا. | مركز موافقات الوكلاء | `raw_copilot_and_approvals.mp4` (الجزء 4: صفحة `/admin/agent-approvals` وجدول المراجعة) | انتقال `RTL Whip` (`200ms`) · تمييز صف المراجعة بحد `2px #013735` يمتد `R→L` · `swoosh_200ms @ 200.0s` |
| `S10_Approve_And_Reject` | `242.0` | `40.0` | قدامك زرارين واضحين وصريحين. «اعتماد وتطبيق» لو الإجراء مظبوط. أو «رفض الإجراء» لو مش موافق. هنضغط «اعتماد وتطبيق» على الأول. بيتنفذ فوراً ويتسجل في السجل. والتاني نعمله «رفض الإجراء» ويقف. | اعتماد وتطبيق أو رفض | `raw_copilot_and_approvals.mp4` (الجزء 5: نقر `اعتماد وتطبيق` ثم نقر `رفض الإجراء`) + `AST-04` | `AST-04` يثبت `6f` وينقر `اعتماد وتطبيق` (تحول الشارة إلى `#0F8A5F` + `clean_coin @ 256.0s`) ثم ينقر `رفض الإجراء` (تحول إلى `#C92A2A` + `single_click @ 271.0s`) |
| `S11_Authority_Recap` | `282.0` | `30.0` | ده الفرق بين أداة عشوائية ونظام تشغيل. سليم بيختصر وقت التجهيز والبحث. وإنت بتفضل صاحب القرار الأخير. في 57 أداة كتابة بموافقة بشرية. ابدأ دلوقتي بحساب مجاني بدون بطاقة. واكتب كلمة «مساعد» في التعليقات. | اكتب كلمة مساعد | لقطة مجمّعة (Split-Grid نظيف بحدود `#1C2E2C`) بين لوحة `سليم` و`مركز موافقات الوكلاء` على `#081110` | انزلاق ملخص 3 نقاط `R→L` (`Ctrl+J` ← `بانتظار الاعتماد` ← `اعتماد وتطبيق`) · `soft_tick @ 288.0s, 294.0s, 300.0s` |
| `S12_EndCard` | `312.0` | `3.0` | — (صمت صوتي بعد انتهاء الجملة) | اكتب «مساعد» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · خلفية `#013735` · لوجو `maxp-logo-petrol-dark.svg` · كلمة `مساعد` بلون `#FF8A68`) | صعود اللوجو `10px` ← صعود CTA ← رسم hairline `1px #E2603F` `R→L` · `low_boom @ 312.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | الذكاء الاصطناعي بيقترح. بس إنت اللي بتوافق. | يقترح... وإنت بتوافق | `HookCard A/B/C` (`#081110` · داخل Safe Zone) | مسح شريط `#FF8A68` `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_Shortcut_Salim` | `3.0` | `10.0` | اضغط Ctrl+J جوه MaxP. بيفتحلك «سليم — المساعد التنفيذي». قاعد جوه شغلك مش براه. | سليم — المساعد التنفيذي | `raw_copilot_and_approvals.mp4` (مقصوص `9:16` على لوحة `Ctrl+J`) | بداية الموسيقى `-18dB` عند `3.0s` · دخول اللوحة `R→L` · `single_click @ 4.5s` |
| `R03_Switch_Agent` | `13.0` | `9.0` | ومن «تبديل وكيل الذكاء الاصطناعي». تختار الوكيل الصح لكل مهمة. | تبديل وكيل الذكاء | `raw_copilot_and_approvals.mp4` (تركيز `9:16` على القائمة المنسدلة) + `AST-04` | زووم `1.00 -> 1.15` على زر التبديل + نقرة `AST-04` · `single_click @ 16.0s` |
| `R04_57_Tools_Gate` | `22.0` | `12.0` | فيه 57 أداة كتابة بموافقة بشرية. مفيش تعديل بيتطبق من وراك. كل إجراء بيروح «بانتظار الاعتماد». | 57 أداة بموافقة بشرية | بطاقة `AST-03` (`57`) + قصّ `9:16` لحالة `بانتظار الاعتماد` | انتقال `RTL Whip` (`200ms`) · عداد `57` في `16f` · `swoosh_200ms @ 22.0s` · `soft_tick @ 26.0s` |
| `R05_Approvals_Action` | `34.0` | `15.0` | تدخل «مركز موافقات الوكلاء». تراجع التفاصيل كاملة بنفسك. تضغط «اعتماد وتطبيق» عشان يتنفذ. أو «رفض الإجراء» وتوقفه فوراً. | اعتماد وتطبيق أو رفض | `raw_copilot_and_approvals.mp4` (`/admin/agent-approvals` — أزرار القرار) + `AST-04` | نقرتا `AST-04`: أخضر `#0F8A5F` (`clean_coin @ 41.0s`) ثم أحمر `#C92A2A` (`single_click @ 46.0s`) |
| `R06_CTA_Bridge` | `49.0` | `6.0` | جربها بنفسك بحساب مجاني بدون بطاقة. اكتب كلمة «مساعد» وهبعتلك الرابط. | اكتب كلمة مساعد | لقطة سريعة `/auth/register` داخل إطار `#0E1A19` + `AST-06` | انتقال `2f white flash` (`0.08`) · إبراز كلمة `مساعد` بلون `#FF8A68` · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «مساعد» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | ظهور اللوجو والـ CTA والرابط بترتيب `AST-02` · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:** «سليم — المساعد التنفيذي» يتطلب تفعيل مفتاح ذكاء اصطناعي نشط داخل قاعدة البيانات (`public.ai_keys`) في حساب التاجر أو المنصة (وإلا تظهر رسالة `NO_ACTIVE_AI_KEY`). جميع أدوات الكتابة الـ `57` تمر إلزامياً عبر حالة `بانتظار الاعتماد` داخل `/admin/agent-approvals` ولا تُنفَّذ تلقائياً بدون نقرة بشرية على `اعتماد وتطبيق`. ممنوع ادعاء أن المساعد يدير الشركة بدون إشراف بشري، وممنوع ذكر أي أسعار أو فترات تجربة محددة بالأيام أو نسب توفير وقت غير موثقة.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** استخدم حساب ديمو عربي نظيف ببيانات وهمية 100% فقط. طبّق `Gaussian Blur (12px)` على أي بريد إلكتروني، رقم هاتف، عنوان عميل، أو معرّف جلسة قبل التسجيل أو داخل طبقة القناع في HyperFrames. أخفِ مؤشر النظام (`OS Cursor`) تماماً لأن `AST-04` يرسم المؤشر البرتقالي المخصص. تأكد من وجود مفتاح AI نشط في `public.ai_keys` قبل التصوير.

1. **`raw_homepage_and_register.mp4` (`15–20s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح `https://maxp.online` بالواجهة العربية `RTL`، ثبّت اللقطة `4s` على الواجهة الرئيسية النظيفة ثم انتقل إلى `/auth/register` وأظهر شاشة إنشاء الحساب المجاني بدون بطاقة (بدون إدخال بيانات حقيقية).
2. **`tour_01_unified_inbox.mp4` (`15–25s`):**
   - افتح `/unified-inbox` وأظهر قائمة محادثات بشارات الـ `4` قنوات (فيسبوك، إنستجرام، واتساب، تليجرام) بأسماء عملاء وهمية تماماً.
3. **`raw_storefront_editor.mp4` (`10–15s` لقطة سياق):**
   - افتح `/settings/storefront/editor` على نسخة متجر تجريبية لاستعراض تكامل بيانات المتجر داخل نفس النظام (بدون الإشارة لأي ذكاء اصطناعي داخل الاستوديو).
4. **`raw_copilot_and_approvals.mp4` (`45–60s` — اللقطة المحورية لـ `T0`):**
   - **الخطوة A:** من داخل لوحة التحكم، اضغط الاختصار `Ctrl+J` لفتح درج **`سليم — المساعد التنفيذي`**. توقف `3s` لإظهار العنوان والواجهة النظيفة.
   - **الخطوة B:** افتح القائمة العلوية **`تبديل وكيل الذكاء الاصطناعي`** ببطء (`3s`) لتظهر خيارات الوكلاء بوضوح، ثم اختر وكيلاً.
   - **الخطوة C:** اكتب أمراً يطلب إجراء تعديل كتابي (مثل تجهيز تعديل على حالة أو إعداد تجريبي في حساب الديمو)، وانتظر ظهور بطاقة الإجراء المقترح بشارة **`بانتظار الاعتماد`**.
   - **الخطوة D:** انتقل مباشرة إلى المسار **`/admin/agent-approvals`** (`مركز موافقات الوكلاء`)، أظهر قائمة الطلبات التي تحمل حالة **`بانتظار الاعتماد`** وتفاصيل الإجراء المقترح.
   - **الخطوة E:** توقف `2s` قبل النقر على زر **`اعتماد وتطبيق`** في الصف الأول حتى يظهر تغير الحالة والتأكيد، ثم انتقل للصف الثاني وتوقف `2s` قبل النقر على **`رفض الإجراء`** لإظهار الإلغاء الآمن.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T0_Shot01_Shortcut_And_Salim_Drawer
PALETTE: Night #081110 intro transition into Day #F4F6F5 workspace; Petrol #013735 / #3EC8B7; Persimmon #E2603F / #FF8A68
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_copilot_and_approvals.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Centered hero framing on Ctrl+J keycap badge, then smooth zoom 1.00 -> 1.12 over 18f cubic-bezier(0.16, 1, 0.3, 1) locking onto the right-docked "سليم — المساعد التنفيذي" panel.
SUBJECT: Mechanical minimalist keycaps "Ctrl" + "J" rendered in #013735 with 1px #FF8A68 border pressing cleanly, triggering the RTL slide-in of the Salim Executive Assistant drawer.
MOTION: AST-04 24px #E2603F ring cursor settles 6f, clicks (scale 1.00 -> 0.84 -> 1.00 in 6f + 48px fading pulse ring), drawer glides R->L in 18f, 2px #3EC8B7 hairline accent traces the top edge R->L.
CONSTRAINTS: No OS arrow cursor, no human faces, no stock hands, no purple/gold colors, no glitch/spin/bounce, no logo.
AUDIO: single_click on keycap press, soft_tick on drawer settle.
```

```text
SHOT: T0_Shot02_Agent_Switcher_And_57_Tools_Gate
PALETTE: Night Canvas #081110, Night Surface #0E1A19, Hairline #1C2E2C, Night Petrol #3EC8B7, Night Persimmon #FF8A68, Night Mint #45C28E
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_copilot_and_approvals.mp4 (dropdown clip) + bespoke vector HUD
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Static high-contrast editorial layout with subtle 1.00 -> 1.05 push-in during number rollup.
SUBJECT: Two-column RTL architectural schematic separated by 1px #1C2E2C divider: right lane displays "قراءة فورية" (#3EC8B7 Lucide Eye icon); left lane displays AST-03 Number Pill rolling up to "57" (IBM Plex Mono tabular-nums) labeled "أداة كتابة بموافقة بشرية" with a crisp Lucide Lock icon in #FF8A68.
MOTION: Data pulse bar travels R->L from the assistant node, passes straight through the read lane, and pauses cleanly at the Persimmon approval gate where "57" rolls up in 16f (max scale 1.20 settling to 1.00).
CONSTRAINTS: Strict RTL flow R->L, letter-spacing normal on Arabic, no emojis, no OS cursor, no unapproved percentages.
AUDIO: swoosh_200ms on transition, soft_tick at 57 lock-in.
```

```text
SHOT: T0_Shot03_Approvals_Center_Approve_Reject
PALETTE: Day #F4F6F5 canvas, #FFFFFF surface, Deep Petrol #013735, Warm Persimmon #E2603F, Signal Mint #0F8A5F, Signal Red #C92A2A
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/raw_copilot_and_approvals.mp4 (/admin/agent-approvals)
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Macro focus crop on the "مركز موافقات الوكلاء" approval row showing "بانتظار الاعتماد" badge, then tight punch 1.00 -> 1.08 on action buttons.
SUBJECT: Row 1 click on "اعتماد وتطبيق" transforming status pill to confirmed #0F8A5F; Row 2 click on "رفض الإجراء" transforming status pill to rejected #C92A2A.
MOTION: AST-04 cursor moves R->L with ease-maxp, holds 6f on "اعتماد وتطبيق", clicks with 48px pulse, 1px #0F8A5F confirmation line draws R->L in 10f; then glides down to Row 2 "رفض الإجراء", clicks, and 1px #C92A2A underline draws R->L in 10f.
CONSTRAINTS: PII areas masked with 12px blur, zero OS cursor, zero faces, zero glitch transitions, zero logo before AST-02.
AUDIO: clean_coin on approve confirmation, single_click on reject action.
```

```text
SHOT: T0_Shot04_Authority_Split_And_EndCard
PALETTE: Night Canvas #081110 transitioning via 2f 0.08 white flash into Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: AST-02 (../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) + ../../assets/logos/maxp-logo-petrol-dark.svg
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Clean locked composition within 9:16 safe zones (top 180px, bottom 360px, right 120px, left 60px) and 16:9 centered grid.
SUBJECT: Three sequential RTL summary pills ("Ctrl+J" -> "بانتظار الاعتماد" -> "اعتماد وتطبيق") resolving into AST-02 End Card displaying official dark-bg Petrol logo, CTA "اكتب كلمة مساعد — حساب مجاني بدون بطاقة" ("مساعد" in #FF8A68), and "maxp.online" in IBM Plex Mono #3EC8B7.
MOTION: Pills slide R->L in 10f stagger; AST-02 plays exact 3.0s choreography (logo rise 10px -> CTA rise 12px -> URL + 1px #E2603F hairline R->L).
CONSTRAINTS: Logo appears ONLY inside the final 3.0s AST-02; zero prices; zero extra badges; zero sparkles.
AUDIO: soft_tick on each summary pill, single warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `المساعد التنفيذي «سليم» في MaxP: كيف يدير الذكاء الاصطناعي أعمالك عبر 57 أداة كتابة بموافقة بشرية؟`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  الذكاء الاصطناعي المفيد في التجارة الإلكترونية هو الذي يجهّز العمل ويترك القرار الأخير لك.
  داخل MaxP اضغط Ctrl+J ليفتح لك «سليم — المساعد التنفيذي» متصلاً ببيانات متجرك، مع 57 أداة كتابة تمر إلزامياً على مركز موافقات الوكلاء.
  تراجع التفاصيل وتضغط «اعتماد وتطبيق» أو «رفض الإجراء» بضغطة واحدة من غير أي تعديل عشوائي.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «مساعد» في التعليقات وسنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «مساعد»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة «سليم — المساعد التنفيذي» ومركز موافقات الوكلاء:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T0
  بعد التسجيل اضغط Ctrl+J من أي شاشة لفتح المساعد، وتابع طلبات الاعتماد من /admin/agent-approvals.
  ```
- **الهاشتاجات:**
  `#MaxP #المساعد_التنفيذي #التجارة_الإلكترونية #نظام_تشغيل_الأعمال #الذكاء_الاصطناعي #إدارة_المتاجر #مصر`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) مع انقسام نظيف بخط `#1C2E2C`: يميناً نص عريض بخط `IBM Plex Sans Arabic Bold` باللون الأبيض `يقترح...` وتحتها باللون `#FF8A68` `وإنت بتوافق` مع كبسولة `AST-03` برقم `57` (`IBM Plex Mono`)، ويساراً لقطة مكبّرة نظيفة لبطاقة `بانتظار الاعتماد` وزرَي `اعتماد وتطبيق` (`#0F8A5F`) و`رفض الإجراء` (`#C92A2A`) بدون أي وجوه بشرية أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce the Hero Authority Episode `T0` (`S0_F1_T0_executive-assistant-tour`) in TWO deliverables — Long 16:9 (`315.0s` / `5:15` @ `1920x1080` `60fps`) and Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T0-executive-assistant-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-02`, `AST-03`, `AST-04`, `AST-05`, `AST-06`, `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `raw_homepage_and_register.mp4`, `tour_01_unified_inbox.mp4`, `raw_storefront_editor.mp4`, `raw_copilot_and_approvals.mp4` (if any file is not yet placed, render a clean RTL placeholder frame showing the exact filename so layout and timing can be previewed immediately).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `letter-spacing: normal !important` on all Arabic (`IBM Plex Sans Arabic`) and `tabular-nums` + `direction: ltr; unicode-bidi: isolate;` on `.metric-num` (`IBM Plex Mono`).
2. Build all 3 A/B Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Implement exact `data-start` and `data-duration` from Section 3A (Long `315.0s`, `S01_Hook` through `S12_EndCard`) and Section 3B (Short `58.0s`, `R01_Hook` through `R07_EndCard`).
4. Animate all 4 bespoke `SHOT:` sequences in Section 5 with strict Right-to-Left (`R->L`) progress bars, underlines, and wipes using `cubic-bezier(0.16, 1, 0.3, 1)` and `AST-04` 24px Persimmon ring cursor (mask any PII with 12px blur; hide OS cursor).
5. End both cuts with `AST-02` (`3.0s` End Card) displaying `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة مساعد — حساب مجاني بدون بطاقة» (`مساعد` highlighted `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Guardrails: ZERO prices, ZERO trial-day claims, ZERO guarantees, ZERO invented percentages, ZERO purple/gold colors, ZERO glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo prior to `AST-02`. Only approved numbers (`144`, `23`, `4`, `57`, `12`).
7. Validate with `npx hyperframes check`, verify 9:16 safe zones (`top 180px`, `bottom 360px`, `right 120px`, `left 60px`), and render:
   - `output/S0_F1_T0_executive-assistant-tour_16x9_v1.mp4`
   - `output/S0_F1_T0_executive-assistant-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S0_F1_T0_executive-assistant-tour_1x1_v1.mp4`
```
