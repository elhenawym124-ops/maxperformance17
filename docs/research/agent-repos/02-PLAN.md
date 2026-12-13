# الخطة الكاملة — ترقية منصة وكلاء MaxP (2026-12-12 → 2027-01-23)

> مبنية على: [01-REPORT.md](01-REPORT.md) + [_FACTS.md](_FACTS.md) + [ALT-orchestration.md](ALT-orchestration.md) + [ALT-evals-observability.md](ALT-evals-observability.md) + [ALT-memory-sandbox.md](ALT-memory-sandbox.md).
> كل رقم ساعة هنا من تفكيك مهام فعلي، مش تقدير كلي. **الإجمالي: 163-245 ساعة** — 87-137 (المسار A) + 76-108 (المسار B).

---

# الجزء الأول — التصور: ليه ده أفضل؟ وليه أحسن من البدائل؟

## 1) المشكلة الحقيقية ليست «الوكلاء بتغلط»

التحليل أثبت إن اللي مكشوف علينا **3 مخاطر + 6 فجوات**، وكلها لها سبب واحد: البنية موجودة، لكن **الإنفاذ والقياس مش موجودين**:

| نوع المشكلة | الدليل | الترجمة التجارية |
|:---|:---|:---|
| **مالية** | `dailyUsd` معلن في 37/39 قالب ومش بيتخصم | سقف التكلفة زينة — فاتورة مفتوحة |
| **أمنية** | الموافقة تنفّذ `tool.func` بدون `is_app_active`/`allowed_tools` | موافقة واحدة = تجاوز ترخيص |
| **ثقة/قياس** | judge fallback = 75-85 pass صامت + صفر eval runner | «إحنا شغالين كويس» بلا دليل |
| **دَين صيانة** | 19 إصدارًا خلف MS AF + تكاملات beta مجمّدة من مارس | أي إصلاح أمني في الإطار مش واصلنا |
| **عقود وهمية** | `forbiddenTools`/`humanApproval` في العقود وغير مقروءة | حوكمة على الورق |

**الاستنتاج:** أي فكرة من أي ريبو عالمي بتحط على أرض غير ثابتة. فالأولوية **ترميم الأرض** (موجة 0-2) قبل أي ميزة.

## 2) المبدأ الحاكم: «خد العقد، ارفض التبعية»

الـ10 مشاريع اتحللت: **9 من 10 قيمتهم في الميكانيكا مش في الكود**. أدلتهم:

- **deepagents**: قيمته 4 أفكار (offload/eviction/trigger/summary) ونقل الـruntime بيجرّ `langchain>=1.6` + runtime تاني = تكرار.
- **mem0**: دلالات ADD/UPDATE/DELETE هي القيمة، والـconsolidation في النسخة المدفوعة + بيحتاج `OPENAI_API_KEY` في `.env` = يخالف قانون المفاتيح.
- **pydantic-ai**: 3 ميكانيكا (deferred approvals typed، سقف tokens/request، retry accounting) تُنقل في أيام، والفريمورك نفسه 0 فائدة.
- **openai-agents / smolagents / langgraph / mastra / E2B / superpowers / FreeHand**: نفس النمط.

ولذلك الخطة **صفر تبعيات runtime جديدة**. كل ما يُضاف = كود عندنا يفهم عقودنا (tenancy، approvals، cache-safe).

## 3) ليه الترقية إلى 1.27.0 هي «أحسن» حاجة ممكن نعملها الآن؟ (5 أسباب رقمية)

