# openai-agents-python — agent loop / handoffs / guardrails / sessions / tracing

> GitHub API (2026-12-12): MIT · 31,171 نجمة · 5,221 fork · pushed_at `2026-12-12T22:36:44Z` · HEAD محلي `497e4a9` · الحزمة `0.27.0` · Python ≥3.10 · 319 ملف Python في `src/agents` (~5.4MB).

## 1. المشكلة اللي بيحلها (جملتين + لمين)
SDK بيغلّف دورة حياة وكيل كاملة فوق Responses API: loop موديل↔أدوات، handoffs، guardrails، sessions، موافقات بشرية pause/resume، وtracing — بدل ما كل فريق يكتب الـloop بنفسه. لمين: فرق بتبني منتج وكلاء فوق OpenAI وبتقبل شكل SDK رأيي؛ مش بديل محايد لـMS Agent Framework (`README.md:10-21`).

## 2. الميكانيكا الحقيقية

### 2.1 مين بيملك الـloop (سؤال 1)
`Runner` واجهة رقيقة (`run.py:282`)، والملكية لـ`AgentRunner` ("experimental، مش public API"، `run.py:574-579`) والـloop جوه `_run_impl` `while True:` (`run.py:1055`). كل turn: `run_single_turn` (`run_internal/run_loop.py:2992`) بيجيب الأدوات والـprompt والـhandoffs (`:3044-3057`) → `get_new_response` (`:3141`) → `get_single_step_result_from_response` (`turn_resolution.py:4182`) → `process_model_response` (`:3324`) بيصنّف الاستجابة `ProcessedResponse` (`run_steps.py:179-219`) ويرجّع `NextStep*` (`:223-243`). القرار: `RunAgain` يكمّل، `FinalOutput` يشغّل output guardrails (`run.py:1367-1388`)، `Handoff` يبدّل `current_agent` ويقفل span الوكيل ويصفّر start hooks (`run.py:1559-1571`)، `Interruption` يرجّع `result.interruptions` (`result.py:595`). سقف الـturns 10 افتراضيًا (`run_config.py:45`، `run.py:1613-1622`).

### 2.2 Handoff: payload وcontext filtering
الـhandoff أداة function اسمها `transfer_to_<agent>` (`handoffs/__init__.py:231-243`)؛ `execute_handoffs` (`turn_resolution.py:548`) تنادي `on_invoke_handoff` (`handoffs/__init__.py:149`)، والـpayload اللي الموديل بيبعته يتحقق منه Pydantic `TypeAdapter` strict لو `input_type` متحدد (`:339-368`). الفلترة: `HandoffInputData{input_history, pre_handoff_items, new_items, run_context}` (`:71-100`) + `Handoff.input_filter` (`:159`) + فلتر عام (`run_config.py:377-383`)، مع فصل `input_items` (للموديل) عن `new_items` (تاريخ الجلسة) (`turn_resolution.py:761-770`). `nest_handoff_history` بيلخّص القديم داخل `<CONVERSATION HISTORY>` ويحتفظ بالرسائل lossless (`handoffs/history.py:29-33,83-104`) لكنه **opt-in وافتراضي False** (`run_config.py:385-398`)؛ والأخطر: input guardrails بتاعة الوكيل الوجهة **بتتخطى افتراضيًا** إلا لو `run_handoff_input_guardrails=True` (`run_config.py:524`؛ `tests/test_handoff_input_guardrails.py:69-77`) — تسليم مدخلات غير مفحوصة.

### 2.3 Guardrails: الشكل والترتيب وآخر حاجز
داتا مش prompts: ترجّع `GuardrailFunctionOutput{tripwire_triggered, output_info}` (`guardrail.py:20-34`). الـinput على أول turn فقط أو على `pending_input` عند resume (`run.py:1076-1080,1579-1591`)، وافتراضيًا **بالتوازي مع نداء الموديل** (`run_in_parallel=True`، `guardrail.py:101-104`؛ `run.py:1802-1888`). الحاجز: tripwire يرفع `InputGuardrailTripwireTriggered`، و`_reject_input_guardrail_tools` بيسجّل الرفض ويلغي tool tasks (`run_internal/guardrails.py:94-101`)، `raise_if_input_guardrail_rejected()` قبل جسم الأداة (`tool_execution.py:2128`)، والـrunner يلغي `model_task` لو `should_cancel_parallel_model_task_on_input_guardrail_trip()` (`run.py:1903-1906`) — الموديل يبدأ لكن الأداة لا. الـoutput على الـfinal output فقط (`run.py:1367-1419`؛ مسار blocked-output يستبدل الرد بدل الرمي لو الرد من tool terminal). tool-level guardrails: `allow/reject_content/raise_exception` (`tool_guardrails.py:41-78`)، تنفيذها `tool_execution.py:2867-2938`، وسبقها للموافقة بـ`pre_approval_tool_input_guardrails` (`run_config.py:153`؛ الافتراضي بعدها `tool_execution.py:1998-2036` مقابل `:2109`). الموافقة: `needs_approval` على `FunctionTool` (`tool.py:516`) → `ToolApprovalItem` كـrun_item بدون استدعاء الجسم (`tool_execution.py:1941-2043`)؛ التنفيذ بعد `state.approve()` + `Runner.run(agent, state)` (`run_state.py:1550-1565`، `result.py:621-643`). الحاجز الأخير = حالة الـrun.

