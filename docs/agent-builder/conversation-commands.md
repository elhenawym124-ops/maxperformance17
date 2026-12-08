# أوامر التاجر داخل محادثة + مفتاح تقييم موحّد

> آخر تحديث: 2026-12-08 — الكومتات `e5dd6a4e6` (المسار الكامل) و`bc955c85c` (تركيب باقي الشاشات).

## المشكلة التي حُلت

1. **مفيش طريق يطلب فيه التاجر من الأيجنت إجراءً داخل محادثة محددة** («العميل خلص، سجّل الأوردر»). المسارات الموجودة (`/agents/re-evaluate` + `/coach`) تبعث `tools=None` فتستطيع التقييم فقط ولا تنفّذ أدوات.
2. **نفس المحادثة كانت تُخزَّن تحت مفاتيح مختلفة**: `/whatsapp` يستخدم WhatsApp jid، ومساحة الأوردر تستخدم `order.id` — فأصبح لكل شاشة سجل تقييم منفصل عن نفس العميل.
3. **التغطية كانت آخر 12 رسالة** إلا لو اتبعت `sessionId` جلسة واتساب، فالشاشات غير الواتسابية كانت تُقيَّم على جزء من المحادثة.

## الحل

### 1) `POST /agents/command`
`apps/ai-service/src/api/agent_command.py`

- يمر عبر `run_orchestration(is_merchant=True, conversation_id=…)` فيقرأ الأيجنت المحادثة الحقيقية من جدول `messages` (عبر `conversation_id`).
- **اختيار الأيجنت:** `agent_id` صريح، وإلا أول أيجنت ACTIVE بالترتيب: `ORDER → ORDER_CONFIRMATION → SALES → SALES_REP → STORE_MANAGER → SMART_SELLER`، وإلا أيجنت القناة.
- **أدوات الكتابة لا تُنفّذ مباشرة:** أي نتيجة `awaiting_approval` تُحوَّل إلى `ApprovalService.request_approval` وتُعاد مع `draft_id` — نفس بوابة الموافقات المستخدمة في محادثة العميل.
- `thread_id` جديد لكل أمر (uuid) حتى لا يُعاد استخدام رد مُخزَّن عند إعادة الأمر بعد فشل.
- **الوكيل (proxy):** `apps/backend/routes/aiServiceAgentProxy.js` → `POST /agents/conversations/:conversationId/command`.
  - يقبل `conversation.id` أو `order.id` (يحوّله عبر `loadConversationContext`).
  - يتحقق من ملكية المحادثة للشركة قبل التنفيذ (`CONVERSATION_NOT_FOUND`).

### 2) مفتاح تقييم موحّد
- `resolveCanonicalThreadId` يحوّل أي مفتاح قادم (jid / order.id / conversation.id) إلى `conversation.id`.
- **الكتابة** على المفتاح الموحّد، و**القراءة** تدمج المفتاح الجديد مع القديم (`reviewKeysFor` + `mergeReviewLists`) — بلا migration، والتاريخ القديم يظل ظاهرًا.
- `buildReviewTranscript`: ترانزكريبت من جلسة واتساب إن توفرت، وإلا `loadConversationTranscript` من `public.messages` (ويُستدل على ردود الأيجنت بـ`metadata.isAIResponse` أو `!senderId`).

### 3) الواجهة المشتركة
`apps/frontend/src/components/agent-eval/AgentCoachPanel.tsx`

- تقييم + كوتش + «احفظها كتدريب» (tenant rule) + مربع **«نفّذ طلب»** (command).
- الشاشات المثبَّت عليها:

| الشاشة | مكان التركيب |
|:---|:---|
| `/whatsapp` | تاب «تقييم» في البانل اليمين (`ChatRightPanelCoachTab` = adapter) |
| `/whatsapp-chat/:conversationId` | قسم «الأيجنت» في `WhatsAppChatDetailsSidebar` |
| `/unified-inbox` | تاب «الأيجنت» في `CustomerPanel` |
| `/facebook-inbox` · `/instagram-inbox` · `/tiktok-inbox` | تاب «الأيجنت» في `components/facebook-inbox/CustomerProfile` المشترك (4 تابات) |
| `/messenger-chat` | تاب «الأيجنت» في `components/conversations/CustomerProfile` |
| `/telegram/pro` | قسم قابل للفتح في `TelegramUserInfoPanel` |
| درج المحادثة في مساحة الأوردر | تاب «الأيجنت» في `WorkspaceWhatsAppModeTabs` |

## الاختبارات

- `pytest apps/ai-service/tests/api/test_agent_command.py` — 7 اختبارات (auth، تحقق الحقول، اختيار أيجنت ORDER، إنشاء draft، fail-soft).
- `jest src/components/agent-eval/__tests__/AgentCoachPanel.command.test.tsx` — وضع الأمر + إخفاء المفتاح بدون `conversationId`.
- `jest src/pages/whatsapp/components/chat-right-panel/__tests__/ChatRightPanelCoachTab.test.tsx` — التقييم/الكوتش/حفظ القاعدة.
- `jest src/pages/orders/workspace` — 33/33.

## فجوات متبقية (صادقة)

- لا يوجد تشغيل تلقائي لسيناريوهات `evals.json` ضد الموديل — كما هو موثّق في مهارة `maxp-agent-builder`.
- فشل اختبار `src/components/facebook-inbox/InboxTabs/InboxTabs.test.tsx` **سابق** لهذا العمل وغير مرتبط به (المكوّن لم يُلمس).
- التحقق البصري اللايف يحتاج ديبلوي + حساب تجريبي (`sofy@gmail.com`).
