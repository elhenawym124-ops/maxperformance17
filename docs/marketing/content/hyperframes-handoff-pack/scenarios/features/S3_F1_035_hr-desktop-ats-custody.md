# `S3_F1_035` — مراقب الدوام الذكي `MaxP Workspace` (Anti-Jiggler) + التوظيف ATS + العهد والأصول + `Kudos`

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S3_F1_035_hr-desktop-ats-custody` |
| **ملف الرندر النهائي** | `S3_F1_035_hr-desktop-ats-custody_v1.mp4` |
| **الموسم (Season)** | الموسم الثالث (`Season 3`) |
| **الشريحة المستهدفة (Segment)** | `S3 / S2` — الشركات ذات الفرق عن بُعد وإدارات الموارد البشرية والوكالات |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_hr_desktop_ats.mp4` + لقطات `AST-01` |
| **المسارات المعتمدة (Verified Routes)** | `apps/desktop` (`MaxP Workspace`) ← `/hr/monitor` (مراقبة النشاط العادلة + `Anti-Jiggler` + حماية الاجتماعات — **بدون تسجيل كلمات مرور أو Keylogging**) · `/hr/recruitment` & `/apply/:formId` (`ATS`) · `/hr/assets` & `/my-custody` · `Kudos` |
| **الأرقام المعتمدة المستخدمة** | `12` (ثانية المونتاج الثابت `AST-01`) · `3` (محاور: توظيف ← دوام عادل ← عهدة وتقدير) |
| **الكلمة المفتاحية (Keyword CTA)** | **`دوام`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_035` |
| **تحذير خصوصية ومصداقية (PRIVACY & PII GUARD)** | **مهم جداً: لا تدّعِ تجسساً على الموظفين؛ أكّد بوضوح أن `MaxP Workspace` بدون `Keylogging` ولا يسجل كلمات مرور، مع طمس أسماء الموظفين والمتقدمين (`Blur 14px`) واستخدام بيانات تجريبية فقط.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(عدالة الفريق عن بعد)* | **متابعة فريق عن بُعد**<br>**بخصوصية وAnti-Jiggler** | بتدير فريق شغال عن بُعد؟<br>عايز متابعة عادلة من غير تجسس.<br>وكشف تحريك الماوس الوهمي؟ | درع خصوصية `#3EC8B7` بجانب شارة `Anti-Jiggler` `#FF8A68` تتحرك `R→L`. |
| **Hook B** *(التوظيف والعهدة)* | **من رابط التوظيف**<br>**لعهدة اللابتوب والـ Kudos** | بتوظف ناس وبتضيع سيرهم؟<br>وبتنسى اللابتوب عهدة مع مين؟<br>كله في نظام HR واحد. | 3 بطاقات (توظيف ← عهدة ← تقدير) تصطف `R→L`. |
| **Hook C** *(حماية الاجتماعات)* | **نشاط عادل يحمي**<br>**وقت اجتماعات فريقك** | برامج المراقبة بتظلم اللي في اجتماع.<br>وتتخدع بالماوس الوهمي.<br>شوف `MaxP Workspace`. | مؤشر اجتماع أخضر `#45C28E` ينزلق `R→L` فوق بطاقة تطبيق الديسكتوب. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | بتدير فريق شغال عن بُعد؟<br>عايز متابعة عادلة من غير تجسس.<br>وكشف تحريك الماوس الوهمي؟ | **متابعة عن بُعد**<br>**بدون تجسس** | `HookCard` · Night Canvas `#081110` · أيقونة Lucide `ShieldCheck` (`#3EC8B7`) | شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.4s` |
| **B — الجسر** | `3.0` | `3.0s` | نظام الـ HR جوه نفس المنصة.<br>شوف الدورة الرئيسية الأول. | **التشغيل والفريق**<br>**في مكان واحد** | بطاقة جسر `#0E1A19` وإطار `#1C2E2C` تقود لـ `AST-01` | دخول موسيقى `105 BPM` (`-18dB`) @ `3.0s` · `RTL Slide` · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** | تنفيذ مطابق لـ `AST-01` بحركة `R→L` + `SFX` المعتمدة |
| **D — عمق الميزة 1 (`MaxP Workspace` + `Anti-Jiggler`)** | `18.0` | `11.0s` | بتطبيق سطح المكتب `MaxP Workspace`. <br>الموظف يفتح ورديته ومهامه.<br>يقيس النشاط بدون تسجيل باسوردات.<br>ويحمي الاجتماعات ويكشف الـ `Anti-Jiggler`. | **حماية الاجتماعات**<br>**وكشف Anti-Jiggler** | `apps/desktop` ← `/hr/monitor` (`raw_hr_desktop_ats.mp4` جزء 1) · نافذة التطبيق + شاشة المراقبة وإشارة حماية الاجتماعات وكشف الحركة الوهمية | زووم `1.00 → 1.12` · `RTL Slide` من نافذة الديسكتوب للوحة `/hr/monitor` · `soft_tick` @ `23.0s` |
| **E — عمق الميزة 2 (التوظيف `ATS` ورابط `/apply`)** | `29.0` | `10.0s` | وقبل ما الموظف يبدأ أصلاً.<br>عندك **نظام التوظيف** بصفحة تقديم مباشرة.<br>المتقدمين يتفرزوا في مراحل واضحة.<br>من التقديم لحد المقابلة والقبول. | **نظام التوظيف ATS**<br>**ومسار المقابلات** | `/apply/:formId` ← `/hr/recruitment` (`raw_hr_desktop_ats.mp4` جزء 2) · نموذج التقديم ولوحة فرز المرشحين والمقابلات | `RTL Whip` (`200ms`) · `AST-04` يسحب مرشحاً تجريبياً من مرحلة لأخرى `R→L` · `single_click` @ `34.0s` |
| **F — عمق الميزة 3 (العهد والأصول + `Kudos`)** | `39.0` | `11.0s` | ولما يستلم اللابتوب أو الموبايل.<br>يتسجل في **العهد والأصول** وحسابه.<br>ووقت المغادرة إخلاء طرف منظم.<br>وكمان نظام **`Kudos`** لتقدير الموظفين. | **العهد والأصول**<br>**ونظام تقدير Kudos** | `/hr/assets` + `/my-custody` + شارة `Kudos` (`raw_hr_desktop_ats.mp4` جزء 3) | `RTL Slide` (`200ms`) · شارة عهدة `#013735` وشارة تقدير `#0F8A5F` تثبتان `R→L` · `clean_coin` @ `47.0s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا مهم.**<br>تطبيق الديسكتوب بيتثبت بموافقة وإعداد الشركة.<br>والمتابعة للأجهزة المربوطة بالنظام بس.<br>والخصوصية: صفر تسجيل لكلمات المرور.<br>ابدأ حساب مجاني بدون بطاقة. | **بدون تسجيل باسوردات**<br>**وتثبيت بموافقة الشركة**<br>*(ثم)*<br>**حساب مجاني بدون بطاقة** | بطاقة «الحد الصريح» (`#0E1A19` + `#1C2E2C`) توضح مبدأ الخصوصية والـ Zero Keylogging | قطع نظيف (`Clean Cut`) · ظهور السطور `R→L` · `soft_tick` @ `53.5s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة دوام.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «دوام»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · كلمة **`دوام`** بلون `#FF8A68` | ظهور اللوجو + CTA + `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام:** `assets/raw-screens/raw_hr_desktop_ats.mp4` (`1920×1080 @ 60fps` · بيانات موظفين ومتقدمين وهمية بالكامل).

