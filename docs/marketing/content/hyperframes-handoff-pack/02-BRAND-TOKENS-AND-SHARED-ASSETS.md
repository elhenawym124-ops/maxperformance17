# دليل الهوية والأصول المشتركة (`AST-01..AST-07`) — مرجع وكيل HyperFrames

> **ملاحظة تنفيذية:** يتم بناء هذه الأصول **مرة واحدة فقط** كمكونات قابلة لإعادة الاستخدام داخل مشروع HyperFrames، وتُستدعى في كل الـ 19 فيديو. ملف الألوان الجاهز موجود في `assets/tokens.css` واللوجوهات في `assets/logos/`.

---

## 1. ملخص الأصول السبعة

| الكود | الأصل | المدة | إعادة الاستخدام |
|---|---|---|---|
| `AST-01` | المونتاج الثابت لرحلة الأوردر (`6` محطات × `2.0ث`) | `12.0s` | يُحقن في `6.0–18.0s` من كل الـ 14 فيديو ميزة |
| `AST-02` | كارت النهاية (`End Card` + لوجو + CTA + `maxp.online`) | `3.0s` | آخر 3 ثوانٍ في كل الـ 19 فيديو |
| `AST-03` | نظام الأرقام (`Number Pill` + `tabular-nums` rollup) | ديناميكي | كل رقم معتمد من القائمة البيضاء |
| `AST-04` | المؤشر المخصص (`24px` Persimmon Ring + Click Pulse) | ديناميكي | كل نقرة على الشاشات الحقيقية |
| `AST-05` | الانتقالات الـ 3 (`Zoom` · `RTL Slide/Whip` · `2f Flash`) | `180–250ms` | بين كل المشاهد |
| `AST-06` | قوالب الكابشنز العربية (`Kinetic Captions RTL`) | ديناميكي | كل سطر نصي على الشاشة |
| `AST-07` | مواصفة الصوت والميكساج (`VO + Music + 4 SFX`) | كامل الفيديو | كل الفيديوهات |

---

## 2. `AST-01` — المونتاج الثابت (`12.0s` @ `100 BPM` · `60fps` · `RTL R→L`)

- **صفر لوجو** طوال الـ 12 ثانية · **كل حركة شريط أو مسح تتحرك من اليمين إلى اليسار (`R→L`)** · **صوت التعليق لا يتجاوز كلمتين لكل محطة**.

