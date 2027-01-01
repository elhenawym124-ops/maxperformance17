---
name: maxp-agent-builder
description: المرجع الهندسي الموحد لبناء وتطوير وكلاء الذكاء الاصطناعي في منصة MaxP — عقود مقسمة (agent.json + SOUL + PERSONA + TOOLS + AGENTS + evals.json)، هندسة أدوات Pydantic، كاش برومبت، ذاكرة ثلاثية، بوابة موافقات، مهارات جاهزة (allowedSkills)، escalate_to_human، forbiddenTools، مستوى تفكير لكل قالب، طبقة ردود audience-aware، ربط القدرات بالتطبيق (app_slug)، وحارس تقادم آلي.
---

# مهارة هندسة وبناء وكلاء MaxP الموحدة (MaxP Agent Builder)

هذه المهارة هي **المرجع الإلزامي** لتصميم وبرمجة واختبار وكلاء MaxP. المحرك التنفيذي في `apps/ai-service` (Microsoft Agent Framework 1.8.1 — `apps/ai-service/pyproject.toml:39`) والعقود في `apps/backend/agents`.

> **حداثة المرجع:** آخر تحقق مقابل الكود كان على `origin/main` في **2026-12-31**. أي جلسة تستخدم المهارة يجب أن تتحقق من التحديثات الأحدث: `git log --oneline -15 -- apps/ai-service apps/backend/agents` ثم `node docs/agent-builder/skill-integrity-check.cjs`.

## 🗺️ التقسيم والمراجع (Progressive Disclosure)

الأساس في هذا الملف (≤500 سطر) والتفاصيل تُحمَّل عند الحاجة فقط:

| المرجع | المحتوى | متى تحمّله |
|:---|:---|:---|
| [references/incident-laws.md](references/incident-laws.md) | 30 قانون حوادث إنتاج + post-mortems تفصيلية (بوابة الموافقات، تسريب الأخطاء، Meta Ads، Hermes) | قبل تعديل الـpipeline/الأدوات أو تشخيص سلوك إيجنت |
| [references/roles-and-ui.md](references/roles-and-ui.md) | مصفوفة الأدوار + معايير واجهات الاستوديوهات (full-width، لابتوب، جداول ماركداون) | عند بناء دور جديد أو شاشة استوديو |
| [references/checklist-full.md](references/checklist-full.md) | القائمة الكاملة (73+ بند) | مراجعة إصدار كامل أو onboarding |
| [references/2026-gap-register.md](references/2026-gap-register.md) | فجوات SOTA 2026 الموثقة والقرارات المعلقة | عند التخطيط أو مقارنة التقنيات |
| `docs/agent-builder/skill-integrity-check.cjs` | حارس التقادم (node، بدون تبعيات) | **قبل أي commit للمهارة وبعد أي refactoring كبير** |

## 🎯 الهيكل المعماري (Architecture Blueprint)

```
apps/backend/agents/<agent-slug>/          <-- عقود التعريف (Dev-time Contracts)
├── agent.json                              <-- الميتاداتا، النماذج، الأدوات، الحوكمة
├── SOUL.md                                 <-- الهوية، دورة العمل، بروتوكول منع الكشف
├── PERSONA.md                              <-- النبرة، اللهجة، الأسلوب
├── TOOLS.md                                <-- تعليمات وحدود استدعاء الأدوات
├── AGENTS.md                               <-- قواعد التنسيق والتسليم/التصعيد
└── evals.json                              <-- سيناريوهات اختبار (فحص بنية في اختبارات العقد)

apps/ai-service/                            <-- المحرك التنفيذي (Runtime Engine)
├── src/agents/base.py                      <-- BaseAgent + process_with_skills + hydration
│   ├── roles.manifest.yaml                 <-- المصدر الوحيد للأدوار (36 دورًا وقت 2026-12-04)
│   ├── role_registry.py                    <-- محرك الأدوار (get_role، validate_all)
│   ├── compactor.py                        <-- ToolResultCompactor (ضغط نتائج الأدوات)
│   ├── stall_guard.py                      <-- ToolLoopGuard (حارس التكرار والتعليق)
│   └── hooks/                              <-- خطافات إنفاذ لكل قالب (مثل hotel_hook)
├── src/pipeline/stages/                    <-- مراحل التنفيذ:
│   ├── visual_match.py                     <--   مطابقة المنتج من الصورة قبل الموديل
│   ├── retrieve_knowledge.py               <--   حقن <company_knowledge> (FAQ/سياسات/embeddings)
│   ├── retrieve_episodic.py                <--   الذاكرة العابرة للجلسات (pgvector اختياري)
│   ├── skills_pipeline.py                  <--   تنفيذ الأدوات + بوابة الموافقات + budget
│   └── validate_reply.py                   <--   الحارس النهائي (_strip_internal_tags + _scrub_output_risks)
├── src/pipeline/identity_sanitizer.py      <-- تنظيف حتمي للغة الآلة في ردود قنوات العملاء
├── src/tools/definitions/                  <-- أدوات المنصة (43 ملف، FunctionTool + Pydantic)
│   ├── registry.py / role_tools.yaml       <-- السجل المركزي + ترخيص الأدوار
│   ├── gateway.py / catalog.py / drift.py  <-- بوابة الموافقات + جسر الكتالوج + كاشف الانجراف
│   └── names.py                            <-- canonical_tool_name (dotted ↔ underscores)
├── src/skills/integration.py               <-- محمّل المهارات الجاهزة (create_skills_provider)
├── skills/<skill-id>/                      <-- مكتبة المهارات (43 مجلد: skill.json + SKILL.md)
├── src/evals/                              <-- golden_cases + customer_journey + tool_execution
├── src/workers/eval_worker.py              <-- تقرير جودة يدوي (AGENT_QUALITY_REPORT)
├── src/services/                           <-- thinking_level.py + approval_service.py + conflict_detector.py
├── src/mcp_integration/                    <-- عميل MCP كمصدر مهارات (SkillsSource)
├── src/api/admin/                          <-- agents.py (_load_chat_agent dual-key) + providers.py + conflicts.py
└── scripts/seed_agent_templates.py         <-- رفع القوالب إلى ai.agent_templates (upsert-only)

apps/backend/
├── controller/inventoryAiController.js     <-- _resolveStudioAgent (التطبيق الوحيد)
├── routes/agentControlRoutes.js            <-- /agents/:id/files (:390) /agents/:id/status (:308)
├── services/ai/agentRBACGate.js            <-- بوابة صلاحيات إيجنتات الموظفين
├── services/ai/dataMaskingService.js       <-- إخفاء PII لموظفي الشركة
└── services/agentMarketplaceCatalogService.js <-- سوق الوكلاء + allowlist (403 AGENT_NOT_AVAILABLE_FOR_COMPANY)

docs/agent-builder/skill-integrity-check.cjs <-- حارس تقادم هذه المهارة
```

