# FreeHand — minimal harness thesis: 1 bash tool + ~200-word prompt + context meter

## 1. المشكلة اللي بيحلها (جملتين + لمين)

الـharnesses التقليدية بتحقن قرارات قبل ما الموديل يشوف التاسك: برومبت بيوصف الاستراتيجية، 20+ أداة، timeouts ثابتة، وcompaction عند threshold — وده بيساعد الموديلات الضعيفة ويقيّد الـfrontier. الجمهور المستهدف: فريق/مطوّر بيشغّل coding agent على موديل frontier في بيئة dev موثوقة (ساندبوكس أو VM)، مش منصة multi-tenant بتخدم عملاء.

## 2. الميكانيكا الحقيقية (الملفات/الـclasses الأساسية وإزاي بتشتغل)

- **اللوپ**: `src/freehand/runtime/agent.py` — class `Agent`، دالة `run_turn()` (1705–1879): تحقّق من `max_turns`/`max_cost_usd` → `load_transcript_if_edited()` → `compact_context()` (لو مفعّل) → `call_model()` → `digest()` → تنفيذ `tool_bash()` لكل call → إعادة قراءة الترانسكريبت (لو الموديل عدّله أثناء الدور) → سطر الحالة → حفظ. الدور بيخلص لما الموديل يرد بدون tool call (1878–1879). `run()` headless (1635–1650) بيقرأ `task.md` وينتهي بـ`result.md`.
- **الأداة الواحدة**: `tool_specs()`/`_tool_specs()` (273–318) بيرجّعوا أداة واحدة اسمها `bash` بثلاث خصائص: `command` + `timeout_s` + `description` (الأخير required وبيوصف الأمر بالإنجليزية للناس — الـhuman-readable activity). الموديل بيحدّد الـtimeout لكل أمر (والـdetached jobs بـ`nohup`). مفيش أدوات ملفات/بحث/Git — كلها shell.
- **البرومبت**: `src/freehand/prompt.md` — 7 أسطر، **199 كلمة بالعدّ الفعلي**، وصفي بالكامل: "You are a coding agent… Nothing else is decided for you"، وبيقول للموديل إن الترانسكريبت في `{transcript_path}` ويقدر يعدّله (يمسح/يقصّر/يعيد ترتيب)، وإن الصور تتضاف كـ`{image_part}`. مفيش rules ولا workflows.
- **إدارة السياق**: الموديل هو الـcompactor. `load_transcript_if_edited()` (1013–1054) بيقارن sha الملف بالمحفوظ؛ لو اتغيّر بياخد الـitems ويعيد لصق tail الدور، ويقدّر التوكنز ويـjournal الـedit. لو الـAPI رفض، بيرجع لـ`transcript.last_good.json` ويبلّغ الموديل (1753–1763)؛ و`save_transcript()` (1002–1011) بيحوّل الملف لـ"last good" بس بعد قبول الـAPI. الضغط التلقائي `runtime/compaction.py` **مطفي افتراضيًا** (`DEFAULTS` سطر 13) وبيشتغل fallback عند overflow بس.
- **الـtrace**: `runtime/calltrace.py` — `Trace` بيكتب `blobs.jsonl` (كل JSON value مرة واحدة بالـsha) + `requests.jsonl` (request/response لكل محاولة: model، tools، hashes، latency، usage، error body؛ و`edit` لكل تعديل سياق). `trace_dir()` (38–44) بيحطّه **بره** شجرة السيشن عن قصد: "the model must not be able to look it up there".
- **بوابة التنفيذ**: `hooks.py` — `pre_bash` hook من `~/.freehand/config.json` (مش من الريبو)، وnon-zero exit **بيبلوك الأمر** وبيرجّع السبب للموديل (1–14).
- **الـmeter**: `status_line()` (1602–1608) بيبني `[harness] turn N | context X / window | in … (cached …) out … | $cost | N min`، وبيتضاف كـ**developer note** للترانسكريبت كل دور (1872–1873) — يعني الموديل بيشوف عدّاده مش الـUI بس. `ui.py:195–203` و`meter.py` عرض TUI (بار + أنيميشن slam؛ الاسم مش الميكانيكا).
- **الترخيص/الصيانة**: MIT (Microsoft) — `LICENSE`، `pyproject.toml` سطر 12. GitHub: **10,572 نجمة، 807 forks، created 2026-11-17، pushed_at 2026-12-12T02:03:42Z**، آخر إصدار 0.1.5 (2026-12-09)، 153 ملف test و1,411 دالة test، وورقة arXiv:2612.02442. GitHub REST API رجّع 403 (rate limit على الـIP) فالأرقام من مرآة `ungh.cc/repos/microsoft/FreeHand` + الـclone المحلي.

## 3. أفكار قابلة للنقل (مرقمة)