1. **المخاطرة تقريبًا صفر:** فكّ عجلتي `agent-framework-core` 1.8.1 و1.27.0 ومقارنة 256→331 تصديرًا: **المُزال الوحيد `TodoInput` بصفر استخدام**. كل signature بنستخدمه موجود حرفيًا (`WorkflowBuilder`, `WorkflowContext`, `CheckpointStorage`, `Workflow.run`, `Executor` hooks, `AgentMiddleware`).
2. **أعلى ROI في المنصة:** 27-43 ساعة تفتح 3 بدائيات جاهزة تغلق 3 فجوات مسجلة مباشرة: `ToolApprovalMiddleware` (الموافقات الحتمية)، function middleware للـdeny-list (`forbiddenTools`)، `AgentLoopMiddleware` (حدود الجولة/الميزانية)، + `register_checkpoint_type` + OTel message events.
3. **تكلفة الفرصة البديلة فادحة:** الهجرة لـLangGraph = **210-320h** + 48 ملف/25k سطر + 3 جداول checkpoint تلغي `ai.checkpoints` + `interrupt()` يعيد تنفيذ العقدة (خطر كتابات مكررة) + `langchain-core` على خدمة صغيرة. **5-8× التكلفة مقابل صفر فجوة إضافية.**
4. **قابلة للتراجع:** إرجاع `pyproject.toml` + `uv.lock` = دقيقة. الهجرة لا رجعة فيها.
5. **تُنهي دَينًا إجباريًا:** كل يوم على 1.8.1 = مخاطرة أمنية غير متراقبة + انحراف تكاملات beta مجمّدة.

**لماذا لا «طبقة داخلية رقيقة»؟** لأنها موجودة: `sdk_workflow.py` + `postgres_checkpoint.py` + `PipelineCheckpointer`. الناقص أعمدة + كنّاس + اختبارات، مش تجريد جديد.

## 4) ليه مسارين متوازيين أحسن من مشروع واحد كبير؟

| المعيار | مشروع واحد كبير | مسارين (الخطة المقترحة) |
|:---|:---|:---|
| التراجع | كتلة واحدة | كل مسار/موجة مستقلة |
| الملفات | تعارض عالي | A في `apps/ai-service/src/workflows`, `agents`, `tools` · B في `observability`, `evals`, `tests`, `.github` |
| القيمة المبكرة | لا شيء قبل النهاية | المخاطر تُغلق في الأسبوع 1-2؛ القياس في نفس الفترة |
| الاستيعاب | لا يمكن قياس أثر البنية على الجودة | B يقيس A: بعد الترقية لازم κ وscenario pass ما يتغيروش |

## 5) المقارنة الكمية النهائية