---

## ❶ عقود الوكيل (`apps/backend/agents/<slug>/`)

### 1. `agent.json` — العقدة المركزية
المثال أدناه من قالب حقيقي معتمد (ياسمين `whatsapp-support-agent` v1.8.0 — مبسط):

```json
{
  "slug": "whatsapp-support-agent",
  "name": "ياسمين — مسؤولة الدعم الفني",
  "role": "SUPPORT",
  "version": "1.8.0",
  "modelPolicy": { "default": "deepseek-flash", "thinking": "adaptive", "allowModelFallback": false, "fallback": [] },
  "instructions": { "agents": "AGENTS.md", "soul": "SOUL.md", "tools": "TOOLS.md", "persona": "PERSONA.md" },
  "personaMeta": { "language": "arabic", "dialect": "egyptian_white", "tone": "warm_concise_helpful", "formality": "polite_friendly" },
  "channels": ["whatsapp", "messenger", "store_chat"],
  "allowedTools": ["product_search", "order_lookup", "shipment_track", "knowledge_search", "escalate_to_human", "knowledge_ask_merchant", "handoff_to_agent"],
  "allowedSkills": ["escalation-policy", "order-cancellation", "exchange-support", "customer-context-summary"],
  "forbiddenTools": ["order_refund", "order_create_confirmed", "discount_create", "payment_execute", "message_broadcast"],
  "guardrails": { "requireExplicitConfirmation": true, "singleResponsePerMessage": true, "strictNoHallucination": true },
  "marketplace": { "category": "sales", "kind": "solo", "tier": "free", "priceMonthly": 0, "visible": true, "requiredAppSlug": "whatsapp-business", "allowedCompanyIds": [] },
  "budget": { "dailyUsd": 5, "maxToolCallsPerRun": 6, "maxRounds": 3 }
}
```

**المفاتيح الإلزامية ومعانيها:**

| المفتاح | الوظيفة |
|:---|:---|
| `modelPolicy` | `default` + `thinking` (`adaptive`/7 مستويات) + `customer_reasoning_effort`/`manager_reasoning_effort` + `parallel_tool_calls` + `tool_loading_mode` (`auto`/`on_demand`/`eager`) + `visual_match_vision` + `auto_flag_unbacked_promise` + `token_budget` + `allowModelFallback`/`fallback` — يُضبط من السوبر أدمن والويب والديسكتوب بأولوية `BaseAgentConfig.config` على القالب (`src/services/thinking_level.py`) |
| `allowedTools` | أسماء dotted في العقد (`product.search`) تتحول underscores للمطابقة (`names.py`) |
| `forbiddenTools` | **deny-list حتمية** (ليست مرآة سجل) — لها اختبار عقد (`test_whatsapp_support_agent_contract.py`)؛ هي المنفذ الفعلي لحدود إيجنتات قنوات العملاء |
| `allowedSkills` | مهارات جاهزة من `apps/ai-service/skills/<skill-id>/` — تُحمَّل عبر `create_skills_provider` ويحصل الإيجنت على أدوات `load_skill`/`read_skill_resource` (`agents/loader.py:87`) |
| `guardrails` | أعلام صارمة: `strictNoHallucination`, `strictNoDiscount`, `singleResponsePerMessage`, `dedupeWindowMinutes`. **قواعد التصعيد مكانها مهارة `escalation-policy` مش أعلام في العقد** |
| `marketplace` | الظهور في سوق الوكلاء: `priceMonthly`, `tier`, `visible`, `requiredAppSlug`, **`allowedCompanyIds` (allowlist — خارجها = 403 `AGENT_NOT_AVAILABLE_FOR_COMPANY`)** |
| `budget` | `dailyUsd` (ledger الفوترة) + `maxToolCallsPerRun` (إنفاذ الـpipeline، الافتراضي 10) + `maxRounds` |
| `humanApproval` | (اختياري) `mode` + `requiredTools` + `approvalCode` + `merchantChannels` — موافقة برمز للقنوات التجارية |
| `handoffs` / `operationalPolicy` / `voiceSettings` / `outputSchema` / `config.toolChoice` | امتدادات مستخدمة في قوالب محددة — انسخ من أقرب قالب حي |

