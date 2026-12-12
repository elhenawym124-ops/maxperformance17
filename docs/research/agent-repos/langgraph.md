# langgraph — durable state / checkpoints / interrupts / streaming

## 1. المشكلة اللي بيحلها (جملتين + لمين)

LangGraph طبقة orchestration منخفضة المستوى لبناء agents/workflows **stateful طويلة التشغيل**: بتحفظ الـstate بعد كل superstep، وتوقف التشغيل عند نقطة وتستأنف منها بعد دقايق أو أيام أو بعد crash، وتطلّع الأحداث live للـUI. الجمهور: فرق بتبني multi-actor agents تشغيلية (support/ops) محتاجة replay وموافقة بشرية ومراقبة — مش اللي بيكتب chatbot بيرد رد واحد.

## 2. الميكانيكا الحقيقية (الملفات/الـclasses الأساسية وإزاي بتشتغل)

- **الـgraph بيتحوّل channels.** `StateGraph` بيمسح type hints: كل حقل بيبقى channel — `LastValue` افتراضي، `BinaryOperatorAggregate` لو `Annotated[T, reducer]` بـcallable من ٢ بارامتر (`libs/langgraph/langgraph/graph/state.py:1832-1939`, `_get_channel/_is_field_binop`).
- **الـloop هو Pregel superstep.** `PregelLoop.tick()` بتحضّر tasks وتشوف `interrupt_before`، `after_tick()` بتنادي `apply_writes` اللي بيحدّث `versions_seen`، يستهلك channels اللي اتقرت، يجمّع الـwrites لكل channel ويطبّق الـreducer، ويرجّع channels اللي اتغيرت (`pregel/_loop.py:679-781`, `pregel/_algo.py:233-344`).
- **الـcheckpoint هو حامل الـstate.** الـTypedDict فيه `v, id (uuid6 monotonically increasing), ts, channel_values, channel_versions, versions_seen, updated_channels` (`libs/checkpoint/langgraph/checkpoint/base/__init__.py:101-133`؛ التهيئة في `pregel/_checkpoint.py:70-78`, `LATEST_VERSION=4`).
- **PostgresSaver = ٣ جداول.** `checkpoints(thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id, type, checkpoint JSONB, metadata JSONB)` + `checkpoint_blobs(thread_id, checkpoint_ns, channel, version, type, blob BYTEA)` + `checkpoint_writes(..., task_id, task_path, idx, channel, type, blob)` (`libs/checkpoint-postgres/langgraph/checkpoint/postgres/base.py:46-94`). القيمة الأولية البسيطة تفضل JSONB جوه الـcheckpoint، وأي قيمة كبيرة/مركّبة تروح blob مستقل بنسختها (`_dump_blobs` :767-790)؛ القراءة `SELECT_SQL` بتعمل join على `checkpoint_blobs` بversions + تجمّع `pending_writes` (:96-121).

**إجابات الأسئلة المخصصة (مدموجة هنا عشان كلها mechanics):**

