# deepagents — harness: planning, subagents, virtual filesystem, context middleware

> الريبو: `langchain-ai/deepagents` (GitHub API: **31,969 star / 4,542 fork / 252 open issue / MIT / pushed_at 2026-12-12** — نشط يوميًا، آخر إصدار محلي `0.7.49` بتاريخ 2026-12-10). نسخة الـcheckout: `libs/deepagents/pyproject.toml:3`.

## 1. المشكلة اللي بيحلها (جملتين + لمين)

مشكلة "الـcontext بيتحرق" في الوكلاء الطويلة: كل tool result وملف ورسالة بتتكدس في الـwindow، فالوكيل إما يقطع الشغل أو يهلوس من فقدان معلومات. Repo ده بيبني **runtime كامل** يخلّي الوكيل يدير ذاكرته بنفسه: يكتب الملفات في FS افتراضي، يخرّج النواتج الكبيرة لملفات ويسيب stub فيه المسار، ويلخّص لما يقرب من سقف الموديل، ويفوّض مهام لمكاتب فرعية بعزل context. الجمهور: مبرمجين بيبنوا coding/research agents على LangGraph — **مش** منصة SaaS متعددة المستأجرين.

## 2. الميكانيكا الحقيقية (الملفات/الـclasses الأساسية وإزاي بتشتغل)

نقطة الدخول `create_deep_agent` في `deepagents/graph.py:296-315` — الدالة بتبني stack من `AgentMiddleware` وتمرره لـ`create_agent` (graph.py:1069-1082). الـmiddleware هنا **مش** أداة: بتعترض كل `wrap_model_call` فتقدر تفلتر tools، تحقن system-prompt، وتحوّل الرسائل (شرح الفكرة في `middleware/__init__.py:15-33`).

**(س1) ترتيب الـstack وفايدة كل واحد** — الترتيب الفعلي في `graph.py:966-1049`:
1. `FilesystemMiddleware` — بتضيف ls/read/write/edit/delete/glob/grep (+execute لو الـbackend بيدعم) (filesystem.py:1736-1737). **إجبارية، مينفعش تتشال** (graph.py:266-281).
2. `SubAgentMiddleware` — بتضيف أداة `task` (graph.py:975-986).
3. `_ParentNotifierMiddleware` — إشعار الأب (graph.py:989).
4. `SummarizationMiddleware` — التلخيص التلقائي (graph.py:990).
5. `PatchToolCallsMiddleware` — إصلاح tool_calls الناقصة عشان الـhistory مايكسرش (graph.py:991).
6. `AsyncSubAgentMiddleware` — مكاتب remote غير blocking (LangSmith deployments) (graph.py:995-998).
7. profile middleware لكل موديل → 8. `SkillsMiddleware` (لو skills) → 9. **prompt caching** → 10. `MemoryMiddleware` (AGENTS.md) → 11. `HumanInTheLoopMiddleware` (لو `interrupt_on`) → 12. `UnsupportedContentMiddleware` → 13. `ModelRefusalMiddleware` → 14. `_ToolExclusionMiddleware`.

**تصحيح مهم للعنوان:** الـplanning/todo **مش** في الـstack الافتراضي. `TodoListMiddleware` (أداة `write_todos`) اتشالت كـdefault في **v0.7.0** بقرار breaking (CHANGELOG سطر 479؛ تأكيد في `tests/unit_tests/test_graph.py:1994-2002`)، وبقت opt-in زي ما `profiles/harness/_openai_codex.py:63-77` بيعمل. يعني "harness فيه planning" = marketing؛ planning بقى قرار المستهلك.

**(س2) الـvirtual filesystem** — مش sandbox. `BackendProtocol` (`backends/protocol.py:1-6`) وتنفيذاته:
- `StateBackend` (`backends/state.py:38-48`): الملفات جوه **LangGraph state**، بتتعمل checkpoint كل step، بتعيش في الـthread بس.
- `FilesystemBackend` (`backends/filesystem.py:92-137`): ملفات حقيقية تحت `root_dir`، `virtual_mode=True` بيمنع `..`/`~` وأي مسار بره الـroot — بس التوثيق نفسه بيقول صريح إنه **"does not provide sandboxing or process isolation"**.
- `CompositeBackend` (`backends/composite.py:1-6`): توجيه بالـ**path prefix** — مثلاً `/conversation_history/` بيروح backend تاني.