### 2. `SOUL.md` — الروح وقانون القيود السالبة المقسم
- الهوية البشرية (اسم + مسمى)، دورة العمل، بروتوكول منع الكشف، التراجع اللطيف، التصعيد.
- **قانون القيود الوظيفية السالبة — مقسم حسب القناة:**
  - **إيجنت الداشبورد/الكوبوت:** ممنوعة تمامًا عبارات «أنا ماليش دعوة بكذا» — الصياغة إيجابية دائمًا («تركيزي الكتالوج، وأي طلب ليها أداة عندي أنفذه»).
  - **إيجنت قناة العميل (whatsapp/messenger/facebook/store_chat):** مسموح — بل إلزامي — قسم «حدودك التشغيلية» الصريح (مفيش تنفيذ مالي، مفيش إلغاء بعد الشحن...) لأن العميل لازم يسمع «لا» واضحة، والمنفذ الفعلي للحظر هو `forbiddenTools` وليس النص.
- يحدد `escalate_to_human` (تصعيد بشري) كإجراء أول-class وليس فشلًا.

### 3. `PERSONA.md` / `TOOLS.md` / `AGENTS.md`
- PERSONA: اللهجة والإيقاع (رسائل قصيرة تناسب الموبايل، بلا جداول معقدة) — وممنوع إلزام «ويفضّل في أول الرد» حتى لا تتكرر ديباجة «أهلاً يا فندم» في كل رسالة.
- TOOLS: متى تُستدعى كل أداة ومدخلاتها الإلزامية — `read-before-write` دائمًا.
- AGENTS: التنسيق والتصعيد — **فرضية حاسمة موثقة في ياسمين:** `escalate_to_human` (لزميل بشري في الانبوكس: شكوى/فلوس/قانوني/غضب) ≠ `agent_handoff_to` (لوكيل ذكي آخر موجود فعلًا). التحويل لهدف غير موجود = رسالة فاشلة وعميل معلق (Topology-Aware Handoff).
- **عزل تعليمات الإدارة (`MANAGER_ONLY`):** أي قسم مخصص للتاجر فقط في `AGENTS.md` أو `TOOLS.md` (مثل `/returns` أو `shipping_ticket_reply`) يُلفّ بـ `<!-- MANAGER_ONLY_START -->...<!-- MANAGER_ONLY_END -->` فيحذفه `apps/ai-service/src/context/assembler.py` تلقائيًا في قنوات العملاء و`customer_preview`.

### 4. `evals.json` — الحقيقة الكاملة
- **وظيفته:** عقد سيناريوهات تصريحية (`must_contain`/`forbidden`/`expected_tool`) تُفحص **كبنية** في اختبارات العقد — **لا يوجد runner وقت تشغيل ينفذها ضد الموديل** (فجوة موثقة في gap-register).
- اختبارات العقد الفعالة: `test_store_manager_agent_contract.py` · `test_executive_assistant_agent_contract.py` · `test_whatsapp_support_agent_contract.py` (+ `verify_whatsapp_support_contract.js` بـ20 سيناريو `red_line_check`).
- بنية التقييم الحي: `src/evals/` (golden cases + رحلات عملاء + تنفيذ أدوات — تشغيل يدوي) + `eval_worker.py` (تقرير جودة يدوي) + «اختبار في الـSandbox» من AI Hub.

---

## ❷ كاش البرومبت (Cache-Safe Prompt Layout)

ترتيب البرومبت إلزامي — الثابت أولًا والمتغير آخرًا:

```
[1. Static Prefix — يُحفظ في الكاش]
├── SOUL.md + PERSONA.md + TOOLS.md + AGENTS.md (عقود القالب)
[2. Dynamic Suffix — لكل عميل/جلسة]
├── هوية التاجر + التاريخ/الوقت + ذاكرة العميل + سياق الجلسة + <active_tenant_skills>
```

