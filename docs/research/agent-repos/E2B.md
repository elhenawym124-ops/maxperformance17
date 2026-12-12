# E2B — code sandbox runtime (ASI05)

## 1. المشكلة اللي بيحلها (جملتين + لمين)

**لمين:** أي agent عايز ينفّذ كود مولَّد من موديل (Python/JS/pip/git) على Linux حقيقي من غير ما يلمس OS الإنتاج، ويحتفظ بنفس الجلسة بين النداءات.
**الحل:** E2B بيدي sandbox بعيدة (microVM) بتتحكم فيها من SDK؛ الكود بياخد CPU/RAM/شبكة معزولة، والساندبوكس تتوقف `pause` (بالذاكرة) وتقام `resume` بنفس الـkernel. **تحذير منهجي:** الريبو ده = SDKs + CLI + templates + تستس فقط؛ الـruntime (Firecracker/الأوركستريتور) في ريبو منفصل `e2b-dev/infra` **مش موجود** في الكلون — grep على `firecracker|microvm|kvm|gvisor` في كل `.md` رجع صفر، فالـisolation مش قابلة للتحقق من الكود هنا.

## 2. الميكانيكا الحقيقية (الملفات/الـclasses الأساسية وإزاي بتشتغل)

**SDK = مستويين:** control plane REST مولَّد من OpenAPI (`e2b/api/client/api/sandboxes/post_v2_sandboxes.py`, `..._sandbox_id_pause.py`, `_resume.py`) + data plane RPC جوّه الضيف على `envd` (`e2b/envd/process/process_connect.py`, `envd/filesystem/filesystem_connect.py`). `Sandbox` الـsync (`e2b/sandbox_sync/main.py:49`) بيورث `SandboxApi` وبيعرض `files/commands/pty/git` (72–129)، وكلّهم على `ConnectionConfig` واحدة فيها `E2B_API_KEY` + `E2B_DOMAIN` (`e2b/api/__init__.py:260-273`).

**س1 — دورة الحياة:** `create()` (`sandbox_sync/main.py:168-270`) بياماكن `template, timeout, metadata, envs, network, iam, lifecycle, volume_mounts, cpu_count/memory_mb, idempotency_key`. الـ`lifecycle` typed في `e2b/sandbox/sandbox_api.py:752-793`: `on_timeout: "pause"|"kill"` (+`mode: "full"|"filesystem"`), `auto_resume`, `paused_retention` (ساعة → 100 سنة). `pause(mode, strict)` (`main.py:917-983` → `SandboxApi._cls_pause`): `full` يحفظ الذاكرة+FS، `filesystem` يرمي الذاكرة فالـresume cold boot. `connect(on_resume="restore"|"reboot")` (`main.py:272-329` + `sandbox_sync/sandbox_api.py:368-404`) يبعت `ConnectSandboxV2(memory, memory_mb, cpu_count)`. كمان `set_timeout`/`set_paused_retention`/`create_snapshot`/`fork`/`update_network`/`kill`. **اللي بيحل مشكلة long-running agents:** الحالة الداخلية (kernel / process / `/home/user`) بتعيش عبر pause/resume والـidle مابيكلّفش تشغيل؛ التستس بتأكد (`tests/sync/sandbox_sync/test_timeout.py:8-28` بتقصّر المهلة و`is_running` يبقى False؛ `test_create.py:12-63` بتستنى `SandboxState`).

**س2 — عقد الـSDK وأداة Python عندنا:** `Sandbox.create(template, timeout, envs, network, ...)` → handle؛ `commands.run(cmd, background, envs, user, cwd, on_stdout, on_stderr, stdin, timeout)` → `CommandResult` (`e2b/sandbox_sync/commands/command.py:45-115`)؛ `files` للـFS؛ وللكود: `run_code(code, language|context, on_stdout/on_stderr/on_result/on_error, envs, timeout)` → `Execution` (`packages/code-interpreter-python/e2b_code_interpreter/code_interpreter_sync.py:173-258`) — POST streaming على `{jupyter_url}/execute` والـtimeout بيحد التنفيذ مش الطلب. عندنا: wrapper أداة واحد (`sandbox_exec`) بـPydantic input `{code, language, timeout_s, network_allow: list[str]}` و`format_result` عربي يرجّع `stdout/stderr/exit_code/timed_out`؛ والـkey يتحقن من `public.ai_keys` كـkwarg (`api_key=`) مش `.env` — مدعوم في كل الميثودز عبر `**opts: Unpack[ApiParams]` (`e2b/api/__init__.py:260-273` بتقول حرفيًا: أو مرّره للميثود زي `api_key="e2b_..."`).