- **س1 — بيتحفظ إيه بالظبط؟** channel values كاملة لكل حقل، + `channel_versions` (نسخة رقمية/hex لكل channel)، + `versions_seen` (كل node شاف أنهي نسخة — ده اللي بيحدد مين يشتغل بعد كده)، + `updated_channels`، + **pending writes** منفصلة قبل الـsuperstep (`put_writes`) عشان crash/retry ميعيدش side effect (`pregel/_loop.py:492-586`, `_algo.py:233-344`). الـversion بيتولّد `get_next_version` (increment + hex suffix) في postgres saver (:826-834).
- **س2 — شكل `interrupt()` والـresume:** `interrupt(value, response_schema=...)` بيقرأ scratchpad؛ لو فيه resume value بيرجّعه (بعد validation لو Pydantic/TypedDict/dataclass)، لو مفيش بيرمي `GraphInterrupt(Interrupt(value, id=xxh3(ns, answered_count), response_schema))`. الاستئناف بـ`Command(resume="v")` أو `Command(resume={interrupt_id: value})` (`langgraph/types.py:976-1121`, `Command` :905-955). Strict mode بيرفض id مش pending بـ`UnknownInterruptError` وبيكتب صفر checkpoints (اختبارات: `libs/langgraph/tests/test_strict_resume.py:90-145`, ambiguous single value :161-180, non-strict :201-211).
- **س3 — durability + retry + timeout + time-travel:** `Durability = "sync" | "async" | "exit"` (افتراضي async) — sync يكتب قبل الـstep، exit يكتب عند الخروج بس (`types.py:100-106`, `pregel/main.py:2723-2724`). `RetryPolicy(initial_interval, backoff_factor, max_interval, max_attempts=3, jitter, retry_on)` وبيتمسح الـ`task.writes` قبل كل محاولة عشان مفيش writes مكررة (`types.py:497-516`, `pregel/_retry.py:582-692`). `TimeoutPolicy(run_timeout, idle_timeout, refresh_on)` — idle بيتجدد بالـheartbeat/progress وكمان run_timeout صلب (`types.py:530-593`). Time-travel: `get_state_history(filter, before, limit)` بتفويض لـ`checkpointer.list` (`pregel/main.py:1530-1568`, `checkpoint/base/__init__.py:285-307`) — replay `graph.invoke(None, checkpoint.config)` بيعيد تنفيذ اللي بعد النقطة بس (`tests/test_time_travel.py:69-110`).
- **س4 — Streaming:** `StreamMode = values | updates | checkpoints | tasks | debug | messages | custom | tools` (`types.py:133-148`)؛ الفلترة في `PregelLoop._emit` (`_loop.py:1651-1685`)، و`output_writes` بيرفع الـinterrupt في `updates`/`values` (`_loop.py:1687-1737`)؛ `messages` = token-by-token عبر `StreamMessagesHandler` (`pregel/_messages.py:99`). على مستوى HTTP فيه SSE client كامل: `Accept: text/event-stream` + `SSEDecoder` + shared-stream controller (`libs/sdk-py/langgraph_sdk/_async/http.py:212-218`, `sse.py:74`, `stream/controller.py:97`).
- **س5 — subgraphs/supervisor/swarm:** subgraphs بتشارك الـcheckpointer وتحتها `checkpoint_ns`، و`Command.PARENT` بيرجّع التحكم للأب (`types.py:915-955`). **مفيش** `langgraph-supervisor` ولا `langgraph-swarm` في المونوريبو ده — البحث في `libs/` رجّع ١٨ نتيجة كلها تعليقات/اختبارات (`prebuilt/tool_node.py:1008`), يعني باكيدجات منفصلة.

## 3. أفكار قابلة للنقل (مرقمة)

1. **Interrupt-id + strict-resume contract** للاعتمادات: كل draft بياخد `id = hash(ns, answered_count)`، والاستئناف map بالـid، ورفض صريح لأي id مش pending بدون أي كتابة. ليه شغال: بيقفل إعادة الموافقة على draft اتستهلك وبيمنع bleed بين موافقتين متوازيين. **S**.
2. **Stream part taxonomy** ثابتة (values/updates/messages/custom/tools) بدل «كل مرة ابعت الـstate كله» + interrupt كـpart مستقل. ليه شغال: العقد واحد بين الـbackend والـfrontend والاختبارات. **M**.
3. **Checkpoint conformance suite** كباكيدج مستقل فيه capability matrix (`put, put_writes, get_tuple, list, delete_thread, copy_thread, prune`) (`libs/checkpoint-conformance/README.md:19,64-81`): أي storage جديد يتحاكم على نفس العقد. **S-M**.
4. **Encrypted serde على مستوى البلوب** (`checkpoint/serde/encrypted.py:8-80`): تشفير قيم الـcheckpoint الحساسة من غير تشفير الداتابيز كلها. **S**.
5. **static breakpoints** (`interrupt_before/after`، `graph/state.py:1181-1223`) كوقف إجباري على stage قبل مراجعة بشرية. **M**.

## 4. التقاطع مع MaxP (إيه عندنا بنفس الفكرة / إيه ناقص)

