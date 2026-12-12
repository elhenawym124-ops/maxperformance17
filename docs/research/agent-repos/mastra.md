# mastra — TypeScript framework: workflows, memory, evals/scorers, studio

> منهج: قرأت الـworkflow engine + الذاكرة + الـscorers + الـprocessors + الأدوات + الـstudio من كود `main`. GitHub REST رجّع 403 (rate-limit) فاستخدمت `ungh.cc` + `git log` المحلي.

## 1. المشكلة اللي بيحلها (جملتين + لمين)
Monorepo TypeScript (pnpm + turbo) بيدي فريق Node إطار جوّه منتجه: agent loop + workflow graph بـ`.then/.branch/.parallel` مع suspend/resume على storage، ذاكرة threads/working memory، scorers بحُكم LLM، processors للـguardrails، وسيرفر + Studio. الجمهور: مطور TS بيبني منتج AI على ريد (run يفضل شغال بعد restart)، مش محرك Python ولا منصة multi-tenant.

## 2. الميكانيكا الحقيقية

### أ) Workflows: durable + suspend/resume (سؤال 1)
- `createWorkflow` (`workflows/create.ts` L51-89) بيختار الـengine (default / evented لما `MASTRA_WORKERS` متساب)؛ `createStep` في `workflow.ts` L509؛ `class Workflow` L2026 و`class Run` L4494: `start()` L5310 بيستنى النتيجة و`startAsync()` L5340 بيرجع `runId` بعد dispatch.
- الـsuspend **قيمة راجعة من الـstep** مش استثناء: `suspend()` في `ExecuteFunctionParams` (step.ts L73-75) مع `suspendSchema`/`resumeSchema` (L185-186)؛ الـengine بيحوّلها لـsnapshot حالة `suspended` و`suspendPayload` لكل step (`default.ts` L745-757).
- `resume()` (workflow.ts L5894) بيقرأ الـsnapshot (`loadForResume` L6257)، بيرفض لو الحالة مش `suspended` (L6263-6271)، بيستنتج المعلّق من `suspendedPaths` (L6290-6321)، وبيتحقق من `resumeData` (L6338).
- الـdurability في التخزين: `persistWorkflowSnapshot`/`loadWorkflowSnapshot` (`storage/domains/workflows/base.ts` L646/663)؛ `RunJournal` بيكتب **فرق** (step-patch + state-patch) بدل snapshot كامل (`run-journal.ts`)، و`run-storage.ts` بيعرّف `writeSnapshot` بـfence.
- منع التنفيذ المزدوج: claim ذري قبل الـresume (`concurrent-resume.test.ts` L10-17: بدون claim الـsteps بتتنفذ مرتين)، وcheckpoint `entry-end` للـblocks المتوازية (`resume-completed-boundary.test.ts` L1-16).
- للـdurable الحقيقي بيفوّضوا لبره: `workflows/inngest` (step memoization) و`workflows/temporal` — إطار بـ30k نجمة لسه مش بيبني الـdurability كله بنفسه.

### ب) Memory API (سؤال 2)
`MastraMemory` abstract (`core/src/memory/memory.ts` L138): threads (`createThread` L715)، working memory (`getWorkingMemory` L843 / `updateWorkingMemory` L873)، وprocessors: WorkingMemory / MessageHistory / SemanticRecall / MemoryInputFilter. فوقهم **Observational Memory**: observer + reflector agents (مكالمتين منفصلتين)، chunks متbuffer في الخلفية، cursor `lastObservedAt`، وgeneration جديدة لكل reflection مع الاحتفاظ بالقديمة (`observational-memory/ARCHITECTURE.md`).
مقابل MaxP: عندنا 3 طبقات لكن من غير observer/reflector ولا buffering خارج مسار الرد.

### ج) Evals/scorers (سؤال 3)
العقد: `createScorer` + `MastraScorers` (`core/src/evals/base.ts` L2057-2068)، و`runEvals({target, data, gates, scorers:[{scorer, threshold}]})` مع `EvalTurn` لكل دور (`core/src/evals/run/index.ts` L30-60). الـgate لازم 1.0 والـthreshold على متوسط السكور. الحُكم LLM بياخد model + instructions (`ScorerJudgeConfig`)؛ وفيه deterministic scorers (`evals/src/scorers/code/step-text.ts`). `datasets/dataset.ts` بيربط dataset items + experiments + تثبيت نسخة الـscorer.
CI: `expectEvals(...).toPass(minPassRate)` بيرمي `EvalPassRateError` (`evals/src/vitest/expect-evals.ts` L15-53) وreporter بيطبع جدول سكور (`vitest/reporter.ts` L28+) — كله Vitest-bound.
**إجابة السؤال:** العقد ممتاز للنقل، لكن التشغيل مربوط بـVitest ومفيش runner مستقل غير ده.

