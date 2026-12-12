# ALT — بدائل الذاكرة طويلة المدى + التجميع الخلفي، والساندبوكس (scout مقارن)

> **تاريخ القياس:** 2026-12-12T23:11Z (GitHub API مصادق عبر `gh api`، 5000 طلب/ساعة).
> **النطاق:** محورين × 5 مرشحين مرتّبين + مشطوبين. الأرقام حيّة وقت الكتابة، مش من README.
> **تكملة لـ:** [`mem0.md`](./mem0.md) و[`E2B.md`](./E2B.md) (تحليل كود سابق) و[`00-MAXP-BRIEF.md`](./00-MAXP-BRIEF.md) + تصحيحات الواقع المثبتة بالكود من الـLead (هي المرجع عند أي تعارض مع البريف).
> **حدود المعرفة:** مرشّحو (أ) ما عدا mem0 لم يُقرأ كودهم محليًا — التقييم من الكود على GitHub + الوثائق الرسمية. مرشّحو (ب) ما عدا E2B كذلك. الثقة مذكورة لكل قرار.

---

## 0) ملخص القرار (TL;DR)

| المحور | `best_for_maxp` | الأرخص | لا تأخذه |
|:--|:--|:--|:--|
| (أ) ذاكرة + sleep-time consolidation | **mem0 — كمرجع تنفيذي (ADAPT، صفر dependency)**: نستنسخ دلالات `add/search/supersede` + job ليلي على Postgres الحالي | **0$** — بناء الثلاثة اللي في §3 على `ai.agentic_memory_fact` (~600 سطر، أسبوع، صفر deps) | **Letta** (V1 server متقاعد)، **LangMem** (LangGraph hard-dep)، **cognee Postgres-graph** (ميزة مرخّصة)، **mem0 كخدمة** (open-core + telemetry + SQLite history) |
| (ب) sandbox تنفيذ كود/حسابات | **E2B Cloud SDK** — المسار الوحيد ≤2 أسبوع على بنية PM2 الحالية **بشرط وجود caller فعلي** | **microsandbox self-host** (0$/تشغيل) لو KVM متاح؛ وإلا **gVisor `runsc`** على Docker host | **Daytona** (AGPL-3.0 + مؤرشف 2026-07-24 + core خاص)، **Modal/Runloop** (SaaS مغلق، SDK فقط مفتوح)، **بناء Firecracker/gVisor يدويًا الآن** (>2 أسبوع) |

**قاعدة حاكمة قبل أي شراء ساندبوكس:** اليوم عدد callers للتنفيذ في `apps/ai-service/src` = **صفر** (`eval(`/`exec(`/`subprocess.`/`os.system(` في 334 ملف `.py`). شراء sandbox قبل وجود caller = ربط vendor بلا قيمة + كسر `budget{dailyUsd}` الوهمي أصلًا.

---

## 1) معايير `fit` (اللي اتقيّم عليه كل مرشح)

1. **يحل فجوة مسجّلة فعلًا:** فجوة #2 (لا scheduled sleep-time consolidation) / بند ASI05 (لا sandbox).
2. **تكامل:** Python 3.12 (بيئة `apps/ai-service`)، MS Agent Framework 1.8.1، صفر تغيير في pipeline الـ4 مراحل.
3. **عزل tenants:** `company_id` هو الحاجز الصلب — أي مكوّن جديد لازم يقبل `company_id` كـscope على مستوى الـSQL/الـfilter، مش metadata تحليلية فقط.
4. **قانون المفاتيح:** ممنوع أي مفتاح في ملف. المفاتيح من `public.ai_keys` عبر `src/llm/key_resolver.py::get_active_key` (مثال حقيقي: `episodic_memory.py:22-27`). أي حل بيقرأ `.env` أو `os.getenv` = مرفوض كما هو.
5. **≤2 أسبوع لشخص واحد** على بنية الإنتاج الحالية: Linux host + PM2 (`uvicorn` عبر PM2 — `scripts/deploy-remote.sh:378-404`)، ملفات في `/var/www/ai-service` (`:327`). Docker موجود في الريبو كخيار (`apps/ai-service/docker-compose.prod.yml`) لكن **مش مسار النشر الفعلي**.
6. **ترخيص:** Apache-2.0/MIT. AGPL مرفوض.
7. **حتمية الموافقات/deny-list:** الـsandbox يتنادى من tool داخل allow-list فقط (`WRITE_TOOL_NAMES`/الـgateway fail-closed)؛ ممنوع أي مسار prompt → تنفيذ مباشر. وشروط `forbiddenTools` لو هتُنفَّذ مستقبلًا فلا بد أن تكون JSON-schema صارمة (الكود الحالي 3/39 قالب فقط + الـruntime مش بيقرأه أصلًا).

