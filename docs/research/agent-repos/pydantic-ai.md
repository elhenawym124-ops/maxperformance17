# pydantic-ai — typed tools / deps / evals / usage limits

## 1. المشكلة اللي بيحلها (جملتين + لمين)

فريمورك بايثون بيحوّل أي دالة Python عادية لـtool بـJSON Schema مولّد من نفس `pydantic-core` اللي بيولّد الـvalidator — يعني مفيش drift بين الـschema اللي الموديل شايفها والـvalidation اللي بتتنفّذ. بيدير حلقة الوكيل + حقن تبعيات typed (`RunContext`/`deps`) + موافقات بشرية كـdeferred calls قابلة للاستئناف + حدود usage + تقييمات (`pydantic-evals`). الجمهور: مطوّر بايثون عايز typed end-to-end بدون glue بين طبقة الـschema وطبقة التنفيذ.

## 2. الميكانيكا الحقيقية (الملفات/الـclasses الأساسية وإزاي بتشتغل)

**الحلقة:** مش `while` — دي graph. `_agent_graph.py:104` بيستورد `Graph, GraphBuilder` من `pydantic_graph`، و`:7807` فيه `GraphBuilder(`، و`:1786 class AgentNode(BaseNode[GraphAgentState, GraphAgentDeps[...]])`. `pydantic_graph/__init__.py` بيصدّر `GraphBuilder, Graph, GraphRun, Step, Decision, Join, Fork`.

**الأدوات:** `tools.py:434 class Tool` (dataclass بحقول `max_retries, requires_approval, sequential, defer_loading, prepare, args_validator, annotations, timeout`)، `tools.py:863 ToolDefinition`، و`tools.py:807 ToolAnnotations` (read_only/destructive/idempotent/open_world/long_running/model_facing = مفردات MCP). الـwrappers: `toolsets/approval_required.py:16`، `toolsets/filtered.py:12`، `toolsets/deferred_loading.py:12`.

**توليد الـschema:** `_function_schema.py:248 function_schema()` بيعمل `signature()` → `get_type_hints()` → `_generate_schema.GenerateSchema` → `core_schema`، وفي الآخر بيطلّع `SchemaValidator` + JSON schema من نفس العُقدة (`schema_generator().generate(schema)`) + `return_schema` للـoutput. الناتج `_function_schema.py:47 FunctionSchema` فيه `validator, json_schema, parameter_fields, single_arg_name, revalidator`.

**الـretries:** `tool_manager.py:639 _check_max_retries` بيرمي `ToolRetriesExceeded` لما `retries >= max_retries`، و`:659 _wrap_error_as_retry` بيحوّل `ValidationError|ModelRetry` لـ`ToolRetryError` جواه `ToolReturnPart` معلَّم بـ`attempt/max_retries`. الموديل بيشوفها كـtool result ويصحح. الـoutput له نفس الحكاية: `_output.py:608 OutputValidator` و`_agent_graph.py:1518 max_output_retries` + `consume_output_retry`، و`output.py:157 max_retries` على الـOutputToolset.