### د) Processors/guardrails (سؤال 4)
`ProcessorContext.abort(reason, {retry, metadata})` (`core/src/processors/index.ts` L62-68) بيرمي `TripWire` (`agent/trip-wire.ts` L35) — ومع `retry: true` السبب بيرجع للـmodel كـfeedback. المراحل: `processInput`/`processInputStep`/`processLLMRequest`/`processOutputResult` (L138-373).
مقابل `reply_policy.py` + `validate_reply.py`: نفس المنطق لكن عندنا stage واحد كبير بعد الرد؛ مكسبهم سلسلة مرتبة بالـphase وstate وspan لكل خطوة، ومكسبنا سلطة أعلى (أدلة الأدوات، منع الوعد الكاذب، `awaiting_approval`).

### هـ) Studio (سؤال 5)
`packages/playground/src/pages`: agents, workflows, traces, spans, logs, metrics, scorers, datasets, experiments, processors, tools, threads, prompt-blocks — dev UI للـobservability وregression، مش واجهة عملاء. MaxP عنده استوديوهات عربية، فالفايدة مرجعية.

### و) الأدوات + الترخيص والصيانة (سؤال 6)
`createTool({inputSchema, outputSchema, execute, requireApproval, suspendSchema, resumeSchema})` (`core/src/tools/tool.ts` L237-300) و`tools/hitl.md`: `requireApproval: true` بيقفل الـstream و`approveToolCall/declineToolCall`، والـtool يقدر يعمل suspend وسط التنفيذ. مفيش deny-list ولا app binding ولا `format_result` عربي — MaxP أقوى حوكمةً.
**الترخيص:** Apache-2.0 برّه `ee/`؛ و`ee/` تحت **Mastra Enterprise Edition License 2.0** (source-available، ممنوع Production Use وإعادة التوزيع) ويشمل `agent-builder/ee` و`editor/ee` (`LICENSE.md` + `ee/LICENSE`).
**الصيانة:** 30,153 نجمة / 3,210 fork / pushed_at `2026-12-12T04:18:52Z` / آخر commit `061f4821` / core `1.90.0-alpha.4` / 1,940 ملف test في `packages/core/src` (56 في workflows) / turbo + changesets + renovate — نشط جدًا.

