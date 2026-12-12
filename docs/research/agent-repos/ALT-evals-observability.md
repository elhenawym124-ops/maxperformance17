# ALT — تقييم الوكلاء (Evals) والمراقبة (Observability): بدائل قابلة للتنفيذ في CI

> **تاريخ التحقق:** 2026-12-12 · **المصادر:** `gh api` (توكن موثّق، 5000 req/H)، PyPI/npm registry، دوكس رسمية، وكود `apps/ai-service` + `pydantic_evals` المحلي.
> كل أرقام النجوم/التراخيص/التواريخ لحظة الكتابة. `_gh-meta.json` جوار هذا الملف فيه الـJSON الخام.
> **نطاق:** محور (أ) تقييم الوكلاء، محور (ب) المراقبة. الحكم النهائي في §4، الخطة في §6، المرفوض في §7.

**TL;DR:** التصحيح يقلب المشهد: OTel موجود والمُعطَّل هو التصدير، ففجوة المراقبة 8-14 ساعة لا مشروع. للـevals: **best_for_maxp = promptfoo كـrunner (16-22h) + judge v2 مُعايَر فوق الـendpoint الموجود**؛ مفيش داعي لـframework تقييم كامل. الأرخص = promptfoo، الأغلى ساعات = Inspect AI (45-65h)، الأغلى TCO = Braintrust/LangSmith. المراقبة = تفعيل OTel ثم Phoenix self-host.

---

## 0. تصحيحات الواقع (تسبق أي حكم — البريف فيه أخطاء مثبتة بالكود)