الملفات الحقيقية بتتملأ إزاي: في الـCLI بيتعمل `FilesystemBackend(root_dir=project_root, virtual_mode=False)` فيبقى الشغل على القرص فعليًا، و`CompositeBackend` بيوجّه `/conversation_history/` و`/large_tool_results/` لمساحات منفصلة (`libs/code/deepagents_code/agent.py:3340-3408`). في الـSDK، `StateBackend` بيبدأ فاضي وبيتملأ من `invoke({"files": ...})` (رسالة الخطأ نفسها في state.py:63-77).

وإزاي بيحل overflow: **مش** بيمنع الملفات الكبيرة، بيمنع **بقاءها في الـprompt**. الملف يتقرأ بأداة `read_file` بـ`DEFAULT_READ_LIMIT = 1000` سطر (filesystem.py:1191-1192) فبيتقصّص من عند القراءة.

**(س3) الـsubagents** — أداة واحدة اسمها `task` (subagents.py:788) ووDescription بيقول حرفيًا "Launch an ephemeral subagent… each invocation is stateless by default: the agent sees only the prompt you give it and returns a single final report" (subagents.py:541-552). العزل:
- **isolated (default)**: الـsubagent بياخد وصف المهمة بس؛ الأب بيشوف **آخر رسالة** فقط (`DEFAULT_SUBAGENT_PROMPT`، subagents.py:447-450).
- **fork (experimental)**: بيورّث تاريخ الأب كامل + middleware بتاعه؛ وبيترفض لو حاول يفوّض subagent تاني recursive (`_FORK_RECURSION_REFUSAL`، subagents.py:90-92 و943-944).
- مفاتيح state مستثناة من الرجوع للأب: `messages/todos/structured_response/skills_metadata/pinned_skills/rubric` (subagents.py:452-483).
- **permissions مبتتشال**: الـsubagent بيورّث `permissions` بتاعة الأب لو ماحددهاش (subagents.py:200-209) — مفيش تصعيد صلاحيات صريح، ومفيش per-subagent budget أو API key منفصل.
- قارن بـMaxP: عندنا `agent_handoff_to` بينقل **المحادثة** لوكيل تاني في نفس المتجر (`apps/ai-service/src/tools/definitions/agents.py:81-86`) و`escalate_to_human` للبشري (`tools/definitions/escalate_human.py:86-96`)، و`BaseAgent.as_tool()` بيلف وكيل كأداة (`agents/base.py:913-927`). يعني عندنا **conversation transfer** ومفيش **sub-task بعزل window** — دول حاجتين مختلفتين.

**(س4) الأرقام** — ثلاث طبقات:
1. **Tool-result eviction**: `tool_token_limit_before_evict=20000` توكن و`human_message_token_limit_before_evict=50000` (filesystem.py:2023-2024)، والتحويل `NUM_CHARS_PER_TOKEN=4` (filesystem.py:1206) → الناتج الأكبر من ~80k حرف بيتكتب في `/large_tool_results/{tool_call_id}` والرسالة بتتحول stub فيه المسار.
2. **Auto-summarization**: لو الـmodel profile فيه `max_input_tokens` → `trigger=("fraction",0.85)` و`keep=("fraction",0.10)`؛ لو مفيش profile → `trigger=("tokens",170000)` و`keep=("messages",6)` (summarization.py:297-334). الـhistory الكامل بيتكتب `/conversation_history/{session_id}.md` والملخص بيشيل المسار (summarization.py:44-51 و1976-1981)، و`trim_tokens_to_summarize` بيبقى 4000 لو بنيت الـclass مباشرة و`None` جوّه الـfactory (summarization.py:2018-2019).
3. **Overflow fallback**: `ContextOverflowError` من المزوّد → يلخّص ويعيد المحاولة + يقصّ ذيل الـToolMessages (`_overflow_clip.py:1-13`، summarization.py:1986-1988). وفيه أداة `compact_conversation` بتتفتح عند **50% من الـtrigger** (summarization.py:2070 و2345-2347).

قارن عندنا: `ToolResultCompactor.compact` بتقص عند **1200 حرف** (head 500 / tail 300) وبتحوّل الليست لـidentifiers (`agents/compactor.py:9-10,41-76`) — **بترمي** التفاصيل مش بتخزّنها. و`compress_history(max_tokens=1000, keep_recent=15)` بيلخّص الـLLM في سطرين والقديم بيتحذف (`src/context/compressor.py:23-49`). و`_enforce_message_budget` بيعمل `pop` من أول الليستة لحد ما تنزل تحت الـbudget (`src/agents/middleware.py:73-89`) — حذف أعمى. الفرق الجوهري: deepagents **lossless-with-pointer**، إحنا **lossy**.

