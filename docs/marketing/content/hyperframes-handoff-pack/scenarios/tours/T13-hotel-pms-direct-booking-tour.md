# T13 — جولة إدارة الفنادق والحجز المباشر والـ PMS الكاملة (Hotel PMS & Direct Booking Full Cycle)

> **المرجع الدستوري الإلزامي:** يعتمد هذا الملف بالكامل على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) (`AST-02..AST-07`) وملف التوكنز المقفل [`../../assets/tokens.css`](../../assets/tokens.css). ممنوع أي ألوان خارج Petrol (`#013735` / `#3EC8B7`) وPersimmon (`#E2603F` / `#FF8A68`) وDay `#F4F6F5` وNight `#081110`.

---

## 1. بطاقة البيانات التعريفية (Metadata Card)

| الحقل | القيمة |
|---|---|
| **الكود** | `T13` — `S2_F1_T13_hotel-pms-direct-booking-tour` |
| **الشريحة المستهدفة (Segment)** | الفنادق البوتيك والمنتجعات والشقق الفندقية التي تعتمد على الحجز اليدوي وجداول الإكسيل وتحتاج تنظيم الغرف والأسعار الموسمية وحجوزات واتساب وخدمات النزلاء |
| **المدة** | النسخة الكاملة (Full Cycle `16:9`): **`1:45` (`105.0s`)** · النسخة القصيرة (`9:16`): **`58.0s`** |
| **المقاسات (Formats)** | `16:9` (`1920×1080 @ 60fps` Day UI + Night Intro/Outro) · `9:16` (`1080×1920 @ 60fps` Night Canvas) · `1:1` (`1080×1080 @ 60fps`) |
| **الأصول المشتركة المستخدمة** | `AST-02` (آخر `3.0s`) · `AST-03` · `AST-04` · `AST-05` · `AST-06` · `AST-07` · [`../../assets/tokens.css`](../../assets/tokens.css) |
| **ملفات الشاشة الخام (`../../assets/raw-screens/`)** | `t13_01_properties_rates.mp4` · `t13_02_hotel_agent_whatsapp.mp4` · `t13_03_checkin_occupied.mp4` · `t13_04_guest_folio.mp4` · `t13_05_checkout_release.mp4` |
| **المسارات والواجهات الحقيقية** | `/admin/hotel/properties` (`roomTypes` و`rates` الموسمية) ← `hotel-agent` على واتساب (إتاحة + موافقة بشرية `ON_WRITE`) ← `reservations` (`CHECKED_IN` ← `OCCUPIED`) ← `folio` خدمات النزيل ← `CHECKED_OUT` وتحرير الغرفة تلقائياً |
| **الجملة الختامية المقفلة** | «من سؤال على واتساب لتسليم المفتاح. من غير حجزين على نفس الغرفة.» |
| **الأرقام المعتمدة فقط** | `5` محطات فندقية · `12` ثانية *(ممنوع أي نسب مئوية مخترعة للإشغال أو عمولات منصات أو أرقام أسعار)* |
| **الـ CTA والكلمة المفتاحية** | «حساب مجاني بدون بطاقة» · الكلمة المفتاحية: **`فندق`** · رابط الـ DM: `https://maxp.online/auth/register?utm_source=social&utm_campaign=T13` |

---

## 2. ثلاث نسخ A/B لـ `HookCard` (`0.0s – 3.0s` · صفر موسيقى · صفر نسب مخترعة)

> **قواعد مشتركة للـ 3 نسخ:** خلفية Night Canvas (`#081110`) · **صفر موسيقى** في `0.0–3.0s` · **صفر لوجو** · تعليق صوتي مصري حاسم (`≤ 8 كلمات/جملة`) · نص على الشاشة (`≤ 4 كلمات`) داخل Safe Zones.

