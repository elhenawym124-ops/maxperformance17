# قائمة تجهيز حساب الديمو وجدول تسجيل اللقطات الخام (`raw-screens/`)

> **تُنفذ هذه القائمة قبل الرندر النهائي.** يمكن لوكيل HyperFrames البدء ببناء التركيبات والكود فورياً باستخدام ملفات Placeholder بنفس الأسماء ثم استبدال ملفات `.mp4` الخام لاحقاً بدون تعديل سطر كود واحد.

---

## 1. شروط حساب الديمو قبل التسجيل (Pre-Flight)
1. **حساب ديمو مستقل نظيف** ببيانات عربية واقعية وهمية 100% (صفر أسماء أو أرقام هواتف عملاء حقيقيين، مع Blur إضافي لأي أرقام).
2. **التطبيقات المفعّلة في الحساب:** الصندوق الموحد، الردود التلقائية الذكية، بوت الاستوديو، كانبان الليدز، مركز التأكيد والتجهيز وفحص الجودة، بث قوالب واتساب، تشغيل الشحن وأسطول المناديب، رحلة العميل، مركز النقاط والولاء، استوديو التصاميم AI، استوديو التسويق، استوديو المتجر، عربون COD، السلات المتروكة، Upsell، بوابات ولي الأمر/الطبيب/معمل الأسنان، والمساعد التنفيذي (`Ctrl+J`).
3. **مفتاح AI نشط** داخل `public.ai_keys` (لتجنب `NO_ACTIVE_AI_KEY` في `T0`, `010`, `011`).
4. **إعدادات الشاشة:** دقة `1920×1080 @ 60fps` · واجهة عربية `RTL` · الوضع النهاري `#F4F6F5` · إخفاء شريط المفضلة والإشعارات · إخفاء مؤشر النظام الحقيقي (لأن `AST-04` يرسم المؤشر).
5. **تحذير الكريدت والميزانية:**
   - في **`010` (`creative-studio`)**: استهلاك كريدت الصور حقيقي (سقف 50 صورة/يوم) — صوّر مرة واحدة واحفظ الملف.
   - في **`011` (`marketing-studio`)**: ممنوع إطلاق حملة Meta بميزانية حقيقية — صوّر بناء المسودة وفتح الويزارد على حساب اختبار فقط.
   - في **`012` (`storefront/editor`)**: اشتغل على نسخة متجر تجريبية وليس متجراً حياً.

---

## 2. جدول أسماء ملفات التسجيل الخام المطلوبة داخل `assets/raw-screens/`

| اسم الملف المطلوب (`.mp4`) | المسار في MaxP | يُستخدم في | مدة اللقطة |
|---|---|---|---|
| `tour_01_unified_inbox.mp4` | `/unified-inbox` | `AST-01`, `T0`, `T1`, `001` | 15–25ث |
| `tour_02_quick_order.mp4` | `/unified-inbox` → `طلب سريع` | `AST-01`, `T1`, `001` | 15–20ث |
| `tour_03_orders_workspace.mp4` | `/orders/workspace` | `AST-01`, `T1`, `005` | 20–30ث |
| `tour_04_shipping_ops.mp4` | `/shipping-ops` & `/orders/shipments` | `AST-01`, `T1`, `T3`, `007` | 20–30ث |
| `tour_05_points_center.mp4` | `/customers/points-center` | `AST-01`, `009` | 15–20ث |
| `tour_06_treasury.mp4` | `/treasury-expenses` | `AST-01`, `T1` | 10–15ث |
| `raw_homepage_and_register.mp4` | `maxp.online` → `/auth/register` | `T0` | 15–20ث |
| `raw_copilot_and_approvals.mp4` | `Ctrl+J` + `/admin/agent-approvals` | `T0`, `T4` | 35–45ث |
| `raw_inbox_connections.mp4` | `/unified-inbox/connections` | `001` | 8–10ث |
| `raw_smart_replies.mp4` | `/settings/smart-replies` + رد حي في الإنبوكس | `002` | 25–30ث |
| `raw_bot_studio.mp4` | `/automation/bot-studio` | `003` | 25–30ث |
| `raw_leads_pipeline.mp4` | `/leads/pipeline` | `T4`, `004` | 25–30ث |
| `raw_confirmations_bulk.mp4` | `/orders/confirmations` (`تأكيد جماعي`) | `005` | 15ث |
| `raw_preparation_qc.mp4` | `/orders/preparation` (`Checklist فحص الجودة`) | `T3`, `005` | 25–30ث |
| `raw_whatsapp_broadcast.mp4` | `/whatsapp/meta-templates` + `/whatsapp/template-broadcast` | `006` | 25–30ث |
| `raw_shipping_couriers_settle.mp4` | `/shipping/couriers` + `/shipping-settlement` | `T3`, `007` | 25–30ث |
| `raw_customer_journey.mp4` | `/whatsapp/customer-journey` | `008` | 25–30ث |
| `raw_loyalty_tiers.mp4` | `/customers/loyalty-tiers` + `/customers/settings` | `009` | 20ث |
| `raw_creative_studio.mp4` | `/advertising/creative-studio` *(كريدت حقيقي!)* | `T4`, `010` | 25–30ث |
| `raw_marketing_studio.mp4` | `/advertising/marketing-studio` + `/advertising/facebook-ads/budget-alerts` | `T4`, `011` | 25–30ث |
| `raw_storefront_editor.mp4` | `/settings/storefront/editor` | `T0`, `T2`, `012` | 25–30ث |
| `raw_cod_upsell_incomplete.mp4` | `/settings/cod-deposit` + `/orders/incomplete` + `/settings/post-purchase-offer` | `T2`, `013` | 30ث |
| `raw_returns_and_pnl.mp4` | `/returns` + `/reports/profit-loss` + `/tasks` | `T3`, `T4` | 25ث |
| `raw_vertical_portals.mp4` | `/parent` + `/dental-lab/cases/:id` + `/admin/booking/appointments` | `014` | 30ث |