**عندنا بالفعل:** `PostgresCheckpointStorage(CheckpointStorage)` بـsave/load/get_latest/list/delete على `ai.checkpoints` (`apps/ai-service/src/workflows/postgres_checkpoint.py:6,32-91`, `src/db/models/checkpoint.py:14-27`)، والـpipeline بيتشغّل أصلاً كـMS AF Workflow بـ`checkpoint_storage` و`checkpoint_id` و`responses` للاستئناف (`src/pipeline/sdk_workflow.py:300-343`) — وده حرفيًا نفس فكرة interrupt/resume. بوابة الموافقات أقوى من LangGraph في الـdomain: `WRITE_TOOL_NAMES`/`awaiting_approval` draft (`src/pipeline/stages/skills_pipeline.py:112-189`)، وresume بـ`draft_id` + انتهاء صلاحية ٧ أيام + 403 cross-tenant (`src/api/resume.py:66-107`) + transitions idempotent (`src/workflows/approval.py:289-379`).

**ناقص:** (أ) **لا history/time-travel** — الـstorage عنده `get_latest` بس، مفيش list/fork/replay contract زي `get_state_history` + `invoke(None, cp.config)`. (ب) **لا SSE** في شات الـtenant — الـ`StreamingResponse` موجود في `src/api/admin/self_review.py:10,127,162` بس، وبحث `grep` على `apps/backend/src` و`apps/frontend/src` رجّع صفر SSE حقيقي. (ج) **لا strict interrupt-id contract**: الاستئناف بالـdraft_id، مفيش فحص «الـdraft ده يخص الـcheckpoint الحالي فعلاً» بأسلوب `test_interrupt_state.py:199` (resume على الـlatest checkpoint مبيعيدش تنفيذ مهمة خلصت). (د) **لا durability modes** ولا idle/run timeout لكل node (الـ`stall_guard.py` loop-guard مش timeout semantics).

## 5. اللي ناخده فعلًا (1-3 + المكان المقترح)

1. **strict-resume contract** على `apps/ai-service/src/api/resume.py` + `src/services/approval_service.py`: عمود `resume_key` (= thread_id + checkpoint head + action_type) ورفض 409 لأي draft مش pending على نفس الـhead، من غير أي كتابة. ده أغلى فكرة عندهم وأرخص واحدة ننقلها.
2. **SSE part taxonomy** في endpoint جديد `apps/ai-service/src/api/chat.py` (`StreamingResponse`، events: `values|updates|messages|tools|interrupt`) + مرآة بسيطة في `apps/backend` proxy؛ الأساس موجود في `self_review.py`.
3. **conformance tests** على الـstorage عندنا في `apps/ai-service/tests/pipeline/` — عقد put/load/list/delete/copy/expiry على `PostgresCheckpointStorage` قبل أي ترقية للـframework.

## 6. اللي مانخدهوش + السبب (تكلفة/تعارض قوانين/ترخيص)

- **التبنّي الكامل (ADOPT):** `langgraph` 1.3.3 بيعتمد `langchain-core>=1.4.7,<2` (`libs/langgraph/pyproject.toml:25-32`)، وكل الـruntime عنده superstep/channels/Runnables. عندنا MS AF 1.8.1 مستخدم جوه الـpipeline والـprompt cache والـtool loop والـapproval gateway — الهجرة = إعادة كتابة، **L**، ومش داخلة في ≤٢ أسبوع لمطوّر واحد.
- **`create_react_agent` / `ToolNode`:** deprecated لصالح `langchain.agents` (`libs/prebuilt/langgraph/prebuilt/chat_agent_executor.py:54-57,66-75`)، يعني الـagent loop المحدَّث بيجيب `langchain` كتبعية إضافية.
- **`HumanInterrupt`/`HumanInterruptConfig`:** اتنقلت لـ`langchain.agents.interrupt` ومعلَّمة deprecated (`libs/prebuilt/langgraph/prebuilt/interrupt.py:7-11`).
- **DeltaChannel / Transcript / stream_events(v3):** ميزات beta داخلية (`channels/delta.py`, `channels/transcript.py`) — تعقيد بدون فايدة لحجمنا.
- الترخيص **MIT** (LICENSE + GitHub API) — مش عائق؛ العائق معماري.

## 7. الحكم: هل ده أفضل حل للفجوة؟