| النسخة | زاوية الخطاف | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | التكوين البصري والحركة (`RTL R→L`) |
|---|---|---|---|---|
| **Hook A** (`Zero Double Booking` — الأساسية) | منع تداخل الحجوزات وتوحيد دورة الإقامة | من سؤال على واتساب لتسليم المفتاح. بضبط كامل. | <span dir="rtl">من واتساب <span style="color:#FF8A68">لتسليم المفتاح</span></span> | مسار نقطي أفقي من 5 عقد بلون `#1C2E2C` يضيء خط `#FF8A68` عبره `R→L` في `0.35s` من «الأسعار الموسمية» إلى «تحرير الغرفة» · `soft_tick @ 0.4s` بدون موسيقى. |
| **Hook B** (`Controlled AI Booking`) | رد فوري على واتساب مع بوابة موافقة بشرية `ON_WRITE` | وكيل فندقي بيرد بالإتاحة. ومبيثبتش غير بموافقتك. | <span dir="rtl">حجز واتساب <span style="color:#3EC8B7">تحت موافقتك</span></span> | بطاقتان على `#0E1A19`: يميناً رد `hotel-agent` بالإتاحة ويساراً زر الموافقة البشرية `ON_WRITE`؛ خط `#E2603F` يربطهما `R→L` مع `single_click @ 0.5s`. |
| **Hook C** (`Auto Room Sync`) | تزامن حالة الغرفة والفاتورة تلقائياً من الدخول للمغادرة | النزيل دخل الغرفة اتقفلت. خرج الغرفة اتفتحت. | <span dir="rtl">حالة الغرف <span style="color:#FF8A68">مربوطة تلقائي</span></span> | بطاقة غرفة تتبدل حالتها بمسح `R→L` بين `OCCUPIED` (`#E2603F`) ومتاحة (`#3EC8B7`) على `#081110` · `soft_tick @ 0.5s`. |

---

## 3. جدول المشاهد الكامل (HyperFrames Timeline Table)