**س3 — الأمان:** (أ) العزل مش في الريبو (§1)؛ الكود بيثبت بس إن `envd` بيتأمّن بـaccess token و`secure=` deprecated (`main.py:197`). (ب) الشبكة: `allow_out`/`deny_out` (CIDR/hostname/callable)، `rules` per-host headers transform، `egress_proxy` SOCKS5، `dns_servers`، `expose_localhost_ports` (`e2b/sandbox/sandbox_api.py:398-523`) → `SandboxNetworkConfig` في `_create_sandbox` (`sandbox_sync/sandbox_api.py:246-316`). (ج) **أقوى فكرة عندهم للمفاتيح:** `Secret` write-only + placeholder `${e2b.secrets.<name>}` بيتحل وقت التشغيل في الـruntime/egress proxy فالSDK مايشوفش القيمة، و`rules.transform` بياخد `ctx.iam.tokens[...]` placeholder (`e2b/secret/base.py:29-88` + `sandbox/sandbox_api.py:430-456,604-633`). ده بالحرف فلسفة MaxP («ممنوع مفاتيح AI في الملفات» + `public.ai_keys`)، لكن **مش قابل للتطبيق عندنا** لأن الـresolution محتاجة proxy/runtime — إحنا هنعمل resolve في الـtool ثم HTTPS.

## 3. أفكار قابلة للنقل (المفهوم + ليه شغال + التكلفة)

1. **Placeholder secret indirection بدل env injection** — القيمة مابتتحقنش في صندوق الكود، الـruntime بيدفعها عند الـegress لـhost مسموح؛ يمنع exfiltration ولو الكود اتخدع. **S** (مش محتاجينه دلوقتي).
2. **Lifecycle typed contract**: `on_timeout` + `paused_retention` + `resume_mode(restore|reboot)` حقول صريحة مش ضمنيات — يمنع "الاستئناف الوهمي"، ويخدم فجوة #7 (`Checkpoint`+`resume.py` بدون heartbeat). **S/M**.
3. **Fail-closed create**: لو أي خطوة بعد الإنشاء فشلت بيعمل `kill` فورًا (`main.py:249-268`) — نفس منطق no-orphan لأي مورد مدفوع. **S**.
4. **Two-plane separation** (control REST / in-guest gRPC agent): الكود ماعندهوش control-plane creds. مرجع تصميمي **S**، بناء **L**.
5. **`Execution` كناتج مُهيكل** (text/result/error) مع callbacks streaming وحد زمني — نفس مبدأ `format_result` عندنا. **S**.

## 4. التقاطع مع MaxP (إيه عندنا بنفس الفكرة / إيه ناقص)

**عندنا:** أدوات Pydantic + `format_result`؛ بوابة موافقات fail-closed (`tools/registry.py:183` `WRITE_TOOL_NAMES`، `:260` `DIRECT_WRITE_TOOL_NAMES`، `tools/gateway.py:17-25`)؛ سقف `maxToolCallsPerRun` (`agents/base.py:274`)؛ مفاتيح من DB بس (`agents/base.py:540-553`). **ناقص:** مفيش sandbox — والأهم **مفيش مسار تنفيذ كود أصلًا**: سكان 333 ملف `.py` في `apps/ai-service/src` طلع **صفر** لـ`eval(`/`exec(`/`subprocess.`/`os.system(`. يعني بند ASI05 مسجّل بلا caller.
**س4 — التسعير/القيود وأثرها على `budget{dailyUsd}`:** Hobby مجاني بـ$100 كريدت/ساعة جلسة/10 concurrent؛ Pro $150/شهر + usage/24 ساعة/100 concurrent (تزيد لـ1,100 بـ$500)؛ Enterprise من $2,000/شهر. الفوترة **بالثانية**، وأقصى `timeout` مكتوب في الـdocstring (24 ساعة Pro / ساعة Hobby، `main.py:194`). عندنا `dailyUsd` بيعدّ tokens + tool calls مش compute-seconds — فأي استخدام لازمه `cost_model` يحوّل ثانية→دولار ويخصم **قبل** الإنشاء (fail-closed)، وإلا الـbudget وهمي.

## 5. اللي ناخده فعلًا (1–3 + المكان المقترح)

1. **عقد lifecycle صريح** `{on_timeout, paused_retention_s, resume_mode}` جنب `resume.py` في `apps/ai-service/src/agents/` — يمنع "رجعت الجلسة وهي فاضية". (S)
2. **قاعدة no-orphan/fail-closed** (create → try → kill on error) كـhelper في `apps/ai-service/src/tools/gateway.py`. (S)
3. **مرجع placeholder secrets** في `apps/ai-service/src/tools/` لو دخلنا egress أدوات خارجية: القيمة مابتوصلش للـprompt ولا للملفات. (S)

## 6. اللي مانخدهوش + السبب (تكلفة/تعارض قوانين/ترخيص)

- **E2B Cloud runtime** كحل ASI05 دلوقتي: مفيش كود بننفّذه ⇒ القيمة صفر والتكلفة vendor + billing بالثانية + latency إنشاء + **س٥** (cloud مش self-host مجاني)، وكمان key جديد خارج `ai_keys` governance.
- **E2B OSS runtime** (`e2b-dev/infra`, Apache-2.0) self-host: KVM/Firecracker + أوركستريتور + snapshots = SRE cost أكبر من قيمة صفر caller.
- **حزم JS/desktop/ACP/MCP-gateway + template build pipeline**: خارج النطاق.
- **Daytona**: AGPL-3.0 + متروك من يونيو 2026.

