# `S3_F1_036` — مساعد `Alt+Space` (`Agent Studio`) + إضافة كروم `Copilot` + خوادم `MCP` الثلاثة + `Telegram Userbot`

> **المرجع المشترك:** يعتمد هذا الملف مباشرة على [`../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md`](../../02-BRAND-TOKENS-AND-SHARED-ASSETS.md) و[`../../assets/tokens.css`](../../assets/tokens.css) (الأصول `AST-01..AST-07`).

---

## 1. بطاقة البيانات (Metadata Card)

| الحقل | القيمة المعتمدة |
|---|---|
| **كود الملف (File Code)** | `S3_F1_036_agent-desktop-copilot-mcp` |
| **ملف الرندر النهائي** | `S3_F1_036_agent-desktop-copilot-mcp_v1.mp4` |
| **الموسم (Season)** | الموسم الثالث (`Season 3`) |
| **الشريحة المستهدفة (Segment)** | `S3 / S2` — صناع الأتمتة والمطورون وفرق التشغيل المتقدمة وقنوات تليجرام |
| **المدة الكلية (Duration)** | `60.0s` (`3600` إطار @ `60fps`) |
| **المقاسات المطلوبة (Formats)** | `9:16` (`1080×1920` أساسي) · `1:1` (`1080×1080`) · `16:9` (`1920×1080`) |
| **الأصول المشتركة المدمجة** | `AST-01` (`6.0–18.0s` ثابت `12s`) · `AST-02` (`57.0–60.0s` ثابت `3s`) · `AST-03..AST-07` |
| **ملفات الشاشة الخام (Raw Screen Files)** | `assets/raw-screens/raw_agent_mcp_telegram.mp4` + لقطات `AST-01` |
| **المسارات والتطبيقات المعتمدة (Verified)** | `apps/agent-desktop` (`MaxP Agent Studio` — اختصار `Alt+Space` + `Screen Vision`) · `apps/browser-extension` (`MaxP Copilot` بسياق التبويب النشط) · `apps/mcp-servers` (`3` خوادم `MCP`: `catalog-mcp` `:7100` / `skills-mcp` `:7101` / `video-mcp` `:7102`) · `/telegram-userbot` |
| **الأرقام المعتمدة المستخدمة** | `3` (خوادم `MCP` الثلاثة) · `12` (ثانية المونتاج الثابت `AST-01`) |
| **الكلمة المفتاحية (Keyword CTA)** | **`وكيل`** |
| **الـ CTA الموحد** | «حساب مجاني بدون بطاقة» |
| **رابط الـ DM / التسجيل** | `https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_036` |
| **تحذير مصداقية وخصوصية (TRUTH & PII GUARD)** | **ممنوع نهائياً ذكر أو إظهار رسائل تليجرام الصوتية أو حذف محادثة تليجرام (حالتهما «قريبًا» في `TelegramInputBar.tsx`). امسح/موّه أي توكن MCP أو جلسة تليجرام حقيقية (`Blur 14px`) ولا تُظهر مفاتيح AI.** |

---

## 2. ثلاث نسخ `HookCard` لاختبار A/B (`0.0–3.0s` · صفر موسيقى · صفر نسب مخترعة)

| النسخة | نص الشاشة (≤ 4 كلمات/سطر) | تعليق مصري VO (≤ 8 كلمات/جملة) | عنصر الحركة البصرية (`RTL`) |
|---|---|---|---|
| **Hook A** *(قوة اختصار `Alt+Space`)* | **اختصار `Alt+Space`**<br>**والوكيل معاك على أي شاشة** | بدل ما تفتح المتصفح وتدور.<br>اضغط `Alt+Space` من أي مكان.<br>ووكيل متجرك يشوف الشاشة وينفّذ. | نافذة OLED داكنة `#081110` بإطار `#3EC8B7` تنبثق بحركة `ease-maxp` وشارتي `Alt`+`Space`. |
| **Hook B** *(ربط MCP مع `n8n` و`Claude`)* | **3 خوادم MCP**<br>**لـ Claude وn8n** | بتبني وكلاء على `Claude` أو `n8n`؟<br>اربطهم بكتالوج ومخزون MaxP.<br>عبر 3 خوادم `MCP` جاهزة. | 3 عقد تقنية (`catalog`/`skills`/`video`) تتصل بخط `#FF8A68` يتدفق `R→L`. |
| **Hook C** *(إضافة كروم + تليجرام)* | **إضافة كروم Copilot**<br>**وTelegram Userbot** | فاتح صفحة مورد في كروم؟<br>إضافة `MaxP Copilot` معاك فوراً.<br>ومعاها إدارة تليجرام يوزربوت. | شارة Chrome Extension وإدارة تليجرام تصطفان `R→L` بإطار `#3EC8B7`. |

