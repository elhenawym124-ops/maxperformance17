# T12 — جولة السنتر والأكاديمية وبوابة ولي الأمر الكاملة (Education, Academy & Parent Portal Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-02..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T12` — `S2_F1_T12_education-academy-parent-tour` |
| **الشريحة المستهدفة (Segment)** | أصحاب السناتر التعليمية والأكاديميات ومراكز الكورسات (حضوري وأونلاين) الذين يديرون المجموعات والقاعات وتحصيل الأقساط وحماية الفيديوهات بجهد يدوي |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `t12_01_demo_day.mp4` · `t12_02_groups_rooms.mp4` · `t12_03_attendance_winback.mp4` · `t12_04_parent_kashier.mp4` · `t12_05_academy_portal.mp4` |
| **المسارات والواجهات الحقيقية** | `/admin/education/demo-day` ← `/admin/education/groups` والقاعات ← الحضور والتعويض و`Winback` ← `/parent` (دفع الأقساط عبر `Kashier`) ← `/academy/portal` (العلامة المائية + `AI Lesson Coach` + الشهادات) |
| **الجملة الختامية المقفلة** | «الطالب بيحضر، ولي الأمر مطمّن، والأكاديمية شغالة لوحدها.» |
| **الأرقام المعتمدة فقط** | `5` محطات تعليمية · `12` ثانية *(ممنوع أي نسب مئوية مخترعة لزيادة التحصيل أو الحضور أو أرقام أسعار)* |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`سنتر`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T12` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري واضح (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`Connected Center` — الأساسية) | ربط السنتر وولي الأمر والأكاديمية في منظومة واحدة | السنتر وولي الأمر والأكاديمية. شغالين مع بعض. | <span dir="rtl">السنتر والأكاديمية <span style="color:#FF8A68">منظومة واحدة</span></span> | مسار نقطي أفقي من 5 عقد بلون `#1C2E2C` يضيء خط `#FF8A68` عبره `R→L` في `0.35s` من «يوم التجربة» إلى «الشهادة» · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Parent Peace & Kashier`) | إنهاء مكالمات الأقساط والغياب اليومية | ولي الأمر شايف الحضور والدرجات وبيدفع أونلاين. | <span dir="rtl">بوابة ولي الأمر <span style="color:#3EC8B7">ودفع أونلاين</span></span> | بطاقتان على `#0E1A19`: يميناً سجل حضور ودرجات الطالب ويساراً بطاقة دفع القسط عبر `Kashier`؛ خط `#E2603F` يربطهما `R→L` مع `single_click @ 0.5s`. |
| **Hook C** (`Protected Academy`) | حماية فيديوهات الكورسات ومساعدة الطالب بالذكاء الاصطناعي | كورساتك محمية بعلامة مائية ومعاها مساعد دروس. | <span dir="rtl">فيديوهات محمية <span style="color:#FF8A68">ومساعد ذكي</span></span> | إطار مشغل فيديو نظيف على `#081110` تظهر فوقه طبقة علامة مائية ديناميكية تتحرك بمسح `R→L` بلون `#3EC8B7` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | السنتر وولي الأمر والأكاديمية. شغالين مع بعض. | السنتر والأكاديمية منظومة واحدة | `HookCard` (A/B/C) على `#081110` | مسار 5 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Station1_DemoDay` | `3.0` | `17.0` | نبدأ من المحطة الأولى: `/admin/education/demo-day`. الطالب الجديد بيحجز حصة تجربة واضحة. بتسجل حضوره وتتابعه لحد ما يشترك في المجموعة. مفيش طالب مهتم يضيع بين الورق. | 1 · يوم التجربة | `t12_01_demo_day.mp4` (`/admin/education/demo-day`) + شريط تقدم `R→L` (1/5) | بداية الموسيقى `-18dB` عند `3.0s` · زووم `1.00 -> 1.10` على تحويل طالب التجربة لاشتراك · `swoosh_200ms @ 3.0s` |
| `S03_Station2_Groups_Rooms` | `20.0` | `18.0` | المحطة التانية: `/admin/education/groups` وجدول القاعات. بتوزّع المجموعات والمدرسين على القاعات المتاحة. شايف السعة والمواعيد قدامك بدون أي تضارب. كل قاعة وكل مجموعة منظمة في مكانها. | 2 · المجموعات والقاعات | `t12_02_groups_rooms.mp4` (`/admin/education/groups` والقاعات) + `AST-04` | `RTL Slide` (`200ms`) · `AST-04` يختار القاعة والموعد · شارة الإتاحة `#0F8A5F` تكتمل `R→L` · `single_click @ 28.0s` |
| `S04_Station3_Attendance_Winback` | `38.0` | `18.0` | المحطة التالتة: الحضور وحصص التعويض و`Winback`. بتسجل الحضور بضغطة، والغائب بيتفتحله حصة تعويض. ولو طالب انقطع، مسار `Winback` بيتابعه تلقائياً. عشان تحافظ على انتظام طلابك طول الترم. | 3 · حضور وتعويض وWinback | `t12_03_attendance_winback.mp4` (الحضور + التعويض + تدفق `Winback`) + `AST-04` | انتقال `2f white flash` (`0.08`) · تبديل حالة الحضور وتفعيل تدفق `Winback` بمسح `#E2603F` `R→L` · `single_click @ 45.0s` · `soft_tick @ 51.0s` |
| `S05_Station4_ParentPortal` | `56.0` | `19.0` | المحطة الرابعة: بوابة ولي الأمر `/parent`. ولي الأمر بيدخل يشوف حضور ابنه ودرجاته لحظياً. ويشوف الأقساط المستحقة ويدفعها أونلاين عبر `Kashier`. شفافية كاملة وتحصيل أسهل بدون مكالمات متكررة. | 4 · بوابة ولي الأمر | `t12_04_parent_kashier.mp4` (`/parent` + خطوة دفع `Kashier` ديمو) + `AST-03` + `AST-04` | `RTL Whip` (`200ms`) · عرض جدول الحضور والدرجات ثم زر دفع القسط بـ `Kashier` · `swoosh_200ms @ 56.0s` · `clean_coin @ 69.0s` |
| `S06_Station5_AcademyPortal` | `75.0` | `19.0` | والمحطة الخامسة: بوابة الأكاديمية `/academy/portal`. الطالب بيشوف الدروس بعلامة مائية ديناميكية تحمي محتواك. ويسأل `AI Lesson Coach` على أي نقطة في الدرس. ومع نهاية الكورس بيستلم شهادته مباشرة. | 5 · بوابة الأكاديمية | `t12_05_academy_portal.mp4` (`/academy/portal` — Watermark + AI Coach + شهادة) + `AST-04` | انتقال `2f white flash` (`0.08`) · إبراز طبقة العلامة المائية ثم لوحة `AI Lesson Coach` ثم بطاقة الشهادة `R→L` · `soft_tick @ 84.0s, 90.0s` |
| `S07_Closing_Manifesto` | `94.0` | `8.0` | الطالب بيحضر، ولي الأمر مطمّن، والأكاديمية شغالة لوحدها. ابدأ بحساب مجاني بدون بطاقة واكتب «سنتر». | اكتب كلمة سنتر | شريط الـ 5 محطات مضاء `#3EC8B7` على `#081110` مع إبراز كلمة `سنتر` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر المحطات الخمس · `soft_tick @ 96.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «سنتر» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | السنتر وولي الأمر والأكاديمية. شغالين مع بعض. | السنتر والأكاديمية منظومة واحدة | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 5 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_DemoDay_Groups` | `3.0` | `11.0` | تبدأ بحصة تجربة في `/admin/education/demo-day`. وتسكن المجموعات والقاعات في `/admin/education/groups`. | يوم تجربة وقاعات | قصّ `9:16` لـ `t12_01_demo_day.mp4` + `t12_02_groups_rooms.mp4` | بداية الموسيقى `-18dB` عند `3.0s` · `RTL Slide` (`200ms`) · `single_click @ 8.0s` |
| `R03_Attendance_Winback` | `14.0` | `11.0` | تسجل الحضور وتفتح حصص التعويض. ومسار `Winback` يتابع الطالب المنقطع تلقائياً. | حضور وتعويض وWinback | قصّ `9:16` لـ `t12_03_attendance_winback.mp4` + `AST-04` | انتقال `2f white flash` (`0.08`) · مسح `#E2603F` `R→L` · `soft_tick @ 20.0s` |
| `R04_Parent_Kashier` | `25.0` | `12.0` | ولي الأمر يدخل `/parent` يتابع الحضور والدرجات. ويدفع الأقساط أونلاين عبر `Kashier`. | `/parent` ودفع Kashier | قصّ `9:16` لـ `t12_04_parent_kashier.mp4` + `AST-04` | `RTL Whip` (`200ms`) · تأكيد الدفع `#0F8A5F` · `clean_coin @ 33.0s` |
| `R05_Academy_Watermark_AI` | `37.0` | `12.0` | وفي `/academy/portal` الفيديو بعلامة مائية ديناميكية. مع `AI Lesson Coach` وشهادات جاهزة للطالب. | حماية فيديو ومساعد ذكي | قصّ `9:16` لـ `t12_05_academy_portal.mp4` + `AST-04` | `RTL Slide` (`200ms`) · طبقة العلامة المائية + شهادة الإتمام `R→L` · `soft_tick @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | الطالب بيحضر وولي الأمر مطمّن. اكتب «سنتر» لحساب مجاني بدون بطاقة. | اكتب كلمة سنتر | بطاقة الجملة الختامية على `#081110` + إبراز `سنتر` `#FF8A68` | خط اتصال نهائي `R→L` · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «سنتر» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. دفع الأقساط أونلاين عبر `Kashier` داخل `/parent` يتطلب تفعيل حساب تاجر `Kashier` وربط إعدادات البوابة؛ التصوير يتم باستخدام بيئة اختبار (Sandbox/Demo) بدون أي بيانات بطاقة بنكية حقيقية.
> 2. العلامة المائية الديناميكية (`Dynamic Video Watermark`) في `/academy/portal` تعرض معرف الطالب بشكل ديناميكي فوق الفيديو كطبقة ردع وحماية، ولا تُقدَّم كمنع مطلق للتصوير الخارجي بكاميرا هاتف.
> 3. مساعد الدروس الذكي (`AI Lesson Coach`) يعتمد على مفتاح AI نشط داخل `public.ai_keys` ومحتوى الدرس المسجّل في الأكاديمية.
> 4. ممنوع تماماً ذكر أسعار أو فترات تجربة محددة بالأيام أو وعود ضمان أو نسب مئوية مخترعة لرفع التحصيل أو الحضور.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** كل أسماء الطلاب، أولياء الأمور، أرقام الهواتف، الدرجات، الأقساط، وبيانات العلامة المائية يجب أن تكون من **حساب ديمو وهمي 100%** مع قناع `Blur (12px)` على أرقام الهواتف والبريد الإلكتروني وأي بيانات دفع اختبارية. أخفِ مؤشر النظام (`OS Cursor`).