الطبقات المنفذة: `_system_prompt_cache` (TTL 300s — `base.py:92`) · `PromptCacheService` (SHA-256 لكل company+prompt، تكامل Gemini cachedContent) · احتساب `prompt_cache_hit/miss_tokens` في الفوترة. **ممنوع:** حقن نصوص عند تفعيل أداة (Prompt-Patching) — الترخيص عبر المانيفست وحده يحافظ على الكاش 100% (Affordance-Driven Execution).

### معايير 2026 لـ `DeepSeek V4.1 Flash` والنماذج السريعة
- **التفكير المقسّم والتكيّفي:** الافتراضي `thinking: "adaptive"` مع دعم الفصل الصريح بين `customer_reasoning_effort` و`manager_reasoning_effort` (7 مستويات + `adaptive`) بأولوية إعداد الشركة في `BaseAgentConfig.config` على القالب (`skills_pipeline._resolve_effective_reasoning_effort`). ويُحظر تحويل `deepseek-flash`/`deepseek-v4*` إلى `deepseek-reasoner` القديم في `thinking_level.py`.
- **ميزانية السياق + ثبات الـ KV Cache (`context.py` + `on_demand.py`):** `TOKEN_BUDGET_DEFAULT = 64_000` و`120_000` لموديلات 1M (`resolve_token_budget_for_model`) + تثبيت `ctx._turn_prefix_messages` بين لفّات الأدوات + ترتيب الأدوات حتميًا (`scoped.sort`) + تحميل `on_demand` تلقائيًا فوق 20 أداة في شات المدير (حقق **99.3%** KV Cache hit فعليًا).
- **قدرات V4.1 Flash + Telemetry:** `parallel_tool_calls=True` افتراضيًا، إرفاق صور أقرب 3 منتجات مرشحة في `apps/ai-service/src/pipeline/stages/visual_match.py` لموديلات Vision، وحراسة الوعود البشرية غير المدعومة في `apps/ai-service/src/pipeline/customer_reply_guards.py`. تُبثّ `telemetry` (الموديل، التفكير، `reasoningContent`، الكاش، ضغط الذاكرة) لشات المدير فقط وتُحجب عن العملاء و`customer_preview` — وأي حقل جديد على `PipelineContext` يجب نسخه في `PipelineWorkflowSnapshot` (`apps/ai-service/src/pipeline/sdk_workflow.py`).
- **الكشف التدريجي وميزانية الأدوات:** فوق `MAX_INLINE_ALLOWED_SKILLS = 4` يُحقَن فهرس `<skills_available>` وتُحمَّل التفاصيل JIT؛ و`requires_human_approval=True` تفوز عند التعادل في `resolve_skill_context`، مع فحص المسارات عبر `apps/ai-service/src/evals/trajectory_eval.py`.

---

## ❸ الذاكرة ثلاثية المستويات

1. **Working Memory (`<session_working_memory>`):** كتلة إلزامية في رأس السياق: `active_entity` + `current_objective` + `last_action_outcome` + `next_recommended_step` — تمنع ضياع الهدف عند ردود مقتضبة («؟»/«نفذ»).
2. **Episodic:** `retrieve_episodic.py` — استرجاع بالكيان عبر الجلسات، يدعم `company_id` بدون `customer_id`، بحث pgvector اختياري (`config.enable_pgvector`) بدل cosine المحلي.
3. **Semantic:** حقائق التاجر/العميل الدائمة في Postgres + كتيب القواعد المتعلمة (`record_learned_rule` → `ai.skills`) مع `hydrate_tenant_skills_from_db` عند الإقلاع.

---

## ❹ هندسة الأدوات (قوانين غير قابلة للتفاوض)

1. **Pydantic إلزامي:** لا `request: str` عشوائي — كل أداة بنموذج مدخلات صريح + `format_result` معرّب.
2. **حظر الـFallback الصامت:** ممنوع `ORDER BY createdAt DESC LIMIT 1` عند غياب باراميتر — الأداة ترجع `PRODUCT_NAME_REQUIRED` أو تعتمد كيان الجلسة المثبت.
3. **الصلاحيات تقود السلوك:** وجود الأداة في `allowed_tools` = تفويض مطلق، بلا أي نص إضافي في البرومبت.
4. **بوابة الموافقات:** أدوات الكتابة `always_require` تُرجع `awaiting_approval` بلا تنفيذ + draft idempotent على `request_key` — القوانين الـ30 كاملة في [references/incident-laws.md](references/incident-laws.md) (❽.13–❽.15).
5. **الأداة تُعرَّف مرة واحدة، في تعريفها:** `FunctionTool(..., facts=ToolFacts("الاسم العربي", "read" | "light" | "direct" | "approval", ...))` — شرح كل خاصية في `src/tools/facts.py`. القوائم (`WRITE_TOOL_NAMES`، `MERCHANT_OPS_ONLY_TOOLS`، ...) والأسماء العربية في الموقع والباك إند وStudio تُحسب منها: لا تضف اسم أداة لأي قائمة بيدك. بعد إضافة أداة: امنحها في `agent.json` أو `role_tools.yaml`، وشغّل من `apps/ai-service` الأمر `python -m scripts.build_tool_labels`. أداة بلا `facts` تنتظر الموافقة، و`tests/tools/test_tool_facts.py` يوقف النشر.
6. **الإلغاء بشري فقط من قنوات العملاء:** درافت الموافقة غير قابل للتنفيذ من مسار واتساب — الضوابط حتمية على السيرفر (قبل الشحن، ≤1500ج، ≤5/يوم، دفع غير محصّل) عبر مهارة `order-cancellation` الجاهزة.
7. **إيجنتات الموظفين:** كل استدعاء يمر عبر `agentRBACGate.js` + `dataMaskingService.js` (إخفاء PII حسب الدور).
8. **أدوات الإجابة غير الموثقة:** `knowledge_ask_merchant` (سؤال التاجر) + `escalate_to_human` (تصعيد بشري موثق في الانبوكس) — بديل تخمين المعلومات.
9. **ربط التطبيق شرط عرض وتنفيذ:** أي أداة/مهارة مربوطة بتطبيق (`appSlug` في `skill.json` — عمود `skill.app_slug`، migration `0034_skill_app_slug`) لا تظهر ولا تُنفَّذ إلا لو التطبيق مفعّل للشركة: `tools/app_scope.py` (`is_app_active` / `get_company_app_slugs` / `invalidate_company_apps`) + `tools/app_bindings.py` (`app_slug_for_tool`) + `skills/scope.py` (`skill_scope`). **`allowedSkills` وحدها لا تفعّل مهارة تطبيق غير مفعّل** — العقد لازم يذكر `requiredAppSlug`.