### 3.أ — النسخة الكاملة: Full Cycle (`1:45` = `105.0s` · `16:9` `1920×1080 @ 60fps`)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `S01_Hook` | `0.0` | `3.0` | من سؤال على واتساب لتسليم المفتاح. بضبط كامل. | من واتساب لتسليم المفتاح | `HookCard` (A/B/C) على `#081110` | مسار 5 عقد يمتد `R→L` بلون `#FF8A68` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `S02_Station1_Properties_Rates` | `3.0` | `18.0` | نبدأ من المحطة الأولى: `/admin/hotel/properties`. بتعرّف وحداتك وأنواع الغرف `roomTypes`. وتضبط الأسعار الموسمية `rates` لكل فترة مسبقاً. كل غرفة ليها جدولها وسعرها الحقيقي قدامك. | 1 · الغرف والأسعار الموسمية | `t13_01_properties_rates.mp4` (`/admin/hotel/properties` — `roomTypes` + `rates`) + شريط تقدم `R→L` (1/5) | بداية الموسيقى `-18dB` عند `3.0s` · زووم `1.00 -> 1.10` على جدول `roomTypes` و`rates` · `swoosh_200ms @ 3.0s` |
| `S03_Station2_HotelAgent_WA` | `21.0` | `19.0` | المحطة التانية: `hotel-agent` على واتساب. النزيل سأل على غرفة متاحة في تاريخ معين. الوكيل بيقرأ الإتاحة الفعلية ويرد فوراً. لكن تثبيت الحجز محمي ببوابة موافقة بشرية `ON_WRITE`. مفيش حجز بيتسجل قبل ضغطة اعتماد من موظفك. | 2 · وكيل الحجز ON_WRITE | `t13_02_hotel_agent_whatsapp.mp4` (`hotel-agent` واتساب + بطاقة موافقة `ON_WRITE`) + `AST-04` | `RTL Slide` (`200ms`) · `AST-04` ينقر «اعتماد الحجز» على بوابة `ON_WRITE` · شارة `#0F8A5F` تكتمل `R→L` · `single_click @ 33.0s` |
| `S04_Station3_CheckIn_Sync` | `40.0` | `18.0` | المحطة التالتة: وصول النزيل في شاشة `reservations`. الاستقبال بيحول حالة الحجز إلى `CHECKED_IN`. في نفس اللحظة حالة الغرفة بتتحول تلقائياً لـ `OCCUPIED`. مستحيل موظف تاني يحجز نفس الغرفة بالغلط. | 3 · دخول ومزامنة الغرفة | `t13_03_checkin_occupied.mp4` (`reservations` `CHECKED_IN` ← `OCCUPIED`) + `AST-04` | انتقال `2f white flash` (`0.08`) · نقر `CHECKED_IN` وتزامن شارة الغرفة فوراً إلى `OCCUPIED` بلون `#E2603F` `R→L` · `single_click @ 48.0s` · `soft_tick @ 52.0s` |
| `S05_Station4_Guest_Folio` | `58.0` | `18.0` | المحطة الرابعة: فاتورة النزيل `folio`. طلب خدمة غرف أو غسيل أو إضافات أثناء الإقامة؟ كل خدمة بتنزل مباشرة على `folio` الحجز. الإجمالي بيتحدث لحظياً من غير ورق ضايع بين الأقسام. | 4 · فاتورة خدمات النزيل | `t13_04_guest_folio.mp4` (`folio` إضافة خدمة وتحديث الإجمالي) + `AST-03` + `AST-04` | `RTL Whip` (`200ms`) · `AST-04` يضيف خدمة على الـ `folio` والإجمالي يتحدث `tabular-nums` · `single_click @ 66.0s` · `clean_coin @ 71.0s` |
| `S06_Station5_CheckOut_Free` | `76.0` | `18.0` | والمحطة الخامسة: تسجيل المغادرة `CHECKED_OUT`. الاستقبال بيقفل الفاتورة ويضغط مغادرة. الغرفة بتتحرر تلقائياً في جدول الغرف للتجهيز والحجز الجديد. دورة الفندق كلها ماشية بساعة واحدة. | 5 · مغادرة وتحرير الغرفة | `t13_05_checkout_release.mp4` (`CHECKED_OUT` ← تحرير الغرفة تلقائياً) + `AST-04` | انتقال `2f white flash` (`0.08`) · نقر `CHECKED_OUT` وتحوّل بطاقة الغرفة تلقائياً إلى متاحة/للتجهيز `#3EC8B7` `R→L` · `single_click @ 84.0s` · `soft_tick @ 89.0s` |
| `S07_Closing_Manifesto` | `94.0` | `8.0` | من سؤال على واتساب لتسليم المفتاح. من غير حجزين على نفس الغرفة. ابدأ بحساب مجاني بدون بطاقة واكتب «فندق». | اكتب كلمة فندق | شريط الـ 5 محطات مضاء `#3EC8B7` على `#081110` مع إبراز كلمة `فندق` بلون `#FF8A68` | خط اتصال نهائي يكتمل `R→L` عبر المحطات الخمس · `soft_tick @ 96.0s` |
| `S08_EndCard` | `102.0` | `3.0` | — | اكتب «فندق» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` · `#013735` · لوجو `maxp-logo-petrol-dark.svg`) | تسلسل `AST-02` الموحد + hairline `#E2603F` `R→L` · `low_boom @ 102.0s` |

### 3.ب — النسخة القصيرة: Vertical Cut (`58.0s` · `9:16` `1080×1920 @ 60fps` · Night Canvas)