| الخيار | الساعات | تراجع | فجوات مغلقة | تبعيات جديدة | الحكم |
|:---|--:|:--|:--|:--|:--|
| **A: ترقية 1.27 + AG-UI + إنفاذ + استئناف** | **87-137** | دقيقة | 5 (موافقات، deny، ميزانية، streaming، resume) | 0 runtime | **نفّذ** |
| B: جودة/قياس (eval+OTel+context+memory) | 76-108 | رايات/حذف router | 4 (#1, #6, context, #2) | 0 | **نفّذ بالتوازي** |
| C: هجرة LangGraph | 210-320 | لا | 0 إضافية | langchain+langgraph | **أغلق القرار** |
| D: Temporal/DBOS للتنسيق | 120-200 | متوسطة | 0 | بنية تحتية | لا |
| E: طبقة داخلية جديدة | 80-150 | متوسطة | 0 | — | لا (موجودة) |
| F: اعتماد mem0/deepagents/Mastra | 120+ | صعب | 0 | 3+ | لا |

## 6) معايير النجاح النهائية (قبل → بعد)

| المقياس | قبل | بعد |
|:---|:---|:---|
| فجوات مسجلة مغلقة | 0 | **9** |
| ثغرة منح الترخيص بعد الموافقة | موجودة | مسدودة باختبار |
| `dailyUsd` | زينة | خصم ذري + رفض عربي |
| denylist القالبية | غير مقروءة | fail-closed بـmiddleware |
| eval coverage | 0/87 سيناريو يُنفَّذ | **107 حالة** في CI، κ≥0.6، $<1/run |
| observability | span يدوي 1، تصدير مقفول | trace كامل 6+ spans لكل رحلة |
| SSE/HITL | 0 | `/chat/stream` + استئناف بعد reload |
| context | بلا سقف | سقف tokens/request + offload >20k |
| إصدار الإطار | 1.8.1 (19 خلف) | 1.27.0 |
| تبعيات runtime جديدة | — | **0** |

---

# الجزء الثاني — الخطة الكاملة

## 0) حوكمة التنفيذ (قبل أي كود)

- **الفروع:** `chore/af-1.27` (A) · `feat/eval-observability` (B). لا شغل مباشر على `main`.
- **قفل النطاق:** `apps/ai-service/**`, `apps/backend/agents/**` (عقود), `pyproject.toml`/`uv.lock`, `.github/workflows/**` — عبر `coord.cjs claim` لكل موجة وقفل صريح ضد وكلاء آخرين.
- **التينانت:** الاختبار فقط `sofy@gmail.com` / `companyId cmvgsn2wg01mfjux20yv27uqv`.
- **الدفع:** كل موجة = PR/commit مستقل → `coord.cjs guard --agent <name> --push`. بلا `git add -A`.
- **مفاتيح AI:** ممنوع في `.env` — `public.ai_keys` فقط (قانون 4).
- **الفريق لكل موجة:** منفّذ واحد + مدقق (blast-radius) + مدقق حي (Playwright/API). لا موجة تُشحن بلا الثلاثة.

## 1) المسار A — الإطار والديمومة (87-137h)

| ID | المهمة | الملفات | ساعات | يعتمد على | معيار القبول | تراجع |
|:--|:---|:---|--:|:--|:---|:---|
| **A0** | فرع + خط أساس: 170 اختبار، تسجيل ردود 87 سيناريو على sofy، p95 لـ`/chat` و`/resume` | `tests/`, سكربت جديد في `scripts/` | 4-6 | — | كل الاختبارات خضراء + baseline.json محفوظ | `git revert` |
| **A0.5** | **هوتفيكس أمني مستقل:** إعادة فحص `is_app_active`/`allowed_tools` داخل `_execute_action` + توحيد صلاحية الموافقة (24h vs 7d) | `src/services/approval_service.py:330-347`, `approval_repo.py`, `resume.py` | 3-4 | — | اختبار: أداة app غير مفعّل = 403 رغم الموافقة | راية `settings.approval_recheck` |
| **A1** | تبديل التبعيات: `agent-framework-core==1.27.0` + `-openai==1.18.2` + `-anthropic==1.0.0b261112` + `-claude==1.0.0b261112` + `-orchestrations==1.4.2`؛ `uv lock` | `pyproject.toml`, `uv.lock` | 6-10 | A0 | `mcp<2` في CI، `pip check` نظيف | إرجاع ملفين |
| **A2** | `register_checkpoint_type` بدل الاستيراد الخاص `_workflows._checkpoint_encoding` | `src/workflows/postgres_checkpoint.py` | 6-10 | A1 | صفر `grep _workflows\._` في src | إرجاع الملف |
| **A3** | حذف شيم `MCPSkillsSource` + التحقق من `MagenticBuilder` 1.4.2 | `src/agents/base.py:42-54`, `src/workflows/magentic_orchestration.py` | 4-6 | A1 | استيرادات نظيفة + اختبار magentic أخضر | إرجاع |
| **A4** | إصلاح التبعات (msgspec/pyyaml/regex) + regression 87 سيناريو | `pyproject.toml`, `tests/` | 5-8 | A1-A3 | **نفس ردود السيناريوهات حرفيًا** (diff = 0) | إرجاع |
| **A5** | `ToolApprovalMiddleware` + deny-list middleware (`forbiddenTools`) + عدّاد `dailyUsd` ذري (JSONB) — تُغذّي `ApprovalService` القائم | `src/agents/middleware.py`, `src/services/approval_service.py`, migration `ai.agent_usage_daily` | 12-18 | A4 | أداة ممنوعة لا تُستدعى ولو في allow-list؛ تجاوز الميزانية = رفض عربي؛ idempotent على `request_key` | رايات `*_enforce` |
| **A6** | `humanApproval` إنفاذ (أو حذفه من العقود رسميًا) | `src/tools/gateway.py`, `apps/backend/agents/*/agent.json` | 4-6 | A5 | 18 قالب: موافقة معلّقة = draft فقط | راية |
| **A7** | `/chat/stream`: AG-UI (`add_agent_framework_fastapi_endpoint`) أو `run(stream=True)`+SSE يدوي | `src/api/stream.py` جديد, `src/main.py`, `postgres_checkpoint.py` (sessionmaker + `company_id` scoping) | 16-24 يدوي / 24-40 AG-UI | A5 | بث فعلي + keepalive + `authorization_scope_resolver` + detached runs | حذف `include_router` |
| **A8** | الواجهة: مؤشر مراحل (visual→knowledge→skills→validate) + Playwright 390px/desktop | `apps/frontend` (مكوّن جديد), `tests/e2e` | 6-8 | A7 | بث + استئناف بعد reload + 403 لتينانت آخر + صفر console errors | حذف المكوّن |
| **A9** | ديمومة عامة: migration (`status/stage/company_id/updated_at`) + فهرس جزئي + كنّاس heartbeat + `POST /resume/thread` | migration, `src/workers/main.py`, `src/api/resume.py` | 12-20 | A7 | kill -9 في منتصف مرحلة → استئناف بلا فقدان/تكرار | راية + رجوع migration |

**بوابات A:** بعد كل بند `pytest apps/ai-service/tests -q` + `ruff` + `mypy` على الملفات المعدّلة. **لا دمج A1-A4 قبل diff صفر على السيناريوهات.**

## 2) المسار B — الجودة والسياق والذاكرة (76-108h)

| ID | المهمة | الملفات | ساعات | معيار القبول |
|:--|:---|:---|--:|:---|
| **B1a** | تفعيل OTel: عكس ترتيب AF/Provider، `OTLP_ENDPOINT`، spans للمراحل الأربع + SQLAlchemy instrumentation | `src/observability/tracing.py`, `agent_runtime.py`, `src/main.py` | 8-14 | trace واحد فيه 6+ spans لرحلة واتساب |
| **B1b** | Phoenix self-host + لوحة | `docker-compose.yml` (خدمة واحدة), docs | 10-16 | trace يظهر ويُفلتر بـ`company_id` |
| **B2** | promptfoo: مولّد YAML من `evals.json` + 107 حالة + assertions tool-trajectory + judgment عربي | `tests/eval/`, سكربت `scripts/gen-eval-yaml.cjs`, `.github/workflows/evals.yml` | 16-22 | 107 حالة، κ≥0.6، cost<1$/run، صفر مفاتيح |
| **B3** | judge v2: إلغاء fallback الصامت (75-85) + rubric لكل بعد + «Unknown» | `src/api/admin/agents.py:67-74,1223`, `aiSandboxController.js` | 6-8 | فشل الـjudge = `judge_error` لا pass |
| **B4** | context: offload نتائج >20k → stub + أداة `read_tool_result` + `<session_summary>` + سقف tokens/request + `[meter]` | `src/agents/middleware.py`, `src/context/archive.py`, `src/tools/definitions/`, `src/agents/compactor.py` | 24-40 | انخفاض 30% توكنز لرحلات >10 رسائل + صفر context-overflow |
| **B5** | ذاكرة: dedup/supersede + hybrid retrieval عربي + job ليلي Dream-lite (cursor) | `src/memory/episodic_memory.py`, `src/pipeline/stages/retrieve_episodic.py`, `src/workers/scheduler_worker.py`, migration | 20-24 | صفر تكرار حقائق + 30% دقة استرجاع أعلى على 30 حالة + تكلفة متساوية |
| **B6** | hardening + ADR + توثيق مهارة `maxp-agent-builder` بالتصحيحات | docs | 5-8 | skill-integrity-check أخضر + تحديث gap register |

## 3) الجدول الزمني (مدافعان متوازيان ≈ 4-5 أسابيع)

| الأسبوع | المسار A | المسار B | البوابة |
|:--|:--|:--|:--|
| **1** | A0 → A0.5 → A1 | B1a (OTel) + B3 (judge) | المخاطر الأمنية مغلقة + ترقية تعمل |
| **2** | A2 → A3 → A4 | B2 (promptfoo 107) | diff صفر على 87 سيناريو |
| **3** | A5 → A6 | B4 (context) | deny/approval/budget مُنفَّذ باختبار |
| **4** | A7 (stream) | B5 (memory) + B1b (Phoenix) | SSE حي + trace كامل |
| **5** | A8 → A9 | B6 | استئناف بعد kill -9 + تقرير κ |

**مدافع واحد:** 7-9 أسابيع بنفس الترتيب (A أولًا، B يبدأ من الأسبوع 3 بالتوازي الخفيف).
**الحرج:** A0.5 (الأمن) وA1-A4 (الترقية) لا يُؤجَّلان. `dailyUsd` وSSE يمكن تأجيلهم أسبوعًا بلا أثر على الأمان.

## 4) المخاطر والاحتياطي

| الخطر | الاحتمال | التخفيف |
|:---|:--|:---|
| `mcp` يقفز 2.x | مرتفع لو استخدمنا meta | `agent-framework-core` فقط + CI يتحقق `mcp<2` |
| `RawClaudeAgent` لا يُحلّ | متوسط | تثبيت `agent-framework-claude==1.0.0b261112` + import محمي برسالة عربية |
| اختلاف سلوك بعد الترقية | متوسط | baseline في A0 + diff حرفي للسيناريوهات = بوابة مانعة |
| AG-UI يحتاج `CheckpointStorage` بلا session | مؤكد | A7 يخطط لإعادة هيكلة 6-10h؛ `/chat` القديم لا يُمس |
| تعارض مع وكلاء آخرين | مرتفع | قفل نطاق `apps/ai-service/**` + فرع مستقل |
| فشل promptfoo على الـendpoint الإداري | متوسط | استخدام `POST /admin/agents/chat` بـBearer داخلي + mock fallback |

## 5) Rollback Playbook
1. **قبل أي موجة:** commit مرجعي + baseline.json.
2. **الترقية:** إرجاع `pyproject`+`uv.lock` + `git revert A5-A9` (الترقية لا تُجبر أي migrate).
3. **الإنفاذ:** رايات `settings.forbidden_tools_enforce` / `human_approval_enforce` / `daily_usd_enforce` = إسقاط فوري بلا ديبلوي.
4. **SSE:** حذف `include_router` — `/chat` القديم يعمل كما هو.
5. **Migration:** additive فقط (أعمدة/جداول جديدة بلا تغيير قديم) — الرجوع بلا migration عكسي.

## 6) Definition of Shipped (لموجة تُعتبر منتهية)
- [ ] الكود + اختبارات قبول الموجة خضراء على `sofy` فقط.
- [ ] `pytest apps/ai-service/tests -q` + `ruff` + `mypy` على الملفات المعدّلة.
- [ ] صفر تبعيات runtime جديدة + صفر مفاتيح في الملفات.
- [ ] مراجعة blast-radius (مدقق ثاني) + Playwright حيث ينطبق.
- [ ] تحديث `docs/agent-builder` + gap register + ADR إن لزم.
- [ ] push عبر `guard` + marker على السيرفر بعد الديبلوي (`paths-ignore` يعني ملفات `.md` لا تُنشر — أي تغيير كود يُرافقه marker).

## 7) أول 48 ساعة (لو هنبدأ بكرة)
1. `coord.cjs claim` -> فرع `chore/af-1.27` -> baseline (A0).
2. hotfix `_execute_action` (A0.5) + push منفصل — أرخص إغلاق ثغرة في المنصة.
3. تجربة локال: إنشاء venv موازي وتثبيت `agent-framework-core==1.27.0` + `uv lock` (A1) — إن نجح `pip check` تبقى الترقية مؤكدة.
4. تجهيز generator لـ`evals.json → promptfoo YAML` (B2) كعمل غير حاجز بالتوازي.