---

## ❺ محرك التشغيل (Runtime Engine)

- **الإطار:** Microsoft Agent Framework 1.8.1 (مثبت). أحدث متاح 1.26.0 — خطة الترقية في [references/2026-gap-register.md](references/2026-gap-register.md).
- **التدفق:** `process_with_skills` → `validate_reply`، مع مراحل الحقن قبل الموديل: `match_product_by_image` (Stage 0) → `retrieve_knowledge` (`<company_knowledge>`) → `retrieve_episodic`.
- **الحارس النهائي `validate_reply`:** `_strip_internal_tags` (يحجب تعليمات الحوكمة عن العرض) + `_scrub_output_risks` (أسرار مزودين/tracebacks) + كاشف هلوسة النجاح + بوابة الصدق (`toolCalls==0` يمنع ادعاء المراجعة) + بوابة الوعود المستقبلية المحصورة بقنوات العملاء فقط (قانون 31؛ قوائم العبارات من `ai.reply_guard_patterns` عبر `reply_guard_config.py` — لا تُدفن في الـpipeline المشترك، والوعد شرعي فقط عند نجاح `schedule_followup`).
- **`reply_policy.py` — طبقة الردود الواحدة (audience-aware):** الـaudience مشتق من القناة (`AUDIENCE_CUSTOMER` / `AUDIENCE_MERCHANT` / `AUDIENCE_INTERNAL` عبر `audience_for_channel` / `is_customer_channel`) وكل قاعدة تعلن مَن تحمي؛ الأدلة (`ToolEvidence` / `normalize_evidence` / `succeeded_families` / `pending_families` / `has_evidence`) تغذي `verify_claims` (ادعاء بلا دليل = يُحذف) + `detect_unsupported_success` + `detect_unsupported_promise` + `detect_injection` / `detect_exfiltration`. **مش بديل لـ`validate_reply`:** `validate_reply` بيستدعيها (`ClaimRule` / `verify_claims` / `detect_unsupported_success`) وكذلك `guardrails/input.py` — اختبارها `tests/pipeline/test_reply_policy.py`. القاعدة الأساسية: إيجنت داشبورد = `merchant`، فأي رقم في رده محتاج `ToolEvidence` من أداة نُفِّذت فعلًا.
- **`identity_sanitizer.py`:** تنظيف حتمي بعد الموديل لكلمات الآلة («مساعد آلي»/chatbot/AI) ولغة البحث/الكتالوج في ردود قنوات العملاء + حظر نفس اللغة من البرومبت (`template_registry`).
- **مستوى التفكير والقدرات:** `adaptive` + 7 مستويات مقسومة (قنوات العملاء vs شات المدير) + خيارات `parallel_tool_calls` / `tool_loading_mode` / `visual_match_vision` / `auto_flag_unbacked_promise` / `token_budget` في السوبر أدمن ولوحة الويب وتطبيق الديسكتوب (`thinking_level.py` + `skills_pipeline.py`).
- **سلسلة النماذج:** fallback واعٍ بالتخصص لقنوات العملاء (شركة تعليم → قالب تعليمي) — ممنوع سقوط عميل على إيجنت مبيعات عام.
- **حل المعرفات الثنائي:** `_load_chat_agent` يقبل `agent_id` أو `template_slug` أو `role` — واستوديوهات جديدة تُوظّف إيجنتها تلقائيًا (`_resolveStudioAgent` في `inventoryAiController.js`).
- **كشف تعارض البيانات:** `conflict_detector.py` يقارن المعرفة المكتوبة بالقيم الحية للأدوات → جدول `agent_data_conflicts` + تاب مراجعة.
- **MCP:** `src/mcp_integration/` — عميل MCP كـ`SkillsSource` إضافي؛ `mcp_servers` من المانيفست (`loader.py:97`).
- **جسر الكتالوج:** endpoints جديدة تظهر تلقائيًا في `ai.agent_tool_catalog` (قراءة فورية، كتابة كمسودة مراجعة) بهوية `AI_BRIDGE` أقل صلاحية — التفاصيل في [references/incident-laws.md](references/incident-laws.md).
- **جدولة:** NL → Cron (`scheduler_worker.py`) + إيجنت تقرير يومي بوقت القاهرة + أدوات `web_search`/`web_fetch`.