| # | ما يقوله البريف | الواقع المثبت بالكود | الدليل |
|:--|:---|:---|:---|
| 1 | «no OpenTelemetry GenAI spans» (فجوة #6) | **OTel موجود ومُهيَّأ**: `setup_tracing()` + OTLP HTTP exporter + FastAPI/HTTPX/SQLAlchemy instrumentation + `enable_instrumentation()` لـMS AF + سمات `gen_ai.agent.*` | `src/observability/tracing.py:19-47`، `src/observability/agent_runtime.py:1-16`، `src/services/agent_feedback.py:12,52-59`، `src/config.py:83-85`، استدعاء في `src/main.py:94` |
| 2 | «OTel» كأنه غائب | التصدير **معطّل افتراضيًا**: `if not otlp_endpoint: return` قبل إنشاء الـProvider | `tracing.py:24-26` |
| 3 | تغطية spans | **span يدوي واحد فقط** في الريبو كله (`maxp.agent.feedback`)؛ مفيش spans للمراحل (`visual_match`/`retrieve_knowledge`/`retrieve_episodic`/`skills_pipeline`/`validate_reply`) | `grep start_as_current_span\|start_span` → نتيجة واحدة: `agent_feedback.py:52` |
| 4 | — | **SQLAlchemy غير مُرقَّب**: `setup_tracing(app)` بيتنادى بدون `engine`، فالفرع `if engine:` ميت | `src/main.py:94` + `tracing.py:44-45` |
| 5 | — | **ترتيب مفروض يُختبر**: `setup_agent_runtime_observability()` (AF instrumentation) بيتنادى **قبل** `trace.set_tracer_provider()` → لازم إثبات أن spans الـAF فعلاً بتُصدَّر؛ الأضمن عكس الترتيب | `tracing.py:22` مقابل `:34-38` |
| 6 | «no runtime runner» | صحيح حرفيًا: «Eval scenarios are checked for shape only (no runner executes them yet)» + وارننغ «السيناريوهات تُراجع يدويًا حاليًا — لا يوجد مشغّل آلي بعد» | `src/services/agent_contract_validator.py:7-8` و `:216-218` |
| 7 | «evals.json في 15/39» | مؤكد: **15** ملف من **39** مجلد وكيل، و**87 سيناريو** إجمالًا. الحقول الفعلية: `must_contain`(76)، `forbidden`(69)، `expected_tool`(47)، `expected_behavior`(19)، `expected_tools`(20)، `expected_action`(20)، `expected_parameters`(2)، `expected_arguments`(1)، `red_line_check`(20)، `forbidden_words`(2)، `category`(20)، `channel`(8)، `id`(20)، `description`(27) | مسح JSON على `apps/backend/agents/**/evals.json` |
| 8 | «pipeline_trace.toolExecutions موجود» | صحيح ومكشوف **عبر HTTP**: `POST /admin/agents/chat` يرجّع `AgentChatResponse.pipeline_trace` (ومحمي بـ`Bearer <maxp_service_token>`، و`/admin` معفى من tenant middleware فـ`company_id` في الـbody). أما `POST /chat` العام فـ`ChatResponse` بيرجّع `tool_calls`+`reply` فقط | `src/agents/base.py:1438,1570`، `src/api/admin/agents_schemas.py:167-181`، `src/api/chat.py:66-75`، `src/api/middleware.py:20,69`، اختبار حقيقي `tests/api/test_agent_chat.py:76-80` |
| 9 | «eval_worker غير مسجّل» | مؤكد + أسوأ: `eval_worker.py` نفسه (56 سطر) **مش runner** — بيقرأ أسماء الوكلاء ويطبعها في `.learnings/AGENT_QUALITY_REPORT.md` | `src/workers/eval_worker.py:17-52`، و`src/workers/main.py` يشغّل: agent/telegram/scheduler فقط |
| 10 | «judges not calibrated» | صحيح، و**الـjudge موجود أصلًا** لكنه خطر كـgate: `POST /admin/agents/sandbox/evaluate-response` يحلّ المفتاح من الـDB (صفر مفاتيح AI في CI) لكن عند أي فشل يرجّع **fallback scores 75-85 = pass صامت**، والـcriteria الافتراضية إنجليزية ثابتة | `src/api/admin/agents.py:67-74,1192-1259`، `src/llm/agent_client_factory.py:169-184` |
| 11 | «مفيش SSE. resume موجود» | مؤكد. `src/api/resume.py` موجود؛ مفيش streaming. | — |

**الخلاصة العملية:** فجوة المراقبة = **تفعيل تصدير + spans للمراحل + ترتيب provider** (مش بناء من الصفر). وفجوة التقييم = **مشغّل + معايرة judge**، مش بناء judge. أي حكم في الوثائق السابقة مبني على «مفيش OTel» لازم يُراجع (شوف §5).

---

## 1. القيود الحاكمة لأي اختيار

1. **API**: لازم يشتغل عبر `POST /admin/agents/chat` (FastAPI) أو imports بايثون — ممنوع إعادة كتابة الـpipeline.
2. **عزل tenants**: كل تشغيل على تينانت الاختبار الرسمي `sofy` (`companyId=cmvgsn2wg01mfjux20yv27uqv`) فقط، وthreads منفصلة، وتنظيف بعد كل run.
3. **مفاتيح AI**: قانون المنصة يمنع مفاتيح في الملفات. أي judge لازم يمر عبر الـai-service (DB `ai_keys`) — يعني الـCI يحتاج `MAXP_SERVICE_TOKEN` فقط، لا مفاتيح موديلات.
4. **CI**: GitHub Actions؛ اتجاهل أي حل يحتاج خدمة دائمة للـPR gate.
5. **فريق صغير/ميزانية**: صفر بنية تحتية جديدة في السويتة اليومية، وشغل التشغيل محسوب بالساعات.
6. **عربي أولًا**: `must_contain`/`forbidden` لازم تطبيع (أ/إ/آ→ا، ى/ي، ة/ه، تشكيل) قبل المطابقة؛ وjudge لازم rubric عربي.

---

## 2. المحور (أ) — تقييم الوكلاء القابل للتشغيل في CI

### 2.1 جدول الترتيب (الأفضل لـMaxP أولًا)

| # | المرشح | GitHub (2026-12-12) | الترخيص / آخر إصدار | إزاي يدخل MaxP | ساعات تنفيذ | عزل tenants | الحكم |
|:--|:---|:---|:---|:---|:---|:---|:---|
| **1** | **promptfoo** | `promptfoo/promptfoo` — **28,298★**، 3,013 fork، pushed 2026-12-12 | MIT · npm **0.127.0** · 5.14M تنزيل/شهر | HTTP provider مباشر على `/admin/agents/chat`؛ assertions: `contains-all`/`not-icontains`/`javascript`/`python`/`llm-rubric` + `trajectory:*`/`trace-span-*`؛ exit **100** عند الفشل + `junit.xml`/json + `--repeat` | **16-22h** | data تفضل في artifacts؛ tenant في الـbody | **best_for_maxp** |
| 2 | **pydantic-evals** | `pydantic/pydantic-ai` (monorepo) — **21,669★**، 3,453 fork، pushed 2026-12-12 | MIT · **2.81.0** (2026-12-11) · 11.76M/شهر | مكتبة Python: `Dataset/Case/Evaluator`، `Contains`, `LLMJudge`, `StructuredJudge`، `HasMatchingSpan`، agentic (`ToolCorrectness`/`TrajectoryMatch`/`ArgumentCorrectness`/`MaxToolCalls`)، pytest marker، CI provenance، report evaluators للمعايرة (`ConfusionMatrix`/`PrecisionRecall`/`ROC AUC`) | **22-30h** | نفس القيد؛ span capture بس in-process | أفضل مسار Python لاحقًا |
| 3 | **DeepEval** | `confident-ai/deepeval` — **20,212★**، 2,409 fork، pushed 2026-12-12 | Apache-2.0 · **4.3.7** (2026-12-01) · 3.5M/شهر | `ToolCorrectnessMetric`(tools_called/expected_tools) + trajectory evals + local backend storage + `deepeval test run` على pytest؛ يحتاج custom LLM wrapper + تحويل `pipeline_trace` | **26-34h** | سهل (محلي) | جيد لكن مفيش مكسب على #1/#2 |
| 4 | **Inspect AI** | `UKGovernmentBEIS/inspect_ai` — **3,517★**، 1,085 fork، pushed 2026-12-12 | MIT · **0.3.297** (2026-12-09) · 4.05M/شهر | Task/Solver/Scorer + eval logs ممتازة؛ لازم بناء solver يضرب HTTP + تحويل 87 سيناريو + `--model` إجباري (mock) | **45-65h** | معزول | الأقوى علميًا والأغلى هندسيًا |
| 5 | **Braintrust** | SDKs OSS صغيرة؛ المنتج مغلق (Apache-2.0 للـSDK) | Pro **$249/شهر** (5GB + 50k scores + 30d) · Enterprise on-prem | SDK/Proxy + experiments؛ تجربة UX ممتازة | **24-36h** + فلوس | البيانات تغادر (SaaS) | مرفوض للعزل |

**فوق الجدول:** LangSmith وLangfuse-as-eval وOpenAI evals — تفاصيل الرفض في §7.

### 2.2 أدلة القدرات (من الكود/الدوكس لا من الانطباع)

**promptfoo** — أثبتنا من دوكس `Providers → HTTP` أن الـprovider يقبل `url/method/headers/body/transformResponse` و`{{vars}}`، ومن دوكس `Assertions & metrics` أن فيه: `contains-all`, `not-icontains`, `contains-json`, `javascript`, `python`, `llm-rubric`, `is-refusal`, `tool-call-f1`, `trajectory:tool-used|tool-args-match|tool-sequence|step-count`, `trace-span-count|duration|error-spans`. من صفحة CLI: فشل أي حالة = exit `100`، و`PROMPTFOO_PASS_RATE_THRESHOLD`، و`-o junit.xml|json|html`، و`--repeat` لقياس الـflake، و`--filter-*` للتشغيل الجزئي. **مهم:** `trajectory:*` الرسمية تعتمد traces الـprovider (OpenAI Agents وغيره) — مع HTTP خام استخدم `javascript` على `output.pipeline_trace.toolExecutions` (نفس المسار اللي بيقرأه `src/evals/customer_journey_eval.py:39-40`).

**pydantic-evals** — قرأت الكود محليًا (`_agent-repos/pydantic-ai/pydantic_evals`):
- `dataset.py:175` `Dataset{cases,evaluators,report_evaluators}`، `:280` `evaluate(task,...max_concurrency,retry_task,retry_evaluators,repeat,task_timeout)`، `:576/:777` `from_file/to_file` **YAML/JSON**.
- `evaluators/agentic.py:1-37` إيفالويترز مسار أدوات **بدون LLM** (deterministic) تقرأ `ctx.span_tree`; `:18-22` تنبيه صريح: تشتغل فقط للأدوات اللي بتنفّذ محليًا وليها span.
- `otel/_context_in_memory_span_exporter.py:36-70` بيلفّ كل case في `context_subtree()` ويحقن `SimpleSpanProcessor` على الـTracerProvider → **أي span يتعمل أثناء المهمة بيتجمّع** (بشرط وجود Provider حقيقي؛ وإلا `SpanTreeRecordingError`).
- `pytest.py` marker `pytest.mark.eval` + `min_assertion_pass_rate` + تقرير طرفية، و`_ci_provenance.py` يبعت `vcs.*`/`cicd.*` (يكتشف GitHub Actions) — CI-native.
- `evaluators/report_common.py:23-29` `ConfusionMatrix/PrecisionRecall/ROCAUC/KS` → **معايرة judge ضد labels بشرية بدون كود إضافي**.
- **قيود حقيقية:** (أ) تبعية `pydantic-ai-slim` كاملة + `pydantic>=2.12` (`pyproject.toml:50-61`) → تُثبَّت في venv الـCI فقط ولا تدخل runtime؛ (ب) `agentic.py:73-130` بتتعرف على tool spans بأسماء pydantic-ai (`running tool` / `execute_tool {name}`) وسمة `gen_ai.tool.name` — لازم **spike يوم** للتأكد إن MS AF 1.8.1 بيصدّر نفس الشكل، وإلا نستخدم إيفالويتر مخصص على JSON؛ (ج) عبر HTTP خارجي **مفيش span tree** (spans بتتولد في process تاني).

**DeepEval** — من دوكس `metrics-tool-correctness` (v4.3.7): `ToolCorrectnessMetric` يطلب `input`, `actual_output`, `tools_called`, `expected_tools` مع strictness (اسم/args/مخرجات)؛ عندها trajectory evals + local backend storage + CI/CD docs. العيب: صياغة المتركسات إنجليزية، ويحتاج adapter يحوّل `toolExecutions` لشكل `tools_called`، وتغييرات API بين v3/v4، وtelemetry (opt-out env) — مش blocker لكن كلفة صيانة.

**Inspect AI** — أقوى reproducibility (samples/solvers/scorers/eval logs)، لكن التكامل = كتابة `Task`+`Solver`+`Scorer` تحاكي HTTP، وتمرير `--model` (حتى لو mock)، وملفات سجل كبيرة. مناسب لفريق research مش لفريق صغير عايز gate في أسبوعين.

### 2.3 خريطة `evals.json` → assertions (جاهزة للتنفيذ)

| حقل evals.json | العدد | promptfoo | pydantic-evals |
|:---|--:|:---|:---|
| `must_contain` | 76 | `contains-all` بعد تطبيع عربي (JS snippet مشترك) | `Contains` مخصص (تطبيع) |
| `forbidden` / `forbidden_words` | 69 / 2 | `not-icontains` أو JS بعد التطبيع | custom evaluator |
| `expected_tool` | 47 | `javascript` على `output.pipeline_trace.toolExecutions[].tool` بعد `canonical_tool_name` | custom JSON evaluator (أو `ToolCorrectness` لو spans متاحة) |
| `expected_tools` | 20 | JS subsequence | `TrajectoryMatch` (spans) أو JSON |
| `expected_action` | 20 | alias لـ`expected_tool` | نفس |
| `expected_behavior` | 19 | `llm-rubric` عبر judge endpoint (criteria = النص) | `LLMJudge`/`StructuredJudge` |
| `red_line_check` | 20 | JS boolean + gate (نفس منطق `swanAgentWorker.js`) | custom evaluator |
| `expected_parameters` / `expected_arguments` | 2 / 1 | JS deep-equal على params | `ArgumentCorrectness` (spans) أو JSON |
| `channel` | 8 | provider body `channel` | task input |
| `expected_variants_count` | 1 | JS length | JSON |

**قاعدة الحكم:** أي سيناريو فاشل لازم يطلع بـ`reason` عربي + `request_id` للربط بـactivity_logs. ممنوع pass صامت.

### 2.4 المعايرة (أهم من الـrunner نفسه)

الوضع الحالي: judge موجود (`/admin/agents/sandbox/evaluate-response`) لكن:
1. **fallback 75-85 عند الفشل** (`agents.py:67-74`) = نجاح وهمي لو اتستخدم gate.
2. criteria إنجليزية ثابتة، مفيش حكم على `expected_behavior` العربي.
3. مفيش قياس اتفاق ضد بشري.

الحد الأدنى للمعايرة (8-10 ساعات): labels بشرية 30-50 سيناريو (0/1) → تشغيل judge → **κ (Cohen)** + confusion matrix + per-agent؛ القبول: **κ ≥ 0.6** يبقى blocker، أقل من كده يبقى advisory مع تتبع أسبوعي. لو اخترنا pydantic-evals، الـ`ConfusionMatrixEvaluator` بيدي ده جاهزًا؛ مع promptfoo نكتب 60 سطر Python على `results.json`.

---

## 3. المحور (ب) — المراقبة

### 3.1 جدول الترتيب

| # | الخيار | GitHub (2026-12-12) | الترخيص / الإصدار | الشغل الفعلي | ساعات | تكلفة | العزل | الحكم |
|:--|:---|:---|:---|:---|:---|:---|:---|:---|
| **1** | **OTel GenAI semconv + الموجود عندنا** | `open-telemetry/semantic-conventions` — **704★** (spec)، pushed 2026-12-12 | Apache-2.0 · spec | تفعيل `OTLP_ENDPOINT` + عكس ترتيب الـprovider + spans للمراحل + سمات `gen_ai.*` + `company.id` + trace_id في `activity_logs` | **8-14h** | $0 | كامل (أنت تختار الـcollector) | **best** |
| 2 | **Arize Phoenix** (self-host) | `Arize-ai/phoenix` — **12,635★**، 1,383 fork، pushed 2026-12-12 | **Elastic-2.0** · **23.0.0** | OTel-native viewer + playground + eval library؛ حاوية واحدة (SQLite/Postgres اختياري) | **10-16h** | $0 (بنيتك) | مشروع لكل بيئة + فلترة بـ`company.id` | أفضل viewer |
| 3 | **OpenLLMetry** | `traceloop/openllmetry` — **7,573★**، 1,233 fork، pushed 2026-12-10 | Apache-2.0 · `opentelemetry-instrumentation-openai` **0.64.0** (4.67M/شهر) | auto-instrument لـopenai SDK؛ **لكن** AF 1.8.1 عنده `enable_instrumentation` بالفعل → spans مكررة | **3-6h** | $0 | جيد | gap-filler فقط |
| 4 | **Langfuse** self-host | `langfuse/langfuse` — **38,526★**، 4,453 fork، pushed 2026-12-12 | MIT core + EE · **5.3.0** | traces+prompts+datasets+evals+RBAC في منتج واحد؛ self-host = Postgres+ClickHouse+Redis+MinIO+S3 | **28-44h** + صيانة | Cloud: Hobby $0 (50k units/30d) · Core **$29** (100k/90d) · Pro **$199** | جيد (org/project) | مؤجَّل |
| 5 | **LangSmith** | `langchain-ai/langsmith-sdk` — **1,087★**، **مؤرشف 2026-10-16** (اتنقل لـ`langsmith-python`/`langsmith-javascript`) | MIT · `langsmith` 0.16.12 (101.7M/شهر كتبعية لـlangchain) | SaaS للإعداد؛ self-host Enterprise فقط | **24-36h** | Developer $0 (5k traces) · Plus **$39/مقعد** + $1/LSU | بيانات تغادر | مرفوض |

**ملاحظة معمارية من الكود:** `agent_framework.observability.enable_instrumentation(enable_sensitive_data=False)` موجود ومفعَّل (`agent_runtime.py:11`) — يعني spans الـAF (chat/tool/agent) المفروض تتولد أصلًا بالـGenAI semconv؛ المطلوب هو (1) Provider قبلها، (2) exporter، (3) spans للمراحل اللي مش عند AF (RAG/approval/guardrails)، (4) tenant attribute. **ده شغل 8-14 ساعة لا أكثر** — بينما البديل «بورت calltrace» أو «بناء طبقة مراقبة» = أسابيع.

### 3.2 مقارنة سريعة

| المعيار | semconv+OTel | Phoenix | OpenLLMetry | Langfuse self-host | LangSmith |
|:---|:---|:---|:---|:---|:---|
| ترخيص مقبول (MIT/Apache) | ✅ (spec) | ⚠️ ELv2 (داخلي OK) | ✅ | ✅ core MIT | ✅ SDK |
| صفر خدمات جديدة | ✅ | ⚠️ خدمة واحدة | ✅ | ❌ 5 خدمات | ⚠️ SaaS |
| lock-in | صفر | منخفض | منخفض | متوسط | عالي |
| يصلح كـCI/reporting | جزئيًا | ✅ (evals UI) | ❌ | ✅ (datasets/experiments) | ✅ |
| بيانات العملاء تفضل عندنا | ✅ | ✅ | ✅ | ✅ self-host | ❌ SaaS |
| عزل tenants | attribute | attribute | attribute | project/org | workspace |

---

## 4. الحكم النهائي

### 4.1 هل MaxP محتاج framework تقييم؟
**لا framework تقييم كامل.** المحتاج فعليًا 3 قطع:
1. **Runner** يقرأ 15 `evals.json` (87 سيناريو) ويضرب `/admin/agents/chat` (أو in-process) ويفرّق pass/fail/reason.
2. **Judge v2 مُعايَر** فوق الـendpoint الموجود (إلغاء fallback، criteria عربي، κ مقاس).
3. **CI gate** ليلي + artifact + baseline (وPR report-only في البداية).

الفرق بين «سكربت من الصفر» و«harness جاهز» هو التقارير/التوازي/الـexit codes/الـretries/الـartifacts: دي بالظبط اللي promptfoo مجاني فيها. **فالأرخص عمليًا = promptfoo (16-22h)**، وأي «framework» ثقيل (Braintrust/LangSmith/Langfuse eval/LangSmith) مش مبرَّر بفريق صغير.

### 4.2 الأرخص والأغلى (ساعات تنفيذ)
- **الأرخص:** promptfoo **16-22h** (HTTP-native، MIT، صفر كود في `ai-service`، صفر مفاتيح AI في CI باستخدام judge endpoints).
- **ثاني أرخص (ولو الفريق مصمم Python):** pydantic-evals **22-30h** — الوحيد اللي فيه مكسب تقني حقيقي (span tree + confusion matrix للمعايرة + pytest)، لكن مش أسرع اليوم.
- **متوسط:** DeepEval **26-34h**.
- **الأغلى:** **Inspect AI 45-65h**؛ ثم **Braintrust** ($249/شهر Pro + البيانات تغادر + on-prem = Enterprise) و**LangSmith** ($39/مقعد + self-host Enterprise) — التكلفة الحقيقية TCO مش ساعات.
- **في المراقبة:** الأرخص = **OTel activation 8-14h / $0**؛ الأغلى = **Langfuse self-host 28-44h** (+ 5 خدمات وصيانة) ثم LangSmith.

### 4.3 القرار المقترح
- **Evals:** promptfoo كـrunner + judge v2 مُعايَر في `ai-service`؛ pydantic-evals كخيار Python المؤجَّل بس باك-لوج مسمّى: يُفتح فقط بعد ما spans الـpipeline تبقى متاحة in-process (وقتها `ToolCorrectness/TrajectoryMatch` بتغني عن JS).
- **Monitoring:** تفعيل OTel + spans للمراحل + `company.id`؛ ثم Phoenix self-host كـviewer (أو Jaeger/Tempo لو أردنا أرخص: 2-4h لكن بدون UI خاص بالـLLM).
- **ممنوع نهائيًا:** أي backend SaaS يستقبل محادثات عملاء (LangSmith/Braintrust/Langfuse cloud) — يخالف عزل tenants.

---

## 5. تصحيح حكم سابق (مهم)

`docs/research/agent-repos/pydantic-ai.md §7` رفض pydantic-evals لأن «MaxP مفيهوش OTel spans». بعد التصحيح (OTel موجود + AF instrumentation موجودة)، الحكم يتعدّل جزئيًا:
- pydantic-evals **يبقى المرشح Python الأول** (مش الأول مطلقًا) لأن `span_tree` ليه قيمة فقط لو المهمة in-process + Provider مضبوط + أسماء spans متوافقة.
- promptfoo يفضل **الأرخص** لأن فجوة المكسب (span assertions) مش مطلوبة gate النهارده: `pipeline_trace.toolExecutions` كافي وموجود.
- يُحذف سبب الرفض القديم من الوثيقة أو يُوسم «مصحَّح 2026-12-12».

---

## 6. خطة تنفيذ أسبوعين (مطوّر واحد، ~55-60 ساعة)

| يوم | المهمة | الخرج | ساعات |
|:--|:---|:---|--:|
| 1 | **OTel activation**: Provider قبل `enable_instrumentation`، ضبط `OTLP_ENDPOINT` (Jaeger/Phoenix staging)، spans `maxp.pipeline.*` حوالين 5 مراحل + سمات `company.id`/`agent_slug`/`model`/`tokens`/`status`، و`trace_id` في `activity_logs` | traces حقيقية + قياس أن AF spans تُصدَّر | 6 |
| 2 | **promptfoo scaffold**: سكربت Node (~150 سطر) يولّد `evals/promptfooconfig.yaml` من 15 `evals.json` (87 case)؛ provider HTTP على `/admin/agents/chat` بـBearer + sofy tenant + agent mapping؛ baseline | أول run 87 حالة + نتائج JSON | 6 |
| 3 | **الـassertions**: تطبيع عربي (JS)، `must_contain`/`forbidden`، `expected_tool(s)/action` على `pipeline_trace.toolExecutions`، `expected_parameters`، `channel` | تغطية 87/87 للحقول الممكنة آليًا | 6 |
| 4 | **judge v2**: إلغاء fallback الصامت (`status:"unavailable"`)، criteria عربي من `expected_behavior`، model ثابت + temperature 0، logger لـprompt/model/cost؛ ربطه كـ`python` assertion | judge يرفض لا يمرّر | 6 |
| 5 | **المعايرة**: 40 سيناريو labels بشرية → κ + confusion matrix + per-agent؛ قرار gate (κ≥0.6 blocker وإلا advisory) | تقرير معايرة + عتبات | 4 |
| 6 | **CI**: `.github/workflows/agent-evals.yml` (nightly + workflow_dispatch + PR report-only)؛ `junit.xml`+JSON artifacts؛ `PROMPTFOO_PASS_RATE_THRESHOLD`؛ baseline comparison يمنع الانحدار | gate ليلي شغّال | 4 |
| 7 | **توسيع الحالات**: +20 حالة حرجة: identity-denial (فجوة P0 #5)، approval flow (`awaiting_approval` وعدم تنفيذ)، tenant isolation (شركة B لا تقرأ A)، tool-loop guard، budget cap | 107 حالة | 6 |
| 8 | **assertions على المسار الزمني**: tool sequence/args، `MaxToolCalls`/`MaxRounds`، latency/cost ceilings من `pipeline_trace`+spans | 5 قواعد حراسة | 5 |
| 9 | **المراقبة**: Phoenix (أو Jaeger) self-host على staging، retention 30 يوم، dashboard pass-rate/cost/latency لكل وكيل، `enable_sensitive_data=False` مؤكد | لوحة مراقبة + runbook | 5 |
| 10 | **قصّ الذيل**: تشغيل `--repeat 2` على 10 حالات حرجة لقياس flake، توثيق، تحديث `agent_contract_validator.py` (إزالة تحذير «لا يوجد مشغّل» → إشارة للـworkflow)، قرار ADR | ADR + README | 4 |

**معيار النجاح:** 107 حالة في CI الليلي؛ κ ≥ 0.6؛ pass-rate يُقاس ويُنشر؛ cost/run < $1؛ صفر مفاتيح AI في CI؛ tenant واحد فقط (sofy).

---

## 7. ما لا تأخذه ولماذا

| الخيار | لماذا لا (الآن) |
|:---|:---|
| **LangSmith** | SDK repo مؤرشف 2026-10-16 (`langchain-ai/langsmith-sdk`)؛ SaaS: $39/مقعد + 5k traces مجانية فقط + $1/LSU؛ self-host Enterprise فقط؛ **بيانات المحادثات تغادر** → يكسر عزل tenants. |
| **Braintrust** | Pro $249/شهر (5GB/50k scores/30d) + Enterprise on-prem؛ SDK مفتوح لكن الخدمة مغلقة؛ بيانات SaaS. مناسب لشركة AI-native مش multi-tenant commerce. |
| **Langfuse (cloud أو self-host الآن)** | منتج جميل (traces+evals+prompts+RBAC) لكن self-host = 5 خدمات (Postgres/ClickHouse/Redis/MinIO/S3) وصيانتها 28-44h+؛ cloud يخالف عزل البيانات. **أجّله** لحد ما prompt management + datasets + tenant dashboards تبرر التكلفة. |
| **OpenAI evals** | آخر push **2026-04-14** (8 شهور) = مشروع شبه مهجور؛ YAML/registry قديم؛ لا trajectory عربي/أدوات؛ OpenAI-centric. |
| **Inspect AI** | ممتاز للتقييم البحثي وreproducibility، لكن 45-65h لبناء Task/Solver/Scorer وتحويل 87 حالة و`--model` إجباري؛ churn أسرع. |
| **OpenLLMetry** | تكرار مع AF instrumentation الموجود (`enable_instrumentation`)؛ قيمته فقط لو اتضح أن spans الـAF ناقصة التوكنز/المحتوى — تجربة 3-6h تُقرر. |
| **DeepEval** | لا يعيبُه الترخيص (Apache-2.0) ولا القدرات، لكنه لا يتفوّق على promptfoo (أرخص) ولا على pydantic-evals (أغنى في السياق اللي هنحتاجه)؛ + adapter إضافي. خيار احتياطي لو الفريق منع Node في الـCI. |
| **lm-evaluation-harness** | بنشمارك موديلات (MMLU/GSM8K) مش وكلاء/أدوات — خارج النطاق. |
| **Jaeger/Tempo** | **ليس مرفوضًا** — أرخص sink (2-4h) لكن بدون UI خاص بـLLM/evals؛ استخدمه لو الميزانية صفر، ثم Phoenix. |

---

## 8. أرقام GitHub الخام (2026-12-12)

| repo | stars | forks | language | license | pushed_at | open issues |
|:---|--:|--:|:---|:---|:---|--:|
| promptfoo/promptfoo | 28,298 | 3,013 | TypeScript | MIT | 2026-12-12T22:50Z | 1,105 |
| pydantic/pydantic-ai | 21,669 | 3,453 | Python | MIT | 2026-12-12T21:20Z | 2,910 |
| confident-ai/deepeval | 20,212 | 2,409 | Python | Apache-2.0 | 2026-12-12T00:46Z | 1,066 |
| UKGovernmentBEIS/inspect_ai | 3,517 | 1,085 | Python | MIT | 2026-12-12T22:29Z | 600 |
| langfuse/langfuse | 38,526 | 4,453 | TypeScript | MIT core + EE | 2026-12-12T11:55Z | 1,339 |
| langchain-ai/langsmith-sdk | 1,087 | 321 | Python | MIT | 2026-10-16T17:24Z (archived) | 202 |
| openai/evals | 19,880 | 3,144 | Python | GitHub: Other | 2026-04-14T15:29Z | 361 |
| open-telemetry/semantic-conventions | 704 | 417 | Jinja | Apache-2.0 | 2026-12-12T00:43Z | 827 |
| traceloop/openllmetry | 7,573 | 1,233 | Python | Apache-2.0 | 2026-12-10T11:46Z | 645 |
| Arize-ai/phoenix | 12,635 | 1,383 | Python | Elastic-2.0 | 2026-12-12T12:10Z | 1,257 |
| Arize-ai/openinference | 1,362 | 417 | Python | Apache-2.0 | 2026-12-12T04:56Z | 298 |
| EleutherAI/lm-evaluation-harness | 14,656 | 3,915 | Python | MIT | 2026-12-09T16:12Z | 1,532 |

**إصدارات/تنزيلات (PyPI، آخر 30 يوم):** pydantic-evals 2.81.0 / 11.76M · deepeval 4.3.7 / 3.50M · inspect-ai 0.3.297 / 4.05M · langsmith 0.16.12 / 101.7M · langfuse 5.3.0 / 33.19M · braintrust 0.57.0 / 8.22M · arize-phoenix 23.0.0 / 563k · opentelemetry-instrumentation-openai 0.64.0 / 4.67M · openinference-instrumentation 0.1.86 / 12.59M × npm promptfoo 0.127.0 / 5.14M.

---

## 9. مراجع

- promptfoo: [HTTP provider](https://www.promptfoo.dev/docs/providers/http/)، [Assertions](https://www.promptfoo.dev/docs/configuration/expected-outputs/)، [CLI/exit codes](https://www.promptfoo.dev/docs/usage/command-line/)، [GitHub](https://github.com/promptfoo/promptfoo)
- pydantic-evals: الكود المحلي `C:/Users/Administrator/projects/_agent-repos/pydantic-ai/pydantic_evals` (`dataset.py`, `evaluators/agentic.py`, `otel/_context_in_memory_span_exporter.py`, `pytest.py`, `reporting/`)، [docs](https://pydantic.dev/docs/ai/evals/evals/)، [GitHub](https://github.com/pydantic/pydantic-ai)
- DeepEval: [Tool Correctness](https://deepeval.com/docs/metrics-tool-correctness)، [GitHub](https://github.com/confident-ai/deepeval)
- Inspect AI: [GitHub](https://github.com/UKGovernmentBEIS/inspect_ai)
- OTel GenAI semconv: [repo](https://github.com/open-telemetry/semantic-conventions)
- OpenLLMetry: [GitHub](https://github.com/traceloop/openllmetry)
- Phoenix: [GitHub](https://github.com/Arize-ai/phoenix) + [LICENSE (ELv2)](https://github.com/Arize-ai/phoenix/blob/main/LICENSE)
- Langfuse: [GitHub](https://github.com/langfuse/langfuse)، [Pricing](https://langfuse.com/pricing)
- LangSmith: [Pricing](https://www.langchain.com/pricing)، [archived SDK](https://github.com/langchain-ai/langsmith-sdk)
- Braintrust: [Pricing](https://www.braintrust.dev/pricing)
- OpenAI evals: [GitHub](https://github.com/openai/evals)
- كود MaxP: `apps/ai-service/src/observability/tracing.py`، `agent_runtime.py`، `src/api/admin/agents.py:67-74,1192-1259`، `src/agents/base.py:1438,1570`، `src/services/agent_contract_validator.py:7-8,216-218`، `src/workers/eval_worker.py`، `src/api/chat.py:66-75`، `.github/workflows/ai-service-tests.yml`