**تسمية fit:** `best` = يستاهل التنفيذ/الاقتباس الآن · `good` = صالح بشرط أو مرحلة تانية · `skip` = مرفوض لهذا الأسبوع.

---

## 2) محور (أ) — الذاكرة طويلة المدى + التجميع الخلفي

### جدول الترتيب

| # | repo | Stars | pushed_at | License | آخر إصدار | fit | ليه (سطرين) |
|:--|:--|--:|:--|:--|:--|:--|:--|
| 1 | [`mem0ai/mem0`](https://github.com/mem0ai/mem0) | **70,408** | 2026-12-11T12:50Z | Apache-2.0 (v2.2.1 محليًا) | `ts-v3.3.1` (2026-09-25) | **best (ADAPT)** | OSS فيه scoping + pgvector + JSONB filters + history؛ والـconsolidation/decay **platform فقط ومقفولة في OSS** → تاخد الدلالات وتكتب الـjob عندك، مش dependency. |
| 2 | [`topoteretes/cognee`](https://github.com/topoteretes/cognee) | **33,974** | 2026-12-12T20:04Z | Apache-2.0 | `v1.6.12` (2026-12-04) | good | أقرب واحد لـ"consolidation جاهز" (`remember/recall/improve` + datasets + multi-tenant access control)؛ بس graph DB إضافي، وPostgres كـgraph = demo والـproduction **مرخّص**، وبيقرأ `.env` للمفتاح. |
| 3 | [`getzep/graphiti`](https://github.com/getzep/graphiti) (+ [`getzep/zep`](https://github.com/getzep/zep)) | **33,508** / 5,046 | 2026-12-11T17:02Z / 2026-12-04T10:17Z | Apache-2.0 | `mcp-v1.1.5` (2026-11-24) | good (defer) | `valid_at/invalid_at` = "الحقيقة الحالية" وده جوهر sleep-time semantics؛ لكن BYO graph DB (Neo4j/FalkorDB/Neptune) + LLM لكل episode = تكلفة/زمن + infra جديد. Zep نفسه = repo أمثلة فقط + Zep Cloud (مفيش CE). |
| 4 | [`langchain-ai/langmem`](https://github.com/langchain-ai/langmem) | **1,823** | 2026-12-10T18:56Z | MIT | `0.0.30` (بدون GitHub release) | skip | عنده "background memory manager" بيستخرج/يدمج تلقائيًا، بس hard-dep على `langgraph>=0.6` + `langchain` + `langsmith` (pyproject) = framework تاني جوه MAF. |
| 5 | [`letta-ai/letta`](https://github.com/letta-ai/letta) | **25,727** | 2026-10-18T22:28Z | Apache-2.0 | `0.16.8` (2026-05-14) | skip | V1 API server **متقاعد** (README: `archive` branch)، والنواة اتنقلت لـ[`letta-code`](https://github.com/letta-ai/letta-code) (4,007★) = runtime لوكيل كامل يكرر MAF + DB خاصة. |

**مشطوب قبل الجدول:** Zep Cloud كخيار self-host — الريبو بيعرّف نفسه صراحة: "This repository is **not** Zep's product or service". فمفيش CE تتبني عليها.

### تحليل مختصر (توسيع الـ"ليه")

**1. mem0 — ADAPT، مش adopt.** الحقائق المثبتة محليًا: `Memory` بياخد `user_id/agent_id/run_id` (مفيش tenant في OSS) + `filters` بمشغّلات `eq/ne/gt/in/contains/AND/OR/NOT` (`vector_stores/pgvector.py:331-403` و`:37-46`). الـconsolidation مقفول بوضوح في OSS: `project.update(decay=True)` بيرمي "not supported by the OSS Memory SDK" (`memory/main.py:461-484`)، و`add(timestamp=...)` بيرمي temporal error. الـ3 أفكار اللي تتنقل (بالضبط خطة `mem0.md §5`):
1. **dedup + أعمدة حالة** في `src/memory/episodic_memory.py::store_fact` + migration على `ai.agentic_memory_fact`: `content_hash, superseded_by, merged_into, memory_kind, source_ids jsonb` → supersede/merge كحالة مش حذف. **(S)**
2. **hybrid retrieval** في `src/pipeline/stages/retrieve_episodic.py`: سيب gate 0.65 وضيف `ts_rank_cd` على عمود lemmatized عربي (التطبيع موجود أصلًا `episodic_memory.py:88-94`) + entity boost من DB. **(M)**
3. **job "Dream-lite"** في `apps/ai-service` (نفس نمط `workers/scheduler_worker.py` وrq الموجودين): ليلي لكل `company_id` — merge للتكرار القريب، supersede عند التعارض بلا حذف، pattern facts مربوطة بـ`source_ids`. **~600 سطر، صفر deps.** **(M)**
مخاطر لو حد قرر install فعلًا: telemetry ON افتراضيًا (`memory/telemetry.py:14` — لازم `MEM0_TELEMETRY=False`)، `Memory()` بيعمل vector store إضافي للـtelemetry، history على **SQLite محلي** (`configs/base.py:42-45`) = state بيضيع مع multi-worker، والـ`server/` بيطلب `OPENAI_API_KEY` في `.env` (`server/.env.example:1`) مع fallback على `os.getenv` (`llms/openai.py:50`) = يخالف قانون المفاتيح كخدمة.

**2. cognee.** من أقوى المفتوح في الـconsolidation: عمليات `remember | recall | forget | improve` + "one permanent memory per dataset" + multi-tenant mode لما `ENABLE_BACKEND_ACCESS_CONTROL=true` (الافتراضي multi-tenant عبر `/api/v1` ويطلب مستخدم مصادق). لكن: (أ) graph memory محتاج graph store، والمكتوب صراحة: "Using Postgres as a graph store is currently released as a **demo feature**. The production-ready version is available as a **licensed product**"؛ (ب) الـdefaults embedded (SQLite + LanceDB + aiosqlite deps) = مخزن جديد + مسار backup/restore جديد؛ (ج) الـQuickstart بيسلّم `LLM_API_KEY` في `.env` = نفس مشكلة القانون. الأرقام: 33,974★، دفع النهارده — مشروع حيّ جدًا، بس adoption ≥2 أسبوع + بيانات مكرّرة.

**3. Graphiti.** الـtemporal graph (`valid_at/invalid_at`) هو أنضج مفهوم لـ"الحقيقة الحالية" — أقرب للـsleep-time semantics من mem0 نفسه. لكن BYO graph DB (Neo4j 5.26 / FalkorDB 1.1.2 / Neptune + OpenSearch، أو Relate embedded) + LLM لكل episode (extraction) = تكلفة per-add + latency + infra جديد على سيرفر واحد فيه Postgres بس. **قرار: defer** — يترجع له لو احتاجنا multi-hop/تاريخ قرارات، مش دلوقتي.

**4. LangMem.** `langgraph>=0.6,<2` + `langchain`/`langchain-openai`/`langsmith` deprecated-ish في 0.0.30. الـ"background memory manager" concept جيد، بس إدخال LangGraph جوه MAF = ازدواج أوركستراتور + ازدواج checkpointer (عندنا `Checkpoint` + `/resume`). **skip.**

**5. Letta.** أهم تصحيح للبريف: مش "أفضل بديل ذاكرة" — هو runtime وكيل كامل. README بيقول صراحة إن V1 API server اتقاعد والـsource النشط `letta-code`. حتى لو عايزين "sleep-time agents" كمفهوم، فده مفهوم نستنسخه (agent ثانٍ بيقرأ لوجات الجلسة ويحدّث الذاكرة) على pipeline عندنا، مش نركّب Letta. آخر release مايو 2026 = مؤشر تبطيء إضافي. **skip.**

### قرار محور (أ)

- **`best_for_maxp` = mem0 كمرجع تنفيذي (ADAPT)** — أعلى قيمة/تكلفة: الدلالات جاهزة ومختبرة، والـdependency صفر. تنفيذ §3 على الجداول الحالية (`ai.agentic_memory_fact` فيه أصلًا `company_id/customer_id/type/confidence/importance` — `src/db/models/memory.py:14-28`) **أسبوع واحد** ويقفل فجوة #2.
- **البديل الأرخص:** نفس المسار — **0$ و0 dependency**. أي مكتبة (mem0 OSS / cognee) بتضيف: schema جديد + LLM extraction cost لكل `add` + telemetry/licensing مخاطرة، من غير ما تحل الفجوة الحقيقية (الـjob الليلي هو اللي ناقص، مش المخزن).
- **لا تأخذه:** `mem0 كخدمة` (server) / `cognee Postgres-graph` (مرخّص) / `Letta` / `LangMem` — التفاصيل §4.

---

## 3) محور (ب) — sandbox تنفيذ كود/حسابات

### جدول الترتيب

| # | repo | Stars | pushed_at | License | آخر إصدار | fit | ليه (سطرين) |
|:--|:--|--:|:--|:--|:--|:--|:--|
| 1 | [`e2b-dev/E2B`](https://github.com/e2b-dev/E2B) (+ [`e2b-dev/runtime`](https://github.com/e2b-dev/runtime)) | **15,220** / 1,940 | 2026-12-09T15:04Z / 2026-12-09T23:12Z | Apache-2.0 (SDK PyPI MIT) | SDK `2.67.1`، runtime `2026.30` (2026-09-10) | **best** | أسرع مسار ≤2 أسبوع: مفيش infra جديدة — `Sandbox.create(template, timeout, metadata, allow_internet_access)` + `commands.run`/`run_code`، مفتاح بالسّطر مش بالملف (`api/__init__.py:260-273`)، metadata=`company_id`، وشبكة deny. عيبه: cloud بيطلّع بيانات merchant بره + تكلفة ثانية بدولار. |
| 2 | [`superradcompany/microsandbox`](https://github.com/superradcompany/microsandbox) | **9,424** | 2026-12-12T21:21Z | Apache-2.0 | `v0.8.5` (2026-12-11) | good | أفضل self-host: microVM محلية (libkrun) كـchild process بدون daemon، Python SDK، snapshot/fork، "secrets never enter the VM"، Windows/Linux/macOS. عيبه: **beta معلنة** + Linux **KVM** (Windows WHP) — سيرفر PM2 بتاعنا غالبًا بدون KVM. |
| 3 | [`gvisor/gvisor`](https://github.com/gvisor/gvisor) + [`firecracker-microvm/firecracker`](https://github.com/firecracker-microvm/firecracker) | **20,302** / **38,472** | 2026-12-12T20:27Z / 2026-12-10T18:57Z | Apache-2.0 | `release-20261207.4` / `v1.18.0` | good (DIY) | `runsc` على Docker = عزل syscall بدون KVM (ptrace)؛ Firecracker = نفس أساس E2B. لكن تكتب lifecycle/files/limits/timeout/quota بنفسك + مفيش Docker في مسار النشر الحالي = **>2 أسبوع**. |
| 4 | [`modal-labs/modal-client`](https://github.com/modal-labs/modal-client) | 545 (SDK) / 1,302 (examples) | 2026-12-11T21:42Z | Apache-2.0 (SDK فقط) | بدون release | skip | المنصة مغلقة (gVisor SaaS)؛ SDK نضيف لكن لا self-host، data residency جديد، وbilling خارج `budget`. نفس عيب E2B cloud بدون ميزة سرعته. |
| 5 | [`runloopai/api-client-python`](https://github.com/runloopai/api-client-python) | 27 (ts: 34) | 2026-12-10T18:46Z | MIT | `v3.0.0` (2026-10-23) | skip | devboxes SaaS مغلق (VM+container isolation، snapshots/resume) — المفتوح SDK فقط؛ vendor صغير، لا عزل tenant على مستوى الـDB، ولا self-host. |
| — | [`daytonaio/daytona`](https://github.com/daytonaio/daytona) **مشطوب** | 71,143 | 2026-07-24T07:12Z | **AGPL-3.0** (v0.190.0) + archived | `v0.190.0` (2026-06-23) | **skip** | README: "**This repository is no longer maintained** … core development has moved to a private codebase" (يونيو 2026). ترخيص AGPL-3.0 + كود ميت = مرفوض مرتين. |

### تحليل مختصر

**1. E2B.** مسار التكامل الحقيقي في 3 خطوات (≤4 أيام): tool جديد `run_code` داخل allow-list → `Sandbox.create(timeout≤60s, metadata={"company_id":...}, allow_internet_access=False)` → `code_interpreter.run_code(...)` → `kill()` في `finally` (fail-closed). نقاط قوة تخص MaxP بالذات:
- **المفتاح:** `api_key` kwarg (`e2b/api/__init__.py:260-273`) — يتقرأ من `public.ai_keys`/secret store وقت النداء ولا يلمس الملفات.
- **secrets:** `e2b.secret` write-only + `${e2b.secrets.<name>}` — القيمة ما تدخلش الـprompt ولا الـVM.
- **lifecycle:** `timeout` (24h Pro / 1h Hobby) + `lifecycle.on_timeout` pause/kill (`sandbox_sync/main.py:168-270`).
- **self-host مؤجل:** runtime مفتوح + `E2B Embed` docker-compose على Linux host (Apache-2.0، نفس SDK) — لكنه Firecracker ⇒ KVM؛ مش متاح على VPS عادي.
- **التسعير الحقيقي (e2b.dev/pricing، اتقري اليوم):** Hobby مجاني + $100 كريدت (10 concurrent، جلسة ساعة)؛ Pro **$150/شهر + usage بالثانية** (100 concurrent، 24h)؛ Enterprise من **$2,000/شهر التزام**. أي استخدام لازمه `cost_model` يحوّل ثانية→دولار ويخصم **قبل** الإنشاء وإلا `dailyUsd` (المعلن مش المنفَّذ) يفضل وهمي.

**2. microsandbox.** أقوى option للـself-host: `msb run python` / SDK بـ4 لغات، OCI images، boot <100ms، fork/snapshot، "secrets never enter the VM" — كل ده يخدم قانون المفاتيح وعزل tenants (sandbox واحدة لكل run، ephemeral). العوائق الحقيقية: (أ) README بيحذر: "still **beta software** … breaking changes"؛ (ب) **Linux: KVM enabled** (Windows: WHP) — على VPS سحابي عادي غالبًا مفيش `/dev/kvm`؛ (ج) عايز root/installation على الهوست. لو MaxP قرر سيرفر مخصص (bare metal/Hetzner) في المستقبل → يبقى الخيار الأول.

**3. gVisor + Firecracker.** gVisor `runsc` هو أرخص طريق "عزل من غير KVM" **لو** فيه Docker على الهوست + تشغيل `--network none --read-only --memory/--cpus --pids-limit` + caps drop. الفرق بينه وبين E2B: E2B بيديك الـlifecycle والـfiles والـtimeout والـstreaming جاهزين؛ مع runsc تكتبهم بنفسك (ساعتها 2-3 أسابيع). Firecracker من غير E2B runtime = مشروع infra كامل — مرفوض الآن.
> ملاحظة من `E2B.md §4`: الفجوة **بلا caller** — "سكان 333 ملف `.py` … صفر لـ`eval/exec/subprocess/os.system`". أعدت التحقق اليوم: **334 ملف، صفر callers**.

**4-5. Modal / Runloop.** الاتنين SaaS مغلق: المفتوح SDK/examples فقط (545★/27★). رفضهم مش لأداء، بل لأن: بيانات merchant بتطلع لطرف تالت (DPA + data residency جديد)، وحدود التكلفة/الـquota خارج تحكمنا، و理念 `public.ai_keys` مش جزء من منظومتهم. **skip** — إلا كأداة dev داخلية لمرة واحدة لو احتجنا benchmark، مش مسار إنتاج.

**Daytona.** الأرقام مبهرة (71,143★) وهي فخّ: **مؤرشف** (archived=true) من 2026-07-24، آخر tag `v0.190.0` (يونيو 2026)، README بيقول صراحة "no longer maintained … core development moved to a private codebase"، وترخيص آخر نسخة **AGPL-3.0** (viral). **ممنوع**.

### قرار محور (ب)

- **`best_for_maxp` = E2B Cloud SDK** — لأنه الوحيد اللي ≤2 أسبوع على بنية PM2/`uvicorn` الحالية من غير Docker ولا KVM، ومفتاحه ومفاتيحه وحياته كلها تتضبط من `.create()`.
- **شرط التنفيذ (gate):** ممنوع شراء/ربط قبل وجود **caller فعلي** (tool داخل allow-list + موافقة fail-closed على أول استخدام write + `cost_model`). الفجوة ASI05 دلوقتي بلا مستهلك — الأنضف: invariant "ممنوع تنفيذ كود مولَّد" + test يفشل لو ظهر `eval/exec/subprocess`. لما يظهر caller (مثلًا executable-mindmap/حسابات operator): E2B.
- **البديل الأرخص:** **microsandbox self-host 0$/run** لو KVM متاح على الهوست؛ وإلا **gVisor `runsc`** على Docker host (0$ + ~2-3 أسابيع شغل)؛ وإلا **E2B Hobby ($100 كريدت) للـMVP** ثم Pro $150/شهر + usage. الأغلى والأسهل أسبوعيًا: E2B Cloud — والفرق كله infra، مش ميزات.
- **التكامل الاختياري مع E2B Embed (self-host):** لو اتحول النشر لسيرفر مخصص فيه KVM+Docker، نفس الـSDK يتوجّه لـ`E2B_DOMAIN` بتاعك — صفر إعادة كتابة integration.

---

## 4) "لا تأخذه" — القائمة والسبب (مختصر حاد)

| البند | السبب القاطع |
|:--|:--|
| **Daytona** | archived + "no longer maintained" + **AGPL-3.0** + core private. مفيش صيانة ولا ترخيص. |
| **Letta** | V1 API server متقاعد (الـsource النشط وكيل كامل `letta-code`) = يكرر أوركستراتور MAF + DB/checkpointer مكرر. |
| **LangMem** | hard-dep `langgraph>=0.6` + `langchain` + `langsmith`؛ إدخال LangGraph في MAF = ازدواج. |
| **Zep (CE/self-host)** | مفيش CE — الريبو أمثلة + Zep Cloud فقط. |
| **cognee Postgres-as-graph** | "demo feature" والـproduction **licensed product**؛ graph store + `.env` key pattern. |
| **mem0 كخدمة (`server/`)** | `OPENAI_API_KEY=` في `.env` + fallback `os.getenv` (`llms/openai.py:50`) + telemetry ON (`telemetry.py:14`) + history SQLite. كمرجع فقط، ليس service. |
| **Modal / Runloop (إنتاج)** | SaaS مغلق؛ SDK فقط Apache/MIT؛ بيانات tenant بره + quota/billing خارج `budget`. |
| **Firecracker/gVisor DIY الآن** | >2 أسبوع + Docker/KVM غير مضمونين على هوست PM2؛ bلا caller أصلًا. |
| **mem0 graph / spaCy** | Neo4j لتغطية فجوة P2 مش مبرر؛ `en_core_web_sm` إنجليزي في منتج عربي أولًا (وفيه تطبيع عربي أصلًا في `episodic_memory.py:88-94`). |

---

## 5) الأرقام والمصادر (قابلة لإعادة التحقق)

- **أمر القياس:** `gh api repos/<owner>/<repo> --jq '{stargazers_count, pushed_at, license, archived}'` — كل الصفوف بتاريخ **2026-12-12T23:11Z**.
- أرقام الصفوف: mem0 70,408 · cognee 33,974 · graphiti 33,508 · langmem 1,823 · letta 25,727 · zep 5,046 · E2B 15,220 · runtime 1,940 · microsandbox 9,424 · gVisor 20,302 · Firecracker 38,472 · modal-client 545 · runloop-sdk 27 · daytona 71,143.
- `pushed_at`/`archived`/`license` من نفس النداء. `latest release` من `gh api repos/<r>/releases/latest`.
- تسعير E2B من <https://e2b.dev/pricing> (Hobby $100 credit / Pro $150 + usage / Enterprise $2,000 commit).
- microsandbox requirements من README: "Linux: KVM enabled · Windows: WHP enabled · still beta software".
- E2B Embed self-host من `e2b-dev/runtime/embed/README.md` (Docker Compose على Linux host، نفس SDK).
- Daytona: `repos/daytonaio/daytona` = `archived:true`، LICENSE@v0.190.0 = AGPL-3.0، README "no longer maintained".

## 6) أدلة من كود MaxP (عشان القرار مش نظري)

- فجوة #2: `apps/ai-service/src/memory/episodic_memory.py` + `src/pipeline/stages/retrieve_episodic.py` — الـstage موجود لكنه غير مسجّل في الـpipeline. المسجّل فعلًا: `match_product_by_image → retrieve_knowledge → process_with_skills → validate_reply` ثم post-step `strip_answered_question` (`workflows/orchestration_flow.py:506-512`؛ ونفس الترتيب في `agents/base.py:1068-1070`).
- عزل tenants القائم: `ai.agentic_memory_fact` فيه `company_id` + `customer_id` (`src/db/models/memory.py:14-28`)، و`company_id` جوّا الـWHERE في كل SQL (`episodic_memory.py:306-317`) — يعني أي مكتبة ذكرى لازم تخدم نفس الحاجز الصلب.
- قانون المفاتيح مطبَّق فعلًا: `_get_google_api_key()` → `key_resolver.get_active_key("GOOGLE")` (`episodic_memory.py:22-27`).
- لا caller لكود تنفيذ: 334 ملف `.py`، صفر `eval/exec/subprocess/os.system` في `apps/ai-service/src`.
- بنية النشر: PM2 + `uvicorn` (`scripts/deploy-remote.sh:378-404`)، ملفات في `/var/www/ai-service` (`:327`) — Docker موجود كخيار فقط (`apps/ai-service/docker-compose.prod.yml`).
- بوابة الموافقات موجودة وقوية (fail-closed) — أي sandbox لازم يبقى **tool داخل allow-list** لا مسارًا موازيًا؛ ولو الـdeny-list هيتنفَّذ فده تغيير منفصل (`forbiddenTools` مقروء حاليًا في 3/39 قالب فقط والـruntime لا يقرأه).

## 7) كلمات أخيرة (حدود الثقة)

- **عالية:** أرقام GitHub/التراخيص/الأرشفة/الإصدارات (اتقروت من API مباشرة النهارده)، وحقائق كود mem0/E2B (اتقرأ محليًا)، وكود MaxP.
- **متوسطة:** تقييم cognee/Graphiti/Letta من كود GitHub + README (مش كلهم اتقرأ كودهم سطرًا سطرًا)، وتوفّر KVM/Docker على سيرفر الإنتاج (مش قادر أتحقق منه من هنا — ده gate قبل أي قرار self-host).
- **قرار البريف اللي أترفض بناءً على الكود:** "لا OTel" → OTel موجود (`src/observability/tracing.py` + `gen_ai.*`) والناقص تصدير/تغطية؛ "43 skill/43 قالب" → 45/39؛ "memory stages تعمل" → الـ4 مراحل الحقيقية: `match_product_by_image → retrieve_knowledge → process_with_skills → validate_reply`؛ `retrieve_episodic.py` كود ميت.