### أوامر التاجر داخل محادثة (Conversation Command) + مفتاح تقييم موحّد

- `POST /agents/command` ([agent_command.py](../../../apps/ai-service/src/api/agent_command.py)) — التاجر يأمر الأيجنت ينفّذ إجراء على `conversation_id` واحد («سجّل الأوردر»): يمر عبر `run_orchestration(is_merchant=True, conversation_id=…)` مع اختيار أقرب أيجنت قادر (ORDER → ORDER_CONFIRMATION → SALES → …) وأدوات الكتابة ترجع `awaiting_approval` → `ApprovalService.request_approval` (draft).
- **مفتاح موحّد للتقييم:** كل الشاشات تكتب على `conversation.id` عبر `resolveCanonicalThreadId` في [aiServiceAgentProxy.js](../../../apps/backend/routes/aiServiceAgentProxy.js)، والقراءة تدمج المفتاح القديم (jid/orderId) + الجديد (`reviewKeysFor` / `mergeReviewLists`) — بلا migration.
- **الترانزكريبت:** `buildReviewTranscript` — واتساب session أولًا، وإلا `loadConversationTranscript` من جدول `messages` (يمنع تقييم «آخر 12 رسالة» في الانبوكسات غير الواتسابية).
- **واجهة واحدة:** `AgentCoachPanel` ([agent-eval](../../../apps/frontend/src/components/agent-eval/AgentCoachPanel.tsx)) = تقييم + كوتش + حفظ قاعدة + تنفيذ أمر (`POST /agents/command`)؛ مثبّت في 9 شاشات: `/whatsapp` · `/whatsapp-chat/:id` · `/unified-inbox` · `/facebook-inbox` · `/instagram-inbox` · `/tiktok-inbox` · `/messenger-chat` · `/telegram/pro` · درج المحادثة في مساحة الأوردر.

---

## ❻ دورة الحياة والنشر (Lifecycle & Seeding)

1. **اختبار العقد أولًا:** `pytest apps/ai-service/tests/agents/test_<agent-slug>_contract.py` — يتحقق: اكتشاف القالب + حل كل `allowedTool` من السجل + مطابقة `role_tools.yaml` + بوابة الكتابة + خلو SOUL من القيود السالبة (لإيجنتات الداشبورد) + بنية evals.json + دلالة `forbiddenTools`.
2. **الـSeed:** `python -m scripts.seed_agent_templates` من مجلد `apps/ai-service/` (الملف: `apps/ai-service/scripts/seed_agent_templates.py`) — upsert-only بلا حذف إلى `ai.agent_templates`.
3. **قانون Seed-Path:** `scripts/deploy-remote.sh:455` يعمل seed fail-closed على **كل ديبلوي** — عقود الشركات ممنوعة في `apps/backend/agents/` (مكانها `docs/agent-contracts/`)؛ حذف قالب مزروع = حذف المجلد من الريبو أولًا ثم الصف من DB؛ تعديل قالب من واجهة السوبر أدمن مؤقت (file-first).
4. **كوميت `.md` فقط لا يطلق deploy** (`paths-ignore: '**/*.md'` في `deploy.yml`) — التعديل المطلوب نشره فورًا يرافقه كود أو empty commit + تحقق marker على السيرفر.
5. **الموظف القديم يتبع القالب:** الأدوات فورًا، والنصوص الأربعة (SOUL/AGENTS/TOOLS/PERSONA) على دفعات: شركات الاختبار ساعة، ثم ربع الشركات 24 ساعة، ثم الكل (`services/template_release.py`). النص اللي الشركة كتبته بنفسها ثابت. جرّب النص الجديد على صوفي أول ساعة؛ والاستعجال أو الرجوع من صفحة القالب: «نشر الجديد للكل» أو «رجوع للنص السابق».
6. **الحارس الآلي للمهارة:** `node docs/agent-builder/skill-integrity-check.cjs` قبل أي commit للمهارة — يفشل إن ذُكر مسار/صنف/دور غير موجود أو تجاوز الأساس 500 سطر.

## ❼ التقييم والاختبار (حالة صادقة)