**REFERENCE** — لأ، مش أفضل حل. عندنا الـdurable state والـHITL resume **بالفعل** على MS AF(`workflow.run(checkpoint_id=..., responses=...)`)، فاللي ناقص مش framework، هو ٤ حاجات صغيرة. البدائل مرتبة بالتكلفة/زمن الهجرة:

1. **SSE عندنا (الأرخص، أنصح بيه):** endpoint في FastAPI بـ`StreamingResponse` + events typed، أيام مش أسابيع، صفر تبعيات جديدة، وبيسدّ فجوة #9.
2. **ترقية MS AF 1.8.1 → 1.27.0** (PyPI بيقول latest = **1.27.0** مش 1.26.0 زي ما كان مكتوب في البريف) + heartbeat lease/TTL على `ai.checkpoints` + tests للاستئناف بعد restart. التكلفة = bump + regression على contract tests؛ أقل بكتير من هجرة framework.
3. **لو عايزين replay/time-travel فعلي:** جدول append-only `ai.checkpoint_events` + endpoint list/replay — **M**، بيغطي الفكرة بدون framework جديد.

ناخد من LangGraph **الأفكار** (strict interrupt-id، stream taxonomy، conformance tests)، مش الكود ولا الاعتماد. الثقة: **عالية** — مبنية على قراءة `sdk_workflow.py`/`resume.py`/`approval.py` بتوعنا + الميكانيكا عندهم.

## 8. الأدلة (ملفات/أسطر)

**LangGraph (محليًا تحت `_agent-repos/langgraph`):** `README.md:24,37-43` (الادعاءات) — `libs/langgraph/pyproject.toml:7,10,25-32` — `langgraph/types.py:100-148,497-593,663-735,784-808,905-955,976-1121` — `langgraph/pregel/_algo.py:233-344` — `langgraph/pregel/_checkpoint.py:65-78` — `langgraph/pregel/_loop.py:492-586,679-781,1651-1737` — `langgraph/pregel/_retry.py:582-692` — `langgraph/pregel/main.py:1480-1568,2723-2724` — `langgraph/graph/state.py:1181-1223,1832-1939` — `langgraph/graph/message.py:69,475-479` — `langgraph/pregel/_messages.py:99` — `libs/checkpoint/langgraph/checkpoint/base/__init__.py:101-156,285-350` — `libs/checkpoint/langgraph/checkpoint/serde/encrypted.py:8-80` — `libs/checkpoint-postgres/langgraph/checkpoint/postgres/base.py:46-121,767-834` — `libs/prebuilt/langgraph/prebuilt/interrupt.py:7-11` — `libs/prebuilt/langgraph/prebuilt/chat_agent_executor.py:54-75` — `libs/prebuilt/langgraph/prebuilt/tool_node.py:983-1006` — `libs/sdk-py/langgraph_sdk/_async/http.py:212-218`, `sse.py:74`, `stream/controller.py:97` — `libs/checkpoint-conformance/README.md:19,64-81` — اختبارات: `tests/test_strict_resume.py:90-211`, `tests/test_interruption.py:120-209`, `tests/test_time_travel.py:69-110`, `tests/test_interrupt_state.py:199,462`.
**MaxP:** `apps/ai-service/src/pipeline/checkpointer.py:27-121` — `src/workflows/postgres_checkpoint.py:6,32-91` — `src/db/models/checkpoint.py:14-27` — `src/pipeline/sdk_workflow.py:300-343` — `src/workflows/approval.py:289-379` — `src/api/resume.py:66-107` — `src/pipeline/stages/skills_pipeline.py:112-189` — `src/api/admin/self_review.py:10,127,162` — `apps/ai-service/pyproject.toml:42`.
**الحالة:** GitHub API `langchain-ai/langgraph` = **46,235 stars**، `pushed_at 2026-12-12T02:02:04Z`، `license MIT`، `archived false`، open issues 519 (استعلام 2026-12-12). PyPI: `langgraph 1.3.3`, `requires-python >=3.11`؛ `agent-framework` latest **1.27.0**. (GitHub API لريبو microsoft/agent-framework رجّع 403 rate-limit؛ اعتمدت PyPI + `raw.githubusercontent.com/.../LICENSE` = MIT.)
