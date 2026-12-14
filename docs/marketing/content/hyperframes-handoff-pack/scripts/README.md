# تشغيل توليد الصوت العربي المصري تلقائياً عبر ElevenLabs API

يحتوي هذا المجلد على:
- `generate_vo_elevenlabs.mjs` — سكربت Node.js (بدون أي مكتبات خارجية، يحتاج Node 18+) يتصل مباشرة بـ **ElevenLabs API** ويولّد ملفات `.mp3` داخل `assets/audio/vo/` ثم يحسب مدة كل ملف تلقائياً في `assets/audio/vo/durations.json` عشان HyperFrames يزامن الفريمات بدقة المللي ثانية.
- `vo_manifest.json` — ملف JSON منظّم فيه النصوص المصرية النظيفة المضبوطة نطقاً لكل الـ **52 فيديو + المونتاج الثابت `AST-01`** مقسمة حسب الموسم (`season: 0` مشترك · `1` الموسم الأول · `2` الموسم الثاني · `3` الموسم الثالث).

## طريقة التشغيل (أمر واحد في PowerShell على الجهاز الآخر)

```powershell
# 1) ضع مفتاح ElevenLabs ومعرّف الصوت المصري الخاص بك
$env:ELEVENLABS_API_KEY = "sk_your_api_key_here"
$env:ELEVENLABS_VOICE_ID = "your_egyptian_voice_id_here"

# 2) اختبار بدون استهلاك رصيد (Dry Run)
node scripts/generate_vo_elevenlabs.mjs --batch 1 --dry-run

# 3) توليد أصوات الموسم الأول (AST-01 + T0..T4 + 001..014)
node scripts/generate_vo_elevenlabs.mjs --batch 1

# أو توليد فيديو واحد محدد فقط:
node scripts/generate_vo_elevenlabs.mjs --only vo_001

# أو توليد الموسم الثاني أو الثالث أو الكل (52 فيديو):
node scripts/generate_vo_elevenlabs.mjs --batch 2
node scripts/generate_vo_elevenlabs.mjs --batch 3
node scripts/generate_vo_elevenlabs.mjs --batch all
```

> **ملاحظة:** اختيارياً يمكنك تبديل الموديل عبر `--model eleven_v3` (الافتراضي `eleven_multilingual_v2`) وإعادة التوليد فوق ملف موجود عبر `--force`.
