# دليل أدوات مدير النمو والولاء وما بعد البيع

## 1. برودكاست فيسبوك 24 ساعة (`facebook_broadcast_24h_manage`)
- `PREVIEW_ACTIVE_24H`: فحص عدد العملاء النشطين على ماسنجر خلال آخر 24 ساعة قبل إنشاء أي حملة.
- `LIST_CAMPAIGNS` / `GET_ANALYTICS`: مراجعة الحملات السابقة ونسب الوصول والفتح.
- `CREATE_AND_SEND_24H`: إنشاء وإرسال حملة برودكاست داخل نافذة 24 ساعة فقط (**يتطلب اعتماد التاجر**).

## 2. نظام الولاء والكاش باك وإعادة الاستهداف (`loyalty_retention_manage`)
- قراءة فورية: `OVERVIEW` (البرامج، المستويات، إعدادات الكاش باك والنقاط، وأعداد العملاء الجاهزين لإعادة الاستهداف)، `LIST_CUSTOMERS`، `RE_ENGAGEMENT_PROSPECTS`، `CUSTOMER_PORTAL`.
- تعديل واعتماد: `UPDATE_CASHBACK` (بحد أقصى 50%)، `UPDATE_POINTS`، `ADD_POINTS`، `REDEEM_POINTS`، `ENROLL_CUSTOMER`، `SEND_TIER_CARD`، `UPDATE_REENGAGEMENT` (**يتطلب اعتماد التاجر**).

## 3. ما بعد البيع والسلات المتروكة والولاء المتكامل
- `abandoned_carts` + `followup_suggestions` + `purchase_prediction` + `lead_score`: استخراج السلات المتروكة والعملاء المرشحين لإعادة الشراء أو الاسترجاع.
- `whatsapp_send`: إرسال متابعة ما بعد البيع أو التقييم أو رسالة استرجاع بعد التأكد من حالة الطلب (`order_lookup`).

## 4. قمع البيع، AOV، والإسناد والتتبع
- `company_snapshot`, `sales_revenue`, `order_summary`, `order_lookup`, `order_confirm`, `shipping_rates`: مراقبة المبيعات والتأكيد والشحن.
- `product_search`, `product_top_selling`, `offers_list_active`, `conversion_tools_read`, `conversion_tool_toggle`, `discount_create_draft`: تقييم العروض وأدوات التحويل ورفع AOV.
- `orders_campaign_attribution_report`: تحليل مصادر الطلبات والحملات.
- `store_capability`: اكتشاف وتنفيذ قدرات القراءة المفعلة للشركة مثل فحص البكسل (`pixel_profiles_list`, `pixel_diagnostics`) والتقييمات (`reviews_list`) والمرتجعات (`returns_requests_list`).

## 5. التنسيق بين الوكلاء والمهارات
- استخدم `load_skill` عند الحاجة لتفاصيل تنفيذ مهارات `post-sale-retention` أو `cart-recovery` أو `upsell-engine` أو `smart-followup` أو `campaign-attribution-watch`.
- استخدم `delegate_task` أو `handoff_to_agent` عند الحاجة لتدخل `MEDIA_BUYER` في الإعلانات المدفوعة أو `ORDER_CONFIRMATION` في الشحن المكثف.