---

## 3. جدول مشاهد HyperFrames ذو الـ 8 مقاطع (`A`–`H` · المدة الكلية `60.0s`)

| المقطع | `data-start` | `data-duration` | تعليق مصري VO (≤ 8 كلمات/جملة) | نص الشاشة (≤ 4 كلمات/سطر) | الواجهة / المكون (UI / Component) | الحركة (`RTL`) + الصوت (`SFX`) |
|---|---|---|---|---|---|---|
| **A — الهوك (`HookCard`)** | `0.0` | `3.0s` | بدل ما تفتح المتصفح وتدور.<br>اضغط `Alt+Space` من أي مكان.<br>ووكيل متجرك يشوف الشاشة وينفّذ. | **اختصار `Alt+Space`**<br>**وكيلك على أي شاشة** | `HookCard` · Night Canvas `#081110` · أيقونة Lucide `TerminalSquare` (`#3EC8B7`) | شريط `#FF8A68` يمتلئ `R→L` · **صفر موسيقى** · `single_click` @ `1.4s` |
| **B — الجسر** | `3.0` | `3.0s` | ده مش موقع متصفح وبس.<br>دي منظومة متكاملة شوف أساسها. | **تطبيقات، إضافة كروم،**<br>**وخوادم MCP** | بطاقة جسر `#0E1A19` وإطار `#1C2E2C` تقود لـ `AST-01` | دخول موسيقى `105 BPM` (`-18dB`) @ `3.0s` · `RTL Slide` · `swoosh_200ms` @ `5.8s` |
| **C — `AST-01` المونتاج الثابت** | `6.0` | `12.0s` | رسالة وصلت.<br>بقت طلب.<br>اتأكدنا منه.<br>خرج للشحن.<br>رجع تاني.<br>ووصلت الخزنة. | `رسالة` ← `طلب` ← `تأكيد` ← `شحنة` ← `ولاء` ← `خزنة` | **مكون مشترك `AST-01_TourMontage_12s`** | تنفيذ مطابق لـ `AST-01` بحركة `R→L` + `SFX` المعتمدة |
| **D — عمق الميزة 1 (`Agent Studio Alt+Space` + `Chrome Copilot`)** | `18.0` | `11.0s` | بتطبيق `Agent Studio` على الديسكتوب.<br>تضغط `Alt+Space` فيظهرلك فوراً.<br>وبإضافة كروم `MaxP Copilot`. <br>يفهم التبويب اللي إنت فاتحه.<br>ويسحب رد متجر أو مخزون في لحظتها. | **`Alt+Space` الديسكتوب**<br>**وإضافة Chrome Copilot** | `apps/agent-desktop` + `apps/browser-extension` (`raw_agent_mcp_telegram.mp4` جزء 1) · نافذة `Agent Studio` العائمة + popup إضافة كروم على تبويب نشط | زووم `1.00 → 1.12` · `RTL Slide` بين تطبيق الديسكتوب وإضافة المتصفح · `single_click` @ `23.5s` |
| **E — عمق الميزة 2 (`3` خوادم `MCP` لـ `n8n` و`Claude`)** | `29.0` | `11.0s` | وللمطورين وصناع الأتمتة.<br>عندك **3** خوادم `MCP` جاهزة.<br>خادم للكتالوج والمخزون، وخادم للمهارات، وخادم للفيديو.<br>تربطهم بـ `n8n` أو `Claude` مباشرة. | **3 خوادم MCP**<br>**لربط n8n وClaude** | تبويب المطورين/MCP (`raw_agent_mcp_telegram.mp4` جزء 2) + رسم معماري نظيف لـ `catalog-mcp`, `skills-mcp`, `video-mcp` | `RTL Whip` (`200ms`) · `AST-03` يبرز رقم `3` · 3 عقد متصلة بخط `#3EC8B7` يتحرك `R→L` · `soft_tick` @ `34.5s` |
| **F — عمق الميزة 3 (`Telegram Userbot`)** | `40.0` | `10.0s` | ومعاهم **`Telegram Userbot`** المتكامل.<br>تدير مجموعاتك وقنواتك والحملات.<br>بجدولة وردود تلقائية منظمة.<br>من نفس اللوحة اللي بتدير بيها متجرك. | **إدارة قنوات وحملات**<br>**Telegram Userbot** | `/telegram-userbot` (`raw_agent_mcp_telegram.mp4` جزء 3) · قوائم المجموعات والحملات والردود النصية المجدولة | `RTL Slide` (`200ms`) · خط تحديد `#0F8A5F` يمر `R→L` على صف الحملة · `clean_coin` @ `47.5s` |
| **G — الحد الصريح + الدعوة للخطوة التالية** | `50.0` | `7.0s` | **الحد الصريح هنا واضح.**<br>ميزات الـ AI محتاجة مفتاح في إعدادات حسابك.<br>وربط `MCP` مخصص للمطورين وأدوات الأتمتة.<br>ورسائل تليجرام المعروضة نصية وجدولة فقط.<br>ابدأ حساب مجاني بدون بطاقة. | **إعداد مفاتيح AI**<br>**وربط MCP للمطورين**<br>*(ثم)*<br>**حساب مجاني بدون بطاقة** | بطاقة «الحد الصريح» (`#0E1A19` + `#1C2E2C`) توضح شروط مفتاح الـ AI وتجنب ميزات تليجرام غير المفعلة | قطع نظيف (`Clean Cut`) · ظهور السطور `R→L` · `soft_tick` @ `53.5s` |
| **H — `AST-02` كارت النهاية** | `57.0` | `3.0s` | اكتب كلمة وكيل.<br>نبعتلك رابط التسجيل فوراً. | **اكتب «وكيل»**<br>`maxp.online` | **مكون مشترك `AST-02_EndCard_3s`** · كلمة **`وكيل`** بلون `#FF8A68` | ظهور اللوجو + CTA + `maxp.online` · `low_boom` @ `57.0s` |

