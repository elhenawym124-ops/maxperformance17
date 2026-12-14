# T15 — جولة الموارد البشرية الكاملة: التوظيف والعُهد وتطبيق الديسكتوب والأداء والرواتب (HR, ATS, Custody, Desktop & Payroll Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-02..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T15` — `S3_F1_T15_hr-ats-custody-desktop-payroll-tour` |
| **الشريحة المستهدفة (Segment)** | أصحاب الشركات ومديرو الموارد البشرية والفرق الهجينة وعن بُعد الذين يجمعون التوظيف والعُهد والحضور وتقييم الأداء ومسير الرواتب في نظام شفاف واحد |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `t15_01_ats_apply.mp4` · `t15_02_assets_custody.mp4` · `t15_03_attendance_desktop_monitor.mp4` · `t15_04_online_360_kudos.mp4` · `t15_05_payroll_mypayroll.mp4` |
| **المسارات والواجهات الحقيقية** | `/hr/recruitment` و`/apply/:formId` (`ATS`) ← `/hr/assets` و`/my-custody` ← `/my-attendance` (`GPS`) + `MaxP Workspace` Desktop Monitor (`Anti-Jiggler` + `Meeting Protection` + صفر تسجيل كيبورد) ← `/hr/online` و`/hr/performance-360` و`Kudos` ← `/hr/payroll` و`/my-payroll` |
| **الجملة الختامية المقفلة** | «من أول سيرة ذاتية لآخر كشف راتب. فريقك متابع بوضوح واحترام.» |
| **الأرقام المعتمدة فقط** | `5` محطات موارد بشرية · `360` (تقييم الأداء الشامل `performance-360`) · `0` تسجيل كيبورد · `12` ثانية *(ممنوع أي نسب مئوية مخترعة للإنتاجية أو أرقام أسعار)* |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`فريق`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T15` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري متزن وواضح (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`Hire To Payroll` — الأساسية) | رحلة الموظف الكاملة من التوظيف لكشف الراتب | من أول تقديم لآخر كشف راتب. في مكان واحد. | <span dir="rtl">من التوظيف <span style="color:#FF8A68">لكشف الراتب</span></span> | مسار نقطي أفقي من 5 عقد بلون `#1C2E2C` يضيء خط `#FF8A68` عبره `R→L` في `0.35s` من «التوظيف» إلى «الرواتب» · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Ethical Desktop Monitor`) | متابعة الفريق عن بُعد بذكاء وبدون تجسس على الكيبورد | متابعة شغل حقيقية. من غير تسجيل حرف واحد. | <span dir="rtl">متابعة عادلة. <span style="color:#3EC8B7">صفر تجسس</span></span> | بطاقة `MaxP Workspace` على `#0E1A19` تعرض شارات `Anti-Jiggler` و`Meeting Protection` و`صفر كيبورد` تنسحب بمسح `R→L` بلون `#3EC8B7` · `single_click @ 0.5s`. |
| **Hook C** (`Custody & Payroll Clarity`) | توثيق العُهد والأصول وتقييم 360 وكشف الراتب | العُهد والحضور والتقييم والراتب. قدام الموظف والمدير. | <span dir="rtl">إدارة فريقك <span style="color:#FF8A68">بوضوح كامل</span></span> | ثلاث شارات نظيفة (`عهدتي` ← `تقييم 360` ← `راتبي`) تضيء بتسلسل `R→L` على `#081110` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | من أول تقديم لآخر كشف راتب. في مكان واحد. | من التوظيف لكشف الراتب | `HookCard` (A/B/C) على `#081110` | مسار 5 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Station1_ATS` | `3.0` | `18.0` | نبدأ من المحطة الأولى: التوظيف `ATS`. المرشح بيقدم مباشرة من رابط `/apply/:formId`. وملفه بينزل فوراً في `/hr/recruitment`. بتفرز وتنقل المرشح بين المراحل لحد التعيين. | 1 · نظام التوظيف ATS | `t15_01_ats_apply.mp4` (`/apply/:formId` ← `/hr/recruitment`) + شريط تقدم `R→L` (1/5) | بداية الموسيقى `-18dB` عند `3.0s` · `RTL Slide` من نموذج التقديم إلى لوحة `/hr/recruitment` · `swoosh_200ms @ 3.0s` · `single_click @ 14.0s` |
| `S03_Station2_Assets_Custody` | `21.0` | `17.0` | الموظف اتعيّن؟ نروح للمحطة التانية: العُهد والأصول. بتسلم اللابتوب أو الموبايل من `/hr/assets`. والموظف بيأكد الاستلام من صفحته `/my-custody`. كل أصل متوثق باسم صاحبه من غير ورق ضايع. | 2 · الأصول وعهدتي | `t15_02_assets_custody.mp4` (`/hr/assets` ← `/my-custody`) + `AST-04` | `RTL Slide` (`200ms`) · `AST-04` ينقر «تأكيد استلام العهدة» · شارة `#0F8A5F` تكتمل `R→L` · `single_click @ 31.0s` |
| `S04_Station3_GPS_Desktop` | `38.0` | `20.0` | المحطة التالتة: الحضور وتطبيق `MaxP Workspace` الديسكتوب. الموظف بيسجل حضوره بـ `GPS` من `/my-attendance`. وللفريق أونلاين، الديسكتوب فيه `Anti-Jiggler` لكشف الحركة الوهمية. و`Meeting Protection` لحماية وقت الاجتماعات. والأهم: صفر تسجيل لضغطات الكيبورد نهائياً. | 3 · حضور وديسكتوب آمن | `t15_03_attendance_desktop_monitor.mp4` (`/my-attendance` GPS + `MaxP Workspace` Desktop Monitor) + `AST-03` (`0`) | انتقال `2f white flash` (`0.08`) · إطار نافذة `MaxP Workspace` على `#081110` مع شارات `Anti-Jiggler` و`Meeting Protection` و`0 تسجيل كيبورد` `R→L` · `swoosh_200ms @ 47.0s` · `soft_tick @ 53.0s` |
| `S05_Station4_Online_360_Kudos` | `58.0` | `18.0` | المحطة الرابعة: المتابعة الحية وثقافة الفريق. من `/hr/online` شايف تواجد الفريق لحظياً. وتقييم الأداء الشامل في `/hr/performance-360`. ومع `Kudos` الزملاء والمديرين بيقدّروا الإنجاز قدام الكل. | 4 · التواجد وتقييم 360 | `t15_04_online_360_kudos.mp4` (`/hr/online` + `/hr/performance-360` + `Kudos`) + `AST-03` (`360`) + `AST-04` | `RTL Whip` (`200ms`) · عرض `/hr/online` ثم تقييم `360` وإرسال بطاقة `Kudos` بمسح `#3EC8B7` `R→L` · `single_click @ 70.0s` |
| `S06_Station5_Payroll` | `76.0` | `18.0` | والمحطة الخامسة: مسير الرواتب في `/hr/payroll`. الحضور والبدلات والخصومات بيتجمعوا في كشف واحد منظم. وكل موظف بيفتح `/my-payroll` يشوف تفاصيل راتبه بوضوح. نهاية الشهر بقت أهدى وأدق لكل الشركة. | 5 · الرواتب وكشف راتبي | `t15_05_payroll_mypayroll.mp4` (`/hr/payroll` ← `/my-payroll`) + `AST-03` | انتقال `2f white flash` (`0.08`) · أرقام كشف الراتب التجريبي تستقر `tabular-nums` + خط `1px #E2603F` `R→L` · `clean_coin @ 87.0s` |
| `S07_Closing_Manifesto` | `94.0` | `8.0` | من أول سيرة ذاتية لآخر كشف راتب. فريقك متابع بوضوح واحترام. ابدأ بحساب مجاني بدون بطاقة واكتب «فريق». | اكتب كلمة فريق | شريط الـ 5 محطات مضاء `#3EC8B7` على `#081110` مع إبراز كلمة `فريق` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر المحطات الخمس · `soft_tick @ 96.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «فريق» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | من أول تقديم لآخر كشف راتب. في مكان واحد. | من التوظيف لكشف الراتب | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 5 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_ATS_And_Custody` | `3.0` | `11.0` | التوظيف من `/apply/:formId` لـ `/hr/recruitment`. وتسليم العُهد بيتوثق في `/hr/assets` و`/my-custody`. | توظيف ATS وعهدتي | قصّ `9:16` لـ `t15_01_ats_apply.mp4` + `t15_02_assets_custody.mp4` + `AST-04` | بداية الموسيقى `-18dB` عند `3.0s` · `RTL Slide` (`200ms`) · `single_click @ 9.0s` |
| `R03_GPS_And_DesktopMonitor` | `14.0` | `11.0` | حضور `GPS` من `/my-attendance`. و`MaxP Workspace` فيه `Anti-Jiggler` و`Meeting Protection` وصفر تسجيل كيبورد. | ديسكتوب بدون كيبورد | قصّ `9:16` لـ `t15_03_attendance_desktop_monitor.mp4` + `AST-03` (`0`) | انتقال `2f white flash` (`0.08`) · شارات الأمان والخصوصية `R→L` · `soft_tick @ 21.0s` |
| `R04_Online_360_Kudos` | `25.0` | `13.0` | تواجد الفريق الحي في `/hr/online`. وتقييم `/hr/performance-360` مع رسائل تقدير `Kudos`. | تقييم 360 وKudos | قصّ `9:16` لـ `t15_04_online_360_kudos.mp4` + `AST-03` (`360`) | `RTL Whip` (`200ms`) · شارة `360` وإرسال `Kudos` `#3EC8B7` `R→L` · `single_click @ 33.0s` |
| `R05_Payroll_MyPayroll` | `38.0` | `11.0` | وفي آخر الشهر `/hr/payroll` جاهز. وكل موظف يراجع كشفه في `/my-payroll`. | الرواتب وكشف راتبي | قصّ `9:16` لـ `t15_05_payroll_mypayroll.mp4` + `AST-03` | `RTL Slide` (`200ms`) · أرقام `tabular-nums` وخط `#E2603F` `R→L` · `clean_coin @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | من السيرة الذاتية لكشف الراتب بوضوح واحترام. اكتب «فريق» لحساب مجاني بدون بطاقة. | اكتب كلمة فريق | بطاقة الجملة الختامية على `#081110` + إبراز `فريق` `#FF8A68` | خط اتصال نهائي `R→L` · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «فريق» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. تطبيق `MaxP Workspace` الديسكتوب يعمل بشفافية كاملة: **صفر تسجيل لضغطات الكيبورد (`Zero Keylogging`)**، مع دعم حماية الاجتماعات (`Meeting Protection`) وكشف التلاعب بالحركة (`Anti-Jiggler`) لقياس النشاط الفعلي فقط.
> 2. تسجيل الحضور عبر `/my-attendance` (`GPS`) يعتمد على إذن الموقع الجغرافي في جهاز الموظف والنطاق المحدد من إعدادات الشركة.
> 3. مسير الرواتب في `/hr/payroll` وكشف `/my-payroll` يُعرضان ببيانات ديمو وهمية 100% كحساب تفاعلي على الشاشة، دون ادعاء تحويل بنكي تلقائي غير مفعّل أو نسب إنتاجية مخترعة أو أسعار أو فترات تجربة محددة بالأيام أو ضمانات.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** كل أسماء المرشحين والموظفين، السير الذاتية، أرقام الهواتف، الأرقام التسلسلية للعُهد، إحداثيات الموقع، وأرقام الرواتب يجب أن تكون من **حساب ديمو وهمي 100%** مع قناع `Blur (12px)` إضافي على أرقام الهواتف والبريد الإلكتروني وأي أرقام هوية أو رواتب تفصيلية. أخفِ مؤشر النظام (`OS Cursor`) وشريط المهام والإشعارات الشخصية.

