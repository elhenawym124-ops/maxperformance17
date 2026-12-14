# برومبت بدء العمل على الجهاز الآخر (للفريق ووكيل HyperFrames)

> **متى يُستخدم؟** بعد عمل `git pull origin main` على الجهاز الآخر، انسخ هذا البرومبت بالكامل وأعطه للوكيل على الجهاز الثاني ليقوم بـ:
> 1) استكشاف المجلد والـ 52 سيناريو والـ `tokens.css` والأصول،
> 2) وضع خطة التنفيذ والجدول الزمني،
> 3) تجهيز أصوات ElevenLabs و`AST-01..07` وبدء تنفيذ الفيديوهات بمهارة **HyperFrames** فوراً.

---

```markdown
أنت المهندس التنفيذي المسؤول عن إنتاج فيديوهات الموشن جرافيك لمنصة MaxP (`maxp.online`) باستخدام مهارة **HyperFrames** وتوليد التعليق الصوتي العربي المصري عبر **ElevenLabs API**.

المسار الأساسي لحزمة العمل داخل المستودع بعد السحب (`git pull`) هو:
`docs/marketing/content/hyperframes-handoff-pack/`

## المهمة 1 — الاستكشاف وبناء خطة التنفيذ (قبل كتابة أي كود فيديو)
1. اقرأ الملفات التأسيسية التالية بالكامل بالترتيب:
   - `docs/marketing/content/hyperframes-handoff-pack/00-START-HERE.md`
   - `docs/marketing/content/hyperframes-handoff-pack/01-AGENT-EXECUTION-PROMPT.md`
   - `docs/marketing/content/hyperframes-handoff-pack/02-BRAND-TOKENS-AND-SHARED-ASSETS.md`
   - `docs/marketing/content/hyperframes-handoff-pack/04-MASTER-VIDEO-MATRIX-AND-TASKS.md`
   - `docs/marketing/content/hyperframes-handoff-pack/05-EGYPTIAN-AI-VOICEOVER-PACK.md`
   - `docs/marketing/content/hyperframes-handoff-pack/03-DEMO-RECORDING-CHECKLIST.md`
2. تحقق من وجود ملف `assets/tokens.css` والشعارات الـ 3 في `assets/logos/` وملف `scripts/vo_manifest.json` (`69` عنصر صوتي) ومجلدات السيناريوهات الـ `52` (`16` جولة كاملة في `scenarios/tours/` + `36` ميزة تفصيلية في `scenarios/features/`).
3. افحص مهارة HyperFrames المتاحة لديك (`npx hyperframes --help` أو ملفات المهارة المثبتة) وتأكد من جاهزية Node 18+ و`ffmpeg`/`ffprobe`.
4. اعرض عليّ **خطة تنفيذ واضحة ومرتبة** تتضمن:
   - ملخص ما استكشفته وتأكيد فهمك لجميع القواعد المقفلة (ألوان **Petrol `#013735`/`#3EC8B7` & Persimmon `#E2603F`/`#FF8A68`** فقط، منع البنفسجي `#9F59FF` والذهبي `#F5D48A` والـ `RGB Glitch`، إجبارية الاتجاه العربي `RTL R->L`، القائمة البيضاء للأرقام فقط، منع الأسعار و«14 يوم» و«ضمان» والنسب المخترعة، واستخدام `/auth/register` فقط).
   - خطة توليد الصوت المصري عبر `scripts/generate_vo_elevenlabs.mjs` (تبدأ بـ `vo_ast01_tour_12s` + الدفعة الأولى من الموسم الأول).
   - حالة اللقطات الخام في `assets/raw-screens/` (وما إذا كنت ستبدأ ببناء التركيبات فوراً بـ Placeholders محكومة حتى تسليم اللقطات الخام).
   - جدول تنفيذ الدفعة الأولى (`AST-01..AST-07` ← ثم `T0`, `012`, `001`, `002`, `005`).

## المهمة 2 — البدء في التنفيذ الفعلي (فور تأكيدي أو في نفس الجلسة إذا جاهز)
1. **الصوت أولاً (Voice-First Sync):**
   - لو توفر لديك `ELEVENLABS_API_KEY` و`ELEVENLABS_VOICE_ID` (اسألني عنهما إذا لم يكونا في البيئة)، شغّل:
     `node scripts/generate_vo_elevenlabs.mjs --batch 1`
   - راجع `assets/audio/vo/durations.json` واضبط `data-start` و`data-duration` على المدد الصوتية الفعلية.
2. **بناء الأصول السبعة المشتركة مرة واحدة (`AST-01..AST-07`):**
   - نفّذ التعليمات الحرفية في `prompts/00-BUILD-SHARED-ASSETS-PROMPT.md`.
   - تأكد أن `AST-01` (`12.0s`) بدون لوجو، وأن كل الأشرطة والمسح يتحرك `R->L`، وأن الموسيقى مكتومة في `0.0–3.0s`.
3. **إنتاج الدفعة الأولى (فيديو بفيديو عبر `prompts/per-video-prompts-index.md`):**
   - ابدأ بـ **`T0`** (القصير `58ث` + الطويل `5:15د`) ثم **`012`** ثم **`001`** ثم **`002`** ثم **`005`** مع بناء `3` نسخ `HookCard` (`A / B / C`) لكل منها.
   - شغّل `npx hyperframes check` قبل الرندر وتأكد من اجتياز كل بنود `QA Gate` الـ 8، ثم أخرج المقاسات `9:16` و`1:1` و`16:9` بالتسمية القياسية `S{seg}_F1_{num}_{slug}_v1.mp4`.

ابدأ الآن بالمهمة 1 (الاستكشاف وعرض خطة التنفيذ الكاملة)، واسألني فقط إذا احتجت مفتاح ElevenLabs أو لقطات الشاشة الخام قبل الرندر النهائي.
```