## 7. الحكم: هل ده أفضل حل للفجوة؟ **REFERENCE** + البديل المقارن + الثقة

E2B **أفضل منتج** في فئته (Apache-2.0، مخدوم، آخر commit 2026-12-09، ~15.2K نجمة، SDK ناضج بـpause/resume/network rules/secrets)، لكنه **مش أفضل حل لفجوة MaxP** لأن الفجوة بلا مستهلك: مفيش كود بيتنفّذ، وكل أفعال الوكلاء tool calls مُقيّدة بـPydantic + `app_scope` + deny-list + بوابة موافقات. الأرخص والأصح: **نقفل الفجوة بالامتناع** — نثبّت invariant "ممنوع تنفيذ كود مولَّد" (تست يفشل على `eval/exec/subprocess`) ونعيد تصنيف ASI05 من P1 لـ"مشطوب لعدم وجود مسار".
**س6 — البدائل لو حصل احتياج حقيقي لتشغيل كود Python:** (أ) **microsandbox** — Apache-2.0، microVM مدمجة (libkrun) كـchild process بدون سيرفر، Python SDK، snapshot/fork، و"secrets never enter the VM" — **أرخص وأقرب لقانون المفاتيح** self-host على سيرفرنا؛ عيبه beta. (ب) **docker + gVisor (runsc) + `--network none`** — Apache-2.0، أبسط وأرخص لسكربت Python، ويكفي 95% من الحاجات. (ج) **Modal/Runloop**: SaaS مغلق (modal-client Apache-2.0 بس الخدمة ملكية) — نرفضه لسبب E2B cloud نفسه. (د) **Daytona**: AGPL-3.0 + متروك (README: "no longer maintained" من يونيو 2026). **مقارنة مباشرة لتشغيل أدوات MaxP Python:** أدواتنا مش كود مولَّد فهي مش محتاجة sandbox أصلًا؛ ولو الهدف عزل أدوات marketplace غير موثوقة، فالحل worker معزول بـ`subprocess` + network policy (**S**)، مش microVM.
**الثقة:** عالية في حقائق الريبو/التراخيص/الأسعار؛ متوسطة في "مش محتاجينه" (يتوقف على خطة executable-mindmap).

## 8. الأدلة (ملفات/أسطر)

- `packages/python-sdk/e2b/sandbox_sync/main.py:49-129` (`Sandbox` + `files/commands/pty/git`)، `:168-270` (`create` + MCP kill-on-failure)، `:194` (حد 24h/1h)، `:272-329` (`connect`+`on_resume`)، `:917-983` (`pause` mode/strict).
- `packages/python-sdk/e2b/sandbox/sandbox_api.py:398-523` (`SandboxNetworkOpts`)، `:752-793` (`SandboxLifecycle`)، `:604-633` (`SandboxIamOpts`).
- `packages/python-sdk/e2b/sandbox_sync/sandbox_api.py:246-316` (`_create_sandbox`→`NewSandboxV2`+idempotency)، `:368-404` (`_cls_connect`→`ConnectSandboxV2`).
- `packages/python-sdk/e2b/secret/base.py:16-115` (write-only + `${e2b.secrets.<name>}` + `iam_token`)؛ `e2b/api/__init__.py:260-273` (مصدر الـkey: env أو kwarg).
- `packages/python-sdk/e2b/sandbox_sync/commands/command.py:45-115` (`commands.run`)؛ `packages/code-interpreter-python/e2b_code_interpreter/code_interpreter_sync.py:173-258` (`run_code` streaming + timeout).
- `packages/python-sdk/tests/sync/sandbox_sync/test_timeout.py:8-28`، `test_create.py:12-63` (تستس ضد السحابة)؛ `templates/httpbin/e2b.Dockerfile:1-30` (template=Dockerfile).
- `LICENSE:1-3` (Apache-2.0)؛ `git log -1` = `2a6afdc` @2026-12-09.
- MaxP: `apps/ai-service/src/tools/registry.py:183,260`، `tools/gateway.py:17-25`، `agents/base.py:274,540-553`؛ scan 333 ملف `.py` بصفر `eval/exec/subprocess`.
- خارجي: `e2b.dev/pricing` (Hobby $100/1h/10 concurrent؛ Pro $150/شهر/24h/100)؛ `raw.githubusercontent.com/e2b-dev/infra/main/LICENSE` Apache-2.0؛ `.../microsandbox/main/LICENSE` Apache-2.0؛ `.../daytonaio/daytona/v0.190.0/LICENSE` AGPL-3.0 + README "no longer maintained"؛ `.../modal-labs/modal-client/main/LICENSE` Apache-2.0 (العميل فقط).
