# smolagents — code-as-action + sandboxed execution

## 1. المشكلة اللي بيحلها (جملتين + لمين)

الوكيل اللي بيمثّل الفعل كـ JSON (اسم أداة + arguments) مش قادر يعبّر عن loop/شرط/تجميع/تمرير ناتج أداة لأداة في نفس الخطوة، فبتزيد الخطوات والأخطاء. smolagents بيخلّي "الفعل" = بلوك Python الموديل بيكتبه، والـloop بينفذه في `PythonExecutor` قابل للتبديل (AST interpreter محلي أو sandbox سحابي).

**لمين:** فرق بتبني وكلاء بحث/تحليل بيانات/كود بـPython على Hugging Face ecosystem. **مش لمين:** منصة multi-tenant فيها write tools محتاجة موافقة صريحة — وده بالظبط وضع MaxP.

## 2. الميكانيكا الحقيقية

**الحلقة (`MultiStepAgent`).** `run()` بتبني memory جديد + `TaskStep`، بعدين `_run_stream()` (agents.py:542-613) بتلف لحد `max_steps`؛ كل خطوة `_step_stream()` بتنفذها الـsubclass، والنتيجة `ActionStep` بتتضاف للـmemory، و`FinalAnswerStep` بتقفل الـgenerator. الـstreaming هنا events مصنّفة (`ChatMessageStreamDelta | ToolCall | ToolOutput | ActionOutput`) مش نص.

**CodeAgent — إزاي الفعل بيتحول لكود (سؤال 1).** الموديل بيتنده بـ`stop_sequences=["Observation:","Calling tools:"]` (agents.py:1653)؛ `parse_code_blobs` (utils.py:198-251) بيستخرج البلوك بين `<code>...</code>` (الافتراضي، agents.py:1560-1566)؛ `fix_final_answer_code` (local_python_executor.py:332-357) بيمنع إعادة تعيين `final_answer`؛ والنتيجة بتتلف كـ`ToolCall(name="python_interpreter")` (agents.py:1717-1723) وتتنفذ على `python_executor` (1728).

مفيش schema validation على مستوى الـLLM: الأدوات مكتوبة في الـsystem prompt كـPython signatures عبر `Tool.to_code_prompt()` (tools.py:258-287 → code_agent.yaml:132-137)، والـbinding يحصل وقت التنفيذ. **العلاقة بالدقة:** خطوة واحدة تقدر تعمل loop وتجميع وتمرير نتيجة، فالخطوات (وبالتالي الـLLM calls) بتقل — README:264 بيسوق "30% fewer steps" من ورقة 2402.01030. **التكلفة:** أي argument غلط مش بيتلقط قبل التنفيذ (مقارنة بـ`ToolCallingAgent` اللي بيستخدم `validate_tool_arguments`، agents.py:1478)، فبتدفع خطوة كاملة على كل TypeError؛ والكود المولّد = سطح هجوم تنفيذ.

**Executors — العقد وحدود الأمان (سؤال 2).** العقد تلات methods بس: `PythonExecutor` فيه `send_tools`، `send_variables`، `__call__ -> CodeOutput(output, logs, is_final_answer)` (local_python_executor.py:1705-1713). `RemotePythonExecutor` (remote_executors.py:53-135) بينفذ المنطق المشترك (serialize variables + حقن كود تعريف الأدوات جوه الـsandbox عبر `get_tools_definition_code` tools.py:1335، وpatch `final_answer` عشان يرمي exception عن بُعد)، وكل subclass بيعمل override لـ`run_code_raise_errors` بس: E2B:335، Docker:551، Modal:726، Blaxel:859. عشان كده التبديل سهل — الـloop مش عارف حاجة عن مكان التنفيذ.