---

## 4. قائمة تصوير الشاشة الدقيقة (`Screen-Record Shot List`)

- **ملف التسجيل الخام:** `assets/raw-screens/raw_agent_mcp_telegram.mp4` (`1920×1080 @ 60fps` · بيانات وتبويبات تجريبية فقط).

| # | المسار الدقيق / التطبيق | اللقطة والعناصر المطلوب إظهارها | مدة الخام | ملاحظات الخصوصية والسلامة |
|---|---|---|---|---|
| **1** | `Agent Studio` (`Alt+Space`) + `Chrome Copilot` | استدعاء `MaxP Agent Studio` بـ `Alt+Space` على سطح المكتب ثم فتح إضافة كروم `MaxP Copilot` على صفحة منتج تجريبية. | `10ث` | إخفاء أي نوافذ خلفية شخصية. |
| **2** | `/settings/developer` (تبويب `MCP`) | عرض صفحة إعدادات المطور/الـ `MCP` (`catalog-mcp` / `skills-mcp` / `video-mcp`). | `9ث` | **تحذير أمان:** عمل `Blur 14px` على أي `API Key` أو `Token` أو URL خاص. |
| **3** | `/telegram-userbot` | عرض شاشة إدارة قنوات وحملات والردود النصية المجدولة في تليجرام يوزربوت. | `9ث` | **ممنوع نهائياً** إظهار أو ذكر تسجيل صوتي أو حذف محادثة (`قريباً`)؛ موّه أرقام الحسابات. |

---

## 5. برومبتات الحركة لـ HyperFrames (`English SHOT: Motion Prompts`)

```text
SHOT: F036_D_DesktopAndChromeCopilot
FORMAT: 1080x1920 @ 60fps
DURATION: 11.0s (data-start="18.0" data-duration="11.0")
REFERENCE: assets/raw-screens/raw_agent_mcp_telegram.mp4 [00:00.0 - 00:10.0]
PALETTE: Night Canvas (#081110 / #0E1A19 / #3EC8B7 / #FF8A68) matching Agent Studio OLED aesthetic.
RTL_RULE: <html lang="ar" dir="rtl">. Keycap badge (`Alt+Space`) and Copilot popup slide strictly R->L.
CAMERA: Smooth zoom 1.00 -> 1.12 on Agent Studio floating cockpit -> RTL Slide to Chrome Copilot popup.
MOTION: Keycap pills (`Alt` + `Space`) press down cleanly (6f); 2px #3EC8B7 border illuminates active tab context R->L.
CAPTION_OVERLAY (AST-06): "Alt+Space الديسكتوب" / "وإضافة Chrome Copilot"
CONSTRAINTS: Zero real API keys or personal tabs; no OS cursor; zero logo.
```

