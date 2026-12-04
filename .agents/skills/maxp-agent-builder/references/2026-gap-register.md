# سجل فجوات SOTA 2026 والقرارات المعلقة (Gap Register)

> مرجع تخطيطي. آخر تحديث: 2026-12-04 — مقارنة موثقة بمصادر أولية (تحقق ويب مباشر) بين نظام وكلاء MaxP وأحدث ممارسات بناء الوكلاء أواخر 2026. المصدر: جلسة مراجعة مهارة maxp-agent-builder.

## جدول الفجوات (مقارنة موثقة)

| # | المحور | ممارسة 2026 | حالة MaxP | الخطورة |
|:--|:---|:---|:---|:---|
| 1 | كتابة المهارات (Skills) | SKILL.md ≤500 سطر + مراجع on-demand بعمق مستوى واحد (Anthropic best practices) | الأساس الجديد ≤500 سطر + 4 مراجع — ✓ مطابق بعد إعادة الهيكلة 2026-12-04 | مُنجزة |
| 2 | هندسة الحارس (Harness) | ضغط السياق + ملاحظات دائمة + تقدم تدريجي + تحقق E2E (Anthropic 2025-11-26، OpenAI Codex harness 2026-02-04) | ✓ متوافق (compaction + working memory + todo + جلسات سحابية) | مُنجزة |
| 3 | تقييم الوكلاء | حكام LLM بمقاييس rubric لكل بعد + معايرة بشرية + محاكاة رحلات كاملة + عينات transcripts (Anthropic 2026-01-09) | ⚠️ `must_contain` نصي هش، لا محاكاة مجدولة، الحكام غير معايرين | P1 |
| 4 | الذاكرة | تجميع خلفي (sleep-time consolidation) + تحرير سياق آلي (Letta، Anthropic context editing) | ⚠️ ثلاث طبقات موجودة؛ لا تجميع خلفي مجدول | P2 |
| 5 | البروتوكولات | MCP spec 2026-07-28 (stateless، Tasks، tool search) تحت حماية Linux Foundation؛ A2A v1.0.1 | ⚠️ عميل MCP كمصدر مهارات فقط؛ لا A2A؛ الكتالوج الداخلي يغطي نفس دور tool search | P2 |
| 6 | الأمن | OWASP Agentic Top 10 (ASI01-ASI10)؛ الدفاع عن الحقن بطبقات: تمييز مخرجات الأدوات + تدفق معلومات (CaMeL) + sandbox | ⚠️ regex فقط + بوابة موافقات كحاجز أخير؛ لا sandbox للكود (يخفض ASI05) | P1 |
| 7 | الشفافية التنظيمية | EU AI Act المادة 50 نافذة 2026-08-02: إبلاغ المستخدم أنه يتفاعل مع AI عند أول تفاعل ما لم يكن واضحًا؛ ميتا تشدد على واتساب | 🔴 **قرار معلق (ز)**: قاعدة «إنكار البوت بفكاهة» عند السؤال المباشر — تنتهك اتجاه المادة 50 إذا سُئل صراحة | **P0** |
| 8 | المراقبة | OpenTelemetry GenAI semconv (حالة Development لكنها معيار المزودين؛ MS AF 1.25+ يصدر spans متوافقة) | ❌ لا OTel في ai-service؛ activity_logs فقط | P1 |
| 9 | الوكلاء طويلو المدى | checkpoints دائمة + استئناف + حالة موافقات حية عبر restarts (LangGraph PostgresSaver، MS AF Durable Extension، MCP Tasks) | ⚠️ جزئي: نموذج `Checkpoint` + `src/api/resume.py` موجودان؛ لا heartbeat/استئناف عام للجلسات | P1 |
| 10 | مستوى التفكير والتوجيه | effort منخفض للشات الحساس للزمن ومرتفع للمهام الإيجنتية + sweeps على evals الخاصة بك (Anthropic effort، OpenAI GPT-5.1 adaptive) | ✓ مضبوط end-to-end منذ نوفمبر؛ ينقصه sweep معايرة لكل دور | P2 |
| 11 | Microsoft Agent Framework | 1.26.0 (2026-11-13): Agent Harness، Agent Skills، middleware، OTel، checkpoints، DevUI، Python ≥3.11 | ⚠️ مثبت على 1.8.1 — ~14 إصدار فرعي خلف؛ الترقية تتطلب مرحلة (breaking changes) | P1 |
| 12 | HITL / UX | مقاطعة mid-flow (approve/edit/retry/escalate مع حفظ الحالة) + بث أحداث مكتوبة للواجهة (AG-UI) | ⚠️ بوابة الموافقات قوية؛ لا streaming/SSE لشات العملاء | P1 |