الأمان: `LocalPythonExecutor` AST interpreter + whitelist imports + `DANGEROUS_MODULES`/`DANGEROUS_FUNCTIONS` + caps (`MAX_OPERATIONS=10M`, while 1M, timeout 30s) (local:57-60, 130-153, 285-320) — لكن التوثيق نفسه بيقول "not a security sandbox" (local:1717-1721, README:270)، والـtimeout thread-based والـthread مش بيتقتل (local:298-301). الـ`DockerExecutor` بيقوم Jupyter Kernel Gateway جوه container بـtoken، بس الـDockerfile الافتراضي من غير `USER` ولا mem/cpu limits (remote:595-604)؛ التقوية مسؤوليتك عبر `container_run_kwargs` (633-652).

**Managed agents (سؤال 3).** مفيش بروتوكول: `managed_agents` ليستة agents كل واحد لازم `name` + `description` فريدين (agents.py:369-387)، وبيتعرضوا في الـprompt كـ`def <name>(task, additional_args) -> str` (code_agent.yaml:139-155). النداء بيشغّل `__call__` (agents.py:870-892) اللي بيلف المهمة في template مدير ويجمع report، و`provide_run_summary` بيضيف ملخص ذاكرة الابن. مفيش depth limit ولا isolation (نفس العملية)، والأهم: managed agents ممنوعين مع remote executor (agents.py:1610-1611).

**planning + memory + final_answer (سؤال 4).** `planning_interval` بيولّد `PlanningStep` أول خطوة وكل N خطوة (552-569)، وإعادة الخطة بتشوف "facts survey" + `remaining_steps` (709) — ده بيقلل الانحراف، مش التفكير الزيادة؛ بالعكس بيضيف LLM calls. المكابح الحقيقية: (أ) `max_steps` hard cap؛ (ب) `final_answer()` بترمي `FinalAnswerException(BaseException)` (local:1600-1662) فكود الموديل مش قادر يمسكها؛ (ج) `_handle_max_steps_reached` بيجبر إجابة نهائية بـLLM call (agents.py:627-639)؛ (د) `final_answer_checks` تقدر ترفض الإجابة وتعيد الـloop بـerror في الذاكرة (615-620 + test_agents.py:664-737).

**اللي مش موجود:** loop detector أو token budget — `Monitor` (monitoring.py:81-117) بيجمع tokens/durations للعرض بس، والـmemory append-only بلا compaction (memory.py:92-150)؛ التخفيض الوحيد `summary_mode` بيشيل `model_output`/plan عند إعادة التخطيط (memory.py:94,175).

## 3. أفكار قابلة للنقل

1. **عقد أحداث الخطوة (Step-event envelope)** — `_run_stream` بيبعت events كل واحدة معاها `step_number`/`timing`/`token_usage`. ليه شغال: فصل "الـloop" عن "العرض"؛ SSE/UI يستهلك أنواع ثابتة. **التكلفة S.**
2. **Run envelope منظم** — `RunResult(output, state, steps, token_usage, timing, messages)` (agents.py:196-246, 507-538) + `memory.get_full_steps()`. ليه شغال: كل run بيطلع artifact واحد قابل للتخزين والمقارنة في الإيفالز. **S/M.**
3. **واجهة executor من 3 methods كحدود معمارية** — لو احتجنا تنفيذ كود (تحليلات/Excel/حسابات)، الـloop يتكلم مع `__call__ -> (output, logs, is_final_answer)` بس. ليه شغال: بتغيّر مكان التنفيذ من غير لمس الـloop. **S للواجهة، L للـsandbox الحقيقي.**
4. **Post-condition hooks قبل قبول الإجابة** (`final_answer_checks`) — فشل الشرط يتحول لـerror في الذاكرة والوكيل يعيد المحاولة بدل ما نكسر الـprompt. **S.**
5. **إعادة تخطيط دورية مع `remaining_steps`** بدل خطة واحدة للمهام الطويلة (jobs). **M.**

## 4. التقاطع مع MaxP

