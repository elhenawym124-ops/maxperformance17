# superpowers — skills format + agentic methodology

## 1. المشكلة اللي بيحلها (جملتين + لمين)

مكتبة ١٥ مهارة لـcoding agents + حزام إجباري بيخلّي الوكيل يستدعيها قبل أي رد، فمبنيقفزش على الكود قبل التصميم والاختبار: brainstorming → writing-plans → worktree → SDD/TDD → code review → إغلاق الـbranch. الجمهور: مبرمج فردي على أي coding harness، مش منصة agents متعددة المستأجرين زي MaxP.

## 2. الميكانيكا الحقيقية (الملفات والـclasses وإزاي بتشتغل)

- **الشكل:** `skills/<name>/SKILL.md` بـfrontmatter فيه `name` + `description` إلزاميًا (`skills/writing-skills/references/discovery.md:8-15`). الـdescription **وصف إطلاق مش وصف شغل**: يبدأ "Use when…" + symptoms، ≤1024 حرف، وممنوع يلخّص الـworkflow لأن الـagent بيمشي على الملخّص ويسيب الملف — وصف "code review between tasks" خلّاه يعمل مراجعة واحدة بدل اتنين (`discovery.md:62-68`). التفاصيل في `references/`+`scripts/` تُقرأ on-demand؛ `@`-links ممنوعة لأنها force-load (`:205-206`). الحدود مفروضة باختبار: SKILL.md < 20,000 byte (`tests/skill-size/test-skill-size.sh:16-25`) والـbootstrap < 500 كلمة (`discovery.md:130`).
- **التفعيل (س2):** مفيش slash commands (لا مجلد `commands/`). التفعيل model-invoked عبر Skill tool الأصلي + حزام: `hooks/session-start` بيحقن نص `using-superpowers` في SessionStart (`hooks/hooks.json:3-13`) بصيغة JSON لكل harness (`hooks/session-start:137-149`)؛ والمهارة بتفرض استدعاء أي skill محتمل "قبل أي رد حتى سؤال توضيحي" (`skills/using-superpowers/SKILL.md:10-50`). OpenCode plugin بيسجّل كل SKILL.md كـSkill.Info وبيحقن bootstrap في `context/compaction/generate` بكاش، ويبطل الحقن في child sessions عبر `parentID` (`.opencode/plugins/superpowers.js:111-115,296-345,358-392`)؛ Pi عبر hook `context` (`.pi/extensions/superpowers.ts:33-54`).
- **منهجية SDD:** implementer جديد لكل task + reviewer للمهمة (spec + quality) + مراجعة نهائية للـbranch (`skills/subagent-driven-development/SKILL.md:8-12`)؛ كل artifact ملف والـledger `progress.md` خريطة استعادة بعد compaction (`:111-132,186-242`)؛ تقرير بـ٤ حالات DONE/DONE_WITH_CONCERNS/BLOCKED/NEEDS_CONTEXT مع TDD evidence (`implementer-prompt.md:130-155`)؛ fix loop بسقف ٥ + breaker + حكم في الـledger (`references/fix-loop.md:20-34,59-77`)؛ و"Rulings, not stalls" بأربع أسباب توقف: irreversible، أمن حسّاس، side-effect بره الـworktree، plan مكسور (`:19-31`).
- **TDD:** "NO PRODUCTION CODE WITHOUT A FAILING TEST FIRST" + تمسح أي كود اتكتب قبل الاختبار + إجبار تتفرج على RED وGREEN + السويت كامل قبل التسليم (`skills/test-driven-development/SKILL.md:31-45,113-128,185-193`).
- **الـmis-triggering وعلاجه (س2):** الأعراض: skill بتـfire وهي مش لازمة / مابتـfireش / الوكيل بيتجاهل الخطة أو بيعيد شغل (`README.md:326-330`)؛ العلاج `diagnosing-superpowers` بتقرأ transcript وتوزّع ٧ محللين (منهم `skill-timeline`) بقاعدة "مفيش finding من غير path:line" (`skills/diagnosing-superpowers/SKILL.md:15-17,36-43,78-85`). والأخطر: أدوات فعلية قبل الـSkill = "premature action" (`tests/explicit-skill-requests/run-test.sh:97-114`).
- **التحقق من المهارات (س4):** TDD على التوثيق — "NO SKILL WITHOUT A FAILING TEST FIRST" (`writing-skills/SKILL.md:163-181`)؛ RED = pressure scenario على subagent وتوثيق الrationalizations، GREEN = المهارة تعدّيها، REFACTOR = سد الثغرات، وmicro-tests للصياغة ٥+ مرات بـcontrol (`:272-305`). واختبارات بنية: description يبدأ "Use when" و≤1024 وممنوع كلمات workflow + budget ١٠٠٠ كلمة + كل `references/x` موجود + ممنوع "the user" (`tests/diagnosing-superpowers/test-skill-structure.sh:31-56`)؛ وممنوع ملفات اختبار/creation-log جوه skill (`tests/skill-layout/test-no-dev-files-in-skills.sh`)؛ baseline محفوظ في `tests/systematic-debugging/pressure-scenarios/CREATION-LOG.md`. **لكن** behavior evals في ريبو منفصل `superpowers-evals` و`evals/` مش موجود في الـclone (`README.md:386`) = مفيش runner جوه الريبو.

