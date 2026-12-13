# تقرير: 10 مشاريع Agent عالمية — إيه اللي ناخده لـ MaxP، وهل هو أفضل حاجة؟

**التاريخ:** 2026-12-12 · **النطاق:** 10 مستودعات (shallow clone) + 3 مسوحات بدائل · **الفريق:** 13 وكيل تحليل + وكيل تدقيق كود MaxP.
**كل ادعاء تحته مسار ملف/سطر.** الملفات التفصيلية: `docs/research/agent-repos/<repo>.md` — الأساس الواقعي: [`_FACTS.md`](_FACTS.md).

---

## 0) خبر أهم من المقارنة: 6 تصحيحات للصورة اللي إحنا شايفينها

البريف الداخلي (مهارة `maxp-agent-builder`) فيه بنود مش مطابقة للكود. التحليل أثبتها:

| # | اللي كنا فاكرينه | الواقع في الكود | الأثر |
|:--|:---|:---|:---|
| 1 | «مفيش OTel» | OTel **موجود** (`src/observability/tracing.py:19-47` + `gen_ai.*`)، لكن التصدير مقفول بدون `OTLP_ENDPOINT`، وspan يدوي **واحد** فقط، والت instrumentation بيتفعّل **قبل** Provider | الفجوة أصغر بكتير: **تفعيل** مش بناء |
| 2 | «`forbiddenTools` هو الإنفاذ» | **الـruntime مش بيقرأه على مستوى القالب**؛ موجود في 3/39. الإنفاذ = allow-list + deny **على مستوى الدور** (`capability_policy.py:93-109`) فقط | deny-list في عقود القوالب **ديكور** — خطر حوكمة |
| 3 | «`humanApproval` منفَّذ» | متخزن ومُعدَّل في DB، **بلا إنفاذ**؛ الإنفاذ الحقيقي من `approval_mode` (`gateway.py:161-164`) | نفس الخطر |
| 4 | «`dailyUsd` بيتحاسب» | ولا قراءة ولا خصم في ai-service (37/39 قالب بس) | **حماية التكلفة الحقيقية = عدد الأدوات/الجولات/12k توكنز فقط** |
| 5 | «3 طبقات ذاكرة شغالة» | `retrieve_episodic.py` **صفر مستورد إنتاجي** (اختبار وحيد يشير إليه) وغير مُدرج في الـ4 مراحل | الذاكرة الفعلية = working + semantic |
| 6 | «كاش برومبت على مستوى المزود» | dict داخل العملية TTL=300s، و`clear_prompt_cache()` بيسترجع dict غلط، و`prompt_cache_service` بيستورد مكتبة غير مثبتة **خارج try** | تعديلات persona تفضل 300s + مسار كاش معطّل |

**+ 3 ثغرات كشفها التدقيق:** تنفيذ الموافقة (`approval_service.py:330-347`) بينادي `tool.func` **بدون** فحص `is_app_active`/`allowed_tools` → الموافقة وحدها تتجاوز الترخيص · تعارض صلاحية الموافقة 24h vs 7d · الـjudge fallback بيدي **75-85 = pass صامت**.

**+ تصحيح تاسع (مهم للقرار المعماري):** إحنا كنا فاكرين فجوة الإطار «ميزات ناقصة». الواقع: **1.8.1 عنده أصلًا** Agent Skills وmiddleware وOTel وcheckpoints وDevUI — فالفجوة **تأخر صيانة** (19 إصدارًا في 6 شهور) وانحراف تكاملات beta مجمّدة، **مش غياب ميزات**. ده يغيّر الحساب: الترقية مشروع صيانة، مش بناء.

**التوصية:** إصلاح الستة دول أعلى أولوية من أي فكرة من الريبوهات — تكلفتهم أيام، وأثرهم أمني/مالي مباشر.

---

## 1) العشر مشاريع — القرار في جدول