| Scene | `data-start` | `data-duration` | VO المصرية (`≤ 8 كلمات/جملة`) | النص على الشاشة (`≤ 4 كلمات`) | الشاشة / المكوّن | الحركة RTL + SFX |
|---|---:|---:|---|---|---|---|
| `R01_Hook` | `0.0` | `3.0` | من سؤال على واتساب لتسليم المفتاح. بضبط كامل. | من واتساب لتسليم المفتاح | `HookCard A/B/C` (`#081110` · Safe Zone) | مسار 5 عقد `R→L` · **صفر موسيقى** · `soft_tick @ 0.4s` |
| `R02_Properties_And_Rates` | `3.0` | `11.0` | جوه `/admin/hotel/properties` بتضبط الغرف والأسعار الموسمية. كل وحدة ليها تقويمها وسعرها الجاهز. | غرف وأسعار موسمية | قصّ `9:16` لـ `t13_01_properties_rates.mp4` | بداية الموسيقى `-18dB` عند `3.0s` · `RTL Slide` (`200ms`) · `single_click @ 8.0s` |
| `R03_HotelAgent_OnWrite` | `14.0` | `12.0` | `hotel-agent` على واتساب يرد بالإتاحة فوراً. والحجز مبيثبتش غير بموافقتك عبر `ON_WRITE`. | وكيل حجز بموافقة | قصّ `9:16` لـ `t13_02_hotel_agent_whatsapp.mp4` + `AST-04` | `RTL Whip` (`200ms`) · نقر اعتماد `ON_WRITE` `#0F8A5F` · `single_click @ 21.0s` |
| `R04_CheckIn_And_Folio` | `26.0` | `12.0` | مع `CHECKED_IN` الغرفة بتتقلب `OCCUPIED` تلقائياً. وكل خدمات النزيل بتنزل على الـ `folio`. | دخول وفاتورة النزيل | قصّ `9:16` لـ `t13_03_checkin_occupied.mp4` + `t13_04_guest_folio.mp4` + `AST-03` | انتقال `2f white flash` (`0.08`) · تبديل `OCCUPIED` وتحديث `folio` · `clean_coin @ 34.0s` |
| `R05_CheckOut_Release` | `38.0` | `11.0` | ومع `CHECKED_OUT` الفاتورة تتقفل والغرفة تتحرر. جاهزة للنزيل اللي بعده بدون تداخل. | مغادرة وتحرير تلقائي | قصّ `9:16` لـ `t13_05_checkout_release.mp4` + `AST-04` | `RTL Slide` (`200ms`) · تحرير حالة الغرفة `#3EC8B7` `R→L` · `soft_tick @ 44.0s` |
| `R06_Closing_CTA` | `49.0` | `6.0` | من واتساب لتسليم المفتاح بدون تداخل. اكتب «فندق» لحساب مجاني بدون بطاقة. | اكتب كلمة فندق | بطاقة الجملة الختامية على `#081110` + إبراز `فندق` `#FF8A68` | خط اتصال نهائي `R→L` · `soft_tick @ 51.0s` |
| `R07_EndCard` | `55.0` | `3.0` | — | اكتب «فندق» — حساب مجاني بدون بطاقة · `maxp.online` | `AST-02` (`EndCard_3s` على `#013735`) | تسلسل `AST-02` الموحد · `low_boom @ 55.0s` |

### الحد الصريح (Mandatory Truth Boundary)

> **الحد الصريح:**
> 1. وكيل الفندق (`hotel-agent`) عبر واتساب يستعلم عن الإتاحة الفعلية من جدول الغرف والأسعار الموسمية، وأي إجراء كتابة أو تثبيت حجز يمر إلزامياً ببوابة الموافقة البشرية (`ON_WRITE`) قبل التنفيذ؛ ويتطلب تفعيل قناة واتساب ومفتاح AI نشط داخل `public.ai_keys`.
> 2. مزامنة حالة الغرفة التلقائية (`CHECKED_IN` ← `OCCUPIED` و`CHECKED_OUT` ← تحرير الغرفة) وفاتورة النزيل (`folio`) تعمل داخل نظام PMS في MaxP بحساب ديمو ببيانات تجريبية.
> 3. لا يُدَّعى في هذا الفيديو مزامنة فورية مع قنوات حجز خارجية (OTA) غير مفعّلة ولا تُذكر أسعار أو فترات تجربة محددة بالأيام أو ضمانات أو نسب إشغال مخترعة.

---

## 4. قائمة تسجيل الشاشة خطوة بخطوة (`Screen-Record Shot List`)

> **تحذير الخصوصية (PII Blur Mandatory):** كل أسماء النزلاء، أرقام الهواتف، أرقام البطاقات/جوازات السفر، ومحادثات واتساب يجب أن تكون من **حساب ديمو وهمي 100%** مع قناع `Blur (12px)` إضافي على أرقام هواتف النزلاء ومعلومات الهوية. أخفِ مؤشر النظام (`OS Cursor`).

1. **`t13_01_properties_rates.mp4` (`20–25s` @ `1920×1080` `60fps` Day `#F4F6F5` RTL):**
   - افتح **`/admin/hotel/properties`**، استعرض الفندق/العقار الديمو، وتنقل بين تبويب أنواع الغرف (`roomTypes`) والأسعار الموسمية (`rates`).