## 3. أفكار قابلة للنقل (مرقمة)

1. **وصف-الإطلاق (trigger contract):** description = متى تُستخدم + symptoms + negative triggers، وممنوع تلخيص الworkflow. **S**.
2. **بنية skill كعقد مقيس:** حدّ حجم + refs موجودة + ممنوع مواد تطوير جوه المجلد + وصف trigger-only — قواعد قابلة لـCI بدل انضباط بشري. **S**.
3. **عقد التقرير الرباعي + evidence إجباري (RED/GREEN command + output)** بدل "تم" — بيمنع شغل مش متأكد منه بصمت. **S**.
4. **حكمين للمراجعة** (spec compliance + quality) لكل task + fix-loop بسقف وescalation لموديل أعلى — مراجعة واحدة بتبلّع الفجوات. **M**.
5. **Ledger كخريطة استعادة** بعد الـcompaction بدل الاعتماد على ذاكرة السياق. **S**.
6. **Rulings-not-stalls + ٤ أسباب توقف** — قريبة جدًا من تصنيفات بوابة الموافقات عندنا. **S**.
7. **Pressure scenarios + micro-tests بـcontrol** لقياس التفعيل بدل التخمين. **M**.
8. **(س3) من brainstorming:** فصل قرارات العملية (قرارك) عن قرارات المنتج (قراره) + ترتيب إجباري approaches → design doc → approval → plan (`skills/brainstorming/SKILL.md:30-36,96-98`).

## 4. التقاطع مع MaxP

**عندنا بالفعل:** `skill.json` (allowedTools/requiresHumanApproval/maxToolCount/appSlug) (`apps/ai-service/skills/booking-upsell-packages/skill.json:1-12`)؛ `load_skill` + `read_skill_resource` بيقرأ من `references/`+`assets/` = نفس الprogressive disclosure (`apps/ai-service/src/skills/integration.py:553-605`)؛ L0 index + L1 JIT بـ`triggerPhrases` مطابقة نصية (`:386-448`)؛ عزل `appSlug` (`:350-359`)؛ وحارس `skill-integrity-check.cjs` بيفرض ≤500 سطر/≤1024 حرف بس على مهارة الميتا (`docs/agent-builder/skill-integrity-check.cjs:36-39`).

**ناقص:** (أ) الوصف عندنا **سجل مش مشغّل**: بيتقص لـ70 حرف في الـprompt (`integration.py:340`) ولـ60 في L0 (`:415-417`)، و`skill.json` مافيهوش `triggerPhrases` فالمطابقة النصية للـJIT مابتشتغلش للمهارات الملفية (`:232,239,433`)؛ (ب) مسار `allowedSkills` بيحقن SKILL.md كامل inline وبيتخطى L0/L1 (`:374-384`) — عكس الـprogressive disclosure؛ (ج) مفيش `whenToUse`/examples/negative examples ولا lint لكل مهارة (45 مجلد، أطول SKILL.md 167 سطر، ٢ بس فيهم refs)؛ (د) التفعيل مالوش eval — `evals.json` بيتفحص بنيوي بس.

## 5. اللي ناخده فعلًا (1-3 + المكان المقترح)

1. **عقد الوصف على `skill.json` + تكبير السقف:** `whenToUse`/`examples`/`notFor`، رفع القص من 60/70 لـ~160 ومطابقة phrases بدل substring — `apps/ai-service/skills/*/skill.json` + `src/skills/integration.py:340,415-417,433,447`.
2. **حارس بنية لكل مهارات الـruntime:** توسيع `docs/agent-builder/skill-integrity-check.cjs` ليلف على `apps/ai-service/skills/*` (حجم، refs موجودة، ممنوع ملفات tests، وصف trigger-only، ممنوع "the user") + خطوة CI — نقل مباشر لـ`tests/skill-size` و`tests/skill-layout`.
3. **eval التفعيل + تشخيصه:** `evals.json` يقبل `must_load_skill`/`must_not_load`، ونسجّل `loaded_skills` في `activity_logs` (timeline)؛ و"٤ أسباب توقف" enum في `agent.json` جنب `humanApproval`.

## 6. اللي مانخدهوش + السبب