1. **الـmeter كإشارة جوه السياق مش في الـUI** — المفهوم: بعد كل دور، سطر واحد فيه (turn، context/window، input/cached/output، cost، elapsed) بيتضاف كرسالة developer. ليه شغال: بيحوّل التكلفة/السياق من رقم في لوحة إدارة لرقم الموديل نفسه يقدر يتصرف عليه (يقصّر، يبطّل، يبلّغ). مش prompt patching — إضافة في آخر الرسائل، فالـprefix cache ثابت. التكلفة: **S**.
2. **Trace محتوى-معنون (content-addressed) لكل call** — JSONL فيه frame الطلب بالـhash، الـresponse (ok/latency/usage/status/error body)، وكل تعديل سياق. ليه شغال: بيغطّي أكبر جزء من فجوة الـobservability بأداة ملف واحدة بدون SDK، والـsha dedup بيخلّيه رخيص للاحتفاظ بكل call. التكلفة: **M** (محتاج namespacing بالـtenant + redaction).
3. **الـevals عبر adapter خارجي بدل runner داخلي** — `integrations/harbor.py` (`class FreehandAgent`، `run()/setup()/_poll_meta()`) بيغلّف الـharness لـrunner خارجي ويثبّت الإعدادات للمقارنة (سطر 76–87). ليه شغال: الفجوة عندنا "runner + judges مش معايرين"؛ الأرخص نعمل adapter ونستعمل runner جاهز بدل ما نبني واحد. التكلفة: **M**.
4. **fallback إجباري عند overflow بدل إنهاء الدور** — `run_turn` عند `context_length_exceeded` بيضغط مرة واحدة بـ`force=True` ويعيد المحاولة، وبعدها بس يرجّع `context_full` (1746–1752). الدرس: "الفشل النهائي" لازم يكون آخر خيار. التكلفة: **S** (عندنا compactor موجود).

## 4. التقاطع مع MaxP