## القرارات المعلقة (بحاجة إلى قرار صريح)

### ز. قاعدة هوية العميل (P0 — الوحيدة المفتوحة)
- **الوضع الحالي:** المهارة (قبل 2026-12-04) تأمر الرد على «هل أنت بوت؟» بإنكار فكاهي، وقالب ياسمين يحظر أي وصف آلي حتى لو سُئل مباشرة.
- **التعارض:** EU AI Act Art. 50 (نافذ 2026-08-02) + سياسات ميتا المتشددة = إنكار صريح عند سؤال مباشر خطر امتثالي وتصاعدي (لقطات شاشة/شكاوى).
- **التوصية المسجلة:** الاحتفاظ بالاسم البشري والنبرة في التدفق الطبيعي (بلا إعلان غير مطلوب)، وعند السؤال المباشر أو الإصرار → إفصاح صادق مختصر ثم كمل الخدمة. يتطلب: تعديل SOUL القوالب الحية + مثال `bot_detection_probe` في evals.json + اختبارات العقد — **موجة منفصلة بموافقة صياغة مختار**.

### خطة ترقية Agent Framework 1.8.1 → 1.26.x (P1)
1. بيئة موازية + تجربة smoke على قالب واحد (store-manager).
2. ترحيل `agent-framework==1.26.0` مع Python ≥3.11 (venv الجهاز والإنتاج).
3. مراجعة [BREAKING] بين 1.8→1.26 (middleware، spans، skills API).
4. الاستفادة المباشرة: OTel GenAI spans + workflow checkpoints + Skills رسمية (مقابل مكتبتنا الداخلية).

### تقييمات (P1)
- استبدال الاعتماد على `must_contain` بحكام rubric لكل بعد مع خيار «Unknown» ومعايرة عينات بشرية.
- تشغيل مجدول (أسبوعي) لسيناريوهات `evals.json` ضد الموديل + محاكاة رحلات من `src/evals/customer_journey_eval.py` كـcron.

### أمن الحقن (P1)
- تمييز مخرجات الأدوات (marking/spotlighting) قبل دخولها السياق + قواعد تدفق معلومات على نمط CaMeL — مع إبقاء بوابة الموافقات حاجزًا أخيرًا.

### مراقبة (P1)
- تفعيل OTel GenAI spans في ai-service (سهل نسبيًا بعد ترقية الإطار — 1.25+ متوافق جاهز).

### Durable sessions (P1)
- بناء على نموذج `Checkpoint` الموجود: حفظ حالة الجلسة/الموافقات المعلقة واستئنافها بعد restarts.

### أخرى (P2)
- streaming/SSE لحالة الوكيل في الشات (نمط AG-UI).
- تجميع خلفي مجدول للذاكرة (sleep-time).
- MCP كمعيار صادر للتكاملات الخارجية (Tasks/Skills-over-MCP يقابلان cron والمهارات عندنا).

## مصادر (تاريخ التحقق 2026-12-04)
- PyPI `agent-framework` — أحدث إصدار 1.26.0 (تحقق مباشر، high confidence).
- artificialintelligenceact.eu/article/50 — نص المادة 50 + النفاذ 2026-08-02 (تحقق مباشر، high).
- Anthropic: Agent Skills best practices / Effective harnesses for long-running agents (2025-11-26) / Demystifying evals for AI agents (2026-01-09).
- OpenAI: Unlocking the Codex harness (2026-02-04).
- MCP spec + changelog 2026-07-28؛ Linux Foundation AAIF (2025-12-09)؛ A2A v1.0.0/v1.0.1.
- OWASP Agentic Top 10 (ASI01–ASI10)؛ CaMeL arXiv 2503.18813.
- OTel GenAI semantic conventions (Status: Development).
- LangGraph persistence docs؛ MS AF releases 1.25/1.26.
- غير مُتحقق: نص سياسة ميتا الرسمي لواتساب (ملخصات ثانوية فقط) — يؤكد قبل تنفيذ البند ز.