**(س5) سعر تبعية LangChain/LangGraph** — `pyproject.toml:22-31`: `langchain>=1.6`, `langchain-core>=1.9.4`, **`langchain-anthropic>=1.9.1`**، **`langchain-google-genai>=4.4.3`**، `langgraph>=1.3.3`, `langsmith>=0.16.12`, `wcmatch`, `packaging`، وPython `>=3.11` (pyproject.toml:8). يعني حتى لو مشغّل OpenAI/DeepSeek، الـSDK بيسحب SDKs أنثروبيك وجوجل كتبعيات **إجبارية**. والأهم: كل الميكانيكا فوق متشابكة مع LangGraph primitives (`CONFIG_KEY_READ/SEND` في state.py:7-8 و45-48، `DeltaChannel` reducer في graph.py:80، checkpointing/`Command`). مفيش نسخة framework-agnostic.

**(س6)** التفصيل في §7.

## 3. أفكار قابلة للنقل (مرقمة: المفهوم + ليه شغال + التكلفة)

1. **Evict-to-store بدل الحذف** — ناتج أداة أكبر من حد → يتكتب في store (Postgres/Redis) ويتحول stub فيه المعرّف + تعليمة "اقرأه لو محتاجه". شغال لأن الـtokens بتتحسب على اللي في الـprompt بس، والمعرفة بتفضل قابلة للاسترجاع بالطلب. **M**.
2. **Session archive + أداة استرجاع** — الـhistory الكامل يتأرشف في مكان ثابت والملخص يشيل مساره. شغال لأنه بيحوّل "النسيان" لقرار مقروء للوكيل بدل فقدان صامت. **S** عندنا (التاريخ متخزّن بالفعل).
3. **Trigger كنسبة من window الموديل** — `0.85` trigger / `0.10` keep مش أرقام ثابتة. شغال لأن سقوف الموديلات مختلفة، والـfraction بيمنع الـovershoot. **M**.
4. **Tool-arg truncation قبل التلخيص** — قصّ الـargs القديمة الكبيرة (write_file/edit_file) عند حد أقل من الـtrigger بدل دفع تكلفة ملخص كامل. شغال لأن أغلب الضخامة في الـargs مش في النص. **S**.
5. **Permission rules كبيانات (`allow|deny|interrupt` + operations + paths + first-match wins)** وتحويل `interrupt` لبوابة موافقات (`filesystem.py:391-415`, `_fs_interrupt.py:1-47`). شغال لأنه بيدّي تحكم على مستوى **المسار/الوسيط**، مش على مستوى اسم الأداة بس. **M**.
6. **HarnessProfile لكل موديل** — registry بـentry points لتعديل الـprompt/الـtools/الـmiddleware حسب الـmodel key (`profiles/_builtin_profiles.py:1-20`). شغال لأنه بيمنع `if model == ...` في قلب الكود. **M**.
7. **Sub-task بعزل window (أداة `task`)** — الأب يستلم رسالة أخيرة واحدة بس، ومفاتيح state الحساسة متتشالش (subagents.py:452-483). شغال لأنه بيقلل الـcontext بدون ما يقلل القدرة. **L** (محتاج runtime يدعم checkpoint namespaces).

## 4. التقاطع مع MaxP (إيه عندنا بنفس الفكرة / إيه ناقص)

| الفكرة | عندنا | الحالة |
|:--|:--|:--|
| تقليم ناتج الأدوات | `ToolResultCompactor` (`agents/compactor.py`) موصول فعلًا كـ`FunctionMiddleware` (`agents/middleware.py:125-126`) وفي `skills_pipeline.py:269-271` | موجود، لكن **lossy**؛ deepagents بيؤرشف. |
| تلخيص التاريخ | `compress_history` (`context/compressor.py:23-49`) ومستخدَم في `context/assembler.py:886` | موجود ويعمل، الناقص إن الملخص **يتخزّن ويتعاد استخدامه** بدل ما يتولد كل مرة. |
| تاريخ كامل محفوظ | `fetch_message_history` بيقرأ من Postgres بـ`ORDER BY "createdAt" DESC LIMIT` (`context/assembler.py:120-160`) | **موجود بالفعل** — ده أهم اكتشاف: الـarchive عندنا جاهز، الناقص أداة استرجاع + ملخص. |
| إعادة بناء الـcontext كل run | `MaxPContextProvider.before_run` (`context/sdk_provider.py:32-91`) | نقطة حقن مثالية لأي منطق compaction. |
| موافقات الكتابة | بوابة الموافقات fail-closed + `WRITE_TOOL_NAMES` (البريف §4) | أقوى من `interrupt_on`: عندنا idempotent draft + `request_key`. |
| deny-list | `forbiddenTools` + contract tests (البريف §2) | عندنا على مستوى **الأداة**؛ deepagents على مستوى **المسار/الوسيط**. |
| subagents | `handoff_to_agent` / `as_tool` | عندنا نقل محادثة، مفيش عزل window. |
| memory | ثلاثية (working/episodic/semantic) | **أقوى** من `AGENTS.md` injection بتاعتهم. |
| skills | 43 skill بـSKILL.md على-demand | مكافئ فعليًا؛ هم عندهم progressive disclosure + sources layering (skills.py:1-73) وفيه `allowedSkills` عندنا (البريف §2). |
| cache-safe prompt | `_system_prompt_cache` TTL 300s | هم بيرتّبوا الـmiddleware عشان الـcache prefix (graph.py:1003-1013)؛ نفس المبدأ. |