```text
ASSET: AST-01_TourMontage_12s
FORMAT: 1080x1920 @ 60fps (plus 16:9 and 1:1 responsive CSS presets)
DURATION: 12.0s (720 frames)
TOKENS: import assets/tokens.css

--- STATION 1 | data-start="0.0" data-duration="2.0" ---
SHOT: Tour_01_Message
REFERENCE: assets/raw-screens/tour_01_unified_inbox.mp4
CAMERA: zoom 1.00 -> 1.12 linear ease-out over 120f
SUBJECT: active conversation row showing 4 platform badges (FB/IG/WA/TG)
MOTION: card lifts 0->6px subtle shadow; 2px #E2603F bar fills R->L in 20f
TEXT_OVERLAY: رسالة
TEXT_STYLE: IBM Plex Sans Arabic Bold 58px · #FFFFFF · rgba(1,55,53,0.82) pill
VO_CUE: "رسالة وصلت" | SFX_CUE: soft_pop @ 0.2s

--- STATION 2 | data-start="2.0" data-duration="2.0" ---
SHOT: Tour_02_Order
REFERENCE: assets/raw-screens/tour_02_quick_order.mp4
CAMERA: whip pan left (RTL progression) 6f -> settle
SUBJECT: QuickOrder drawer ("طلب سريع") sliding open inside chat
MOTION: panel enters with 10f ease-maxp; subtle 2f white flash at 8% opacity
TEXT_OVERLAY: طلب
VO_CUE: "بقت طلب" | SFX_CUE: swoosh_200ms @ 2.0s

--- STATION 3 | data-start="4.0" data-duration="2.0" ---
SHOT: Tour_03_Confirm
REFERENCE: assets/raw-screens/tour_03_orders_workspace.mp4
CAMERA: static + micro punch 1.00 -> 1.06 on click frame
SUBJECT: "تأكيد الطلب" click -> order status badge turning confirmed
MOTION: AST-04 cursor clicks; badge fills #013735 0->100% in 8f; #0F8A5F checkmark draws in 6f
TEXT_OVERLAY: تأكيد
VO_CUE: "اتأكدنا منه" | SFX_CUE: single_click @ 4.5s

--- STATION 4 | data-start="6.0" data-duration="2.0" ---
SHOT: Tour_04_Ship
REFERENCE: assets/raw-screens/tour_04_shipping_ops.mp4
CAMERA: slide up 40px over 8f ease-maxp
SUBJECT: shipment row & barcode badge
MOTION: 2px #E2603F scanner beam wipes R->L across barcode in 10f; card lands flat
TEXT_OVERLAY: شحنة
VO_CUE: "خرج للشحن" | SFX_CUE: swoosh_200ms @ 6.0s

--- STATION 5 | data-start="8.0" data-duration="2.0" ---
SHOT: Tour_05_Loyalty
REFERENCE: assets/raw-screens/tour_05_points_center.mp4
CAMERA: static macro focus on points card
SUBJECT: loyalty points counter
MOTION: AST-03 tabular-nums counter rolls up in 16f; 6 minimal #45C28E dots rise 16px and fade
TEXT_OVERLAY: ولاء
VO_CUE: "رجع تاني" | SFX_CUE: soft_tick @ 8.3s

--- STATION 6 | data-start="10.0" data-duration="2.0" ---
SHOT: Tour_06_Treasury
REFERENCE: assets/raw-screens/tour_06_treasury.mp4
CAMERA: static tight settle
SUBJECT: treasury balance figure
MOTION: number settles 120% -> 100% in 6f (tabular-nums); 1px #E2603F underline draws R->L in 10f
TEXT_OVERLAY: خزنة
VO_CUE: "ووصلت الخزنة" | SFX_CUE: clean_coin @ 10.4s
```

---

## 3. `AST-02` — كارت النهاية (`3.0s`)
```text
ASSET: AST-02_EndCard_3s
DURATION: 3.0s (180 frames)
BACKGROUND: #013735 (Deep Petrol) or #081110 (Night Canvas)
ELEMENTS (centered inside safe zones):
  1. assets/logos/maxp-logo-petrol-dark.svg (height 96px)
  2. CTA Line: IBM Plex Sans Arabic Bold 44px #FFFFFF (episode keyword highlighted #FF8A68)
  3. URL: "maxp.online" in IBM Plex Mono 26px #3EC8B7
MOTION: 0.0-0.2s logo fade+rise 10px -> 0.25-0.5s CTA rise 12px -> 0.55-0.8s URL + 1px hairline R->L -> hold to 3.0s
AUDIO: single warm low_boom @ 0.0s
CONSTRAINTS: zero sparkles, zero price numbers, zero extra badges
```

---

## 4. مواصفات `AST-03` إلى `AST-07`
- **`AST-03` (الأرقام):** `.maxp-number-pill` (`#013735` bg + `1px solid #E2603F`) + `IBM Plex Mono tabular-nums` + rollup `12–20f` + أقصى تكبير `120%`.
- **`AST-04` (المؤشر):** `.maxp-cursor` (`24px` circle, `2px solid #E2603F`) · ثبات `6f` ← نقرة `100%→84%→100%` في `6f` + رينج `48px` متلاشٍ.
- **`AST-05` (الانتقالات):** 3 فقط (`Zoom` · `RTL Slide/Whip` · `Clean Cut / 2f 8% white flash`). ممنوع `RGB Glitch` / `Spin` / `Bounce`.
- **`AST-06` (النصوص):** `.maxp-caption-pill` · حد أقصى `4` كلمات/سطر · سطرين بحد أقصى · داخل Safe Zone (`360px` من الأسفل في `9:16`).
- **`AST-07` (الصوت):** تعليق مصري `140–150` كلمة/دقيقة (`-3` إلى `-6dB`) · موسيقى إلكترونية هادئة `100–110 BPM` (`-18dB`) · **صفر موسيقى في أول `3.0` ثوانٍ** · 4 مؤثرات فقط (`single_click`, `soft_tick`, `swoosh_200ms`, `clean_coin`).