- **حزام bootstrap "استدعي skill قبل أي رد":** يتعارض مع cache-safe prompt (`_system_prompt_cache` TTL 300s) وبيزوّد توكنز كل request؛ إحنا بنحقن المهارات في `<skills>` أصلاً.
- **worktrees/finishing-branch/commit-push من الوكيل:** يتعارض مع AGENTS.md §5 (coord.cjs guard).
- **ماكينة SDD الكاملة** (scripts + ledger): workflow تطوير بشري مش runtime للـmerchant agents — M-L بدون فجوة.
- **نقل النصوص كما هي:** MIT يسمح، بس النبرة "human partner" والمهارات بلا execution policy اللي `skill.json` بيملكها.
- **Quorum/telemetry (Prime Radiant logo):** تبعية خارجية + طلب شبكة؛ يتوقف.
- **بنية v7 (١٠ manifests):** صيانة مش محتاجينها.

## 7. الحكم: هل ده أفضل حل للفجوة؟

**ADAPT** — لأ، مش أفضل حل كامل. أفضل ما فيه **طبقة الانضباط**: وصف-الإطلاق + حدوده + اختبارات التفعيل والتشخيص — دي رقيقة (S) ومفيدة. أما نموذج skills فعندنا أقرب للجاهز: `skill.json` فيه execution policy/app binding/approval مش موجودة عندهم. البديل الأرخص/الأفضل: **`skill-creator` الموجود عندنا** (description improver + benchmark + eval loop — `.agents/skills/skill-creator/SKILL.md:2`) + **ترقية MS AF 1.8.1 → 1.27** اللي جابت Agent Skills (فجوة #8) بدل بناء نظام تاني؛ والتوافق على `agentskills.io/specification` (`discovery.md:9`).

**الترخيص والصيانة (س6):** MIT (`LICENSE:1-3` + GitHub API)، **336,859 نجمة**، 30,071 fork، 234 issue مفتوحة، `pushed_at 2026-12-12T00:33:23Z`، آخر release **v7.1.0** (2026-12-12). صيانة يومية ومتعددة المطورين، لكن سياسة المساهمة: لا مهارات جديدة + ترفض PRs مكتوبة من agents لإصلاح issues مفتوحة من شخص آخر إلا بطلب maintainer (`README.md:378` + `AGENTS.md:52`) = اعتماد على *الأفكار* مش على الريبو. الثقة: **عالية** في الترخيص/الصيانة/الصيغة، **متوسطة** في حجم مكسب التفعيل (مفيش runner جوه الريبو).

## 8. الأدلة (ملفات/أسطر)

**superpowers (`_agent-repos/superpowers`):** `README.md:46,310-330,378,386` — `LICENSE:1-3` — `hooks/hooks.json:3-13` — `hooks/session-start:109-149` — `skills/using-superpowers/SKILL.md:1-4,10-50` — `skills/writing-skills/SKILL.md:95-98,163-181,248-264,272-305,347-386` — `skills/writing-skills/references/discovery.md:8-15,62-68,125-133,205-206` — `skills/subagent-driven-development/SKILL.md:8-31,111-132,144-174,186-242,258-310` — `.../implementer-prompt.md:52-62,130-155` — `.../references/fix-loop.md:20-34,59-77` — `skills/test-driven-development/SKILL.md:31-45,113-128,185-193` — `skills/brainstorming/SKILL.md:30-36,96-98` — `skills/diagnosing-superpowers/SKILL.md:15-17,36-43,78-85` — `.opencode/plugins/superpowers.js:111-115,123-147,149-216,296-345,358-392` — `.pi/extensions/superpowers.ts:33-54,86-96` — `tests/skill-size/test-skill-size.sh:16-25` — `tests/skill-layout/test-no-dev-files-in-skills.sh` — `tests/diagnosing-superpowers/test-skill-structure.sh:31-56` — `tests/explicit-skill-requests/run-test.sh:97-114` — `tests/systematic-debugging/pressure-scenarios/CREATION-LOG.md` — `.claude-plugin/plugin.json` — `.codex-plugin/plugin.json` — `.hermes-plugin/plugin.yaml`.

**MaxP:** `apps/ai-service/skills/booking-upsell-packages/skill.json:1-12` — `apps/ai-service/src/skills/integration.py:232-245,267-272,340,350-359,374-384,386-448,553-605,642-652` — `docs/agent-builder/skill-integrity-check.cjs:24-39` — `.agents/skills/skill-creator/SKILL.md:1-5`.

**الحالة:** GitHub API `obra/superpowers` = stars **336,859**، forks 30,071، open issues 234، `pushed_at 2026-12-12T00:33:23Z`، `license MIT`، `archived false`، created 2025-10-09؛ latest release **v7.1.0** (`2026-12-12T00:03:32Z`) — استعلام 2026-12-12.