الناقص فعلًا: (a) **archive-with-pointer** لنواتج الأدوات، (b) **ملخص جلسة قابل لإعادة الاستخدام**، (c) **sub-task بعزل context**، (d) **permission على مستوى الوسيط**.

## 5. اللي ناخده فعلًا (1-3 + المكان المقترح)

1. **Offload لنواتج الأدوات + stub retrievable** → middleware جديد `MaxPToolResultOffloadMiddleware` في `apps/ai-service/src/agents/middleware.py` (نفس ملف `MaxPFunctionAuditMiddleware`)، والـstore في `src/context/archive.py` (جدول `agent_tool_artifacts` أو Redis بـTTL)، وأداة `read_tool_result(artifact_id, offset)` في `src/tools/definitions/`. الحد يبدأ 20k توكن زي المرجع.
2. **ملخص جلسة + أداة `read_session_history`** → في `MaxPContextProvider.before_run` (`src/context/sdk_provider.py`): بدل `fetch_message_history(limit=15)` الأعمى، خُد آخر 15 + `<session_summary>` مبني من `compress_history` ومخزّن في `agent_studio_sessions.context`، وأضف أداة قراءة أرشيف. **مفيش بنية جديدة** — التاريخ محفوظ أصلًا.
3. **Permission rules بـJSON في `agent.json`** (`guardrails.permissions[]` بمفاتيح operation/path/mode) + تمريرها في `src/tools/registry.py` قبل التسجيل، مع إعادة استخدام `WRITE_TOOL_NAMES` كـinterrupt ceiling.

## 6. اللي مانخدهوش + السبب

- **الـruntime نفسه (LangChain/LangGraph/LangSmith)**: تعارض مباشر — `agent-framework==1.8.1` مثبّت (`apps/ai-service/pyproject.toml:42`) وكل الـpipeline والـtools والـmemory مبنية عليه. runtimeين = تعريفات أدوات مكررة + ذاكرة مكررة + تبعيات `langchain-anthropic`/`langchain-google-genai` مش مستخدمة.
- **`StateBackend` (ملفات في graph state)**: مربوط بـLangGraph channels/checkpoints، مفيش مقابل عندنا.
- **`FilesystemBackend` / `execute` / sandbox backends (Daytona, Modal, Runloop, Vercel)**: بتدّي الوكيل تنفيذ كود وقراءة ملفات — يتعارض مع "trust the LLM" الصريح في الـRepo (`README.md:113-115`) ومع بوابة الموافقات وممنوعات MaxP. لو احتجنا sandbox (فجوة ASI05) ده قرار منفصل مش من هنا.
- **`delete` recursive tool**: tool جديد خطير (CHANGELOG v0.7.0 breaking) بدون نظير في عقودنا.
- **مصطلح "harness فيه planning"**: الـtodo اتشال من الـdefault في 0.7.0 — مفيش حاجة ننقلها.
- **الترخيص**: MIT — متوافق تمامًا، فمش ده المانع.

## 7. الحكم: هل ده أفضل حل للفجوة؟

**ADAPT (مش ADOPT) مع تحفّظ على الـruntime، ثقة: عالية في "متـadoptش الـruntime"، متوسطة في ترتيب الأولويات.**

deepagents **مش** أفضل حل "ننقله" لـMaxP: هو harness رأيي (opinionated) مبني على LangGraph، وقيمته الحقيقية في 3-4 أفكار مش في كوده. لو دخل بـ`pip install deepagents` هنبقى بنشغّل runtimeين وبنكرر الذاكرة والأدوات.