| # | المسار الدقيق (Route) | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة |
|---|---|---|---|---|
| **1** | `MaxP Workspace` + `/hr/monitor` | إظهار واجهة تطبيق سطح المكتب (المهام والوردية وحالة الاجتماع) ثم لوحة `/hr/monitor` ومؤشر النشاط/التنبيهات. | `10ث` | طمس أي عناوين تبويبات شخصية أو أسماء حقيقية `Blur 14px`. |
| **2** | `/apply/:formId` + `/hr/recruitment` | لقطة لصفحة التقديم العامة ثم لوحة مراحل التوظيف (`ATS`). | `9ث` | أسماء متقدمين وهمية + إخفاء الإيميلات والهواتف. |
| **3** | `/hr/assets` + `/my-custody` | تسجيل عهدة جهاز ثم إظهارها في `/my-custody` للموظف التجريبي، مع لمحة على `Kudos`. | `9ث` | أرقام سيريال وأسماء وهمية فقط. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F035_D_WorkspaceMonitorPrivacy
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_hr_desktop_ats.mp4 [00:00.0 - 00:10.0]
PALETTE: Night Canvas (#081110 / #0E1A19 / #3EC8B7 / #FF8A68 / #45C28E) framing Day UI (/hr/monitor).
RTL_RULE: <html lang="ar" dir="rtl">. Meeting shield & Anti-Jiggler status pill slide strictly R->L.
CAMERA: Smooth zoom 1.00 -> 1.12 from MaxP Workspace desktop window to /hr/monitor timeline.
MOTION: Crisp Lucide Shield icon + "Zero Keylogging" badge slide in R->L (14f); Anti-Jiggler indicator pulses cleanly in #FF8A68.
CAPTION_OVERLAY (AST-06): "حماية الاجتماعات" / "وكشف Anti-Jiggler"
CONSTRAINTS: Synthetic staff names only; zero real URLs/emails visible; no OS cursor; zero logo.
```

```text
SHOT: F035_EF_AtsAssetsKudos
FORMAT: 1080x1920 @ 60fps
DURATION: 21.0s (data-start="29.0" data-duration="21.0")
REFERENCE: assets/raw-screens/raw_hr_desktop_ats.mp4 [00:10.0 - 00:28.0]
PALETTE: Petrol & Persimmon + Signal Mint (#0F8A5F).
RTL_RULE: ATS candidate flow, custody assignment, and Kudos badge animate R->L.
CAMERA: RTL Whip between /hr/recruitment pipeline and /hr/assets -> /my-custody.
MOTION: AST-04 drags candidate card R->L; custody pill locks in #013735; Kudos praise pill lights up in #0F8A5F.
CAPTION_OVERLAY (AST-06): "توظيف وعهدة" / "ونظام تقدير Kudos"
CONSTRAINTS: Heavy blur on dummy phone/email; zero invented %; no glitch.
```

---

## 6. حزمة النشر الجاهزة (`Publishing Pack`)
- **عنوان YouTube (فصحى SEO):** `متابعة فرق العمل عن بعد بخصوصية وكشف Anti-Jiggler ونظام التوظيف والعهد في MaxP`
- **كابشن الريلز واللينكدإن:**
  ```text
  تدير فريق شغال عن بعد وعايز متابعة عادلة بدون تجسس؟
  تطبيق MaxP Workspace بيحمي وقت الاجتماعات، يكشف تحريك الماوس الوهمي، وبدون تسجيل أي كلمات مرور.
  وكمان معاك نظام توظيف ATS، إدارة العهد والأصول، وتقدير Kudos في مكان واحد.
  الحساب مجاني بدون بطاقة 👇 اكتب «دوام» في الكومنت
  ```
- **رسالة الرد التلقائي (كلمة `دوام`):**
  > أهلاً بك! ده رابط حسابك المجاني بدون بطاقة لتجربة أدوات الـ HR ومتابعة الفريق على MaxP: `https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_035` — اكتبلي عدد فريقك لو تحب نرتب ديمو 15 دقيقة.
- **الهاشتاجات:** `#موارد_بشرية #عمل_عن_بعد #توظيف #ادارة_فرق #MaxP`
- **فكرة الـ Thumbnail:** درع خصوصية + شارة `Anti-Jiggler` وعنوان: **«متابعة الفريق بعدل وخصوصية»**.

---

## 7. أمر التنفيذ الجاهز لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S3_F1_035_hr-desktop-ats-custody.md` in HyperFrames using `assets/tokens.css`, `AST-01..AST-07`, and `assets/raw-screens/raw_hr_desktop_ats.mp4`.

Requirements:
1. Build `<html lang="ar" dir="rtl">` composition (`60.0s` @ `60fps`) with HookCard variants (`A/B/C`, silent BGM `0–3s`), `AST-01` (`6–18s`), `D`–`F` (`18–50s`), Explicit Limit `G` (`50–57s`), and `AST-02` (`57–60s`, keyword `دوام`).
2. Sync to `assets/audio/vo/vo_035.mp3` + `vo_ast01_tour_12s.mp3`.
3. Clearly state zero keylogging/password capture. Enforce Petrol & Persimmon ONLY, strict `R->L` direction, zero `#9F59FF`/`#F5D48A`/`RGB Glitch`, zero prices/trial/guarantee/invented `%`, and `/auth/register` only.
4. Run `npx hyperframes check` and render `S3_F1_035_hr-desktop-ats-custody_v1.mp4` in `9:16`, `1:1`, and `16:9`.
```