### 2.4 Sessions/الدوام + Tracing (سؤالان 2 و3)
- **Sessions:** درجتين. `Session` protocol (`memory/session.py:70-112`) بتنفيذَي `SQLiteSession` (ملف أو `:memory:`، `memory/sqlite_session.py:18-56`) و`OpenAIConversationsSession` (server-side، `memory/openai_conversations_session.py:17-29`)؛ مفيش Postgres هنا. و`RunState` هو حدّ الـpause/resume الدائم (`run_state.py:881-912`): `to_json` بإصدارات schema 1.26/1.27 (`:2095-2104`)، `to_string/from_json` (`:2491,2643`)، `approve/reject` + `pending_input` (`:1550-1602,938-940`)، والـresume بيعالج pending session append قبل الموديل التالي بدون إعادة تنفيذ tool (`:899-904`). compaction كديكوريتور Session بينادي `responses.compact` بعد threshold=10 (`memory/openai_responses_compaction_session.py:37,92-110`).
- **Tracing:** **مش OpenTelemetry** (صفر تطابق لـ`opentelemetry` في `src/agents`). spans داخلية: `AgentSpanData/TaskSpanData/TurnSpanData/FunctionSpanData/GenerationSpanData/HandoffSpanData/GuardrailSpanData` (`tracing/span_data.py:28-318`) فوق `Span` بـ`trace_id/span_id/span_data` (`tracing/spans.py:59-140`)، وواجهات `TracingProcessor/TracingExporter` (`tracing/processor_interface.py:10-157`). الـexporter المتاح `BackendSpanExporter` بيبعت الـtraces لـ`https://api.openai.com/v1/traces/ingest` (`tracing/processors.py:45-55`) بمفتاح من `OPENAI_API_KEY` env (`:105-116`)، و`trace_include_sensitive_data` افتراضيًا true (`run_config.py:53-56,421-427`).

### 2.5 مقابل process_with_skills + بوابة الموافقات (سؤال 4)
عندنا pipeline ثابت `retrieve_knowledge → process_with_skills → validate_reply` (`apps/ai-service/src/agents/base.py:1064-1072`، `skills_pipeline.py:690`). الحاجز جوه tool wrapper: `WRITE_TOOL_NAMES` fail-closed بترجع `awaiting_approval` + draft ومش بتتنفذ (`skills_pipeline.py:112-189`، `src/tools/registry.py:183-258`)، والتنفيذ برّه الـloop عبر ApprovalService من `/resume` (`src/api/resume.py:66-78`). عندهم الحاجز = قرار لكل `call_id` مسجّل في `RunState` والأداة عادية داخل الـloop. الفرق الجوهري: تصنيف **بالاسم** + خدمة تنفيذ خارجية قابلة للتدقيق عندنا، مقابل قرار **لكل نداء** مخزّن في checkpoint عندهم. عندهم guardrail يقفل الأداة قبل/بعد الموافقة بترتيب مضبوط؛ عندنا `validate_reply` بيقفل الرد مش الأداة.

