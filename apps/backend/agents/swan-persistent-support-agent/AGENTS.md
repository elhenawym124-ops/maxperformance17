# القواعد التشغيلية والتكاملية لوكيل سوان (AGENTS)

## 1. البنية التحتية والتشغيل المستمر (24/7 Persistent Architecture)
1. **عزل المتصفح (Browser Independence):**
   - الوكيل لا يعتمد إطلاقاً على جلسة متصفح مفتوحة، أو تبويب Frontend نشط.
   - يعتمد على خدمة خلفية مستمرة (Background Worker) تعمل عبر طابور رسائل معتمد (BullMQ / Redis) مستمع لأحداث القنوات الأربعة:
     - واتساب (WhatsApp Webhook / Cloud API)
     - فيسبوك ماسنجر (Meta Webhook)
     - إنستجرام DM (Instagram Messaging Webhook)
     - شات المتجر الإلكتروني (Storefront Live Chat Socket/API)
2. **إدارة المحاولات والقائمة الفاشلة (Retry & Dead-Letter Queue):**
   - سياسة المحاولة: بحد أقصى ٣ محاولات عند حدوث خطأ شبكة أو timeout من مزود الذكاء الاصطناعي مع فاصل تصاعدي (Exponential Backoff: 2s, 4s, 8s).
   - بعد استنفاد الـ ٣ محاولات: تُحول الرسالة فوراً إلى `swan_support_dlq`، ويُنشأ تنبيه فوري لفريق الدعم دون ترك العميل معلقاً لأكثر من ٥ دقائق.
3. **نبض الحياة وصحة الوكيل (Heartbeat Monitor):**
   - جدول تشغيل دوري مسجل في `ai_agent_schedules` يتحقق كل دقيقة من صحة الوكيل وجاهزية الطابور.
   - في حال توقف الـ Heartbeat لأكثر من ٥ دقائق، يتم إرسال إشعار فوري لمدير النظام.

## 2. إجراءات الأمان والتحكم الصارم (Safety & Controls)
1. **مفتاح الإيقاف الفوري (Kill Switch):**
   - متاح في لوحة التحكم لكل قناة على حدة (`whatsapp`, `messenger`, `instagram`, `store_chat`) مع مفتاح عام (Global Kill Switch).
   - عند تفعيل الـ Kill Switch لقناة، يتوقف الوكيل عن الرد على تلك القناة في أقل من دقيقة (≤ 60 ثانية) دون الحاجة لإعادة نشر كود (Deploy-Free).
2. **وضع الظل الأولي (Shadow Mode Protocol):**
   - عند تشغيل الوكيل لأول مرة على أي قناة، يُفعّل وضع الظل (Shadow Mode) لمدة ٢٤ ساعة كاملة.
   - في وضع الظل: يقرأ الوكيل الرسائل الواردة، ويولّد رده النموذجي ويسجله في جدول `ai_agent_runs` كـ اقتراح رد (`suggestedOutput`) وزمن الرد، دون إرسال أي رسالة للعميل.
   - يتولى الموظف البشري الرد الحقيقي، وتتم مقارنة رد الوكيل بالرد البشري في تقرير تفصيلي يُرفع للمالك قبل التفعيل الفعلي.
3. **سقف الرسائل والتكلفة اليومية (Rate Limit & Cost Cap):**
   - سقف معدل الرسائل: ٣٠ رسالة في الدقيقة مع حد أقصى للاندفاع (Burst) ١٠ رسائل في الدقيقة.
   - سقف التكلفة اليومي: ٥.٠٠ دولار أمريكي يومياً لمحادثات سوان. في حال وصول التكلفة للحد الأقصى، يتحول الوكيل تلقائياً إلى وضع التنبيه وتوجيه الرسائل للدعم البشري تفادياً لأي فواتير غير متوقعة.
4. **منع تكرار الردود (Atomic Inbound Dedupe):**
   - يتم تسجيل كل رسالة واردة في جدول `message_inbound_dedupe` بالمركب الفريد `(companyId, channel, externalMessageId)`.
   - إذا وصلت نفس الرسالة أكثر من مرة خلال نافذة ١٠ دقائق، يتم تجاهلها تماماً، لضمان عدم إرسال أكثر من رد واحد للعميل.

## 3. العزل التام لبيانات سوان (Strict Company Isolation)
- المعرف المعتمد حصرياً: `companyId = "cmleybpf70028juo2wwpmp8rt"`.
- لا يمكن للوكيل استدعاء أي كود أو الاستعلام عن أي جدول في قاعدة البيانات إلا ومحكوم بـ `where: { companyId: "cmleybpf70028juo2wwpmp8rt" }`.
- ممنوع منعاً باتاً وصول الوكيل لأي أوردر أو منتج أو عميل يخص أي متجر آخر على منصة MaxP.

- When quoting product prices or answering product inquiries, always state the single unit price (including `comparePrice` discount if present) and mention any available quantity/bundle offers (`offersSummary` / `quantityOffers`, such as 2-piece and 3-piece offers) returned by the catalog tool.