2. **`t13_02_hotel_agent_whatsapp.mp4` (`22–28s`):**
   - اعرض محادثة ديمو مع **`hotel-agent`** على واتساب يسأل فيها النزيل عن الإتاحة، ثم انتقل لبطاقة طلب الموافقة البشرية (`ON_WRITE`) وانقر اعتماد لتأكيد الحجز.
3. **`t13_03_checkin_occupied.mp4` (`18–24s`):**
   - افتح شاشة الحجوزات **`reservations`**، اختر الحجز التجريبي وغيّر حالته إلى **`CHECKED_IN`**، ثم أظهر تحوّل حالة الغرفة تلقائياً إلى **`OCCUPIED`**.
4. **`t13_04_guest_folio.mp4` (`18–24s`):**
   - افتح فاتورة النزيل **`folio`** داخل الحجز، أضف خدمة فندقية تجريبية (مثلاً خدمة غرف أو إفطار إضافي) وأظهر تحديث الإجمالي بـ `tabular-nums`.
5. **`t13_05_checkout_release.mp4` (`18–24s`):**
   - من نفس الحجز انقر **`CHECKED_OUT`** لإغلاق الإقامة، ثم اعرض شاشة الغرف لإظهار تحرير حالة الغرفة تلقائياً.

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: T13_Shot01_Hotel_Five_Station_RTL_Rail
PALETTE: Night #081110 backdrop, Petrol #013735 / #3EC8B7, Persimmon #E2603F / #FF8A68, Hairline #1C2E2C
TOKENS: import ../../assets/tokens.css
REFERENCE: Persistent top progress rail overlaid across all 5 hotel PMS stations in T13
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Locked architectural header bar inside top safe zone (16:9 top 32px; 9:16 top 180px).
SUBJECT: 5 minimalist nodes connected by a 2px hairline rail labeled Right-to-Left: "الغرف والأسعار" -> "وكيل واتساب" -> "تسجيل الدخول" -> "الفاتورة" -> "المغادرة".
MOTION: On each station entry, active 2px #E2603F bar wipes R->L in 16f cubic-bezier(0.16, 1, 0.3, 1); completed nodes switch to #3EC8B7; active node pulses once with a 1px ring.
CONSTRAINTS: Strict R->L direction, IBM Plex Sans Arabic Bold, letter-spacing normal, zero emojis, zero logo, zero purple/gold.
AUDIO: soft_tick on each station unlock.
```

```text
SHOT: T13_Shot02_PropertiesRates_To_HotelAgent_OnWrite
PALETTE: Day #F4F6F5 paper, #FFFFFF surface, Deep Petrol #013735, Signal Mint #0F8A5F, Warm Persimmon #E2603F
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t13_01_properties_rates.mp4 + ../../assets/raw-screens/t13_02_hotel_agent_whatsapp.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Zoom 1.00 -> 1.10 on `roomTypes` & seasonal `rates` in `/admin/hotel/properties`, then 200ms RTL Slide into WhatsApp `hotel-agent` availability reply and `ON_WRITE` approval card.
SUBJECT: Live room rate grid handing off to `hotel-agent` WhatsApp response and human approval `ON_WRITE` confirmation modal.
MOTION: AST-04 24px #E2603F ring cursor settles 6f over the `ON_WRITE` approve button, clicks (scale 1.00 -> 0.84 -> 1.00 + 48px ring fade); #0F8A5F confirmed badge fills R->L in 8f with 6f checkmark stroke.
CONSTRAINTS: Blur guest phone number 12px, zero OS cursor, zero faces, zero glitch.
AUDIO: swoosh_200ms on slide, single_click on ON_WRITE approve, soft_tick on booking confirm.
```

```text
SHOT: T13_Shot03_CheckIn_OccupiedSync_To_GuestFolio
PALETTE: Day #F4F6F5, #FFFFFF surface, Deep Petrol #013735, Warm Persimmon #E2603F, Night Petrol #3EC8B7
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t13_03_checkin_occupied.mp4 + ../../assets/raw-screens/t13_04_guest_folio.mp4
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Static macro punch 1.00 -> 1.06 on `CHECKED_IN` action and synced `OCCUPIED` room badge, followed by 6f RTL Whip into guest `folio` line items.
SUBJECT: Reservation status changing to `CHECKED_IN` auto-flipping room card to `OCCUPIED`, then service charge posting cleanly onto the guest `folio`.
MOTION: AST-04 clicks `CHECKED_IN`; a 2px #E2603F sync pulse travels R->L in 10f to switch the room card to `OCCUPIED`; RTL Whip opens `folio` where AST-03 tabular-nums total settles 1.20 -> 1.00 in 6f.
CONSTRAINTS: Strict R->L sync pulse, tabular-nums on folio totals, zero OS cursor, zero spin/bounce.
AUDIO: single_click on check-in, swoosh_200ms on whip, clean_coin on folio update.
```

```text
SHOT: T13_Shot04_CheckOut_RoomRelease_And_EndCard
PALETTE: Day #F4F6F5 transitioning via 2f 0.08 white flash into Night #081110 and Deep Petrol #013735 (AST-02)
TOKENS: import ../../assets/tokens.css
REFERENCE: ../../assets/raw-screens/t13_05_checkout_release.mp4 + AST-02
DIRECTION: Strict Arabic RTL (R->L)
CAMERA: Tight settle on `CHECKED_OUT` click and auto-freed room status, then locked center frame for closing manifesto and AST-02.
SUBJECT: Room badge flipping cleanly to available/ready in #3EC8B7 on `CHECKED_OUT`, followed by "من سؤال على واتساب لتسليم المفتاح. من غير حجزين على نفس الغرفة." and AST-02 End Card with keyword "فندق".
MOTION: AST-04 clicks `CHECKED_OUT`; 2px #3EC8B7 wipe clears `OCCUPIED` R->L in 10f; 2f white flash brings Night #081110 closing card lighting all 5 nodes R->L, then AST-02 executes exact 3.0s choreography.
CONSTRAINTS: Logo appears ONLY inside final 3.0s AST-02; zero prices; zero invented %; zero emojis.
AUDIO: single_click on check-out, soft_tick on room release & manifesto, warm low_boom at AST-02 start.
```

---

## 6. حزمة النشر الجاهزة (Ready Publishing Pack)

- **العنوان التسويقي (SEO — عربية فصحى):**
  `نظام إدارة الفنادق PMS والحجز المباشر في MaxP: الغرف والأسعار الموسمية، وكيل واتساب بموافقة ON_WRITE، وفاتورة النزيل`
- **الكابشن الجاهز (4 أسطر):**
  ```text
  من سؤال على واتساب لتسليم المفتاح. من غير حجزين على نفس الغرفة.
  في MaxP تضبط الفندق وأنواع الغرف والأسعار الموسمية من /admin/hotel/properties، ويرد وكيل الحجز على واتساب بالإتاحة الفورية دون تثبيت أي حجز قبل موافقة فريقك عبر ON_WRITE.
  وعند تسجيل الدخول (CHECKED_IN) تتحدث حالة الغرفة تلقائياً إلى مشغولة (OCCUPIED)، وتُسجَّل كل خدمات النزيل في الـ folio حتى المغادرة (CHECKED_OUT) وتحرير الغرفة تلقائياً.
  ابدأ بحساب مجاني بدون بطاقة الآن — اكتب كلمة «فندق» في التعليقات لنرسل لك رابط التسجيل فوراً.
  ```
- **قالب الرد التلقائي على الرسائل (DM Auto-Reply Template):**
  ```text
  أهلاً بك! بناءً على تعليقك بكلمة «فندق»، هذا رابط إنشاء حسابك المجاني بدون بطاقة على MaxP لتجربة منظومة إدارة الفنادق والحجز المباشر PMS:
  https://maxp.online/auth/register?utm_source=social&utm_campaign=T13
  ابدأ بتعريف وحداتك وغرفك في /admin/hotel/properties وجرّب دورة الحجز ووكيل واتساب وفاتورة النزيل.
  ```
- **الهاشتاجات:**
  `#MaxP #إدارة_الفنادق #نظام_فندقي #حجز_مباشر #شقق_فندقية #الضيافة #PMS`