## 3. أفكار قابلة للنقل
1. **Run ownership + lease + fencing + boot sweep** (`agent/durable/run-recovery.md`): claim ذري، generation/epoch، رفض كتابة الـexecution اللي فقد الـrun، و`recoverActiveRuns()` على الـboot — بيمنع التنفيذ المزدوج وأشباح الـruns. **M**.
2. **عقد evals: gates/scorers/threshold + dataset versioning** — فصل الموانع الصارمة (1.0) عن الجودة المتدرجة (threshold) وربط السكور بنسخة dataset/scorer؛ بيمنع pass كاذب ويخلي التراجع مقاس. **M** (أو S بـDeepEval).
3. **Observer/reflector consolidation بـcursor** — consolidation في الخلفية على records بـgenerations بدل تلخيص في مسار الرد (فجوة #2). **M**.
4. **Processors بمراحل + TripWire retry-feedback** — `validate_reply` كـrules مرتبة بـphase بـspan لكل واحدة وإعادة محاولة بالسبب. **M**، قيمة حدية.
5. **resumeLabel/suspendedPaths** — استكمال نقطة تعليق بـlabel بدل step id. **S**.

## 4. التقاطع مع MaxP
- **موجود عندنا:** HITL — `workflows/approval.py` (draft بـidempotent fingerprint + TTL + dedup)؛ checkpoints — `workflows/postgres_checkpoint.py` على `CheckpointStorage` بتاع MAF؛ workflow layer — `pipeline/sdk_workflow.py`. **الـapproval بتاعنا أدق** من `requireApproval` بتاعهم (وقفة/موافقة/رفض بس، من غير draft idempotent ولا TTL).
- **ناقص فعلًا:** (1) lease/ownership + استرجاع على الـboot (فجوة #7 — عندنا checkpoint بس مش مين بيلفّ على الـrun بعد كراش)؛ (2) عقد evals — `workers/eval_worker.py` بيقرأ `ai.agents` ويطبع سطر بس، مفيش runner ولا بوابة (فجوة #1)؛ (3) consolidation دوري للذاكرة (فجوة #2)؛ (4) OTel GenAI spans (فجوة #6).

## 5. اللي ناخده فعلًا
1. **نمط الـrecovery**: أعمدة ownership (`run_token`, `generation`, `lease_expires_at`) + heartbeat + رفض كتابة checkpoint من owner قديم + `recover_active_runs()` من `workers/main.py` على الـboot. المكان: `apps/ai-service/src/workflows/postgres_checkpoint.py` + `workers/agent_worker.py`.
2. **عقد evals**: `gates` (1.0) منفصلة عن `scorers` (threshold) + `minPassRate` + سكور persisted + dataset items بـversion. المكان: `apps/ai-service/src/evals/` + بوابة في `.github/workflows`، وإحياء `workers/eval_worker.py`.
3. **Consolidation بـcursor**: worker دوري يقرأ رسائل بعد `last_observed_at`، observer pass → reflections row، تحديث الـcursor، بره مسار الرد. المكان: `apps/ai-service/src/memory/` + `workers/scheduler_worker.py`.

## 6. اللي مانخدهوش
- **Mastra كـframework للـbackend Node**: عندنا runtime والحوكمة كلها (deny-list + app binding + approval + budget + reply_policy) في Python؛ runtime تاني في Node = مصدر حقيقة مزدوج يلفّ حوالين بوابة الموافقات و`app_scope`. التكلفة L.
- **Studio/playground**: dev UI إنجليزي لمنتج عربي-first وشاشاتنا موجودة.
- **`ee/` (agent-builder, editor, ee auth)**: الترخيص بيمنع Production Use — خط أحمر.
- **Inngest/Temporal**: بنية تحتية إضافية نتشغّلها ونراقبها؛ إحنا Postgres + PM2، والـlease المحلي أرخص.
- **createTool/Zod**: `format_result` العربي + Pydantic + `forbiddenTools` + `WRITE_TOOL_NAMES` بتاعنا أقوى.

## 7. الحكم: هل ده أفضل حل للفجوة؟
**REFERENCE** — مش ADOPT. أفضل *مرجع* لتنفيذ run recovery وscorer contract في TS، لكن مش أفضل حل للفجوات:
- فجوة #7: البديل الأرخص = نمط lease/fencing ده فوق `postgres_checkpoint.py` (M، يومين شغل)؛ التقيل = نقل الـpipeline لـTemporal (L + بنية تحتية).
- فجوة #1: **DeepEval** (Python، Apache-2.0، `deepeval test run` على pytest) أرخص بكتير من runner TS — وMastra نفسه عنده integration `observability/deepeval`، أي إنه مقرّ إن الـrunner Python مش هو الحل.
- فجوة #2: worker دوري بـcursor على الطبقات الموجودة (M) — مش محتاجين OM كامل.
الخلاصة: نتبنى **الأنماط**، مانتبناش الـframework. الثقة: **عالية** على الميكانيكا والترخيص، متوسطة على تقديرات الجهد.

## 8. الأدلة (ملفات/أسطر)
- `workflows/step.ts` L73-75, L185-186 • `workflows/create.ts` L51-89 • `workflows/workflow.ts` L509, L2026, L4494, L5310-5340, L5894-5976, L6194-6340 • `workflows/default.ts` L745-757
- `run-journal.ts` L1-60 • `run-storage.ts` L15-60 • `storage/domains/workflows/base.ts` L646/663/693 • `concurrent-resume.test.ts` L10-17 • `resume-completed-boundary.test.ts` L1-16
- `workflows/inngest/README.md` L1-20 + `src/execution-engine.ts` L1-25 • `workflows/temporal/src/` • `agent/durable/run-recovery.md` L1-40
- `memory/memory.ts` L138, L715, L843, L873 • `observational-memory/ARCHITECTURE.md` + `observational-memory.ts` L1-60 • `evals/base.ts` L2057-2068 • `evals/run/index.ts` L30-60
- `evals/src/scorers/llm/hallucination/prompts.ts` L1-25 • `evals/src/vitest/expect-evals.ts` L15-53 • `vitest/reporter.ts` L28-35 • `processors/index.ts` L62-68, L138-199
- `agent/trip-wire.ts` L35 • `tools/tool.ts` L237-300 • `tools/hitl.md` L1-91 • `playground/src/pages/*` • `datasets/dataset.ts` L1-55 • `LICENSE.md` L1-20 • `ee/LICENSE` L1-12
- MaxP: `workflows/approval.py` L1-45 • `workflows/postgres_checkpoint.py` L1-30 • `pipeline/sdk_workflow.py` L9-61 • `pipeline/reply_policy.py` L1-97 • `workers/eval_worker.py` L1-30 • `tools/registry.py` L183-260
