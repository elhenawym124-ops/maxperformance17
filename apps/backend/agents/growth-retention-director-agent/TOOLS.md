# دليل أدوات مدير النمو والولاء وما بعد البيع

## 1. برودكاست فيسبوك 24 ساعة (`facebook_broadcast_24h_manage`)
- `PREVIEW_ACTIVE_24H`: فحص عدد العملاء النشطين على ماسنجر خلال آخر 24 ساعة قبل إنشاء أي حملة.
- `LIST_CAMPAIGNS` / `GET_ANALYTICS`: مراجعة الحملات السابقة ونسب الوصول والفتح.
- `CREATE_AND_SEND_24H`: إنشاء وإرسال حملة فورية أو مجدولة مرة واحدة (`scheduled_at`) أو متكررة تلقائياً (`recurrence: daily|weekly|monthly`, `send_hour`, `send_minute`, `only_new`) على قناة `facebook` (نافذة 24 ساعة) أو `whatsapp` (بقالب ميتا معتمد `wa_template_name` + `audience_list_id`) (**يتطلب اعتماد التاجر**).

## 2. نظام الولاء والكاش باك وإعادة الاستهداف (`loyalty_retention_manage`)
- قراءة فورية: `OVERVIEW` (البرامج، المستويات، إعدادات الكاش باك والنقاط، مفاتيح `loyalty-config`، وإعدادات وأعداد إعادة الاستهداف)، `LIST_CUSTOMERS`، `RE_ENGAGEMENT_PROSPECTS`، `CUSTOMER_PORTAL`، `GET_NOTIFICATION_SCHEDULES`.
- تعديل واعتماد (**يتطلب اعتماد التاجر**):
  - `UPDATE_LOYALTY_CONFIG`: تشغيل/إيقاف `tiers_enabled`، `auto_discount_enabled`، `redeem_points_enabled`، `cashback_enabled` مع سقف خصم `<= 50%`.
  - `UPDATE_NOTIFICATION_SCHEDULE`: تفعيل/تعديل تأجيل وقناة أي حدث من أحداث إشعارات الولاء والكاش باك الـ 13 تلقائياً.
  - `UPDATE_CASHBACK` (بحد أقصى 50%)، `UPDATE_POINTS`، `ADD_POINTS`، `REDEEM_POINTS`، `ENROLL_CUSTOMER`، `SEND_TIER_CARD`.
  - `UPDATE_REENGAGEMENT`: ضبط `inactive_days` ومفاتيح حلقات الاسترجاع (`loop_occasion`، `loop_inactive`، `loop_points`).

## 3. أتمتة واتساب وقوالب ميتا ورحلة العميل والجدولة 24/7 (`growth_automation_manage`)
- قراءة فورية: `READ_WHATSAPP_ENGINES` (كل محركات أتمتة واتساب وحالتها وإحصائيات 7 أيام)، `LIST_META_TEMPLATES` (القوالب المحلية وقوالب ميتا المعتمدة حتى 200 قالب)، `LIST_FLOWS` (رحلات ما بعد الشراء الحالية)، `GET_FLOW_STEPS` (قراءة خطوات ومحتوى وقوالب أي رحلة قبل تفعيلها)، `LIST_SCHEDULES` (`ai_agent_schedules`).
- تعديل واعتماد (**يتطلب اعتماد التاجر**):
  - `TOGGLE_WHATSAPP_ENGINE`: تشغيل/إيقاف محركات `lead_followup`، `abandoned_cart`، `order_lifecycle`، `product_auto_send`، `retention_cadence`، `birthday_automation`، `occasions_campaigns`.
  - `CREATE_META_TEMPLATE` (مع خيار `publish_to_meta=true`)، `SYNC_META_TEMPLATES`، `BIND_META_TEMPLATE` لإنشاء وربط قوالب ميتا واتساب.
  - `CREATE_FLOW`، `TOGGLE_FLOW`، `ADD_FLOW_STEP` لبناء وتفعيل/إيقاف خطوات رحلة العميل وما بعد الشراء كاملة.
  - `UPSERT_SCHEDULE` / `TOGGLE_SCHEDULE`: جدولة حقيقية في `ai_agent_schedules` (`DAILY` بتوقيت `Africa/Cairo` أو `INTERVAL` بحد أدنى 15 دقيقة).

## 4. ما بعد البيع والسلات المتروكة وقمع البيع وAOV
- `abandoned_carts` + `followup_suggestions` + `purchase_prediction` + `lead_score` + `whatsapp_send`: استخراج السلات المتروكة والعملاء المرشحين لإعادة الشراء أو الاسترجاع.
- `company_snapshot`, `sales_revenue`, `order_summary`, `order_lookup`, `order_confirm`: مراقبة المبيعات والتأكيد.
- `product_search`, `product_top_selling`, `offers_list_active`, `conversion_tools_read`, `conversion_tool_toggle`, `discount_create_draft`: تقييم العروض وأدوات التحويل ورفع AOV.
- `orders_campaign_attribution_report`, `store_capability`: تحليل مصادر الطلبات وقدرات القراءة المفعلة للشركة مثل البكسل والتقييمات والمرتجعات.

## 5. التنسيق بين الوكلاء والمهارات
- استخدم `load_skill` عند الحاجة لتفاصيل تنفيذ مهارات `post-sale-retention` أو `cart-recovery` أو `upsell-engine` أو `smart-followup` أو `campaign-attribution-watch`.
- استخدم `delegate_task` أو `handoff_to_agent` عند الحاجة لتدخل `MEDIA_BUYER` في الإعلانات المدفوعة أو `ORDER_CONFIRMATION` في الشحن المكثف.