**البديل الأرخص والملموس**: نعملها على MS Agent Framework 1.27 (الفجوة #8 في البريف) باستخدام الـprimitives اللي **عندنا أصلًا**: `MaxPContextProvider.before_run` + `MaxPFunctionAuditMiddleware` (`src/agents/middleware.py:92-120`) + `ToolResultCompactor`. الشغل الفعلي = جدول أرشيف + stub + أداة استرجاع + ملخص جلسة. تقديري **~2-4 أيام لمدافع واحد** مقابل أسابيع لتبديل runtime، ومن غير أي تبعية جديدة.

مقارنة صريحة بـ**MS AF 1.27 harness** (س6): الـharness الصح لـMaxP هو **AF 1.27** لأنه frameworkنا المثبّت، والترقية مسجّلة كفجوة P1 حقيقية، وهيدّينا middleware/checkpoints/OTel/Agent Skills جوه نفس النموذج. deepagents أحسن كـ**مرجع تصميمي** لثلاث ميكانيكا بس: (1) eviction-to-store، (2) trigger كنسبة من الـwindow، (3) profile لكل موديل. لو سؤالنا "إيه أحسن harness نبنيه فوقه؟" → AF 1.27. لو "إيه أحسن مصدر أفكار لطبقة الـcontext؟" → deepagents هو المرجع.

## 8. الأدلة (ملفات/أسطر)

**من الريبو (كلها فُتحت فعليًا):**
- `README.md:24-44`، `README.md:113-115` (trust the LLM صريح)
- `libs/deepagents/pyproject.toml:3,8,22-31` (0.7.49 + التبعيات)
- `libs/deepagents/CHANGELOG.md:479` (إزالة `TodoListMiddleware` default في 0.7.0) — و`libs/deepagents/CHANGELOG.md:5` (0.7.49 بتاريخ 2026-12-10)
- `libs/deepagents/deepagents/graph.py:266-281` (middleware إجبارية) و`296-315` (signature) و`966-1049` (ترتيب الـstack) و`1069-1082`
- `libs/deepagents/deepagents/middleware/__init__.py:15-48` (ليه middleware مش tools)
- `libs/deepagents/deepagents/middleware/summarization.py:44-51, 297-334, 1976-2047, 2070, 2345-2347`
- `libs/deepagents/deepagents/middleware/filesystem.py:391-415` (permissions)، `1191-1206` (read limits + chars/token)، `1736-1747` (tools)، `2023-2024` (20k/50k eviction)
- `libs/deepagents/deepagents/middleware/subagents.py:90-92, 121-130, 200-209, 447-483, 541-552, 788, 938-947`
- `libs/deepagents/deepagents/middleware/_fs_interrupt.py:1-47`
- `libs/deepagents/deepagents/middleware/_overflow_clip.py:1-13`، `_blob_offload.py:1-10`، `_prompt_caching.py:117-125`
- `libs/deepagents/deepagents/middleware/skills.py:1-73`، `memory.py:2-53`
- `libs/deepagents/deepagents/backends/state.py:38-48`، `backends/filesystem.py:92-137`، `backends/composite.py:1-6`، `backends/protocol.py:1-6`
- `libs/deepagents/deepagents/profiles/_builtin_profiles.py:1-20`، `_models.py:35-57`
- `libs/code/deepagents_code/agent.py:3340-3408` (ربط FS الحقيقي + routes)
- `libs/deepagents/tests/unit_tests/test_graph.py:1994-2002, 2889-2905` — `test_middleware.py:570`، `test_todo_middleware.py:17-30`
- GitHub API `langchain-ai/deepagents`: stars 31,969 / forks 4,542 / MIT / pushed_at `2026-12-12T22:37:35Z`

**من MaxP (للتحقق):**
- `apps/ai-service/pyproject.toml:42` (`agent-framework==1.8.1`)
- `apps/ai-service/src/agents/compactor.py:9-10,41-76`
- `apps/ai-service/src/context/compressor.py:23-49`
- `apps/ai-service/src/agents/middleware.py:73-89` (حذف أعمى للرسائل) و`125-126` (وصل `ToolResultCompactor` كـFunctionMiddleware)
- `apps/ai-service/src/context/sdk_provider.py:32-91`
- `apps/ai-service/src/context/assembler.py:120-160` (قراءة التاريخ من Postgres) و`886` (استخدام `compress_history`)
- `apps/ai-service/src/agents/base.py:913-927`
- `apps/ai-service/src/tools/definitions/agents.py:81-86`، `tools/definitions/escalate_human.py:86-96`