## 3. أفكار قابلة للنقل (المفهوم + ليه شغال + التكلفة)
1. **snapshot interruption بإصدار schema** (`run_state.py:881-912,2095-2104`): خزّن generated items + approvals + pending session batch + version، فيعيد الـresume نفس النقطة بدون tool مكرر. M.
2. **handoff payload ملخّص بماركرات** (`handoffs/history.py:29-104`): ملخص للقديم + lossless للمهم — يحل انفجار الcontext في تفويض متعدد. M.
3. **tool guardrails كbehavior enum** (`tool_guardrails.py:41-78`): `reject_content` ترجّع رسالة وتكمّل، `raise` توقف — رفض بدون قتل المحادثة. S.
4. **guardrail output_info كداتا** (`guardrail.py:20-34`): نتيجة قابلة للتسجيل والتحويل لمقياس evals (بدل `must_contain` الهش). S.
5. **compaction كديكوريتور جلسة** (`openai_responses_compaction_session.py:92-110`): نفس فكرة `ToolResultCompactor` (`apps/ai-service/src/agents/compactor.py:27`) بس على الجلسة كلها ويمكن ربطها بjob ليلي (فجوة #2). M.
6. **input guardrail بالتوازي + tool gate** (`run_internal/guardrails.py:94-101`، `tool_execution.py:2128`): latency أقل من غير تنفيذ تحت حكم معلّق. M.

## 4. التقاطع مع MaxP
**عندنا نفس الفكرة:** guardrails (`base.py:969-995`)، approvals+resume+checkpoint (`api/resume.py:66`، `workflows/postgres_checkpoint.py:6,32` على `agent_framework.CheckpointStorage`)، compaction (`agents/compactor.py:27`)، handoff/as_tool (`base.py:913-947`)، Pydantic tools + deny-list (`registry.py:183,260`).
**ناقص:** snapshot موحّد صغير للـrun كله؛ handoff payload تضامني بدل blind؛ tool guardrails بترتيب مضبوط؛ streaming/SSE (فجوة #9؛ عندهم `RunResultStreaming`)؛ code sandbox (فجوة #4؛ عندهم Docker/UnixLocal، `README.md:73-78`)؛ OTel GenAI (فجوة #6؛ عندهم spans مش OTel، وعندنا activity_logs).

## 5. اللي ناخده فعلًا
1. **نمط RunState مصغّر:** `schema_version` + pending-write reconciliation في `apps/ai-service/src/services/approval_service.py` + `src/api/resume.py` — resume آمن بعد إعادة تشغيل worker (فجوة #7) بدون لمس CheckpointStorage.
2. **handoff summary payload** في `apps/ai-service/src/agents/base.py` (`get_handoff_descriptions`/`as_tool`) + أداة `agent_handoff_to`: ملخص حدود بدل تمرير كل السياق.
3. **tool guardrails enum + ترتيبها مع الموافقة** في `apps/ai-service/src/tools/gateway.py`: نقطة مرور واحدة تفرّق `reject_content` من `raise` وموضع guardrail مقابل approval.

## 6. اللي مانخدهوش + السبب
- **استبدال MAF بالـSDK:** إعادة كتابة العقود وفقدان `PostgresCheckpointStorage` وتثبيت 1.8.1 لوظائف موجودة — L بلا عائد، والـSDK مش backend multi-tenant.
- **tracing الافتراضي:** بيانات tenants لـ`api.openai.com` بمفتاح env — يخالف "no AI keys in filesystem" و`trace_include_sensitive_data` افتراضي true.
- **sandbox:** infra وmounts/snapshot/تأمين — L خارج نافذة أسبوعين ويحتاج قرار ops.
- **voice/realtime:** مفيش use-case عربي حالي؛ صيانة عالية بلا فجوة مسجّلة.

## 7. الحكم: هل ده أفضل حل للفجوة؟ (سؤال 5)
**REFERENCE**. للـloop البديل الملموس هو **MS Agent Framework 1.27.0** (إحنا على 1.8.1، ومعه CheckpointStorage/WorkflowCheckpoint وHITL بـ`UserInputRequiredException` (`base.py:1215`)) — ترقيته أرخص وأقرب لسياقنا، خصوصًا أن tracing هنا مش OTel فلا يحل فجوة #6. قيمة الريبو = مرجع سلوك HITL state machine + handoff payload + ترتيب guardrails/approval. الثقة: **عالية**.

## 8. الأدلة (ملفات/أسطر)
الريبو: `run.py` (282، 574-579، 1055، 1076-1080، 1367-1419، 1559-1571، 1613-1622، 1802-1906) · `run_internal/run_loop.py` (2992، 3044-3057، 3141) · `run_internal/run_steps.py` (179-307) · `run_internal/turn_resolution.py` (548، 689-810، 3324، 4182) · `run_internal/guardrails.py` (94-101، 123-353) · `run_internal/tool_execution.py` (1941-2043، 2109-2128، 2867-2938) · `guardrail.py` (20-104) · `tool_guardrails.py` (41-78، 60-118) · `tool.py` (471، 516) · `handoffs/__init__.py` (71-100، 126-243، 339-411) · `handoffs/history.py` (29-33، 83-104) · `result.py` (595، 621-643) · `run_state.py` (881-912، 1550-1602، 2095-2104، 2491، 2643) · `memory/session.py` (70-112) · `memory/sqlite_session.py` (18-56) · `memory/openai_conversations_session.py` (17-29) · `memory/openai_responses_compaction_session.py` (37، 92-110) · `tracing/span_data.py` (28-318) · `tracing/spans.py` (59-140) · `tracing/processors.py` (45-55، 105-116) · `tracing/processor_interface.py` (10-157) · `tracing/setup.py` (39-66) · `run_config.py` (45، 53-56، 153، 377-398، 408-427، 524) · `agent.py` (204-231) · `README.md` (10-21، 73-78) · `pyproject.toml` (2-10).
اختبارات: `tests/test_guardrails.py` (50-150) · `tests/test_handoff_input_guardrails.py` (43-143) · `tests/test_hitl_session_scenario.py` (32-120).
MaxP: `apps/ai-service/src/agents/base.py` (905-947، 969-995، 1064-1072، 1189-1245) · `src/pipeline/stages/skills_pipeline.py` (112-189، 690) · `src/tools/registry.py` (183-280) · `src/workflows/postgres_checkpoint.py` (6، 32-117) · `src/agents/compactor.py` (27-161) · `src/api/resume.py` (66-100) · `docs/research/agent-repos/00-MAXP-BRIEF.md` (§4-§7).