| الطبقة | ماذا تفعل | التشغيل |
|:---|:---|:---|
| اختبارات العقد (3 قوالب) | بنية العقد + حل الأدوات + البوابات | `pytest apps/ai-service/tests/agents/` |
| `src/evals/` | golden cases + رحلات عملاء + تنفيذ أدوات (ملفات حالات مستقلة) | يدوي |
| `eval_worker.py` | تقرير جودة الوكلاء النشطين → `.learnings/AGENT_QUALITY_REPORT.md` | يدوي |
| محاكاة سوان | `swanAgentWorker.js` (shadow 24/7) + 20 `red_line_check` | `node apps/backend/tests/agents/verify_whatsapp_support_contract.js` |
| Sandbox من AI Hub | اختبار مهارة (43 مجلد مهارات) + فحص SKILL.md | من واجهة «مهارات الوكيل» |
| تشخيص الإنتاج | `node apps/backend/scripts/diagnose_agent_activity.cjs 24` — 5 طبقات (self_review، telemetry_spans، ميديا باير، تصعيدات، PM2) | عند الطلب |

**⚠️ فجوة معلنة:** لا يوجد تشغيل مجدول آلي لسيناريوهات `evals.json` ضد الموديل، و`must_contain` نصي هش — الخطة في [references/2026-gap-register.md](references/2026-gap-register.md).

## ❽ سجل التحديثات المسجلة (2026-11-14 → 2026-12-31)

| التحديث | الكومتات | أثره على بناء الوكلاء |
|:---|:---|:---|
| DeepSeek V4.1 Flash + تفكير مقسّم + عزل `MANAGER_ONLY` + Telemetry (Desktop v4.3.0) | `754833feb9` `8f3c01398e` | ميزانية 120K + تثبيت prefix (كاش 99.3%) + فصل تفكير العملاء/المدير + إعدادات القالب/الويب/الديسكتوب + `PipelineWorkflowSnapshot` telemetry + إصلاح `usage` بالـstreaming |
| أوامر الأيجنت داخل محادثة + تقييم موحّد | `2026-12-08` | `/agents/command` + `AgentCoachPanel` مشترك + `conversation.id` كمفتاح تقييم واحد عبر كل الانبوكسات |
| مستوى التفكير + `modelPolicy` end-to-end | `8bd8535e8` `7136c8c0a` `c78bb7775` | حقل reasoning effort في السوبر أدمن وبروفايل الوكيل؛ يُستهلك في الـpipeline |
| `escalate_to_human` + `knowledge_ask_merchant` | `4391d7200` `9d3e11d67` `99e6987a8` | أدوات أول-class لكل قالب قناة عملاء |
| `forbiddenTools` كdeny-list | `d9e65df2b` | اختبار عقد يثبت الدلالة — ليست مرآة سجل |
| مكتبة المهارات الجاهزة + إلغاء الأوردر | `8071b4ea6` `a76bfa001` `8f0b7309d` `2423e7a69` | `skills/<skill-id>/` + `allowedSkills` + الإلغاء بشري فقط من واتساب |
| Identity net حتمي | `e6714f98e` `f117df4e1` `e87a3c392` `c89a0db60` | `identity_sanitizer.py` + حظر «مساعد آلي» من البرومبت + قفل هوية ياسمين v1.3.0 |
| سلسلة fallback واعية بالتخصص | `465f0595c` | عميل لا يسقط أبدًا على إيجنت عام |
| الرد من المعيَّن فقط + سباق threads | `6c63d4b92` | سياسة ردود صارمة في مسار الشات |
| RBAC + PII لموظفي الشركة | `eaf51dfbd` | إيجنت الموظف يمر عبر البوابة والإخفاء |
| كشف تعارض المعرفة | `e28720f8f` `fd7a55962` | جدول `agent_data_conflicts` + تاب مراجعة |
| ياسمين + سوق الوكلاء | `488ebdbdd` `9166bed40` | allowlist شركات + فوترة كريدت + مجاني خلال pilot |
| مزوّد opencode + كتالوج مزودين | `e850b6dc5` | محاسبة استخدام + API مزودين |
| web search + تقرير يومي مجدول | `f1b7c1fd6` | أدوات بحث + cron بتوقيت القاهرة |
| محاكاة سوان (خطوط حمراء) | `a9b047406` | shadow worker + 20 سيناريو |
| تقارير إيجنتس + guest_carts | `cba05933c` | منصة تقارير بـcron يومي + السلات الناقصة في التقرير اليومي |
| طبقة الردود الواحدة (audience + evidence) | `11479139f` | `reply_policy.py` — قواعد معلنة بحسب الجمهور (`customer`/`merchant`/`internal`) + `verify_claims`/`detect_unsupported_success`؛ تُستهلك من `validate_reply` و`input.py` |
| ربط القدرات بالتطبيق | `9bfdda8fb` `2e7a49cbf` `1cb3c166e` | `app_scope.py` + `app_bindings.py` + `skill.app_slug` (migration `0034_skill_app_slug`) + `appSlug` في كتالوج المهارات وapp cards |

## ❾ الحوكمة (Specialization & Ownership)