```text
SHOT: F036_EF_McpServersAndTelegram
FORMAT: 1080x1920 @ 60fps
DURATION: 21.0s (data-start="29.0" data-duration="21.0")
REFERENCE: assets/raw-screens/raw_agent_mcp_telegram.mp4 [00:10.0 - 00:28.0]
PALETTE: Petrol & Persimmon + Night Mint (#45C28E).
RTL_RULE: All 3 MCP server nodes (`catalog`, `skills`, `video`) and Telegram campaign bars animate strictly R->L.
CAMERA: RTL Whip to clean 3-node MCP diagram + developer MCP tab, then RTL Slide to /telegram-userbot campaign list.
MOTION: AST-03 badge shows `3`; 2px #FF8A68 data lines flow R->L from n8n/Claude icon to the 3 MCP nodes; Telegram scheduled row highlights in #0F8A5F.
CAPTION_OVERLAY (AST-06): "3 خوادم MCP" / "وTelegram Userbot"
CONSTRAINTS: NEVER depict Telegram voice messages or delete-chat; blur all tokens 14px; no glitch.
```

---

## 6. حزمة النشر الجاهزة (`Publishing Pack`)
- **عنوان YouTube (فصحى SEO):** `ربط Claude وn8n عبر خوادم MCP ومساعد Alt+Space وإضافة كروم وTelegram Userbot في MaxP`
- **كابشن الريلز واللينكدإن:**
  ```text
  بتبني وكلاء ذكاء اصطناعي على Claude أو n8n وعايز ربط حي بالمتجر والمخزون؟
  3 خوادم MCP جاهزة + تطبيق الديسكتوب Alt+Space + إضافة كروم MaxP Copilot + إدارة Telegram Userbot.
  كل ده مربوط بنفس بيانات متجرك ومخزونك.
  الحساب مجاني بدون بطاقة 👇 اكتب «وكيل» في الكومنت
  ```
- **رسالة الرد التلقائي (كلمة `وكيل`):**
  > أهلاً بك! ده رابط حسابك المجاني بدون بطاقة لاستكشاف أدوات الـ AI والـ MCP على MaxP: `https://maxp.online/auth/register?utm_source=social&utm_campaign=S3_F1_036` — ابعتلي لو مهتم بربط `n8n` أو `Claude` عبر MCP.
- **الهاشتاجات:** `#AIAgents #MCP #n8n #أتمتة #MaxP`
- **فكرة الـ Thumbnail:** اختصار `Alt+Space` + `3 MCP` بخط `IBM Plex Mono` مضيء `#3EC8B7` وعنوان: **«اربط الـ AI ببيانات متجرك»**.

---

## 7. أمر التنفيذ الجاهز لوكيل HyperFrames (`HYPERFRAMES EXECUTION PROMPT`)

```markdown
Execute `scenarios/features/S3_F1_036_agent-desktop-copilot-mcp.md` in HyperFrames using `assets/tokens.css`, `AST-01..AST-07`, and `assets/raw-screens/raw_agent_mcp_telegram.mp4`.

Requirements:
1. Build `<html lang="ar" dir="rtl">` composition (`60.0s` @ `60fps`) with HookCard variants (`A/B/C`, silent BGM `0–3s`), `AST-01` (`6–18s`), `D`–`F` (`18–50s`), Explicit Limit `G` (`50–57s`), and `AST-02` (`57–60s`, keyword `وكيل`).
2. Sync to `assets/audio/vo/vo_036.mp3` + `vo_ast01_tour_12s.mp3`.
3. NEVER depict Telegram voice messages or delete-chat; blur all tokens 14px. Enforce Petrol & Persimmon ONLY, strict `R->L` direction, zero `#9F59FF`/`#F5D48A`/`RGB Glitch`, zero prices/trial/guarantee/invented `%`, and `/auth/register` only.
4. Run `npx hyperframes check` and render `S3_F1_036_agent-desktop-copilot-mcp_v1.mp4` in `9:16`, `1:1`, and `16:9`.
```