**الموافقات:** `ApprovalRequiredToolset.call_tool` بيرفع `ApprovalRequired` (`exceptions.py:209`) لو `not ctx.tool_call_approved`. الـrun بيرجع `DeferredToolRequests` (`_deferred.py:42`) فيه `calls`/`approvals`/`metadata`/**`validated_args`** (كل call بالـid) ويستأنف بـ`DeferredToolResults` (`:238`). `capabilities/deferred_tool_handler.py:59 HandleDeferredToolCalls` بتحل الـdeferred جوه الـrun بـhandler أو resume token + durable wait.

**RunContext:** `_run_context.py:265` — `deps, model, usage, usage_limits, deadline, messages, retries, tool_call_id, tool_name, retry, max_retries, run_step, tool_call_approved, run_id, conversation_id, metadata, model_settings, workspace`. ده اللي بيخلي الأداة تعرف "مين بيناديها وفي أي محاولة" بدون global state.

**Usage:** `usage.py:552 class UsageLimits` — `cost_limit: Decimal, request_limit=50, tool_calls_limit, input/output/total_tokens_limit, per_request_input_tokens_limit, count_tokens_before_request` + `check_before_request/check_before_tool_call/check_cost`.

**Evals:** `pydantic_evals/dataset.py:175 Dataset{name,cases,evaluators,report_evaluators}` و`:280 evaluate(task, max_concurrency, retry_task, retry_evaluators, repeat, task_timeout)` → `EvaluationReport` (`reporting/__init__.py:337` بـ`print/render/failures_table`). التحميل من YAML/JSON عبر `from_file` (`:576`) / `from_dict` (`:661`). الـevaluators: `evaluators/common.py:83 Contains`, `:186 MaxDuration`, `:229 LLMJudge`, `:585 HasMatchingSpan`؛ و`evaluators/context.py` `EvaluatorContext` فيه `span_tree` (OTel) + `attributes/metrics`. فيه كمان `pytest.py` (marker `pytest.mark.eval`) و`online.py` (تقييم ترافيك حقيقي).

**Durable:** `durable_exec/__init__.py` = Temporal/DBOS/Prefect كـcapability، و`durable_exec/temporal/__init__.py:17` بيعتمد `temporalio`.

**الاختبارات:** `tests/test_function_schema.py` كله على كشف `takes_ctx` (partial/method/classmethod/callable)؛ `tests/evals/test_evaluator_common.py:98 test_contains_string`؛ `tests/test_usage_limits.py:69 test_request_token_limit`؛ `tests/evals/test_dataset.py:204 test_from_file_uses_filename_as_default_name`.

## 3. أفكار قابلة للنقل

1. **`DeferredToolRequests.validated_args` + resume بالـtool_call_id** — ليه شغال: الموافقة تاخد args مُتحقَّقة ومُطبَّعة (defaults + aliases)، والاستئناف بيرجع لنفس الـcall مش يعيد بناء الطلب. التكلفة **M**.
2. **`per_request_input_tokens_limit` منفصل عن التراكمي** — ليه شغال: التكلفة الحقيقية مع الـcache بتتحدد بحجم الـcontext لكل request، مش بمجموع الـrun. التكلفة **S**.
3. **ختم `attempt/max_retries` على رسالة الـretry** — ليه شغال: الموديل بيشوف "دي المحاولة 2 من 3" بدل error نصّي، والحلقة بتقفل بدل ما تلف. التكلفة **S/M**.
4. **`ToolAnnotations` (read_only/destructive/idempotent)** بدل مطابقة أسماء — ليه شغال: قرار الأمان يبقى على نية الأداة، و`WRITE_TOOL_NAMES` النصّية مش هتكسر لما اسم جديد يتضاف. **S**.
5. **`FilteredToolset`/`PrepareTools`** = رؤية الأدوات تتحدد per-run من الـctx (نفس فكرة app binding). **S**.

## 4. التقاطع مع MaxP

**عندنا نفس الفكرة:** Pydantic input model لكل tool (`pipeline/stages/skills_pipeline.py:192 validated = tool.input_model(**arguments)`)، تصنيف الكتابة (`tools/registry.py:183 WRITE_TOOL_NAMES`، `:260 DIRECT_WRITE_TOOL_NAMES`)، بوابة موافقات fail-closed (`skills_pipeline.py:118-200` ترجّع `awaiting_approval` بدون تنفيذ)، budget (`tools/agent_budget.py:12 DEFAULT_MAX_ROUNDS=4`، `:16 DEFAULT_MAX_TOOL_CALLS=10`)، allow-list (`agents/base.py:861 can_use_tool`)، checkpointing (`pipeline/checkpointer.py:26 PipelineCheckpointer`).

**`RunContext` + DI مقابل Pydantic tools عندنا:** الـ`deps` هناك generic typed (`AgentDepsT`) وبيدخل الـtool كأول باراميتر، فالأداة بتاخد `company_id`/الـtenant من نوع مُعرَّف مش من قاموس. عندنا البديل `PipelineContext` (يُمرَّر كـ`ctx`) — نفس الوظيفة، الفرق إن `RunContext` بيحمّل معاه `retries/tool_call_id/retry/run_step` فبيبقى الـretry والموافقة بيانات جوّه الـctx بدل ما تكون متغيّرات في الـpipeline.

**ناقص:** (أ) مفيش retry budget للأداة — `skills_pipeline.py:202` بتحوّل `ValidationError` لـ`{"status":"error","error":...}` وخلاص، فالموديل بيلف لحد `ToolLoopGuard`؛ (ب) `budget` مفيهوش سقف context لكل request؛ (ج) الموافقة dict غير typed وغير مرتبط بـ`tool_call_id`، ومفيش resume يرجّع نفس الـcall بالـargs المُتحقَّقة؛ (د) `evals.json` بيتفحص شكليًا بس، والكود نفسه بيقول صريح في `services/agent_contract_validator.py:217`: "السيناريوهات تُراجع يدويًا حاليًا — لا يوجد مشغّل آلي بعد"؛ (هـ) مفيش OTel spans، وبالتالي أي تأكيد على مستوى الـspan مستحيل.

## 5. اللي ناخده فعلًا

1. **سقف context لكل request + تكلفة من جدول أسعار** → `apps/ai-service/src/tools/agent_budget.py` (`resolve_max_input_tokens_per_request`) ويُستهلك في `pipeline/stages/skills_pipeline.py` قبل كل نداء LLM. السبب: يمنع فاتورة context ضخم قبل ما dailyUsd يتفجر.
2. **retry accounting لكل tool** → `apps/ai-service/src/pipeline/stages/skills_pipeline.py` (عدّاد `retries[tool]` + `max_retries` من تعريف الأداة + ختم attempt في رسالة الخطأ). السبب: أرخص إصلاح لمشكلة اللف.
3. **`DeferredApproval` typed + resume** → `apps/ai-service/src/tools/gateway.py` + `apps/ai-service/src/api/resume.py`: `{approval_id, tool_call_id, tool_name, validated_args, created_at}` بدل الـdict الحر. السبب: الموافقة تتنفّذ بنفس الـargs اللي اتعرضت للمراجعة.

## 6. اللي مانخدهوش + السبب

- **الترحيل لـpydantic-ai** كفريمورك: `ai-service` مثبّت على MS Agent Framework 1.8.1، والـ43 tool + stages مبنية عليه — إعادة كتابة تكلفتها L مقابل صفر مكسب وظيفي (ده بند gap#8 مش حلّه).
- **Temporal/DBOS**: عندنا Postgres checkpointer + `api/resume.py`؛ إدخال Temporal = infra جديدة + تشغيل ops لهدف واحد.
- **`defer_loading`/tool_search**: عندنا progressive exposure بالفعل (`CORE_TOOLS` + `unlock_advanced_tools`).
- **pydantic-evals كنظام تقييم**: مش هنستخدمه (التفصيل في 7).

## 7. الحكم: هل ده أفضل حل للفجوة؟

**ADAPT** — ناخد 3 ميكانيكا فوق، مش الفريمورك. بالنسبة للفجوة #1 (evals): **pydantic-evals مش أفضل حل**. تقنيًا يصلح: `must_contain` = `Contains` حرفيًا (`evaluators/common.py:83`)، و`forbidden` = evaluator بـ5 أسطر، و`expected_tool` محتاج span/param. لكن `evals.json` عندنا **عقد dev-time لكل agent** جوه `apps/backend/agents/<slug>/`، ونقله لـYAML في `apps/ai-service` بيعمل مصدرين حقيقة. والسبب الحاسم: متفرده الحقيقي هو الـ`HasMatchingSpan`/`span_tree` (تأكيد على مستوى الأداة من الـtraces)، وده **مش شغّال عندنا** لأن MaxP مفيهوش OTel spans (gap#6). من غيره يبقى مجرد `Contains` + judge مغلَّف في Pydantic — مكسب أقل من تكلفة تحويل 15 `evals.json` لـYAML وكتابة task callable.

**البديل المقارن الملموس: promptfoo** (MIT، 28,279⭐، pushed 2026-12-12). بيقرأ الـHTTP API مباشرة: `must_contain`→`contains`، `forbidden`→`not-contains`، `expected_behavior`→`llm-rubric`، و`expected_tool`→`javascript` على `pipeline_trace.toolExecutions` — وده **موجود فعلاً** في الردود (شوف `evals/customer_journey_eval.py:10` بيقرأ نفس المسار). والجدولة عبر `promptfoo eval` في GitHub Actions الموجود أصلًا. التكلفة أسبوع، صفر تغيير في `ai-service`، و`evals.json` يفضل مصدر الحقيقة بتوليد YAML منه بسكربت. بديل ثانٍ لو الفريق مصمم على Python: **deepeval** (Apache-2.0، 20,200⭐) فيه `ToolCorrectnessMetric` جاهزة. **inspect_ai** (3,507⭐، MIT) للتقييم البحثي/السلامة مش لسيناريوهات المتجر.

الثقة: **عالية** في الميكانيكا (كل مسار مقروء)، **متوسطة** في ترجيح promptfoo (metadata + تصميم، لم أجرّبه عمليًا).

## 8. الأدلة (ملفات/أسطر)

1. `pydantic_ai_slim/pydantic_ai/_agent_graph.py:104,1786,7807`
2. `pydantic_ai_slim/pydantic_ai/tools.py:363,434,807,863`
3. `pydantic_ai_slim/pydantic_ai/_function_schema.py:47,248,396`
4. `pydantic_ai_slim/pydantic_ai/tool_manager.py:639,659`
5. `pydantic_ai_slim/pydantic_ai/toolsets/approval_required.py:16-32`
6. `pydantic_ai_slim/pydantic_ai/_deferred.py:29,42,105,238`
7. `pydantic_ai_slim/pydantic_ai/capabilities/deferred_tool_handler.py:55,59`
8. `pydantic_ai_slim/pydantic_ai/_run_context.py:265-344`
9. `pydantic_ai_slim/pydantic_ai/usage.py:552-760`
10. `pydantic_ai_slim/pydantic_ai/_output.py:608`, `output.py:157`
11. `pydantic_evals/pydantic_evals/dataset.py:175,280,576,661`
12. `pydantic_evals/pydantic_evals/evaluators/common.py:83,186,229,585`
13. `pydantic_evals/pydantic_evals/evaluators/context.py:60-110`, `pytest.py:1-60`, `online.py:1-40`
14. `pydantic_graph/pydantic_graph/__init__.py`, `graph_builder.py:160,432`
15. `pydantic_ai_slim/pydantic_ai/durable_exec/temporal/__init__.py:1-40`
16. `tests/test_function_schema.py` (201 سطر كامل), `tests/evals/test_evaluator_common.py:98`, `tests/test_usage_limits.py:69`, `tests/evals/test_dataset.py:204`
17. `apps/ai-service/src/pipeline/stages/skills_pipeline.py:118,179,192,202`
18. `apps/ai-service/src/tools/registry.py:163,183,260`
19. `apps/ai-service/src/tools/agent_budget.py:12-16,53-73`
20. `apps/ai-service/src/services/agent_contract_validator.py:217`
21. `apps/backend/agents/whatsapp-support-agent/evals.json`, `apps/ai-service/src/evals/customer_journey_eval.py:10`
22. GitHub: `pydantic/pydantic-ai` — MIT، 21,659 نجمة، 3,451 fork، pushed_at `2026-12-12T12:01:55Z`، آخر release `v2.81.0` (2026-12-11).