| المشروع | المشكلة اللي بيحلها | أقوى فكرة عندهم | الحكم | البديل الأفضل |
|:---|:---|:---|:--|:---|
| [openai-agents-python](https://github.com/openai/openai-agents-python) | SDK لدورة حياة وكيل فوق Responses API | **RunState snapshot** (schema_version + approvals + pending writes) للاستئناف الآمن | REFERENCE | MS AF (عندنا) + snapshot مصغّر في `approval_service` |
| [smolagents](https://github.com/huggingface/smolagents) | الفعل JSON محدود → code-as-action | **Step-event contract** (action/observation/planning/final) = payload الـSSE | REFERENCE | SSE فوق بوابتنا الحالية (مش CodeAgent) |
| [pydantic-ai](https://github.com/pydantic/pydantic-ai) | typed tools بدون drift + موافقات deferrable | **DeferredApproval typed** + `per_request_input_tokens_limit` + retry accounting | ADAPT | ناخد 3 ميكانيكا، مش الإطار |
| [langgraph](https://github.com/langchain-ai/langgraph) | stateful long-running + checkpoint + interrupt | **strict resume** (`resume_key` + رفض 409) + stream taxonomy | REFERENCE | عندنا الـdurable state بالفعل؛ ناقص 4 حاجات صغيرة |
| [deepagents](https://github.com/langchain-ai/deepagents) | context بيتحرق في الوكلاء الطويلة | **offload لنواتج الأدوات → stub retrievable** + session summary | ADAPT | middleware عندنا + جدول أرشيف (2-4 أيام) |
| [mem0](https://github.com/mem0ai/mem0) | طبقة ذاكرة جاهزة (extraction/dedup/hybrid) | **dedup/supersede columns** + hybrid retrieval | ADAPT | نبنيها Postgres، صفر dependency |
| [E2B](https://github.com/e2b-dev/E2B) | sandbox microVM لتنفيذ كود | عقد lifecycle + **no-orphan fail-closed** | REFERENCE | **الامتناع** + invariant؛ لو لزم: microsandbox/E2B |
| [mastra](https://github.com/mastra-ai/mastra) | إطار TS كامل (workflow/memory/scorers) | **lease/fencing للـrecovery** + gates≠scorers | REFERENCE | ناخد الأنماط على checkpoint الموجود |
| [superpowers](https://github.com/obra/superpowers) | مكتبة مهارات + انضباط استدعاء | **وصف-الإطلاق + حدود + eval التفعيل** | ADAPT | `skill.json` عندنا + `skill-creator` + linter |
| [FreeHand](https://github.com/microsoft/FreeHand) | أطروحة «harness أدنى» للـfrontier | **context/cost meter** لكل run | REFERENCE + ADAPT | تفعيل OTel الموجود بدل بناء trace |

**النمط المتكرر:** في 9 من 10، **الريبو نفسه مش الحل**؛ الحل تغيير صغير عندنا + نقل ميكانيكا. والريبو الوحيد اللي «ناخده» كمرجع تنفيذي مباشر هو mem0 (دلالات الـops).

---

## 2) مصفوفة التقاطع مع فجوات MaxP

| الفجوة | عندنا اليوم | أفضل مصدر فكرة | اللي ناخده بالظبط | الجهد |
|:---|:---|:---|:---|:--|
| **ترقية الإطار (P1)** | MS AF **1.8.1**؛ الأحدث **1.27.0** (2026-12-08) | scout-orchestration | ترقية `agent-framework-core` فقط + `-openai 1.18.2` / `-anthropic 1.0.0b261112` / `-orchestrations 1.4.2`. المُزال الوحيد `TodoInput` (0 استخدام)؛ 5 ملفات لمسة | **27-43h** |
| **Streaming / SSE (P1)** | `process_task_streamed` موجودة **بلا مستدعي**؛ مفيش SSE | smolagents + langgraph + AF AG-UI | عقد events ثابت `{type: step_started\|action\|observation\|awaiting_approval\|final, step, tokens, timing}` + `StreamingResponse` (16-24h) أو `add_agent_framework_fastapi_endpoint` (حزمة `agent-framework-ag-ui==1.8.2` **موجودة في uv.lock**) | **S (~أسبوع)** |
| **Resume / HITL (P1)** | `ai.checkpoints` + `POST /resume` شغالين | langgraph + openai + pydantic-ai + mastra | `resume_key` حتمي + رفض 409 للـdraft غير pending + DeferredApproval typed (`tool_call_id`, `validated_args`) + lease/heartbeat | **M (~أسبوع)** |
| **Evals (P1)** | 15/39 قالب = 87 سيناريو بنيوي، صفر runner | promptfoo + mastra + superpowers | promptfoo على HTTP + `pipeline_trace.toolExecutions` + gates/scorers + `must_load_skill` + judge v2 بلا fallback | **M (16-22h)** |
| **Observability (P1)** | OTel موجود مقفول + span واحد | OTel + Phoenix | تفعيل exporter + spans للمراحل + عكس ترتيب AF/Provider + Phoenix self-host | **S (8-14h)** |
| **Context/Harness** | `ToolResultCompactor` + working memory | deepagents + pydantic-ai + FreeHand | offload نتائج >20k → stub + أداة استرجاع + `<session_summary>` + سقف input tokens لكل request + `[meter]` | **M (3-5 أيام)** |
| **الذاكرة (P2)** | working + semantic؛ episodic ميت | mem0 + mastra | dedup/supersede + hybrid retrieval عربي + job ليلي «Dream-lite» (cursor) | **M (~600 سطر)** |
| **Skills** | 45 مهارة + refs | superpowers | وصف `whenToUse/notFor/examples` + سقف أطول + linter بنيوي + eval تفعيل | **S** |
| **الأمن (ASI05)** | مفيش تنفيذ كود (0 caller) | E2B | **قرار: الامتناع** + test يمنع `eval/exec/subprocess` + typed approval + tool guardrail enum | **S** |
| **Budget** | أعداد فقط، dailyUsd زينة | pydantic-ai | سقف tokens/request + خصم cost + retry accounting | **S** |

---

## 3) «هل ده أفضل حاجة ممكن ناخدها؟» — الحكم الصريح

| السؤال | الإجابة | ليه |
|:---|:---|:---|
| نتبنى **LangGraph** بدل MS AF؟ | **لأ** | **210-320h** (48 ملف أداة/25k سطر + 4 مراحل + 170 اختبار) مقابل صفر فجوة تبررها؛ والـdurable state + HITL شغالين بالفعل |
| نرقّي **MS AF 1.8.1 → 1.27.0**؟ | **آه — W1، شرط مسبق لكل حاجة** | **27-43h** فقط، 5 ملفات لمسة، تراجع بسطر واحد، والعائد `ToolApprovalMiddleware` + `register_checkpoint_type` + `AgentLoopMiddleware` (إنفاذ موافقات/deny-list/ميزانية جوه الإطار نفسه) |
| نبنيلهم **طبقة داخلية جديدة** (harness/durable)؟ | **لأ** | الطبقة موجودة أصلًا: `sdk_workflow.py` + `postgres_checkpoint.py` + `PipelineCheckpointer` |
| **promptfoo** للإيفالز؟ | **آه — الأرخص (16-22h)** | HTTP-native، exit codes + junit، assertions/python، صفر كود في ai-service، و`evals.json` يفضل مصدر الحقيقة بتوليد YAML منه. pydantic-evals: span_tree مش شغال عندنا؛ DeepEval احتياطي |
| **mem0** كخدمة/ذاكرة؟ | **لأ — أفكار فقط** | open-core (consolidation/decay في النسخة المدفوعة)، بيحتاج `OPENAI_API_KEY` في `.env` (يخالف القانون)، telemetry. نبني نفس الدلالات على Postgres |
| **E2B** كـsandbox افتراضي؟ | **لأ — مفيش مستهلك** | 0 caller لتنفيذ كود. الأصح: invariant «ممنوع تنفيذ كود مولَّد» + test حارس. لو لزم: microsandbox self-host (رخيص، secrets مش بتدخل VM) أو E2B Hobby للمرحلة الأولى |
| **deepagents / Mastra** كـruntime؟ | **لأ** | هي frameworks كاملة → runtime مكرر + تبعيات. ننقل الأنماط فقط |
| **SSE بـLangGraph stream modes**؟ | **لأ** | تعريف عقد events فوق الـpipeline الحالي أرخص وأدق من إدخال مكتبة لأجل streaming |
| **code-as-action (smolagents)**؟ | **لأ في مسار الشات** | يتعارض مع deny-list/approval/cache-safe؛ ينفع فقط كأداة حساب read-only معزولة |

---

## 4) الترتيب التنفيذي — مسارين متوازيين (~150-225 ساعة ≈ 5-7 أسابيع لمدافع واحد)

### المسار A — الإطار والاستئناف (87-137h) — إلزامي أولًا
- **W0 (4-6h) خط أساس:** 170 اختبار + 87 سيناريو + p95 على staging (تينانت `sofy@gmail.com`).
- **W1 (21-33h) الترقية — بوابة:** تبديل التبعيات (`core` فقط) + `register_checkpoint_type` بدل `_checkpoint_encoding` + حذف شيم `MCPSkillsSource` + إصلاح التبعات. **معيار المرور:** نفس ردود الـ87 سيناريو حرفيًا + صفر private imports.
- **W2 (20-32h) الإنفاذ:** `humanApproval`/`forbiddenTools`/`dailyUsd` عبر middleware (AF 1.27) يُغذّي `ApprovalService` · إصلاح `approval_service.py:330-347` (فحص `is_app_active`/`allowed_tools`) · توحيد صلاحية الموافقة · judge fallback · `clear_prompt_cache`/`prompt_cache_service`.
- **W3 (24-40h) الواجهة:** `/chat/stream` (AG-UI أو SSE يدوي 16-24h) + Playwright 390px + إثبات 403 لتينانت آخر + تفعيل OTel exporter + عكس ترتيب AF/Provider + spans للمراحل.
- **W4 (12-20h) الاستئناف العام:** migration (`status/stage/company_id/updated_at`) + فهرس + كنّاس heartbeat + `/resume/thread`.

### المسار B — الجودة والسياق (65-90h) — يتوازى مع W2+
- **B1 (16-22h):** promptfoo scaffold من `evals.json` + 107 حالة + judge v2 بلا fallback + معايرة κ + CI ليلي report-only.
- **B2 (12-22h):** Phoenix self-host + لوحة + spans coverage كاملة.
- **B3 (24-40h):** offload نتائج أدوات >20k → stub + أداة استرجاع + `<session_summary>` + سقف input tokens/request + `[meter]` لكل run.
- **B4 (~24h):** dream-lite job + dedup/supersede + hybrid retrieval عربي (يفعّل `retrieve_episodic` الميت).

**مؤجَّل بوعي:** sandbox تنفيذ كود (invariant يكفي الآن) · graph/temporal memory · A2A · الهجرة لـLangGraph · deepagents/Mastra كـruntime · إحياء `process_task_streamed` الميتة.

---

## 5) معايير النجاح (قابلة للقياس)
- SSE: أول token < 1.2s، رحلة موافقة كاملة ظاهرة في الواجهة.
- Resume: kill -9 للـworker → استئناف نفس الـrun بنفس الـargs من غير تكرار تنفيذ.
- Evals: 107 حالة، Cohen's κ ≥ 0.6، cost/run < $1، صفر مفاتيح AI في CI، tenant `sofy@gmail.com` فقط.
- OTel: trace كامل لرحلة واتساب فيها 6 spans بمستأجر واحد.
- Memory: 30% انخفاض في توكنز الـcontext لرحلات >10 رسائل + صفر تكرار حقائق.
- Security: اختبار يثبت 403 لأداة app غير مفعّل بعد الموافقة + اختبار يثبت رفض الكتابة للـdeny-list.

## 6) الملفات
**[02-PLAN.md](02-PLAN.md) — الخطة الكاملة + التصور (لماذا هذا أفضل) + الجدول الزمني + Rollback + أول 48 ساعة.**
`00-MAXP-BRIEF.md` · `_FACTS.md` (تصحيحات موثقة) · `_DIGEST.md` · 10 ملفات `<repo>.md` · `ALT-memory-sandbox.md` · `ALT-evals-observability.md` · `ALT-orchestration.md`.