1. **المنصة تملك القوالب، الشركة تخصص نسختها** — يُحظر إنشاء نسخ لشركات بـSQL مباشر أو انتحال JWT مالك (استثناء موثق بموافقة + `[حوكمة]` + `metadata_.spawnedBy`).
2. **القالب fallback-only:** `persona` JSONB يتفوق دائمًا على تعليمات القالب في كل المسارات (`da4f8d90c`) — اختبار ما بعد التوظيف إلزامي: سؤال حقيقة ثابتة + سؤال سعر (يجبر أداة) + probe الهوية، في مسارين.
3. **بوابات الاختبار عبر API بدون SSH:** Service Fast-Path (`AI_SERVICE_TOKEN` + `X-Company-Id`) · JWT موقّع من `JWT_SECRET` · المسارات: `POST /api/v1/proxy/ai-service/agents/chat` · `GET /api/v1/proxy/ai-service/agents` · `PATCH /api/v1/agent/agents/:id/status` · `PUT /api/v1/agent/agents/:id/files` — التفاصيل في [references/incident-laws.md](references/incident-laws.md).

## ❿ الأدوار (Roles)

- **المصدر الوحيد:** `apps/ai-service/src/agents/roles.manifest.yaml` + `role_registry.py` (`get_role`/`validate_all`) — **36 دورًا** وقت 2026-12-04 (دور خدمة العملاء معرّف باسم `SUPPORT` فقط).
- كل دور جديد في المانيفست يرث تلقائيًا: `episodic_memory` + `knowledge_retrieval` + `learning` + `approvals` + `judge_profile` (قانون تكافؤ القوة — مختبر في الاختبارات).
- المصفوفة التفصيلية: [references/roles-and-ui.md](references/roles-and-ui.md).

## ⓫ المراجعة السريعة (Core Checklist)

- [ ] المجلد يحتوي الملفات الستة، والاسم بشري، و`role` موجود في `roles.manifest.yaml`
- [ ] `agent.json` كامل المفاتيح (الجدول في ❶) — `forbiddenTools` للحدود، `allowedSkills` عند الحاجة، `marketplace` للسوق
- [ ] ترتيب البرومبت cache-safe (الثابت أولًا) — لا حقن نصوص عند تفعيل أدوات، وتعليمات الإدارة معزولة بـ `MANAGER_ONLY_START/END`
- [ ] أي حقل جديد على `PipelineContext` منسوخ في `PipelineWorkflowSnapshot` (`sdk_workflow.py`)، و`telemetry` محجوبة عن قنوات العملاء و`customer_preview`
- [ ] كل أداة Pydantic صريح + `format_result` معرّب + بلا `LIMIT 1` صامت
- [ ] SOUL: صياغة إيجابية (داشبورد) أو حدود تشغيلية + `forbiddenTools` (قناة عميل)
- [ ] `AGENTS.md` يميز `escalate_to_human` عن `agent_handoff_to` ويحظر التحويل الأعمى
- [ ] `evals.json` بسيناريوهات حقيقية (بنية تُفحص في اختبار العقد) — لا افتراض وجود runner
- [ ] أسماء الأدوات dotted ↔ underscores متطابقة مع `role_tools.yaml`
- [ ] كل أداة/مهارة تخدم تطبيقًا: `appSlug` في `skill.json` + `requiredAppSlug` في العقد + اختبار شركة **بلا** التطبيق (تختفي) و**معه** (تظهر)
- [ ] القناة تحدد الـaudience: إيجنت الداشبورد = `merchant` — كل رقم في الرد له `ToolEvidence` من أداة نُفِّذت (لا حساب ذهني)
- [ ] اختبار العقد أخضر + `node docs/agent-builder/skill-integrity-check.cjs` أخضر
- [ ] seed مُشغّل + مزامنة النسخ الموظفة إن وُجدت + restart للكاش
- [ ] اختبار لايف بطلب كتابة حقيقي (منع → draft → اعتماد → تنفيذ → استرجاع) وليس وحدوي فقط
- [ ] verification بعد deploy: marker الكود على السيرفر (مش ضحية superseded-skip)
- [ ] مسار كوميت صريح (بلا `git add -A`) + دفع عبر `coord.cjs guard --agent zcode --push`

القائمة الكاملة (73+ بند): [references/checklist-full.md](references/checklist-full.md).

## ⓬ التطوير المستمر (Continuous Improvement)

1. **توثيق فوري:** كل خلل إنتاج يتحول لقانون مرقم في [references/incident-laws.md](references/incident-laws.md) وبند checklist.
2. **الفحص الشامل عند الطلب:** `node apps/backend/scripts/diagnose_agent_activity.cjs 24` — تحليل جذري → إصلاح وقائي → تسجيل.
3. **حارس التقادم:** بعد أي refactoring يمس مسارات/أصناف مذكورة هنا، شغّل `node docs/agent-builder/skill-integrity-check.cjs` وأصلح قبل الـcommit.
4. **قرارات معلقة:** لا تعتمد ميزة موثقة كمنفذة قبل التحقق — سجل الفجوات في [references/2026-gap-register.md](references/2026-gap-register.md) هو مصدر «ما لم يُنفذ بعد».