**عندنا نفس الفكرة بالفعل**: prompt cache (بس بـTTL 300 ث في `base.py:94` — FreeHand بيعتمد على `prompt_cache_key` للـsession)؛ `ToolResultCompactor` + `stall_guard` (مقابل model-managed context)؛ `budget{dailyUsd,maxToolCallsPerRun}` (مقابل العدّاد الظاهر للموديل)؛ deny-list + approval fail-closed في `registry.py` (`WRITE_TOOL_NAMES:183`، `DIRECT_WRITE_TOOL_NAMES:260`، guard 299–322) مقابل `pre_bash` hook؛ `activity_logs` مقابل `calltrace`.
**ناقص عندنا**: (أ) إشارة تكلفة/سياق **جوه** السياق كل دور؛ (ب) trace per-call بالـhash والـusage والـlatency (فجوة #6)؛ (ج) evals runner — `evals.json` structure-checked بس (فجوة #1)؛ (د) عقد app binding/tenancy/approval — **مش موجود عندهم خالص**، وده اللي يخلّي harness بتاعهم مش قابل للنقل عندنا.

## 5. اللي ناخده فعلًا (1–3 + المكان المقترح)

1. **`[meter]` developer note لكل دور** في `apps/ai-service/src/pipeline/stages/skills_pipeline.py` (آخر الـloop، قبل `validate_reply`): `context X/window · in Y (cached Z) · out W · $C · T s` من عدّادات الـrun + `agent_budget`، من غير لمس الـsystem prompt (cache-safe). يقلّل الهدر ويكمّل `budget.dailyUsd` بإشارة استباقية بدل قتل الـrun بعد الفوات. **S**
2. **`call_trace` مصغّر في `apps/ai-service/src/observability/`**: JSONL لكل run، مع `companyId` و`agentSlug` و`model` و`promptHash`، وسطر request/response لكل call + `usage` + `latency` + `status` + `error_code`، retention 30 يوم، ويغذّي `activity_logs`. ده أرخص طريق لسد فجوة OTel: نفس الحقول بس بدون collector. **M**
3. **Adapter إيفالز في `apps/ai-service/src/evals/`**: `maxp_agent_adapter.py` يغلّف `process_task()` (base.py سطر 1001–1042) لـrunner خارجي، بدل بناء runner + judges داخليًا. **M**

## 6. اللي مانخدهوش + السبب

- **أداة bash واحدة + "no sandbox, no approval"**: `docs/security.md:3–11` بيقول صراحة "commands run as you… nothing asks first". عندنا هتشتغل كـservice user على بيانات كل الـtenants — يضرب tenant isolation وأكبر فجوة أمنية (ASI05) ويلغي بوابة الموافقات. رفض قاطع.
- **transcript.json يقدر الموديل يعدّله**: المحادثة عندنا مرجع تدقيق و`reply_policy` بيطلب evidence؛ سطح كتابة على التاريخ = حقن بيعدّل الـhistory ويكسر الـaudit. المقبول عندنا: أداة `context.prune` محدودة على نتائج أدوات مؤرشفة.
- **برومبت 200 كلمة بلا preset workflows/أدوات**: موديلاتنا الافتراضية ضعيفة (`support-agent/agent.json`: `"default": "deepseek-flash"`)، وورقتهم بتقول الترتيب بيتقلب على الأضعف (Codex 34.9% vs 29.2% على GPT-6 Sol؛ DeepSeek Harness 28.9% vs 23.8% على DeepSeek V4.1 Flash). عندنا كمان عربي + عقود أدوات Pydantic = value مش overhead.
- **أنيميشن `meter.py`**: TUI فقط؛ ناخد الرقم مش الرسمة.
- **الترخيص مش مانع**: MIT متوافق، بس لازم نقل `THIRD_PARTY_NOTICES` (compaction مأخوذ من pi-mono MIT) لو نسخنا كود.

## 7. الحكم: هل ده أفضل حل للفجوة؟

**REFERENCE** للـharness ككل، **ADAPT** لفكرتين بس (الميتر + الـcall trace). الأطروحة نفسها صحيحة ومُقاسة، بس الشروط اللي اشتغلت فيها (frontier model + coding task + بيئة موثوقة) مش شروط MaxP (موديلات أخف + commerce + multi-tenant + كتابة بموافقة). **البديل الأرخص/الأفضل للفجوة #6**: ترقية MS Agent Framework من 1.8.1 لـ1.27 وتشغيل instrumentation الـOTel GenAI اللي فيها (spans + `gen_ai.*` attributes) + span exporter لـ`activity_logs` — أرخص من بناء/بورت `calltrace` (M بدل L) وأقرب لمعيار السوق. وللفجوة #1: adapter لـrunner موجود أرخص من runner خاص. الثقة: **عالية** في قراءة الكود والحكم؛ متوسطة في نقل الأرقام (vendor-run benchmarks، صفر تكرار مستقل وقت التحليل).

## 8. الأدلة (ملفات/أسطر)

- `src/freehand/prompt.md` (7 أسطر، 199 كلمة — عدّ فعلي) + `README.md:31–36,124–153` (الأطروحة، "0.35K tokens and one tool").
- `src/freehand/runtime/agent.py:273–318` (`tool_specs`/`_tool_specs`: bash + timeout_s + `description` مطلوب)، `:1705–1879` (`run_turn`)، `:1872–1873` (حقن `status_line` كـnote)، `:1602–1608` (`status_line`)، `:1013–1054` (`load_transcript_if_edited`)، `:1002–1011` (`save_transcript`/last_good)، `:1635–1650` (`run` headless)، `:1746–1763` (overflow fallback + revert).
- `src/freehand/runtime/compaction.py:13` (`enabled: False` افتراضيًا) + `:1–6` (adapted from pi-mono).
- `src/freehand/runtime/calltrace.py:1–44` (`Trace` + `trace_dir` بره الشجرة).
- `src/freehand/hooks.py:1–14,25` (`pre_bash` بيبلوك ويرجّع السبب).
- `src/freehand/ui.py:165–209` (`edit_note`/`status_text`)، `src/freehand/meter.py:1–29` (بار الـTUI).
- `src/freehand/integrations/harbor.py:54–87,147` (adapter + pricing مثبّت)؛ `docs/benchmarks.md:17–24`.
- `docs/security.md:3–11,25–27` (no sandbox/no approval)؛ `docs/usage.md:96,375` (`/context` + "model decides what to keep").
- `tests/test_context_window.py:14–33,53–72,115–120` (سطر الحالة والـoverflow)؛ `tests/test_trust.py:25–31` (أداة واحدة).
- `pyproject.toml:12,26–29` (MIT + stdlib runtime 3.9)؛ `LICENSE:1–3`؛ GitHub `microsoft/FreeHand`: 10,572★ / 807 forks / created 2026-11-17 / pushed_at 2026-12-12 (API رجّع 403 → `ungh.cc`)، v0.1.5 في `CHANGELOG.md:9`.
- MaxP: `apps/backend/agents/support-agent/agent.json:6–9,26–39,50–67` (deepseek-flash + 12 أداة + ON_WRITE + budget)؛ `apps/ai-service/src/agents/base.py:94,1001–1050`؛ `apps/ai-service/src/tools/registry.py:183,260,299–322,347–361`؛ عدّ فعلي: 39 مجلد تحت `apps/backend/agents` (منها `blank`)، 43 module في `src/tools/definitions/`.
- arXiv:2612.02442 abstract (11 setting، 5 domains، 3 model families، reversal على الأضعف).