- **تصميم الصورة المصغرة (Thumbnail Concept):**
  خلفية Night Canvas (`#081110`) بفاصل hairline `#1C2E2C`: يميناً عنوان أبيض جريء `من واتساب` وتحته بلون `#FF8A68` `لتسليم المفتاح`، ويساراً تركيبة نظيفة مترابطة بمسار `RTL (R→L)` بلون `#3EC8B7` بين بطاقة موافقة `ON_WRITE` وبطاقة غرفة متزامنة (`CHECKED_IN` ← `OCCUPIED` ← `CHECKED_OUT`) بدون أي وجوه بشرية أو أسعار أو إيموجي.

---

## 7. برومبت التنفيذ المباشر لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Task: Produce the Full-Cycle Authority Tour `T13` (`S2_F1_T13_hotel-pms-direct-booking-tour`) in TWO deliverables — Full Cycle 16:9 (`105.0s` / `1:45` @ `1920x1080` `60fps`) and Vertical Short 9:16 (`58.0s` @ `1080x1920` `60fps`) plus `1:1` (`1080x1080`) export — strictly executing `scenarios/tours/T13-hotel-pms-direct-booking-tour.md`.

Inputs & Mandatory References:
- Design Tokens: `assets/tokens.css` (Petrol `#013735`/`#3EC8B7`, Persimmon `#E2603F`/`#FF8A68`, Day `#F4F6F5`, Night `#081110`).
- Shared Assets: `02-BRAND-TOKENS-AND-SHARED-ASSETS.md` (`AST-02` through `AST-07`).
- Raw Screen Recordings (`assets/raw-screens/`): `t13_01_properties_rates.mp4`, `t13_02_hotel_agent_whatsapp.mp4`, `t13_03_checkin_occupied.mp4`, `t13_04_guest_folio.mp4`, `t13_05_checkout_release.mp4` (render clean RTL placeholder frames with exact filenames if raw clips are pending).