1. **`t12_01_demo_day.mp4` (`18–22s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/admin/education/demo-day`**، استعرض قائمة طلاب حصة التجربة التجريبيين، وسجّل تحويل طالب من حصة التجربة إلى مجموعة رسمية.
2. **`t12_02_groups_rooms.mp4` (`20–25s`):**
   - افتح **`/admin/education/groups`** وشاشة القاعات/المواعيد، أظهر توزيع المجموعات والمدرسين على القاعات بدون تضارب مواعيد.
3. **`t12_03_attendance_winback.mp4` (`20–25s`):**
   - افتح شاشة الحضور، سجّل حضور/غياب لطالب ديمو وجدولة حصة تعويض (`Makeup`)، ثم استعرض تفعيل مسار استرجاع الطلاب المنقطعين (`Winback`).
4. **`t12_04_parent_kashier.mp4` (`22–28s`):**
   - افتح **`/parent`** بحساب ولي أمر ديمو، اعرض تبويب الحضور والدرجات، ثم انتقل لتبويب الأقساط وانقر زر الدفع عبر `Kashier` (بيئة اختبار ديمو فقط مع تمويه أي حقل بيانات).
5. **`t12_05_academy_portal.mp4` (`22–28s`):**
   - افتح **`/academy/portal`** بحساب طالب ديمو، شغّل درس فيديو لإظهار العلامة المائية الديناميكية (`Dynamic Video Watermark`)، افتح لوحة `AI Lesson Coach` لطرح سؤال عن الدرس، ثم اعرض بطاقة شهادة الإتمام.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T12_Shot01_Education_Five_Station_RTL_Rail
PALETTE: Night #081110 backdrop, Petrol #013735 / #3EC8B7, Persimmon #E2603F / #FF8A68, Hairline #1C2E2C
TOKENS: import ../../assets/tokens.css
REFERENCE: Persistent top progress rail overlaid across all 5 education stations in T12
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked architectural header bar inside top safe zone (16:9 top 32px; 9:16 top 180px).
SUBJECT: 5 minimalist nodes connected by a 2px hairline rail labeled Right-to-Left: "يوم التجربة" -> "المجموعات" -> "الحضور" -> "ولي الأمر" -> "الأكاديمية".
MOTION: On each station entry, active 2px #E2603F bar fills R->L in 16f cubic-bezier(0.16, 1, 0.3, 1); completed nodes switch to #3EC8B7; active node pulses once with a 1px ring.
CONSTRAINTS: Strict R->L direction, IBM Plex Sans Arabic Bold, letter-spacing normal, zero emojis, zero logo, zero purple/gold.
AUDIO: soft_tick on each station unlock.
```

```text
SHOT: T12_Shot02_DemoDay_Groups_To_Winback
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t12_01_demo_day.mp4 + ../../assets/raw-screens/t12_02_groups_rooms.mp4 + ../../assets/raw-screens/t12_03_attendance_winback.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Clean zoom 1.00 -> 1.10 on demo-day enrollment row, 200ms RTL Slide into room/group schedule, then 2f white flash into attendance & Winback trigger.
SUBJECT: Student moving from Demo Day to assigned group room, attendance check & makeup slot, and automated Winback flow highlight.
MOTION: AST-04 24px #E2603F ring cursor clicks room slot and attendance toggle (scale 1.00 -> 0.84 -> 1.00 + 48px ring fade); #0F8A5F confirmed badge fills R->L in 8f; 2px #E2603F highlight wipes R->L across the Winback card.
CONSTRAINTS: Blur demo student phone/email at 12px, zero OS cursor, zero faces, zero glitch.
AUDIO: swoosh_200ms on slide, single_click on enrollment/attendance, soft_tick on Winback highlight.
```

```text
SHOT: T12_Shot03_ParentPortal_Kashier_Payment
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t12_04_parent_kashier.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Smooth horizontal focus R->L across attendance/grades cards in `/parent`, then tight settle on the Kashier installment payment action.
SUBJECT: Parent Portal showing student attendance, exam grades, and online installment checkout via Kashier (demo sandbox).
MOTION: AST-04 clicks the installment pay button; payment status pill settles in tabular-nums with a 1px #E2603F underline drawing R->L in 10f and #0F8A5F paid check drawing in 6f.
CONSTRAINTS: Blur any test card/phone field 12px, zero real payment credentials, zero OS cursor, zero spin/bounce.
AUDIO: single_click on pay button, clean_coin on installment confirmation.
```

```text
SHOT: T12_Shot04_AcademyPortal_Watermark_AICoach_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t12_05_academy_portal.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Focused frame on `/academy/portal` video player dynamic watermark, pan R->L into `AI Lesson Coach` answer panel and certificate card, then locked center frame for closing manifesto and AST-02.
SUBJECT: Protected lesson player with subtle moving student watermark overlay, AI Lesson Coach sidebar, earned certificate preview, followed by closing manifesto and AST-02 End Card with keyword "سنتر".
MOTION: 2px #3EC8B7 indicator highlights the dynamic watermark and sweeps R->L to the AI Coach and certificate badge; 2f white flash brings Night #081110 closing card lighting all 5 nodes R->L, then AST-02 executes exact 3.0s choreography.
CONSTRAINTS: Logo appears ONLY inside final 3.0s AST-02; zero prices; zero invented %; zero emojis.
AUDIO: soft_tick on watermark & certificate, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `إدارة السنتر والأكاديمية في MaxP: من يوم التجربة والمجموعات إلى بوابة ولي الأمر ودفع Kashier وحماية فيديوهات الكورسات`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  الطالب بيحضر، ولي الأمر مطمّن، والأكاديمية شغالة لوحدها.
  في MaxP تدير يوم التجربة وتسكين المجموعات والقاعات وتسجيل الحضور وحصص التعويض ومسار استرجاع المنقطعين (Winback) من شاشة واحدة.
  وولي الأمر يتابع الحضور والدرجات ويسدد الأقساط أونلاين عبر Kashier من بوابة /parent، بينما يتعلم الطالب على /academy/portal بفيديوهات محمية بعلامة مائية ديناميكية ومساعد دروس ذكي وشهادات إتمام.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «سنتر» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «سنتر»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة منظومة السناتر والأكاديميات وبوابة ولي الأمر:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T12
  ابدأ بتنظيم المجموعات من /admin/education/groups وجرّب /parent و/academy/portal لطلابك وأولياء الأمور.
  ```
- **الهاشتاجات:**
  `#MaxP #إدارة_السناتر #الأكاديميات_التعليمية #بوابة_ولي_الأمر #حماية_الفيديوهات #تعليم_أونلاين #كورسات`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بفاصل hairline `#1C2E2C`: يميناً نص أبيض جريء `السنتر والأكاديمية` وتحته بلون `#FF8A68` `منظومة واحدة`، ويساراً تركيبة نظيفة مترابطة بمسار `RTL (R→L)` بلون `#3EC8B7` بين بطاقة بوابة ولي الأمر (`/parent` + `Kashier`) وإطار مشغل الأكاديمية بالعلامة المائية والشهادة بدون أي وجوه بشرية أو أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce the Full-Cycle Authority Tour `T12` (`S2_F1_T12_education-academy-parent-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T12-education-academy-parent-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-02` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `t12_01_demo_day.mp4`, `t12_02_groups_rooms.mp4`, `t12_03_attendance_winback.mp4`, `t12_04_parent_kashier.mp4`, `t12_05_academy_portal.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for figures and routes.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) rail progression, attendance/Winback highlight, Parent Portal Kashier demo checkout, and Academy dynamic watermark + AI Lesson Coach + certificate reveal using `AST-04` 24px Persimmon ring cursor (blur PII & test payment fields 12px; hide OS cursor).
5. Preserve the exact closing line «الطالب بيحضر، ولي الأمر مطمّن، والأكاديمية شغالة لوحدها.» and finish with `AST-02` (`3.0s` End Card) featuring `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة سنتر — حساب مجاني بدون بطاقة» (`سنتر` highlighted `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Guardrails: ZERO prices, ZERO trial-day claims, ZERO guarantees, ZERO invented percentages, ZERO purple/gold colors, ZERO glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S2_F1_T12_education-academy-parent-tour_16x9_v1.mp4`
   - `output/S2_F1_T12_education-academy-parent-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S2_F1_T12_education-academy-parent-tour_1x1_v1.mp4`
```
