# BASE FACTS — MaxP اليوم (مُتحقَّق من الكود 2026-12-12)

> مصدر: وكيل `maxp-facts` (قراءة كود) + scout-evals-obs + scout-mem-sandbox. كل بند بمسار.

## تصحيحات للبريف (البريف كان غلط)
1. **OTel موجود مش غايب:** `src/observability/tracing.py:19-47` + `agent_runtime.py` + سمات `gen_ai.*` (`agent_feedback.py:52`). الفجوة = **التصدير معطّل** بدون `OTLP_ENDPOINT` (`:24`) + **span يدوي واحد** فقط + instrumentation الـAF يتفعّل **قبل** إنشاء الـProvider (يحتاج عكس) + SQLAlchemy غير مرقَّب.
2. **pipeline فعليًا 4 مراحل** (`base.py:1067-1071`): match_product_by_image → retrieve_knowledge → process_with_skills → validate_reply. `retrieve_episodic.py` **كود ميت** (بلا مستورد) — فالذاكرة الفعّالة = working + semantic فقط.
3. **thinking levels = 3** (deep/low/fast) في `src/services/thinking_level.py`، مش 6.
4. **`swanAgentWorker.js` = طابور + heartbeat + DLQ (117 سطر)** — لا محاكاة ولا 20 فحص أحمر.
5. **`forbiddenTools` مش مُنفَّذ على مستوى القالب** (لا قراءة له في `apps/ai-service/src`؛ `loader.py:80-103` بيحمّل allowedTools/humanApproval/budget فقط)، موجود في 3/39 قالب. الإنفاذ الفعلي = **allow-list** + deny **على مستوى الدور** فقط (`capability_policy.py:93-109` `forbidden_prefixes`) — مفيش deny قالبي. و`humanApproval` متخزن/مُعدَّل بلا إنفاذ (الإنفاذ الحقيقي من `approval_mode` في `gateway.py:161-164`).
6. **`dailyUsd` بلا إنفاذ مالي** — معلن في **37/39** قالب، ولا قراءة/خصم في ai-service. الإنفاذ الحقيقي: `maxToolCallsPerRun=10`, `maxRounds=4` (سقف 8), `token_budget=12k` (`agent_budget.py`, `context.py:5`), ومسار SDK 120k. (إعادة عد مستقلة: 37 لا 38)
7. **عدّادات حقيقية:** 45 مهارة، 39 قالب (evals.json في 15 فقط = **87 سيناريو**، forbiddenTools 3، humanApproval 18)، **184 اسم FunctionTool** (CORE=12/ADVANCED=45، 43 ملف تعريف).
8. **كاش البرومبت:** dict داخل العملية TTL=300s (`base.py:94,746-753`) — **مفيش provider prefix caching** في المسار الفعلي؛ و`clear_prompt_cache()` بيسترجع الـdict الغلط (`:852-855`) فتعديلات persona تفضل 300s؛ و`prompt_cache_service.py:76` بيستورد `google.generativeai` **غير موجود** في `uv.lock` وساقط خارج try → تفعيله يرمي استثناء.
9. **judge fallback خطير:** الـjudge endpoint بيرجع 75-85 = pass صامت عند الفشل (من scout-evals).
10. **no SSE / no sandbox / resume موجود** (`ai.checkpoints`, `POST /resume` 403 عبر tenants).

## فجوات/أخطاء غير مسجّلة في gap register
1. `dailyUsd` زينة (بند 6 فوق).
2. `_execute_action` في `approval_service.py:330-347` بينادي `tool.func` مباشرة **بدون** `is_app_active`/`allowed_tools` — الموافقة لوحدها كافية → تجاوز ترخيص.
3. تعارض صلاحية الموافقة: 24 ساعة (`approval_service.py:17,175`) vs 7 أيام (`approval_repo.py:18,81`) والواجهة تنص «7 أيام» (`resume.py:106`).
4. `pipeline_trace` (فيه `toolExecutions`) مكشوف عبر `POST /admin/agents/chat` بـBearer token — مصدر assertions للإيفالز جاهز لكن على مسار إداري.
5. لا يوجد runner للإيفالز: `agent_contract_validator.py:7-8` حرفيًا "shape only — no runner executes them yet"؛ `eval_worker.py` غير مسجّل في `workers/main.py`.

## قرارات الـscouts
- **Evals:** promptfoo (MIT, 28,298★) = الأرخص 16-22h، HTTP-native على `pipeline_trace.toolExecutions`، zero code in ai-service. pydantic-evals مؤجّل (span_tree in-process فقط)؛ DeepEval احتياطي Python؛ لا Braintrust/LangSmith/Langfuse الآن.
- **Observability:** تفعيل OTel الموجود + spans للمراحل (8-14h) + Phoenix self-host كـviewer (10-16h) — لا OpenLLMetry (تكرار).
- **Memory:** mem0 مرجعًا تنفيذيًا **صفر dependency** (dedup/supersede + hybrid retrieval + job ليلي "Dream-lite" ~600 سطر)؛ لا Letta (runtime مكرر)، لا LangMem (LangGraph)، لا Zep Graphiti دلوقتي (Neo4j + LLM لكل episode).
- **Sandbox:** مفيش caller (0 استخدام eval/exec/subprocess). القرار: invariant "ممنوع تنفيذ كود مولَّد" + test حارس؛ لو احتجنا فعلًا: E2B Cloud SDK (≤4 أيام، $150/mo+) أو microsandbox self-host (beta، KVM) أو gVisor runsc DIY (>2 أسبوع). لا Daytona (AGPL+ميت).