Execution Requirements:
1. Set `<html lang="ar" dir="rtl">` on every composition. Enforce `IBM Plex Sans Arabic` (`letter-spacing: normal !important`) for Arabic and `IBM Plex Mono` (`tabular-nums`, `direction: ltr; unicode-bidi: isolate;`) for room statuses, folio totals, and routes.
2. Render all 3 Hook variants (`Hook A`, `Hook B`, `Hook C`) for `0.0s–3.0s` with ZERO music and ZERO logo.
3. Follow exact `data-start` and `data-duration` in Section 3A (`105.0s` `16:9`) and Section 3B (`58.0s` `9:16`).
4. Implement all 4 `SHOT:` blocks in Section 5 with strict Right-to-Left (`R->L`) rail progression, `ON_WRITE` human approval click, `CHECKED_IN` -> `OCCUPIED` room sync pulse, `folio` service update, and `CHECKED_OUT` room release using `AST-04` 24px Persimmon ring cursor (blur guest PII 12px; hide OS cursor).
5. Preserve the exact closing line «من سؤال على واتساب لتسليم المفتاح. من غير حجزين على نفس الغرفة.» and finish with `AST-02` (`3.0s` End Card) featuring `assets/logos/maxp-logo-petrol-dark.svg`, CTA «اكتب كلمة فندق — حساب مجاني بدون بطاقة» (`فندق` highlighted `#FF8A68`), and `maxp.online` (`#3EC8B7`).
6. Strict Guardrails: ZERO prices, ZERO trial-day claims, ZERO guarantees, ZERO invented percentages, ZERO unconfigured OTA sync claims, ZERO purple/gold colors, ZERO glitch/spin/bounce, ZERO faces, ZERO emojis, ZERO logo before `AST-02`.
7. Validate with `npx hyperframes check`, verify 9:16 safe zones, and render:
   - `output/S2_F1_T13_hotel-pms-direct-booking-tour_16x9_v1.mp4`
   - `output/S2_F1_T13_hotel-pms-direct-booking-tour_9x16_hookA_v1.mp4` (plus `hookB`, `hookC`)
   - `output/S2_F1_T13_hotel-pms-direct-booking-tour_1x1_v1.mp4`
```
