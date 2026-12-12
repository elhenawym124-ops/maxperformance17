# ALT — التنسيق (Orchestration): ترقية MS Agent Framework vs هجرة LangGraph vs طبقة داخلية رقيقة

> **تاريخ التحقق:** 2026-12-12 · **المصادر:** كود `apps/ai-service` محليًا، عجلات PyPI الفعلية (`agent-framework-core` 1.8.1 و1.27.0 تم تنزيلهما وفكّهما ومقارنة سطح الـAPI)، GitHub repo page JSON (stargazerCount)، PyPI JSON، pypistats، `ungh.cc`، مستودعات منزّلة محليًا (`_agent-repos/langgraph` @1.3.3، `deepagents` @0.7.49، `FreeHand` @0.1.5)، و`@ag-ui/client` على npm.
> كل الأرقام لحظة الكتابة (2026-12-12). الملفات المُشار إليها بمسارات نسبية من جذر المستودع.
> **نطاق:** محور (أ) قرار الإطار، محور (ب) التنسيق الدائم خارجيًا، محور (ج) streaming/HITL، محور (د) harness/context. الحكم النهائي في §6، الخطة في §7، المرفوض في §8.

---

## 0. القرار الأهم (TL;DR)

**`best_for_maxp` = ترقية Microsoft Agent Framework 1.8.1 → 1.27.0، على `agent-framework-core` + إضافات محددة (لا حزمة `agent-framework` meta)، وليس هجرة إلى LangGraph، وليس بناء طبقة داخلية جديدة.**

السبب في سطر واحد: **سطح الـAPI الذي يستخدمه MaxP فعليًا لم يتغيّر بين 1.8.1 و1.27.0** (فحص آلي للعجلات: 256 تصديرًا → 331، والمُزال الوحيد `TodoInput` وغير مستخدم)، بينما 1.27 يضيف بالضبط الأشياء الناقصة في السجل: `ToolApprovalMiddleware` (موافقات حتمية)، `AgentLoopMiddleware`, `register_checkpoint_type`, `MiddlewareBundle`, native AG-UI endpoint, background agents, vector store. هجرة LangGraph = إعادة كتابة ~5k سطر pipeline + 48 ملف أدوات (25k سطر) + 170 ملف اختبار مقابل **صفر مكسب** على عزل tenants أو بوابة الموافقات.

| المحور | `best_for_maxp` | الثاني | المرفوض |
|:--|:--|:--|:--|
| (أ) الإطار | **ترقية AF → 1.27.0 (core فقط)** · 27–43h | البقاء على 1.8.1 + patch موضعي (صفر ساعات لكنه يترك 19 إصدارًا خلفك) | هجرة LangGraph · 210–320h · طبقة داخلية جديدة · 45–70h مهدورة |
| (ب) تنسيق دائم | **الموجود + heartbeat/sweeper على `ai.checkpoints`** · 12–20h | DBOS 3.7.0 (Postgres-native) لو احتجنا خارجيًا لاحقًا · 40–60h | Temporal · 120–200h + بنية تحتية · Inngest · SDK بايثون pre-1.0 |
| (ج) streaming/HITL | **AG-UI endpoint من `agent-framework-ag-ui` 1.8.2** · 24–40h | MS AF `run(stream=True)` + SSE يدوي = **الأرخص** · 16–24h | LangGraph stream modes (محجوب بالهجرة) · `process_task_streamed` الميتة |
| (د) harness/context | **بدائيات AF 1.27 منفردة (approval/loop/checkpoint registry)** · 20–32h | الإبقاء على الـharness الداخلي كما هو | deepagents 0.7.49 · FreeHand 0.1.5 = صفر تبنٍّ |

**تصحيح حاكم للبريف:** فجوة #8 الموصوفة بـ«1.8.1 يفتقد Agent Skills/middleware/OTel/checkpoints/DevUI» **غير صحيحة**. كل هذه موجودة في 1.8.1 أصلًا (تفصيل في §0.2). إذن الترقية **ليست** لامتلاك قدرة جديدة، بل لالتقاط إصلاحات وسد فجوة عمر الإصدار (6 أشهر / 19 إصدارًا) + البدائيات الجديدة. هذا يغيّر الحساب: الترقية صيانة، والهجرة إعادة بناء — والاثنان لا يُقارنان.

---

## 0.1 الحالة الفعلية للكود (مثبتة، 2026-12-12)

| بند | الواقع | الدليل |
|:--|:--|:--|
| الإطار | `agent-framework==1.8.1` (meta = `core[all]`، صدر 2026-06-09) | `apps/ai-service/pyproject.toml:42`، `uv.lock` (agent-framework 1.8.1 / core 1.8.1) |
| أحدث إصدار | **1.27.0** (2026-12-08)، وليس 1.26.0 | PyPI JSON + GitHub releases atom (`python-1.27.0`) |
| عمر التأخر | 19 إصدارًا minor في 6 أشهر (1.27 → 1.8.1) | cadence: 1.24 (10-30) · 1.25 (11-07) · 1.26 (11-13) · 1.27 (12-08) |
| pipeline | **4 مراحل** = `match_product_by_image → retrieve_knowledge → process_with_skills → validate_reply` (و`strip_answered_question` خطوة نهائية) | `src/agents/base.py:1067-1071`، `src/workflows/orchestration_flow.py:506-511` |
| تنفيذ المراحل | عبر AF Workflow حقيقي: `Executor` + `WorkflowBuilder` + `checkpoint_storage` + `workflow.run(checkpoint_id=, responses=)` | `src/pipeline/sdk_workflow.py:290-383` (326 سطرًا) |
| Checkpoints | جدول `ai.checkpoints` + `PostgresCheckpointStorage` (6 دوال Protocol) + `PipelineCheckpointer` | `src/db/models/checkpoint.py`، `src/workflows/postgres_checkpoint.py`، `src/pipeline/checkpointer.py` |
| Resume | موجود: `POST /resume` + 403 عبر tenants + انتهاء صلاحية 410 | `src/api/resume.py:63-...` |
| SSE | **غائب** عن مسار الشات: `StreamingResponse` واحدة فقط في `src/api/admin/self_review.py:127,162`؛ `process_task_streamed` موجودة بلا مستدعٍ إنتاجي (اختبارات فقط) | `rg StreamingResponse` |
| حجم السطح | 45 مهارة · 39 قالبًا · **184 اسم FunctionTool** في 48 ملفًا · 25,142 سطر أدوات · 170 ملف اختبار | عدّ على القرص |

## 0.2 تصحيحات مثبتة بالكود تنسف فرضية «1.26 يجيب الميزات»

فكّ عجلتي `agent-framework-core` 1.8.1 و1.27.0 ومقارنتهما ملفًا بملف:

| ادعاء البريف (فجوة #8) | الحقيقة في 1.8.1 | الحقيقة في 1.27.0 |
|:--|:--|:--|
| «Agent Skills غير موجود» | `_skills.py` موجود: `SkillsSource`, `MCPSkillsSource` (سطر 3599), `SkillsProvider`, `AggregatingSkillsSource` | `_skills.py` أكبر (5,463 سطرًا لـMCPSkillsSource) + `CachingSkillsSource`, `SkillsSourceContext`, `SkillScriptArgumentParser` |
| «middleware غير موجود» | `_middleware.py` كامل: `AgentMiddleware`, `FunctionMiddleware`, `ChatMiddleware`, `FunctionInvocationContext`, `call_next` | نفس السطح + `MiddlewareBundle`, `MiddlewareFailure`, `AgentLoopMiddleware`, `MessageInjectionMiddleware` **+ `ToolApprovalMiddleware` (جديد، `_harness/_tool_approval.py`)** |
| «OTel غير موجود» | `observability.py` بـ`enable_instrumentation` + `OBSERVABILITY_SETTINGS` (وهو مُستدعى فعلًا) | نفس الدالتين + معامل `enable_message_events` إضافي |
| «checkpoints غير موجودة» | `_workflows/_checkpoint.py`: `CheckpointStorage` Protocol + `InMemoryCheckpointStorage` + `FileCheckpointStorage` (وهي مستخدمة فعلًا) | نفس الست دوال حرفيًا + `register_checkpoint_type`, `CheckpointID`, `AgentExecutorCheckpointState` |
| «DevUI غير موجود» | `devui/` (شيم) + الحزمة `agent-framework-devui` **مثبتة في uv.lock** | `agent-framework-devui` 1.0.0b261208 |
| «Agent Harness غير موجود» | `_harness/` 7 ملفات + `create_harness_agent()` (`_harness/_agent.py:151`) | `_harness/` 10 ملفات: يُضيف `_loop.py`, `_tool_approval.py`, `_file_memory.py`؛ و`create_harness_agent` (سطر 312) بـ**40+ معاملًا** |

**الخلاصة:** فرق 1.8.1→1.27 هو **تعزيز وتوسيع** لا «ميزات غائبة». لذلك الترقية رخيصة، والهجرة بلا مبرر وظيفي.

## 0.3 تصحيحات أخرى تخص هذا المحور

1. **`agent-framework` meta = `core[all]`** وأنت مثبِّت 20+ حزمة تكامل بإصدارات beta/rc **متجمدة في مارس/مايو 2026** (`agent-framework-claude==1.0.0b260521`, `orchestrations==1.0.0rc2`, `devui==1.0.0b260311`, `ag-ui==1.0.0b260311`, `durabletask`, `hyperlight`, `mem0`, `purview`, `redis`…). هذا انحراف إصدارات (skew) قائم اليوم، والترقية إلى 1.27 **تُصلحه** أو تكشفه — وهي أهم سبب للترقية بعد الأمان.
2. **`mcp` هو الفخ الحقيقي:** `core[all]` في 1.27 يفرض **`mcp>=2.2.0,<3`** بينما MaxP يستورد `mcp.types` و`mcp.shared.exceptions` (3 استيرادات). الحل ليس تفاوضًا: التخلي عن حزمة الـmeta والتركيب على `agent-framework-core` + الإضافات المستخدمة فقط — حينها يبقى `mcp` على 1.x (الأساس `requires_dist` لـcore 1.27 لا يذكر `mcp` إطلاقًا).
3. **`agent_framework.anthropic.RawClaudeAgent` شيم كسول** (lazy re-export) في النسختين، يُحلّ من `agent-framework-claude` (لا يزال beta: 1.0.0b261112). الاستيراد غير محمي بـtry في `src/agents/support.py:4` و`src/workflows/support_flow.py:7` — لذا فهو حرج عند الترقية (يجب تثبيت الحزمة صراحةً).
4. **`MagenticBuilder` ليس في core** في النسختين؛ يأتي من `agent-framework-orchestrations` (المثبتة 1.0.0rc2 → الأحدث 1.4.2). تحققت: الصنف موجود في 1.4.2 (`_magentic.py:1418`) مع `.with_checkpointing()`. الاستخدام في MaxP رمزي (`src/workflows/magentic_orchestration.py`) خلف راية معطلة، لذا خطر الترقية صفر.
5. **`MCPSkillsSource` لم يُحذف** — موجود ومُصدَّر في 1.8.1 **و**1.27.0. الـadapter الاحتياطي في `src/agents/base.py:42-54` وتعليقه «removed in > X» **تشخيص خاطئ** ويمكن حذفه عند الترقية (تبسيط لا إصلاح).

---

## 1. القيود الحاكمة لأي قرار

1. **Python 3.12** (`requires-python = ">=3.12,<3.14"`) — كل المرشحين متوافقون (AF ≥3.11، LangGraph ≥3.11، deepagents ≥3.11، Temporal ≥3.11، DBOS ≥3.10).
2. **فريق صغير** — الميزانية بالساعات لا بالأشهر؛ أي خيار يستهلك >60h يحتاج مبررَ فجوة P0.
3. **ترحيل تدريجي بلا توقف** — لا يوجد نافذة صيانة؛ لازم canary + rollback بسطر واحد (تثبيت الإصدار).
4. **عزل tenants** — أي checkpoint/state/stream جديد لازم يبقى مربوطًا بـ`company_id` و403 عبر tenants، كما في `resume.py`.
5. **موافقات حتمية (deterministic)** — بوابة الموافقات الحالية (`ApprovalService` + `ai.approvals` + `request_key` idempotent) هي المرجع؛ لا نستبدلها بآلية إطار غير مفهومة العواقب.
6. **قانون MaxP:** لا مفاتيح AI في الملفات (من `public.ai_keys`)، لا prompt patching (كاش-سلامة)، deny-list هو الإنفاذ. أي إطار يفرض نمطًا يخالفها يُرفض.
7. **الترخيص:** MIT/Apache فقط — كل المرشحين MIT/PyPI متوافقون.

---

## 2. المحور (أ) — الإطار: كيف نغطي فجوة الإصدار بأقل سعر؟

### 2.1 المرشحون (مرتبون، بأرقام حقيقية)

| # | المرشح | إصدار/تاريخ | GitHub | تنزيلات/شهر (PyPI) | الحكم |
|:--|:--|:--|:--|:--|:--|
| 1 | **ترقية MS AF → 1.27.0** | 1.27.0 · 2026-12-08 | `microsoft/agent-framework` **310★** / 2,689 fork | `agent-framework` 155,525 · `agent-framework-anthropic` ~404k | **BEST** — سطح API متوافق، مكسب مباشر |
| 2 | البقاء 1.8.1 + patch محلي فقط | 1.8.1 · 2026-06-09 | — | — | مؤقت فقط: 19 إصدارًا خلفك + انحراف تكاملات قائم |
| 3 | هجرة LangGraph | 1.3.3 · 2026-12-12 | `langchain-ai/langgraph` **46,228★** / 8,031 fork | 63,756,862 | **مرفوض** (210–320h) |
| 4 | بناء طبقة داخلية رقيقة فوق الموجود | — | — | — | **مرفوض** — الطبقة موجودة أصلًا وتحتاج تقوية لا تكرارًا |

> ملاحظة حاسمة: **310 نجمة** لـAF مقابل 46k لـLangGraph. هذا يفسّر ضغط «هاجروا» لكنه ليس معيارًا هندسيًا: التكلفة المحسوبة هي التي تحكم. (`stargazerCount` من JSON صفحة GitHub نفسها، مؤكد عبر `ungh.cc` و`shields.io`.)

### 2.2 جدول القرار: ترقية vs هجرة (بالساعات والمعايير)

| المعيار | ترقية AF 1.8.1 → 1.27.0 | هجرة → LangGraph 1.3.3 | طبقة داخلية جديدة |
|:--|:--|:--|:--|
| **نقاط اللمس في الكود** | 5 ملفات: `pyproject.toml`, `postgres_checkpoint.py` (استيراد خاص), `base.py:42-54` (شيم), `orchestration_flow.py` (اختياري), `agent_runtime.py` (صفر تغيير) | 48 ملف أدوات + 25,142 سطر + 4 مراحل (≈5k سطر) + 170 ملف اختبار + `sdk_workflow.py` + `resume.py` + `approval_service.py` | نفس الموجود + سطح صيانة إضافي دائم |
| **توافق الـAPI (مثبت بالمقارنة الآلية)** | ✅ `WorkflowContext(Generic[OutT,W_OutT])` مطابق · `WorkflowBuilder.__init__` **مطابق حرفيًا** · `CheckpointStorage` نفس الست دوال · `Workflow.run(message,*,responses,checkpoint_id,checkpoint_storage)` سليم (+`tools` إضافي) · `Executor.on_checkpoint_save/restore` مطابق · `AgentMiddleware.process`/`FunctionInvocationContext` مطابق · 331 تصديرًا vs 256، **المُزال الوحيد `TodoInput` (0 استخدام عندنا)** | ❌ كل شيء جديد: `TypedDict` state، `StateGraph`, `Command(resume=)`, `postgres` checkpointer بثلاث جداول (`checkpoints`/`checkpoint_blobs`/`checkpoint_writes`) + `setup()` | — |
| **breaking changes الخطيرة علينا** | ثلاثة فقط وقابلة للاحتواء: (1) `core[all]` يفرض `mcp>=2.2,<3` ← نتجنبه بـcore-only؛ (2) `FileCheckpointStorage` يرفض المسارات المطلقة (لا نستخدمه)؛ (3) `declarative/foundry 2.0` (غير مستخدمين) | — (إعادة كتابة أصعب من breaking) | — |
| **ما نكسبه فعليًا** | `ToolApprovalMiddleware` (موافقات حتمية مع قواعد tool وtool+arguments وحالة persist) · `AgentLoopMiddleware` · `MessageInjectionMiddleware` · `register_checkpoint_type` (يُغني عن الاستيراد الخاص) · `MiddlewareBundle`/`MiddlewareFailure` · `background_agents`/`todos_remaining` · vector store (`BaseVectorStore`/`Filter`/`DistanceFunction`) · `JudgeVerdict` (للمحور evals) · `msgspec` للأداء | 8 stream modes + interrupts + durable checkpointer + `StateGraph` — لكن الثلاثة الأولى تُسدّ في AF بـ`run(stream=True)` + AG-UI + `ToolApprovalMiddleware` | صفر |
| **زمن التنفيذ** | **27–43h** (تفصيل §2.4) ≈ 3–5 أيام عمل مركزة | **210–320h** ≈ 6–9 أسابيع full-time؛ مع جسر أدوات ذكي (16–24h) تنزل إلى ~150–190h لكن يبقى النظامان معًا | 45–70h |
| **المخاطر** | متوسطة-منخفضة: انحراف التبعيات + `RawClaudeAgent` + `_checkpoint_encoding` الخاص | **عالية**: سلوك approvals/side-effects، `interrupt()` **يعيد تنفيذ العقدة من أولها** عند الاستئناف (خطر تكرار كتابات/LLM calls)، إعادة بناء الثقة في 170 اختبارًا | متوسطة: تفرّع دائم عن upstream |
| **عزل tenants** | ثابت: `ai.checkpoints.thread_id` + 403 موجودان | يجب إعادة إثباته (thread_id ليس tenantًا؛ تحتاج metadata + بوابة) | ثابت |
| **الموافقات الحتمية** | الجديدة تُغذّي البوابة القائمة ولا تستبدلها | `interrupt()` نموذج مختلف (exception + re-execution) → أخطر بند | ثابت |
| **قابلية التراجع** | سطر واحد: `agent-framework==1.8.1` | لا rollback بعد شحن (نظامان أو رجوع كامل) | سطر واحد |
| **حالة المجتمع/الصيانة** | 19 إصدارًا/6 أشهر، MIT، فريق مايكروسوفت، 155k تنزيل/شهر | 46k نجمة، 63.7M تنزيل/شهر، MIT — لكن ثمن الدخول = LangChain 1.4+ | — |

### 2.3 تفكيك تكلفة الهجرة إلى LangGraph (لماذا 210–320h)

| البند | الحجم | الساعات |
|:--|:--|:--|
| تعريفات الأدوات: إما إعادة كتابة أو جسر `FunctionTool → StructuredTool` | 48 ملفًا / 25,142 سطرًا / 184 أداة | جسر: 16–24h · إعادة كتابة: 60–100h |
| إعادة بناء الحالة: `PipelineContext` يحمل كائنات حيّة (session/agent/llm_client) — نفس المشكلة التي حُلّت عندنا بـ`PipelineWorkflowSnapshot`؛ في LangGraph تُكلَّف `TypedDict` + reducers + checkpointer | `src/pipeline/*` ≈5k سطر | 60–80h |
| دمج بوابة الموافقات + `/resume` + 403 | `approval_service.py` 348+ سطرًا، `resume.py`، `ai.approvals` | 40–60h |
| الاختبارات وإعادة المعايرة | 170 ملف اختبار | 40–60h |
| DDL جديد (`checkpoints`/`blobs`/`writes`) + cron pruning + ops/doc | — | 10–15h |
| **الإجمالي** | | **210–320h** (مع الجسر 150–190h + دَين معماري دائم) |

**سطر واحد يفصل:** فجوات #6/#7/#8/#9 التي تبرر الهجرة كلها إما مسدودة أصلًا (OTel موجود #6، resume موجود #7) أو تُسدّ داخل AF في ساعات (SSE #9، الإصدار #8). لا يوجد بند واحد يتطلب LangGraph.

### 2.4 تفكيك تكلفة الترقية (27–43h)

| المرحلة | العمل | الساعات |
|:--|:--|:--|
| A1 | فصل الاعتماديات: `agent-framework-core==1.27.0` + `agent-framework-openai==1.18.2` + `agent-framework-anthropic==1.0.0b261112` + `agent-framework-claude==1.0.0b261112` + `agent-framework-orchestrations==1.4.2`، وإزالة حزمة `agent-framework` meta (تحرير `mcp` من 2.x) | 3–5h |
| A2 | إصلاح السطح الخاص: استبدال `agent_framework._workflows._checkpoint_encoding` بـ`register_checkpoint_type` العام؛ حذف شيم `MCPSkillsSource` الميت؛ تثبيت `RawClaudeAgent` بصراحة | 8–12h |
| A3 | تشغيل 170 ملف اختبار + إصلاح التبعات (`msgspec`, `pyyaml`, `regex` تبعيات جديدة) | 10–16h |
| A4 | Canary على tenant `sofy` + إعادة `POST /chat` و`POST /resume` + قياس زمن أول خطوة p95 + rollback drill | 6–10h |

**شرط نجاح قابل للقياس:** نفس `pipeline_trace` ونفس ردود الـ87 سيناريو على قوالب الاختبار قبل/بعد على 1.8.1/1.27.

---

## 3. المحور (ب) — تنسيق دائم خارجيًا: هل نضيف Temporal/DBOS/Inngest؟

### 3.1 المرشحون وموقف الوضع الحالي

| # | المرشح | إصدار/تاريخ | GitHub | تنزيلات/شهر | موقفه أمام ما لدينا اليوم |
|:--|:--|:--|:--|:--|:--|
| 1 | **الموجود + heartbeat/sweeper** (AF workflows + `ai.checkpoints` + `PipelineCheckpointer` + RQ workers) | 1.27.0 / داخلي | — | — | **BEST**: الديمومة قائمة؛ الناقص (فجوة #7) هو أعمدة `status/stage/company_id/updated_at` + فهرس + مهمة كنّاس + استئناف عام. 12–20h |
| 2 | **DBOS Transact** | `dbos` 3.7.0 · 2026-11-24 | `dbos-inc/dbos-transact-py` 1,740★ | 5,375,363 | الأنسب كخارجي إن لزم: ديمومة Postgres-native (بدون سيرفر)، MIT، decorators + queues + scheduled. لكنه يضاعف `ai.checkpoints` ويشترط idempotency للخطوات. 40–60h |
| 3 | **Temporal** | `temporalio` 1.38.0 · 2026-12-09 | `temporalio/sdk-python` 1,269★ | 49,972,666 | مبالغة الآن: سيرفر + namespace + workers + قيود حتمية على كل نشاط؛ لا يوجد Temporal في `docker-compose.yml` (خدمتان فقط: ai-service + postgres). 120–200h + بنية تحتية |
| 4 | **Inngest** | `inngest` 0.5.20 · 2026-11-02 | `inngest/inngest-py` 223★ | 1,488,587 | **مرفوض**: SDK بايثون pre-1.0 (0.5.x)، JS-first، يضيف SaaS/خدمة جديدة، والفريق صغير |
| 5 | *(ملحق)* AF `agent-framework-durabletask` | 1.0.0 · 2026-11-09 | — | — | موجود في uv.lock؛ لكنه مرتبط بـAzure Durable Functions/Task → قفل سحابي. لا |

### 3.2 جدول الحكم

| المعيار | الموجود+heartbeat | DBOS | Temporal | Inngest |
|:--|:--|:--|:--|:--|
| بنية تحتية جديدة | **صفر** | صفر (Postgres قائم) | سيرفر + UI + workers | خدمة/SaaS |
| عزل tenants | `thread_id`+`company_id` (يُضاف عمود) | يحتاج إضافته | يحتاج إضافته | يحتاج إضافته |
| التوافق مع 4 مراحل قائمة | **مباشر** (نفس الـcheckpoints) | يحتاج تغليف كل مرحلة بخطوة idempotent | إعادة كتابة دلالات التنفيذ | مشابه |
| زمن الاستئناف بعد انهيار | فوري (load latest) | فوري | فوري | فوري |
| الأسابيع | **0.5** | 1.5–2 | 3–5 | 1.5–2.5 |
| الحكم | ✅ | احتياطي مستقبلي | ❌ | ❌ |

**ملاحظة صادقة:** الموجود لا يعالج *long human waits* (موافقة قد تنتظر 7 أيام) — لكن `POST /resume` في MaxP يفكّ الموافقة عبر قاعدة البيانات لا عبر عملية حيّة، فما يحتاج ديمومة هو "الخطوة الطويلة"، وMaxP مراحلها ثوانٍ إلى دقائق. إدخال محرّك تنسيق خارجي لالتقاط انتظار موافقة هو حل لمشكلة غير موجودة.

---

## 4. المحور (ج) — streaming/HITL: الأرخص لسد فجوة SSE

### 4.1 المرشحون

| # | المرشح | إصدار/حزمة | GitHub | الأثر | الساعات |
|:--|:--|:--|:--|:--|:--|
| 1 | **AG-UI endpoint** (`agent-framework-ag-ui` + `@ag-ui/client`) | 1.8.2 · 2026-12-08 · npm client 1.0.5 | `ag-ui-protocol/ag-ui` 22,853★ · `ag-ui-protocol` 1.0.0 | `add_agent_framework_fastapi_endpoint(app, workflow, path=..., checkpoint_storage=..., authorization_scope_resolver=..., detached_runs=True)` → SSE + keepalive 15s + snapshots + استئناف من checkpoint + عزل owner للـcheckpoints (PermissionError) + approval lifecycle جاهز | **24–40h** |
| 2 | **MS AF streaming + SSE يدوي** | `Workflow.run(stream=True) -> ResponseStream[WorkflowEvent, WorkflowRunResult]` (موجود في 1.8.1 و1.27) | — | `StreamingResponse` + مولّد أحداث + `checkpoint_id` في الاستئناف. الأرخص بلا اعتماديات جديدة، لكنك تملك البروتوكول والعميل | **16–24h** |
| 3 | `process_task_streamed` الميتة + `sse-starlette` | `process_task_streamed` في `src/agents/base.py:1269` بلا مستدعٍ | — | إحياء مسار ميت فوق FastAPI؛ لا أحداث لكل مرحلة (تسلسل نصي فقط) ولا resume ولا snapshots | 20–30h |
| 4 | LangGraph stream modes | 1.3.3 | 46,228★ | 8 أوضاع (`values/updates/messages/custom/tasks/checkpoints/debug/tools`) — الأفضل تقنيًا، لكنه **محجوب بهجرة المحور (أ)** | جزء من 210–320h |

### 4.2 لماذا AG-UI هو `best_for_maxp` رغم أنه ليس الأرخص ساعات

1. **موجود في uv.lock أصلًا** (`agent-framework-ag-ui==1.0.0b260311`) — الترقية إلى 1.8.2 تحديث سطر، لا دخول تقنية.
2. **`checkpoint_storage` مقبول كمعامل** — أي أن `PostgresCheckpointStorage` عندنا (بعد تحويله لحامل `sessionmaker` بدل session حيّة) يخدمه مباشرة، وكل superstep يصير checkpoint → يعطي **استئنافًا عامًا + heartbeat** (فجوة #7) مجانًا تقريبًا.
3. **`authorization_scope_resolver` + `_OwnedWorkflowCheckpointStorage`** = عزل مستأجرين مبني بالتصميم: `load` يرفع `PermissionError` لو الـcheckpoint ليس لمالك الطلب — يطابق 403 في `resume.py`.
4. **`detached_runs=True`** + snapshots = runs طويلة تصمد لقطع الاتصال (أهم من token streaming في محادثات واتساب/ماسنجر).
5. **`_approval_lifecycle.py`/`_approval_execution.py`** جاهزة = HITL مندسك، وهي الفجوة #9 الفعلية (لا مجرد SSE).
6. الفرونت إند: `@ag-ui/client` 1.0.5 (React/TS) → لا بروتوكول نطبعه.

**الاستثناء الوحيد المقبول:** لو كان التسليم أسبوعًا واحدًا، نفّذ #2 (16–24h) الآن، وأجّل AG-UI. عندها لا تبنِ بروتوكولًا خاصًا — استخدم أحداث `workflow.run(stream=True)` كما هي لتسهيل الالتقاط لاحقًا.

### 4.3 تكلفة AG-UI الفعلية

| بند | ساعات |
|:--|:--|
| `CheckpointStorage` بلا `AsyncSession` حيّة (مصنع جلسات + scoping) | 6–10h |
| `authorization_scope_resolver` من توكن الخدمة (`company_id`) + dependencies | 3–4h |
| محوّل `AGUIRequest → PipelineWorkflowSnapshot` + ربط الرد | 8–12h |
| تركيب endpoint + keepalive + detached_runs + اختبارات معاودة الاتصال | 4–6h |
| دمج عميل `@ag-ui/client` في الواجهة | 3–8h |
| **الإجمالي** | **24–40h** |

---

## 5. المحور (د) — harness/context: ما يستحق النقل وما هو overhead؟

### 5.1 المرشحون

| # | المرشح | إصدار/تاريخ | GitHub | تنزيلات/شهر | حجم الأثر | الحكم |
|:--|:--|:--|:--|:--|:--|:--|
| 1 | **بدائيات MS AF 1.27 منفردة** (`ToolApprovalMiddleware`, `AgentLoopMiddleware`, `MessageInjectionMiddleware`, `register_checkpoint_type`, `background_agents`, `FileMemoryProvider` اختياريًا) | 1.27.0 · 2026-12-08 | 310★ | 155,525 | 20–32h | **BEST** — نفس الإطار، صفر اعتماديات |
| 2 | **`create_harness_agent()` كاملًا** | 1.27.0 | 310★ | — | 8–16h للتفعيل، لكنه يملك قرارات compaction/loop/prompt | **لا** — يتصادم مع `reply_policy.py` (530 سطرًا) والحُرس وقانون الكاش |
| 3 | **deepagents** | 0.7.49 · 2026-12-10 | `langchain-ai/deepagents` **31,961★** | 11,253,351 | تبنّي = `langchain>=1.6` + `langgraph` + `langchain-core` → 120h+ لإعادة تأهيل | **لا** — جرّد الأنماط فقط |
| 4 | **FreeHand** | 0.1.5 · 2026-12-09 | `microsoft/FreeHand` **10,572★** | — | macOS/Linux فقط، alpha، **بلا sandbox**، أداة `bash` واحدة، transcript يعدّله الموديل | **لا** — غير قابل للتركيب في خدمة multi-tenant |

### 5.2 ما يستحق النقل فعلًا (وقيمته عندنا)

| النمط | المصدر | القيمة عند MaxP | الساعات |
|:--|:--|:--|:--|
| `ToolApprovalMiddleware` + `ToolApprovalRule` (scope: tool / tool+arguments) | AF 1.27 `_harness/_tool_approval.py:378` | يجعل `humanApproval` **مُنفَّذًا** دون كسر `ApprovalService` (يُصدر طلب موافقة؛ التنفيذ يبقى عندنا) | 10–14h |
| `FunctionMiddleware` **deny-list** قبل الاستدعاء | AF (السطح موجود في 1.8.1) | يُنفّذ `forbiddenTools` أخيرًا (اليوم allow-list فقط؛ `_FACTS.md` بند 5) | 4–6h |
| `AgentLoopMiddleware` + `MiddlewareFailure` | AF 1.27 | ‏`maxRounds`/`maxToolCallsPerRun` تصير في الإطار لا في `stall_guard.py` وحدها | 4–6h |
| ميزانية `dailyUsd` كـfunction middleware (عداد JSONB في `ai`) | MaxP + `FunctionInvocationContext` | إغلاق «`dailyUsd` زينة» (37/39 قالبًا) | 6–8h |
| `register_checkpoint_type` بدل الاستيراد الخاص | AF 1.27 | يحرّرنا من `_checkpoint_encoding` الخاص ويؤمّن الترقيات القادمة | 3–4h |
| `_message_eviction` / `_tool_disclosure` / `permissions.py` (كأفكار) | deepagents | تحسين compactor وprogressive exposure بلا تبعية | 4–6h (لاحقًا) |
| «model-owned context» (transcript قابل للتحرير) | FreeHand `src/freehand/prompt.md` | **غير قابل للنقل**: يخالف cache-safe prompt + لا يصلح لـRTL/عربي/أدوات مُدقّقة | 0 |

**الخلاصة (د):** كل ما يستحق النقل هو **بدائيات داخل AF 1.27**؛ الـharness الخارجي كله overhead. `create_harness_agent` نفسه 40+ معاملًا يعني أنه يملك compaction وloop وprompt — وهذا بالضبط ما نملكه ولا نريد تسليمه.

---

## 6. القرار النهائي — `best_for_maxp` لكل محور

### 6.1 المحور (أ) — الإطار

> **ترقية `agent-framework` 1.8.1 → 1.27.0 على `agent-framework-core` فقط، في تدفّق ترحيل تدريجي على 3 موجات، بلا هجرة LangGraph وبلا طبقة داخلية.**

الأسباب الخمسة الحاكمة:
1. سطح API مستقر (فحص عجلتين): لا تغيير في أي signature يستخدمه MaxP؛ المُزال الوحيد `TodoInput` بصفر استخدام.
2. المكسب مباشر لحاجات مسجّلة: موافقات حتمية (فجوة `humanApproval`)، deny-list، checkpoint registry، OTel message events.
3. التكلفة 27–43h مقابل 210–320h، وقابلية التراجع سطر واحد.
4. نُنهي انحرافًا قائمًا بالفعاليوم: تكاملات beta/rc قديمة (مارس/مايو) تحت core 1.8.1.
5. لا فجوة واحدة متبقية تبرر LangGraph بعد 1.27 + AG-UI.

### 6.2 المحور (ب) — التنسيق الدائم

> **نبقى على الـcheckpoints في Postgres + MS AF workflows، ونضيف `status/stage/company_id/updated_at` + فهرسًا + مهمة كنّاس heartbeat + endpoint استئناف عام. لا Temporal، لا Inngest، لا DBOS الآن.**

### 6.3 المحور (ج) — streaming/HITL

> **AG-UI عبر `add_agent_framework_fastapi_endpoint` هو `best_for_maxp`؛ و`Workflow.run(stream=True)` + SSE يدوي هو البديل الأرخص (16–24h) لو ضاق الوقت.**

### 6.4 المحور (د) — harness/context

> **بدائيات AF 1.27 فقط (approval + loop + deny-list + budget + checkpoint registry). لا deepagents، لا FreeHand، ولا `create_harness_agent` كاملًا.**

### 6.5 القرار الواحد الأهم في التقرير

**ترقية الإطار — اليوم.** ليست تحسينًا تجميليًا: هي الفارق بين «تقنيًا متأخر 19 إصدارًا على إطار مثبَّت بإصدار دقيق» و«على الإصدار الحالي مع بدائيات الموافقات الحتمية التي تُغلق ثلاث فجوات مسجّلة (موافقات، deny-list، ميزانية)». كل ما بعدها (SSE، heartbeat، evals) يصبح بناءً على أساس متين، وهي الشرط المسبق لأي عمل لاحق. **قرار الهجرة إلى LangGraph يجب أن يُغلَق نهائيًا الآن** — إبقاؤه مفتوحًا يستهلك كل sprint قرارًا.

---

## 7. خطة التنفيذ بمراحل زمنية

> الإجمالي ≈ **87–137 ساعة** عمل (منها **27–43h** للموجة 1 فقط؛ و73–115h لو اخترت مسار SSE الأرخص في الموجة 3) على **3–4 أسابيع** لشخص واحد بدوام جزئي. كل موجة قابلة للشحن منفصلة، والموجة 1 هي الوحيدة التي لا تُؤجَّل.

### الموجة 0 — إعداد وتحوط (يوم 1، 4–6h)
- فرع `chore/af-1.27`؛ تثبيت خط أساس: تشغيل 170 اختبارًا، تسجيل ردود الـ87 سيناريو على tenant `sofy`، قياس p95 لـ`/chat` و`/resume`.
- **بوابة قبول:** كل الاختبارات خضراء قبل اللمس.
- **تراجع:** `git revert` (لا تثبيت إصدار بعد).

### الموجة 1 — الترقية (A1→A3) (أيام 2–4، 21–33h)
1. `apps/ai-service/pyproject.toml`: استبدال `agent-framework==1.8.1` بـ`agent-framework-core==1.27.0` + `-openai==1.18.2` + `-anthropic==1.0.0b261112` + `-claude==1.0.0b261112` + `-orchestrations==1.4.2`؛ إعادة `uv lock`. **شرط:** `mcp` يبقى `<2`.
2. `src/workflows/postgres_checkpoint.py`: `register_checkpoint_type` بدل الاستيراد الخاص `agent_framework._workflows._checkpoint_encoding`.
3. `src/agents/base.py:42-54`: حذف شيم `MCPSkillsSource`.
4. `src/workflows/magentic_orchestration.py`: التحقق من `MagenticBuilder` على 1.4.2 (موجود، مع `.with_checkpointing()`).
5. تشغيل 170 اختبارًا + إصلاح التبعات (`msgspec`/`pyyaml`/`regex`).
- **بوابة قبول:** نفس ردود الـ87 سيناريو حرفيًا + صفر استيرادات خاصة (`grep _workflows\._`) + `pip check` نظيف.
- **تراجع:** إرجاع `pyproject` + `uv.lock` (دقيقة واحدة).

### الموجة 2 — كشف القيمة: إنفاذ الموافقات/المنع/الميزانية (أيام 5–7، 20–32h)
- `src/agents/middleware.py`: إضافة `ToolApprovalMiddleware` + function middleware deny-list (`forbiddenTools`) + عدّاد `dailyUsd` (JSONB، خصم ذري) — كلها تُغذّي `ApprovalService` القائم لا تستبدله.
- **إصلاح بالمناسبة (خارج نطاق الترقية لكنه ثغرة مثبتة):** `src/services/approval_service.py:330-347` ينادي `tool.func` مباشرة دون `is_app_active`/`allowed_tools` → الموافقة وحدها تتجاوز الترخيص. أضف إعادة فحص الترخيص داخل `_execute_action` (3–4h). *هذا الإصلاح لا يأتي من الترقية.*
- **بوابة قبول:** اختبارات: أداة ممنوعة لا تُستدعى ولو كانت في allow-list (fail-closed)؛ موافقة معلّقة تُنتج draft idempotent؛ تجاوز `dailyUsd` يُرفض برسالة عربية؛ tenant `sofy` فقط.
- **تراجع:** الرايات (`settings.forbidden_tools_enforce`, `settings.human_approval_enforce`) = قابلة للإسقاط فورًا.

### الموجة 3 — SSE/HITL (أيام 8–12، 24–40h، أو 16–24h بالمسار اليدوي)
- `src/workflows/postgres_checkpoint.py`: حامل `sessionmaker` + scoping بـ`company_id` (عمود جديد + فهرس `(company_id, created_at DESC)`).
- `src/api/stream.py` جديد: `AgentFrameworkWorkflow(workflow_factory=..., checkpoint_storage=...)` + `add_agent_framework_fastapi_endpoint(app, ..., path="/chat/stream", authorization_scope_resolver=resolver, detached_runs=True, keepalive_seconds=15)`.
- الواجهة: `@ag-ui/client@1.0.5` + مؤشر مراحل (visual_match → knowledge → skills → validate).
- **بوابة قبول:** Playwright على 390px وdesktop: بث فعلي، معاودة اتصال بعد قطع، استئناف بعد reload، محاولة قراءة checkpoint تينانت آخر = 403/PermissionError، صفر أخطاء console.
- **تراجع:** حذف `include_router` (سطر واحد) — `/chat` القديم يعمل كما هو.

### الموجة 4 — ديمومة عامة/heartbeat (أيام 13–14، 12–20h)
- migration: `ai.checkpoints` += `status`, `stage`, `company_id`, `updated_at`؛ فهرس جزئي على `status='running'`؛ مهمة كنّاس في `src/workers/main.py` تستأنف/تُوسم المعلّقة؛ `POST /resume/thread` عام.
- **بوابة قبول:** قتل العملية في منتصف مرحلة ثم إعادة التشغيل → لا فقدان ولا تكرار (بـ`request_key`).

---

## 8. ما لا نأخذه، ولماذا (حاسم)

| مرفوض | لماذا بالضبط |
|:--|:--|
| **هجرة LangGraph 1.3.3** | 210–320h مقابل صفر فجوة غير مسدودة أصلًا؛ `interrupt()` يعيد تنفيذ العقدة من أولها (خطر كتابات مكررة)؛ 3 جداول checkpoint جديدة تلغي `ai.checkpoints`؛ يجرّ `langchain-core>=1.4.7` كتبعية كبيرة على خدمة صغيرة. **يُغلق القرار.** |
| **الانتظار على 1.8.1** | 19 إصدارًا خلفك، وتكاملات beta مجمّدة من مارس/مايو، وأي إصلاح أمني في الإطار لا يصلك. صفر ساعات الآن = دَين إجباري لاحقًا بسعر أعلى. |
| **طبقة داخلية رقيقة جديدة** | الموجود هو الطبقة: `sdk_workflow.py` + `postgres_checkpoint.py` + `checkpointer.py`. المشكلة نقص أعمدة واختبارات، لا نقص تجريد. |
| **`create_harness_agent()` كاملًا** | 40+ معاملًا تملك compaction/loop/prompt → تصادم مباشر مع `reply_policy.py` (530 سطرًا) و`hooks.py` (473) وقانون كاش البرومبت (300s) وتوزيع `thinking_level`. |
| **deepagents 0.7.49** | يجرّ `langchain>=1.6` + `langgraph`؛ قيمته (filesystem/subagents/summarization/skills) مكرّرة عندنا بـ`compactor.py`+`working_memory`+`skills`؛ 31,961 نجمة لا تغيّر تكلفة 120h+. نأخذ **أفكارًا** فقط. |
| **FreeHand 0.1.5** | macOS/Linux فقط، alpha، بلا sandbox، أداة `bash` واحدة، وprompt من 170 كلمة يسلّم إدارة السياق للموديل → يخالف typed tools + approvals + cache-safe + عزل tenants. صفر نقل. |
| **Temporal 1.38.0** | بنية تحتية كاملة (سيرفر/namespace/workers) + حتمية صارمة على كل نشاط، لمشكلة (انتظار موافقة) لا تحتاج محرّك تنسيق أصلًا. 120–200h. |
| **Inngest 0.5.20** | SDK بايثون pre-1.0 + منصة خارجية = أقل سطح ثقة/أعلى مخاطرة من فريقه. |
| **AF durabletask** | ربط Azure Durable Functions/Task؛ لا يوجد سحابة مايكروسوفت تحت الخدمة اليوم. |
| **إحياء `process_task_streamed` + `sse-starlette`** | مسار ميت بمخرجات نصية فقط، لا أحداث مراحل ولا resume ولا snapshots — تكلفة مماثلة لـAF streaming بمخرجات أسوأ. |

---

## 9. المخاطر والبوابات

| خطر | الاحتمال | الأثر | التخفيف |
|:--|:--|:--|:--|
| `mcp` يقفز إلى 2.x بسبب `core[all]` | مرتفع إن استخدمت الـmeta | اختراق `mcp.types`/`mcp.shared` | **إلزامي**: `agent-framework-core` لا `agent-framework`؛ والتحقق في CI أن `mcp<2` |
| `RawClaudeAgent` لا يُحلّ | متوسط | انهيار استيراد `support.py` | تثبيت `agent-framework-claude==1.0.0b261112` صراحةً + استيراد محمي بـtry يعطي error عربي واضح |
| `_checkpoint_encoding` الخاص يتغيّر لاحقًا | متوسط | كسر serialization للـcheckpoints | الانتقال إلى `register_checkpoint_type` في الموجة 1 (ليس مؤجلًا) |
| اختلاف سلوك `validate_reply`/الأدوات بعد الترقية | متوسط | ردود مختلفة (87 سيناريو) | خط الأساس في الموجة 0 + diff حرفي قبل/بعد؛ أي فرق = بوابة فاشلة |
| ثغرة `_execute_action` (منح ترخيص) | **مؤكد** | تنفيذ أداة بلا `is_app_active` | إصلاح في الموجة 2 (3–4h) — مستقل عن الترقية |
| AG-UI يتطلب `CheckpointStorage` بلا session حيّة | مؤكد | 6–10h إعادة هيكلة | مخطط في الموجة 3؛ لا يمسّ `/chat` القائم |
| تعارض مع وكلاء آخرين على نفس الملفات | مرتفع (بيئة متعددة الوكلاء) | تضارب | قفل نطاق: `apps/ai-service/**` + `pyproject/uv.lock` + هذا الملف فقط |

**بوابات لا تُكسر:** (1) بعد كل موجة: `pytest apps/ai-service/tests -q` أخضر + `ruff` + `mypy` على الملفات المعدّلة؛ (2) tenant الاختبار `sofy` فقط؛ (3) أي كتابة/موافقة تُختبر مرتين لنفس `request_key` (idempotency)؛ (4) لا مفاتيح في الملفات.

---

## 10. الأدلة والأرقام (لحظة 2026-12-12)

### 10.1 الإصدارات (PyPI JSON)
| حزمة | أحدث | تاريخ النشر |
|:--|:--|:--|
| `agent-framework` / `agent-framework-core` | **1.27.0** | 2026-12-08 |
| `agent-framework-ag-ui` | 1.8.2 | 2026-12-08 |
| `agent-framework-orchestrations` | 1.4.2 | 2026-11-07 |
| `agent-framework-claude` / `-anthropic` | 1.0.0b261112 | 2026-11-12 |
| `agent-framework-openai` | 1.18.2 | 2026-11-12 |
| `mcp` | 2.3.0 | 2026-10-02 |
| `langgraph` | 1.3.3 | 2026-12-12 |
| `langgraph-checkpoint-postgres` | 3.3.0 | 2026-12-10 |
| `deepagents` | 0.7.49 | 2026-12-10 |
| `freehand-ai` | 0.1.5 | 2026-12-09 |
| `temporalio` | 1.38.0 | 2026-12-09 |
| `dbos` | 3.7.0 | 2026-11-24 |
| `inngest` | 0.5.20 | 2026-11-02 |
| `ag-ui-protocol` | 1.0.0 | 2026-09-17 |
| `@ag-ui/client` (npm) | 1.0.5 | — |

### 10.2 المجتمع (GitHub page JSON + ungh + shields، متقاطعة)
| مستودع | ★ | forks |
|:--|:--|:--|
| `microsoft/agent-framework` | 310 | 2,689 |
| `langchain-ai/langgraph` | 46,228 | 8,031 |
| `langchain-ai/deepagents` | 31,961 | 4,541 |
| `ag-ui-protocol/ag-ui` | 22,853 | 2,026 |
| `microsoft/FreeHand` | 10,572 | 807 |
| `dbos-inc/dbos-transact-py` | 1,740 | 140 |
| `temporalio/sdk-python` | 1,269 | 322 |
| `inngest/inngest-py` | 223 | 38 |

### 10.3 تنزيلات PyPI (آخر 30 يومًا، pypistats)
`langgraph` 63,756,862 · `temporalio` 49,972,666 · `deepagents` 11,253,351 · `dbos` 5,375,363 · `inngest` 1,488,587 · **`agent-framework` 155,525** · `agent-framework-anthropic` 404,289 (شهريًا) · `ag-ui-protocol` 10,082,838.

### 10.4 أدلة الـAPI (مقارنة عجلتين فعليتين)
- تنزيل وفك `agent_framework_core-1.8.1` (471,445 بايت) و`-1.27.0` (898,609 بايت).
- صادرات `__init__`: **256 → 331**؛ المُزال الوحيد `TodoInput`.
- إضافات تخصنا: `ToolApprovalMiddleware`, `ToolApprovalRule`, `ToolApprovalRuleCallback`, `create_always_approve_tool_response`, `AgentLoopMiddleware`, `MessageInjectionMiddleware`, `MiddlewareBundle`, `MiddlewareFailure`, `register_checkpoint_type`, `CheckpointID`, `CachingSkillsSource`, `SkillsSourceContext`, `BaseVectorStore`/`Filter`/`DistanceFunction`, `JudgeVerdict`, `background_tasks_running`, `todos_remaining`, `FileMemoryProvider`, `SessionStore`.
- مطابقات حرفية: `class WorkflowContext(Generic[OutT, W_OutT])` · `WorkflowBuilder.__init__(max_iterations, name, description, *, start_executor, checkpoint_storage, output_from, intermediate_output_from, output_executors)` · `CheckpointStorage` Protocol (save/load/list_checkpoints/delete/get_latest/list_checkpoint_ids) · `Workflow.run(message, *, responses, checkpoint_id, checkpoint_storage, function_invocation_kwargs, client_kwargs)` (+`tools` فقط) · `Executor.on_checkpoint_save/on_checkpoint_restore` · `enable_instrumentation(*, enable_sensitive_data, force)` (+`enable_message_events` فقط) · `MCPSkillsSource` **موجود في النسختين** · `MagenticBuilder` خارج core في النسختين (orchestrations 1.4.2 يحويه: `_magentic.py:1418`).
- تبعيات core الأساسية 1.27 (بلا extras): `msgspec`, `typing-extensions`, `pydantic`, `python-dotenv`, `opentelemetry-api`, `pyyaml`, `regex` — **لا `mcp`**.
- `core[all]` 1.27 يفرض `mcp>=2.2.0,<3` + `declarative>=2.0` + `foundry>=2.0` + 27 حزمة تكامل أخرى → سبب التخلي عن الـmeta.

### 10.5 أدلة MaxP (كود)
- `apps/ai-service/pyproject.toml:42` · `apps/ai-service/uv.lock` (agent-framework 1.8.1 صدر 2026-06-09).
- `src/agents/base.py:1067-1071` (4 مراحل) · `src/pipeline/sdk_workflow.py:290-383` · `src/workflows/postgres_checkpoint.py` · `src/pipeline/checkpointer.py`.
- `src/db/models/checkpoint.py`: PK `(thread_id, checkpoint_id)`، `state JSONB`، `created_at` فقط — **لا `status`/`stage`/`company_id`/`updated_at`** → لا يمكن سؤال «ما التشغيلات المعلّقة؟» في SQL (لهذا `get_latest` يمرّ على كل الصفوف في بايثون: `postgres_checkpoint.py:66-80`).
- `src/api/resume.py` (403 عبر tenants + 410 منتهية الصلاحية).
- `src/agents/support.py:4` و`src/workflows/support_flow.py:7` (`RawClaudeAgent` بلا حماية try).
- `src/agents/base.py:42-54` (شيم MCPSkillsSource وتعليق خاطئ).
- `src/observability/agent_runtime.py` (توافق كامل مع 1.27).
- `src/services/approval_service.py:330-347` (تنفيذ `tool.func` بلا `is_app_active`/`allowed_tools`).
- `docker-compose.yml`: خدمتان فقط (`maxp-ai-service`, `postgres`) → لا محرّك تنسيق قائم.
- `StreamingResponse` واحدة في `src/api/admin/self_review.py:127,162` → لا SSE على مسار الشات.

---

## 11. المراجع الخارجية
- Microsoft Agent Framework releases (python-1.27.0 / 1.26.0): https://github.com/microsoft/agent-framework/releases
- Agent Framework على PyPI: https://pypi.org/project/agent-framework/
- AG-UI Protocol: https://github.com/ag-ui-protocol/ag-ui
- LangGraph: https://github.com/langchain-ai/langgraph (تعليمات `interrupt` في `libs/langgraph/langgraph/types.py:976+`، و`StreamMode` في `types.py:93-100`)
- deepagents: https://github.com/langchain-ai/deepagents
- FreeHand: https://github.com/microsoft/FreeHand
- DBOS Transact: https://github.com/dbos-inc/dbos-transact-py
- Temporal Python SDK: https://github.com/temporalio/sdk-python
- Inngest Python: https://github.com/inngest/inngest-py