1. **`t15_01_ats_apply.mp4` (`20–26s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - **الجزء A:** افتح نموذج التقديم العام **`/apply/:formId`** واستعرض الحقول وإرسال طلب مرشح ديمو.
   - **الجزء B:** افتح **`/hr/recruitment`** وأظهر وصول المرشح وتغيير مرحلته داخل مسار الـ `ATS`.
2. **`t15_02_assets_custody.mp4` (`18–24s`):**
   - افتح **`/hr/assets`** لإسناد عهدة ديمو (مثلاً لابتوب عمل)، ثم افتح **`/my-custody`** بحساب الموظف الديمو لإظهار تأكيد الاستلام.
3. **`t15_03_attendance_desktop_monitor.mp4` (`22–28s`):**
   - **الجزء A:** افتح **`/my-attendance`** وأظهر تسجيل الحضور الجغرافي (`GPS`) داخل النطاق المسموح.
   - **الجزء B:** افتح نافذة **`MaxP Workspace`** Desktop Monitor على خلفية سطح مكتب نظيفة، وأظهر مؤشرات العمل النشط مع إبراز مزايا `Anti-Jiggler` و`Meeting Protection` (بدون أي نوافذ شخصية).
4. **`t15_04_online_360_kudos.mp4` (`20–26s`):**
   - افتح **`/hr/online`** لإظهار تواجد الفريق الحي، ثم انتقل إلى **`/hr/performance-360`** ولوحة إرسال تقدير **`Kudos`** بين الزملاء.
5. **`t15_05_payroll_mypayroll.mp4` (`20–26s`):**
   - **الجزء A:** افتح **`/hr/payroll`** وأظهر جدول مسير الرواتب التفاعلي ببيانات ديمو (مع `Blur 12px` لأي بيانات شخصية).
   - **الجزء B:** افتح **`/my-payroll`** بحساب الموظف الديمو لإظهار كشف راتبه المفصّل بـ `tabular-nums`.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T15_Shot01_HR_Five_Station_RTL_Rail
PALETTE: Night #081110 backdrop, Petrol #013735 / #3EC8B7, Persimmon #E2603F / #FF8A68, Hairline #1C2E2C
TOKENS: import ../../assets/tokens.css
REFERENCE: Persistent top progress rail overlaid across all 5 HR lifecycle stations in T15
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked architectural header bar inside top safe zone (16:9 top 32px; 9:16 top 180px).
SUBJECT: 5 minimalist nodes connected by a 2px hairline rail labeled Right-to-Left: "التوظيف" -> "العُهد" -> "الحضور والديسكتوب" -> "تقييم 360" -> "الرواتب".
MOTION: On each station entry, active 2px #E2603F bar fills R->L in 16f cubic-bezier(0.16, 1, 0.3, 1); completed nodes turn #3EC8B7; active node pulses once with a 1px ring.
CONSTRAINTS: Strict R->L direction, IBM Plex Sans Arabic Bold, letter-spacing normal, zero emojis, zero logo, zero purple/gold.
AUDIO: soft_tick on each station unlock.
```

```text
SHOT: T15_Shot02_ATS_Apply_To_AssetCustody
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t15_01_ats_apply.mp4 + ../../assets/raw-screens/t15_02_assets_custody.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Smooth RTL Slide (200ms) from `/apply/:formId` into `/hr/recruitment` candidate stage advance, then 200ms RTL Slide into `/hr/assets` & `/my-custody` handoff confirmation.
SUBJECT: Candidate progressing through ATS stages into documented laptop custody confirmation inside `/my-custody`.
MOTION: AST-04 24px #E2603F ring cursor moves candidate card R->L and clicks custody acknowledge (scale 1.00 -> 0.84 -> 1.00 + 48px ring fade); #0F8A5F acknowledged badge fills R->L in 8f.
CONSTRAINTS: Blur candidate email/phone and asset serials 12px, zero OS cursor, zero faces, zero glitch.
AUDIO: swoosh_200ms on slides, single_click on stage advance and custody confirm.
```

```text
SHOT: T15_Shot03_GPS_Attendance_To_Ethical_DesktopMonitor
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into crisp framed `MaxP Workspace` Desktop window on Night #081110 canvas with #3EC8B7 & #FF8A68 badges
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t15_03_attendance_desktop_monitor.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Macro zoom 1.00 -> 1.10 on `/my-attendance` GPS check-in confirmation, then clean RTL glide revealing the framed `MaxP Workspace` Desktop Monitor with hairline `#1C2E2C` bezel.
SUBJECT: Verified GPS check-in paired with `MaxP Workspace` Desktop Monitor displaying three crisp architectural pills R->L: "Anti-Jiggler", "Meeting Protection", and AST-03 "0" ("صفر تسجيل كيبورد").
MOTION: Desktop window glides R->L in 14f ease-maxp; three trust badges stagger in R->L (6f apart) with a 1px #3EC8B7 hairline tracing underneath.
CONSTRAINTS: Hide OS taskbar/notifications, zero OS cursor, zero faces, zero purple/gold, explicit Zero Keylogging clarity.
AUDIO: single_click on GPS check-in, swoosh_200ms on desktop reveal, soft_tick on privacy pills.
```

```text
SHOT: T15_Shot04_Performance360_Kudos_Payroll_And_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t15_04_online_360_kudos.mp4 + ../../assets/raw-screens/t15_05_payroll_mypayroll.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: RTL Whip from `/hr/online` + `/hr/performance-360` + `Kudos` into `/hr/payroll` & `/my-payroll` summary settle, then locked center frame for closing manifesto and AST-02.
SUBJECT: 360 evaluation badge and Kudos card transitioning into clean tabular-nums payslip breakdown in `/my-payroll`, followed by "من أول سيرة ذاتية لآخر كشف راتب. فريقك متابع بوضوح واحترام." and AST-02 End Card with keyword "فريق".
MOTION: AST-03 payroll summary settles 1.20 -> 1.00 in 6f with 1px #E2603F underline drawing R->L in 10f; 2f white flash brings Night #081110 closing card lighting all 5 nodes R->L, then AST-02 executes exact 3.0s choreography.
CONSTRAINTS: Blur demo employee PII 12px, logo appears ONLY inside final 3.0s AST-02; zero prices; zero invented %; zero emojis.
AUDIO: single_click on Kudos send, clean_coin on payroll settle, soft_tick on manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `نظام الموارد البشرية الكامل في MaxP: التوظيف ATS، العُهد، حضور GPS، تطبيق MaxP Workspace بدون تسجيل كيبورد، تقييم 360 والرواتب`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  من أول سيرة ذاتية لآخر كشف راتب. فريقك متابع بوضوح واحترام.
  في MaxP تبدأ الرحلة من نظام التوظيف (/hr/recruitment و/apply/:formId)، ثم توثيق الأصول في /hr/assets و/my-custody، وحضور GPS من /my-attendance.
  وللعمل عن بُعد يوفر تطبيق MaxP Workspace ميزة Anti-Jiggler وحماية الاجتماعات (Meeting Protection) مع التزام كامل بصفر تسجيل لضغطات الكيبورد، ثم تقييم الأداء 360 وKudos ومسير الرواتب (/hr/payroll و/my-payroll).
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «فريق» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «فريق»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة منظومة الموارد البشرية الكاملة وتطبيق MaxP Workspace:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T15
  ابدأ من /hr/recruitment و/hr/assets وجرّب /my-attendance و/hr/performance-360 و/hr/payroll لفريقك.
  ```
- **الهاشتاجات:**
  `#MaxP #الموارد_البشرية #إدارة_الفريق #نظام_التوظيف #الرواتب #العمل_عن_بعد #تقييم_الأداء`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بفاصل hairline `#1C2E2C`: يميناً نص أبيض جريء `من التوظيف` وتحته بلون `#FF8A68` `لكشف الراتب` مع شارة `#3EC8B7` واضحة: `صفر تسجيل كيبورد`، ويساراً تركيبة نظيفة مترابطة بمسار `RTL (R→L)` بين بطاقة `ATS` ونافذة `MaxP Workspace` وكشف `/my-payroll` (`IBM Plex Mono tabular-nums`) بدون أي وجوه بشرية أو أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce the Full-Cycle Authority Tour `T15` (`S3_F1_T15_hr-ats-custody-desktop-payroll-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T15-hr-ats-custody-desktop-payroll-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-02` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `t15_01_ats_apply.mp4`, `t15_02_assets_custody.mp4`, `t15_03_attendance_desktop_monitor.mp4`, `t15_04_online_360_kudos.mp4`, `t15_05_payroll_mypayroll.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for figures, `360`, `0`, and routes.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) rail progression, ATS & custody confirmation, GPS check-in + `MaxP Workspace` Desktop Monitor (`Anti-Jiggler`, `Meeting Protection`, explicit `0` keylogging), `/hr/online` + `/hr/performance-360` + `Kudos`, and `/hr/payroll` -> `/my-payroll` settle using `AST-04` 24px Persimmon ring cursor (blur PII & salary details 12px; hide OS cursor & taskbar).
5. Preserve the exact closing line «من أول سيرة ذاتية لآخر كشف راتب. فريقك متابع بوضوح واحترام.» and finish with `AST-02` (`3.0s` End Card) featuring `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة فريق — حساب مجاني بدون بطاقة» (`فريق` highlighted `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Guardrails: ZERO prices, ZERO trial-day claims, ZERO guarantees, ZERO invented percentages, ZERO keylogging claims (state Zero Keylogging explicitly), ZERO purple/gold colors, ZERO glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S3_F1_T15_hr-ats-custody-desktop-payroll-tour_16x9_v1.mp4`
   - `output/S3_F1_T15_hr-ats-custody-desktop-payroll-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S3_F1_T15_hr-ats-custody-desktop-payroll-tour_1x1_v1.mp4`
```