- **عندنا نفس الفكرة أقوى:** بوابة الموافقات fail-closed بفهرسين `WRITE_TOOL_NAMES`/`DIRECT_WRITE_TOOL_NAMES` + حارس `unclassified_mutating_tools()` وبتحويل `approval_mode` (registry.py:183-375)، و`AWAITING_APPROVAL` في الـruntime (base.py:1215-1245). smolagents مفيهاش مقابل: الأدوات بتتنفذ كـPython callable مباشرة (`return func(*args, **kwargs)` local:933-946) — مفيش interceptor.
- **عندنا memory أحسن:** `ToolResultCompactor` + `stall_guard` مقابل append-only عندهم.
- **ناقص عندنا:** sandbox للكود (#4/ASI05)، streaming/SSE (#9)، spans (#6)، run artifact للإيفالز (#1).
- **تعارض جوهري:** الـRemote executor بيحقن كود الأدوات جوه الـsandbox (tools.py:1335 + remote:94-113) — يعني write tool جوه الكود هتتنفذ بعيد عن بوابة الموافقات. ومع `LocalPythonExecutor` كل الأدوات `static_tools` متاحة للكود المولّد بلا أي per-call check.
- **الكاش:** MaxP ممنوع prompt patching؛ smolagents بتحقن الأدوات في الـsystem prompt (test_agents.py:522-536) — يخالف قانون الكاش.

## 5. اللي ناخده فعلًا

1. **Step-event contract + SSE** في `apps/ai-service/src/agents/base.py` (أو `src/pipeline/`): `{type: step_started|action|observation|awaiting_approval|final, step, tokens, timing}`، والـbackend يستهلكه كـSSE. **S.**
2. **Run envelope + step rows** في `apps/ai-service/src/agents/run_result.py` يتخزن في `activity_logs` (أو جدول `agent_run_steps`) — يخدم #1 و#6. **S.**
3. **حدود `PythonExecutor` لأداة حساب read-only** (`sandbox_compute`) في `apps/ai-service/src/tools/definitions/` بواجهة التلات methods، بدون أي write tool. **M للواجهة / L للعزل الحقيقي.**

## 6. اللي مانخدهوش + السبب

- **CodeAgent كآلية أكشن:** بينقل سلطة التنفيذ للكود المولّد، وده عكس "deny-list is the enforcement"؛ مفيش hook per-call والموافقات مش قابلة للفرض جوه sandbox. **تعارض قوانين + L.**
- **LocalPythonExecutor كحد أمان:** الريبو نفسه بيقول مش sandbox (README:270)، والـtimeout مش بيقتل الـthread (local:298-301). مش حل لـASI05.
- **E2B/Modal/Blaxel:** secrets وتكلفة وبيانات خارج الحدود + تعارض "no AI keys in filesystem" وملكية tenants، وكمان ممنوعين مع managed agents (1610).
- **Managed-agent hierarchy:** MaxP عنده `agent_handoff_to` topology-aware؛ عندهم نداء مباشر بدون سياق مؤسسي (tenant/RBAC/app-scope) ولا `escalate_to_human`.
- **الـmemory model:** append-only بلا compaction — عندنا أفضل.
- **الترخيص:** Apache-2.0 نظيف (نقل أفكار/كود بالـattribution مسموح)، لكن الترخيص مش المانع؛ المانع معماري.

## 7. الحكم

**REFERENCE** — للفجوات #4 (sandbox)، #6 (observability)، #9 (streaming)، وجزئيًا #1 (run artifact). مش **ADOPT**: ده library لبناء وكلاء، مش طبقة حكم؛ ونهجه "كود حر + sandbox" بيتعارض مباشرة مع deny-list/approval/cache-safe prompts عندنا. **code-as-action بالتحديد لا يناسب MaxP في مسار الشات أو أي مسار فيه write tools** — يناسب فقط كأداة حساب read-only معزولة.

**البديل الأرخص/الأفضل:** للـstreaming اعمل SSE فوق بوابة الموافقات الحالية (أنواع events مش مكتبة) — أسبوع؛ للـobservability استخدم OpenTelemetry GenAI semconv حوالين المراحل الموجودة في `process_with_skills` (أرخص من أي ترحيل)؛ ولو احتجت تنفيذ كود فعلاً، أداة حساب read-only في container محدود (mem/cpu/`cap_drop` + timeout قاتل) بدل CodeAgent.

**الترخيص والصيانة (GitHub API):** `Apache-2.0`، **30,793** star، forks **3,335**، open issues **672**، `pushed_at=2026-12-11T17:08:56Z`، created `2024-12-05`، آخر release **v1.27.0** (2026-05-29) والريبو على **1.27.0.dev0** → صيانة نشطة، لكنه مش framework إنتاجي multi-tenant. **الثقة: عالية.**

## 8. الأدلة

| الملف/المكان | اللي اتأكدت منه |
|:---|:---|
| `src/smolagents/agents.py:268-867` | الحلقة، `_run_stream`، planning step، `write_memory_to_messages`، `provide_final_answer` |
| `src/smolagents/agents.py:870-892` | `__call__` بتاع الـmanaged agent (لف المهمة + report) |
| `src/smolagents/agents.py:1258-1507` | `ToolCallingAgent`، `process_tool_calls`، `validate_tool_arguments` |
| `src/smolagents/agents.py:1507-1815` | `CodeAgent.__init__`/`create_python_executor`/`_step_stream` (parse → execute → observation) |
| `src/smolagents/local_python_executor.py:39-320` | whitelist/imports/DANGEROUS/operation caps/thread timeout |
| `src/smolagents/local_python_executor.py:853-946` | تنفيذ الأدوات كـcallables مباشرة (مفيش hook) |
| `src/smolagents/local_python_executor.py:1600-1793` | `FinalAnswerException`، `CodeOutput`، `PythonExecutor`، `LocalPythonExecutor` |
| `src/smolagents/remote_executors.py:42-241, 335-454, 551-730` | عقد `RemotePythonExecutor`، E2B، Docker (token/Dockerfile بدون USER) |
| `src/smolagents/memory.py:24-316` | `ActionStep`/`PlanningStep`/`TaskStep`، `summary_mode`، `AgentMemory`، `CallbackRegistry` |
| `src/smolagents/monitoring.py:37-117` | `TokenUsage`/`Timing`/`Monitor` (تجميع فقط) |
| `src/smolagents/tools.py:98-327, 1335-1360` | `Tool`، `to_code_prompt`، `validate_tool_arguments`، `get_tools_definition_code` |
| `src/smolagents/tool_validation.py:11-263` | `MethodChecker` / `validate_tool_attributes` |
| `src/smolagents/utils.py:189-251` | `parse_code_blobs` / `truncate_content` |
| `src/smolagents/prompts/code_agent.yaml:132-313` | الأدوات/الفرق في الـprompt، role change، final_answer salvage |
| `tests/test_agents.py:501-536, 664-737, 1292-1353` | max_steps، prompt baking، `final_answer_checks`، planning messages |
| `tests/test_planning_monitor_repeated.py:1-35` | إعادة التخطيط والـtoken totals بين runs |
| `tests/test_local_python_executor.py` (grep) | اختبارات `test_dangerous_builtins_calls_are_blocked`, `test_vulnerability_*`, `test_max_operations` |
| `tests/test_remote_executors.py:1-60` | تبديل الـexecutor + `send_tools`/`send_variables` |
| `README.md:38,228-272` | إعلان code agents + "30% fewer steps" + "LocalPythonExecutor مش sandbox" |
| `docs/source/en/tutorials/secure_code_execution.md` | حدود الأمان الموثقة + مقارنة approaches |
| `examples/sandboxed_execution.py:1-24` | التبديل الفعلي بين blaxel/docker/e2b/modal |
| `pyproject.toml` | extras: `e2b`/`docker`/`modal`/`blaxel`/`mcp`، version 1.27.0.dev0، Python ≥3.10 |
| `docs/research/agent-repos/00-MAXP-BRIEF.md:8-22,34-44` | عقود agent.json، بوابة الموافقات، الفجوات #1/#4/#6/#9 |
| `apps/ai-service/src/tools/registry.py:183-375` | `WRITE_TOOL_NAMES`/`DIRECT_WRITE_TOOL_NAMES` + الحارس fail-closed + `approval_mode` |
| `apps/ai-service/src/agents/base.py:1215-1245` | `AWAITING_APPROVAL` وربط الموافقة بالـruntime |
