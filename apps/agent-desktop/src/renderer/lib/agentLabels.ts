/**
 * Arabic-facing labels for the agent profile surface.
 * Single place that turns internal ids (tool names, channel ids, model slugs,
 * escalation tokens) into merchant-readable Arabic.
 */

// Merged from the web app lib/agentToolLabels.ts (kept private here to stay a single file).
const AGENT_TOOL_LABELS: Record<string, string> = {
  // Orders
  order_cancel: "إلغاء طلب",
  order_confirm: "تأكيد طلب",
  order_create_draft: "مسودة طلب",
  order_create_pending: "تسجيل طلب قيد الانتظار",
  order_lookup_by_phone: "طلبات العميل برقم الهاتف",
  order_postpone: "تأجيل تأكيد طلب",
  order_recent_list: "قائمة الطلبات",
  order_refund: "استرداد مبلغ طلب",
  order_set_preparation_hold: "تجهيز أو تعليق طلب",
  order_target_progress: "التقدم نحو المستهدف",
  order_target_settings: "إعدادات المستهدف",
  order_update_details: "تعديل بيانات طلب",
  orders_bulk_status_update: "تحديث حالة عدة طلبات",
  orders_campaign_attribution_report: "مبيعات الحملات الإعلانية",
  pipeline_overview: "مراحل المبيعات",

  // Products, stock & pricing
  product_configure_conversion: "ضبط عروض المنتج",
  product_create: "إضافة منتج",
  product_update: "تعديل منتج في الكتالوج",
  product_low_stock: "منتجات قاربت على النفاد",
  product_read_conversion: "قراءة عروض المنتج",
  product_update_price: "تعديل سعر منتج",
  inventory_adjust: "تعديل المخزون",
  inventory_burn_rate_forecast: "توقع نفاد المخزون",
  inventory_variant_stock_scan: "فحص مخزون المقاسات والألوان",
  discount_create: "إنشاء كوبون خصم",
  deal_params: "حدود التفاوض على السعر",

  // Customers & messaging
  customer_chat_history: "سجل محادثات العميل",
  customer_upsert_by_phone: "حفظ رقم العميل",
  lead_score: "ترتيب العملاء المحتملين",
  purchase_prediction: "توقع الشراء",
  followup_suggestions: "اقتراحات المتابعة",
  schedule_followup: "جدولة متابعة",
  message_broadcast: "رسالة جماعية",
  facebook_broadcast_24h_manage: "رسائل ماسنجر الجماعية",
  facebook_pages_connected_list: "صفحات فيسبوك المربوطة",
  unified_inbox_manage: "صندوق المحادثات",
  bot_automation_manage: "الردود التلقائية",
  growth_automation_manage: "أتمتة واتساب",
  loyalty_retention_manage: "برنامج الولاء",
  escalate_to_human: "تحويل لموظف",

  // Shipping
  courier_status: "حالة المندوب",
  search_area_by_text: "البحث عن منطقة شحن",
  shipment_conversation_get: "قراءة محادثة شحنة",
  shipment_conversation_list: "محادثات الشحنات",
  shipment_conversation_send: "رسالة لشركة الشحن",
  shipping_companies_list: "شركات الشحن",
  shipping_company_areas: "مناطق شركة الشحن",
  shipping_company_connect: "ربط شركة شحن",
  shipping_company_governorates: "محافظات شركة الشحن",
  shipping_company_toggle: "تفعيل أو إيقاف شركة شحن",
  shipping_customer_answer: "رد على استفسار شحنة",
  shipping_thread_get: "قراءة مراسلة شركة الشحن",
  shipping_thread_list: "مراسلات شركات الشحن",
  shipping_thread_reply: "رد على شركة الشحن",
  shipping_ticket_categories: "أنواع تذاكر الشحن",
  shipping_ticket_create: "فتح تذكرة شحن",
  shipping_ticket_get: "قراءة تذكرة شحن",
  shipping_ticket_list: "تذاكر الشحن",
  shipping_ticket_reply: "رد على تذكرة شحن",
  shipping_update: "تعديل بيانات الشحن",
  shipping_zone_set: "ضبط سعر الشحن",

  // Returns
  return_contact_record: "تسجيل تواصل مرتجع",
  return_courier_audit: "مطابقة المرتجع مع الشحن",
  return_options_list: "خيارات المرتجعات",
  return_request_get: "تفاصيل طلب مرتجع",
  return_request_update: "تحديث طلب مرتجع",
  return_requests_list: "طلبات المرتجعات",
  returns_request_get: "تفاصيل طلب مرتجع",
  returns_request_review: "مراجعة طلب مرتجع",
  returns_requests_list: "طلبات المرتجعات",
  returns_settings_manage: "إعدادات المرتجعات",

  // Payments & treasury
  payment_methods_configure: "ضبط طرق الدفع",
  payment_settings_read: "إعدادات الدفع",
  bridge_get_treasury_categories: "بنود الخزينة",
  bridge_get_treasury_expenses: "مصروفات الخزينة",
  bridge_get_treasury_expenses_stats: "إحصائيات المصروفات",

  // Store conversion & affiliates
  conversion_tool_set_threshold: "ضبط حد أداة مبيعات",
  conversion_tool_toggle: "تفعيل أو إيقاف أداة مبيعات",
  conversion_tools_read: "أدوات زيادة المبيعات",
  affiliate_get_link: "رابط التسويق بالعمولة",
  affiliate_settings_read: "إعدادات التسويق بالعمولة",
  affiliates_list: "المسوقون بالعمولة",

  // Store design
  store_design_read: "شكل المتجر الحالي",
  store_theme_search: "البحث في القوالب",
  store_section_catalog: "أقسام المتجر المتاحة",
  store_design_draft_save: "حفظ مسودة التصميم",
  store_design_draft_discard: "إلغاء مسودة التصميم",
  store_design_publish: "نشر التصميم على المتجر",
  store_design_restore: "الرجوع لتصميم سابق",

  // Channel listing
  channel_products_check: "فحص منتجات المتجر للنشر",
  channel_category_search: "البحث في تصنيفات منصة البيع",
  channel_category_fields: "حقول تصنيف منصة البيع",
  channel_listing_read: "قراءة إعلان على منصة البيع",
  channel_listing_draft_save: "حفظ مسودة الإعلان",
  channel_listing_validate: "التحقق من مسودة الإعلان",
  channel_listing_status_refresh: "تحديث حالة الإعلان",
  channel_listing_draft_delete: "حذف مسودة الإعلان",
  channel_listing_publish: "نشر المنتج على منصة البيع",

  // Content & ads
  content_analytics_overview: "ملخص نتائج المحتوى",
  content_automation_performance: "أداء الرد على التعليقات",
  content_post_detail: "تفاصيل منشور",
  content_publishing_readiness: "جاهزية قنوات النشر",
  content_top_posts: "أعلى وأضعف المنشورات",
  facebook_ad_account_info: "حسابات الإعلانات",
  storefront_pixel_inspect: "فحص بيكسل ميتا على المتجر",
  storefront_pixel_configure: "تركيب وتفعيل بيكسل ميتا",
  facebook_ad_analyze_product: "تحليل منتج للإعلان",
  facebook_ad_create_draft: "مسودة إعلان",
  facebook_ad_create_full_draft: "مسودات إعلان كاملة",
  facebook_ad_get_decision: "توصيات الحملات",
  facebook_ad_inspect_targeting: "فحص استهداف الإعلان",
  facebook_ad_publish_draft: "نشر إعلان",
  facebook_ad_record_learned_rule: "تثبيت قاعدة إعلانية",
  facebook_ad_search_targeting: "البحث في الاستهداف",
  facebook_ad_update_budget: "تعديل ميزانية حملة",
  facebook_ad_update_status: "تشغيل أو إيقاف حملة",
  generate_marketing_video: "إنشاء فيديو تسويقي",
  generate_social_image: "إنشاء صورة",
  check_video_status: "حالة إنشاء الفيديو",
  competitor_generate_report: "تقرير المنافسين",
  competitor_get_ads: "إعلانات منافس",
  competitor_get_products: "منتجات منافس",
  competitor_price_compare: "مقارنة الأسعار",
  competitor_search: "البحث عن منافس",

  // Agency
  agency_activity_list: "نشاط الوكالة",
  agency_client_create: "إضافة عميل جديد للوكالة",
  agency_client_update: "تحديث بيانات ونموذج سعر العميل",
  agency_client_link_company: "ربط/تجهيز مساحة عمل لعميل الوكالة",
  agency_client_link_partnership: "ربط العميل بالشراكة النشطة",
  agency_client_orders_summary: "ملخص أوردرات العميل الشريك",
  agency_client_sync_meta: "مزامنة إنفاق ميتا للعميل",
  agency_client_report: "تقرير عميل الوكالة",
  agency_clients_list: "عملاء الوكالة",
  agency_invoice_share_link: "رابط فاتورة",
  agency_invoices_list: "فواتير الوكالة",
  agency_partner_agent_ask: "مراسلة وكيل شركة شريكة",
  agency_partner_agents_list: "وكلاء الشركات الشريكة",
  agency_partnership_audit_list: "سجل تدقيق شراكة الوكالة",
  agency_partnership_request: "طلب شراكة وكالة",
  agency_partnership_revoke: "سحب/إلغاء شراكة الوكالة",
  agency_partnerships_list: "شراكات الوكالة",
  agency_payment_record: "تسجيل دفعة",
  agency_payment_reverse: "عكس/إلغاء دفعة",
  agency_performance_record: "تسجيل أداء عميل",
  agency_tasks_list: "مهام وأنشطة الوكالة",
  agency_task_create: "جدولة نشاط للوكالة",
  agency_task_update: "تحديث نشاط بالوكالة",

  // Team & HR
  employee_monitor_summary: "ملخص متابعة موظف",
  team_monitor_overview: "متابعة الفريق",
  team_user_get: "بيانات مستخدم",
  team_users_list: "مستخدمو الفريق",
  team_users_statistics: "إحصائيات المستخدمين",
  hr_advance_request_create: "طلب سلفة",
  hr_attendance_list: "سجل الحضور",
  hr_departments_list: "الأقسام",
  hr_departments_stats: "إحصائيات الأقسام",
  hr_employee_get: "بيانات موظف",
  hr_employees_list: "الموظفون",
  hr_employees_stats: "إحصائيات الموظفين",
  hr_leave_request_create: "طلب إجازة",
  hr_leaves_list: "الإجازات",
  hr_my_advances: "سلف الموظف",
  hr_my_attendance: "حضور الموظف",
  hr_my_profile: "ملف الموظف",
  hr_online_team: "المتصلون الآن",
  hr_payslip_inquiry: "كشف الراتب",
  hr_permission_request_create: "طلب إذن",
  hr_requests_status: "حالة طلبات الموظف",
  hr_shifts_list: "الورديات",

  // Medical booking
  booking_appointment_update_status: "تحديث حالة موعد",
  booking_appointments_bulk_delete: "حذف عدة مواعيد",
  booking_appointments_list: "المواعيد",
  booking_branch_create: "إضافة فرع",
  booking_branch_delete: "حذف فرع",
  booking_branch_update: "تعديل فرع",
  booking_branches_list: "الفروع",
  booking_doctor_create: "إضافة طبيب",
  booking_doctor_delete: "حذف طبيب",
  booking_doctor_update: "تعديل بيانات طبيب",
  booking_doctors_list: "الأطباء",
  booking_info: "معلومات المركز",
  booking_reports_summary: "تقرير المواعيد",
  booking_reserve: "حجز موعد",
  booking_service_create: "إضافة خدمة",
  booking_service_delete: "حذف خدمة",
  booking_service_toggle: "تفعيل أو إيقاف خدمة",
  booking_service_update: "تعديل خدمة",
  booking_services_list: "الخدمات",
  booking_slots: "المواعيد المتاحة",
  booking_status: "حالة موعد",

  // Education
  education_branch_location: "إرسال موقع الفرع",
  education_branches_list: "الفروع والقاعات",
  education_cancel_session: "إلغاء حصة",
  education_demo_day_book: "حجز ديمو داي",
  education_demo_day_create: "إنشاء ديمو داي",
  education_demo_day_list: "فعاليات الديمو داي",
  education_demo_day_request: "تسجيل طلب ديمو داي (قائمة انتظار)",
  education_demo_day_update: "تعديل ديمو داي",
  education_enroll: "تسجيل طالب",
  education_funnel_stats: "إحصائيات التسجيل",
  education_info: "معلومات المركز التعليمي",
  education_notification_logs: "سجل الإشعارات",
  education_notification_rules_read: "قواعد الإشعارات",
  education_package_create: "إنشاء باقة تعليمية",
  education_package_update: "تعديل باقة تعليمية",
  education_package_update_price: "تعديل سعر باقة",
  education_schedule_session: "جدولة حصة",
  education_sessions: "حصص الطالب",
  education_subject_create: "إنشاء مسار أو مادة تعليمية",
  get_course_outline: "منهج الدورة",
  get_current_lesson_exercise: "تمرين الدرس",
  get_current_lesson_script: "محتوى الدرس",
  get_lesson_rubric: "معايير التصحيح",

  // Hotel
  hotel_cancel_reservation: "إلغاء حجز فندقي",
  hotel_check_availability: "الغرف المتاحة",
  hotel_info: "معلومات الفندق",
  hotel_my_reservations: "حجوزات الضيف",
  hotel_reserve: "حجز غرفة",

  // Agent runtime
  agent_assign_task: "تكليف وكيل بمهمة",
  agent_handoff: "تحويل لوكيل آخر",
  agent_list_agents: "قائمة الوكلاء",
  agent_read_state: "حالة الوكلاء",
  agent_run_task: "سؤال وكيل آخر",
  agent_search_agents: "البحث عن وكيل",
  agent_spawn: "إنشاء وكيل",
  agent_update_profile: "تعديل ملف وكيل",
  audit_read: "سجل القرارات",
  delegate_task: "تكليف وكيل بمهمة",
  handoff_to_agent: "تحويل لوكيل آخر",
  help_guide: "دليل الاستخدام",
  knowledge_create_policy: "إضافة سياسة",
  manage_todo: "خطة المهام",
  scheduler_create_job: "جدولة مهمة",
  session_search: "البحث في المحادثات السابقة",
  skill_manage: "إدارة مهارة",
  store_capability: "إمكانيات المتجر",
  support_ticket_link: "رابط تذكرة دعم",
  unlock_advanced_tools: "فتح أدوات التحليل",
  update_agent_capabilities: "تعديل قدرات الوكيل",
  web_fetch: "قراءة صفحة ويب",
  web_search: "البحث في الويب",
};;

export const AGENT_TOOL_CATALOG: Record<string, { label: string; description: string }> = {
  product_search: {
    label: "بحث المنتجات",
    description: "تدوّر على منتج بالاسم أو الوصف أو التصنيف وترجّع المتاح والأسعار.",
  },
  product_top_selling: {
    label: "الأكثر مبيعاً",
    description: "تستخرج المنتجات الأعلى مبيعاً في المتجر.",
  },
  product_performance: {
    label: "أداء المنتجات",
    description: "تقارن مبيعات المنتجات ومعدل تحويلها.",
  },
  category_list: {
    label: "تصنيفات المتجر",
    description: "تسرد التصنيفات وعدد المنتجات في كل تصنيف.",
  },
  customer_info: {
    label: "بيانات العميل",
    description: "تقرأ بيانات العميل وسجل شرائه مع تعمية رقم الهاتف.",
  },
  customer_top_buyers: {
    label: "كبار العملاء",
    description: "تستخرج العملاء الأعلى شراءً وقيمتهم الإجمالية.",
  },
  order_lookup: {
    label: "البحث عن طلب",
    description: "تدوّر على طلب برقمه أو برقم العميل وتعرض حالته.",
  },
  order_create_confirmed: {
    label: "إنشاء طلب",
    description: "تنشئ طلباً مؤكداً بعد موافقة التاجر.",
  },
  inventory_check: {
    label: "فحص المخزون",
    description: "تفحص الكميات وتنبّه على المنتجات القاربة على النفاد.",
  },
  discount_create_draft: {
    label: "مسودة خصم",
    description: "تجهّز مسودة خصم للمراجعة قبل التطبيق.",
  },
  shipping_rates: {
    label: "أسعار الشحن",
    description: "تحسب تكلفة الشحن ومدة التوصيل حسب المنطقة.",
  },
  whatsapp_send: {
    label: "إرسال واتساب",
    description: "ترسل رسالة واتساب للعميل في محادثته.",
  },
  email_send: {
    label: "إرسال إيميل",
    description: "ترسل رسالة من إيميل الشركة بعد موافقتك.",
  },
  facebook_reply: {
    label: "رد فيسبوك وانستجرام",
    description: "ترد على رسائل وتعليقات فيسبوك وانستجرام.",
  },
  knowledge_search: {
    label: "البحث في المعرفة",
    description: "تبحث في قواعد ومعرفة المتجر قبل الرد.",
  },
  knowledge_ask_merchant: {
    label: "سؤال التاجر",
    description: "تسأل التاجر عند نقص معلومة قبل الرد على العميل.",
  },
  knowledge_create_faq: {
    label: "إضافة سؤال شائع",
    description: "تحوّل سؤال العميل المتكرر إلى سؤال شائع في قاعدة المعرفة.",
  },
  abandoned_carts: {
    label: "السلات المتروكة",
    description: "تستخرج سلات العملاء المتروكة لمتابعتهم.",
  },
  offers_list_active: {
    label: "العروض النشطة",
    description: "تسرد العروض والحملات الشغالة حالياً.",
  },
  coupon_validate: {
    label: "التحقق من كوبون",
    description: "تتأكد من صلاحية كوبون الخصم وقيمته.",
  },
  // ── Self-edit & discovery tools ──
  manage_agent_skill: {
    label: "إدارة مهارة",
    description: "تضيف أو تعدّل مهارة على الوكيل بعد موافقة التاجر.",
  },
  update_agent_identity: {
    label: "تعديل الهوية",
    description: "تغيّر اسم الوكيل أو هويته بعد موافقة التاجر.",
  },
  read_agent_instructions: {
    label: "قراءة التعليمات",
    description: "تقرأ ملفات الهوية وقواعد العمل الحالية للوكيل قبل اقتراح أي تعديل.",
  },
  update_agent_instructions: {
    label: "تعديل التعليمات",
    description: "تقترح تعديلاً جزئياً أو تحديثاً على ملفات الهوية أو قواعد العمل بعد موافقتك.",
  },
  inspect_channel_conversations: {
    label: "فحص محادثات القنوات",
    description: "تستعرض وتبحث وتقرأ محادثات العملاء الفعلية على واتساب وماسنجر وإنستجرام وتليجرام داخل وضع الإدارة فقط.",
  },
  read_agent_quality_signals: {
    label: "تقرير جودة الوكيل",
    description: "تجمع ملاحظات المراجع الشامل وأسئلة العملاء المعلقة وتضاربات البيانات وإحصائيات القنوات للوكيل.",
  },
  record_learned_rule: {
    label: "تثبيت قاعدة",
    description: "تسجّل قاعدة تشغيل جديدة من ملاحظة التاجر.",
  },
  report_platform_request: {
    label: "رفع طلب للمنصة",
    description: "ترفع مشكلة تقنية أو طلب ميزة غير متوفرة لفريق منصة MaxP بعد موافقة التاجر.",
  },
  list_company_skills: {
    label: "استعراض مهارات الشركة",
    description: "تعرض المهارات المسجلة للشركة والكتالوج المتاح للربط.",
  },
  search_tools: {
    label: "البحث في الأدوات",
    description: "تبحث عن الأدوات المتاحة في المنصة حسب الحاجة.",
  },
  platform_tools_catalog: {
    label: "كتالوج أدوات المنصة",
    description: "تعرض أدوات المنصة المتاحة، الأدوار المسموح لها، وحالة التفعيل الحالية.",
  },
  // ── Agency, HR & Operations tools ──
  agency_overview: {
    label: "ملخص الوكالة",
    description: "تعرض نظرة شاملة على العملاء والإيرادات والمتأخرات.",
  },
  agency_collections: {
    label: "متابعة التحصيل",
    description: "تعرض الفواتير المستحقة والمتأخرة لكل عميل.",
  },
  agency_clients: {
    label: "قائمة عملاء الوكالة",
    description: "تسرد عملاء الوكالة وحالة حساباتهم.",
  },
  agency_invoices: {
    label: "فواتير الوكالة",
    description: "تستعرض تفاصيل الفواتير والمدفوعات.",
  },
  agency_margins: {
    label: "هوامش الربح",
    description: "تحلل هامش الربح والأداء المالي لعملاء الوكالة.",
  },
  hr_attendance_today: {
    label: "حضور اليوم",
    description: "تقرأ سجل حضور وانصراف الفريق اليوم.",
  },
  hr_team_attendance: {
    label: "حضور الفريق",
    description: "تستعرض تقارير حضور وتأخير الموظفين.",
  },
  hr_monthly_attendance_report: {
    label: "تقرير الحضور الشهري",
    description: "تستعرض تقرير الحضور والانصراف والتأخير الشهري لكل الموظفين.",
  },
  hr_employee_status_update: {
    label: "تعديل حالة موظف",
    description: "تنهي خدمة موظف أو توقف حسابه أو تعيد تفعيله بموافقة الإدارة.",
  },
  hr_leave_balance: {
    label: "رصيد الإجازات",
    description: "تفحص أرصدة الإجازات والطلبات.",
  },
  shipment_track: {
    label: "تتبع الشحنة",
    description: "تتتبع حالة الشحنة ومكان المندوب.",
  },
  delayed_orders_check: {
    label: "الطلبات المتأخرة",
    description: "ترصد الطلبات المتأخرة عن موعد التسليم.",
  },
  my_companies_read: {
    label: "قراءة كل شركاتك",
    description: "تقرأ مبيعات وطلبات ومحادثات عملاء شركاتك دون أي تعديل.",
  },
  sales_revenue: {
    label: "تقرير المبيعات",
    description: "تحلل إيرادات المتجر والطلبات خلال الفترة.",
  },
  order_summary: {
    label: "ملخص الطلبات",
    description: "تعرض توزيع الطلبات حسب الحالة.",
  },
  company_snapshot: {
    label: "لقطة أداء الشركة",
    description: "تجمع أهم المؤشرات اليومية للمتجر أو الشركة.",
  },
  desktop_bridge_status: {
    label: "حالة جسر الديسكتوب",
    description: "تتحقق من اتصال برنامج الديسكتوب وبروفايلات المتصفح وخوادم MCP المحلية.",
  },
  desktop_browser_open: {
    label: "فتح صفحة بمتصفح الديسكتوب",
    description: "تفتح رابطًا في نافذة متصفح معزولة على جهازك.",
  },
  desktop_browser_snapshot: {
    label: "قراءة صفحة متصفح الديسكتوب",
    description: "تقرأ محتوى الصفحة والعناصر التفاعلية في متصفح الديسكتوب.",
  },
  desktop_browser_screenshot: {
    label: "تصوير متصفح الديسكتوب",
    description: "تلتقط لقطة تحقق بصرية من متصفح الديسكتوب.",
  },
  desktop_browser_act: {
    label: "تفاعل متصفح الديسكتوب",
    description: "تنفّذ نقرًا أو كتابة أو تمريرًا داخل متصفح الديسكتوب المعزول.",
  },
  desktop_local_mcp_list: {
    label: "استكشاف خوادم MCP المحلية",
    description: "تستعرض الأدوات المتاحة في خوادم MCP المحلية على جهازك.",
  },
  desktop_local_mcp_call: {
    label: "تشغيل أداة MCP محلية",
    description: "تستدعي أداة من خادم MCP محلي يعمل على جهازك.",
  },
  desktop_workspace_list: {
    label: "استعراض مجلد العمل المحلي",
    description: "تعرض الملفات المصرح بها داخل مجلد العمل المحلي على جهازك.",
  },
  desktop_workspace_read: {
    label: "قراءة ملف من مجلد العمل المحلي",
    description: "تقرأ معاينة آمنة من ملف CSV/TXT أو صورة في مجلد العمل المحلي.",
  },
  desktop_workspace_write: {
    label: "حفظ تقرير أو ملف في مجلد العمل المحلي",
    description: "تحفظ ملفات CSV أو تقارير نصية/Markdown مباشرة داخل مجلد العمل المصرح به بعد موافقتك.",
  },
  remote_mcp_tools_list: {
    label: "استكشاف خوادم MCP السحابية",
    description: "تستعرض أدوات خوادم MCP السحابية المربوطة بالشركة.",
  },
  remote_mcp_call_tool: {
    label: "تشغيل أداة MCP سحابية",
    description: "تستدعي أداة من خادم MCP سحابي مربوط بالشركة.",
  },
  update_agent_capabilities: {
    label: "توسيع قدرات الوكيل",
    description: "تضيف أو تزيل أدوات ومهارات الوكيل بعد موافقة المالك.",
  },
};

/** Arabic label for a tool id (normalizing dotted/underscored forms), never returning empty. */
export const getAgentToolLabel = (toolName: string): string => {
  const normalized = String(toolName || "").trim().toLowerCase().replace(/[.-]/g, "_");
  return (
    AGENT_TOOL_CATALOG[normalized]?.label ??
    AGENT_TOOL_CATALOG[toolName]?.label ??
    AGENT_TOOL_LABELS[normalized] ??
    normalized.replace(/_/g, " ")
  );
};

/** Arabic one-liner for a tool id, or null when the catalogue has nothing better to say. */
export const getAgentToolDescription = (toolName: string): string | null => {
  const normalized = String(toolName || "").trim().toLowerCase().replace(/[.-]/g, "_");
  return AGENT_TOOL_CATALOG[normalized]?.description ?? AGENT_TOOL_CATALOG[toolName]?.description ?? null;
};

/** Channel id → Arabic label. Keys are lower-cased (the API mixes cases). */
export const AGENT_CHANNEL_LABELS: Record<string, string> = {
  whatsapp: "واتساب",
  whatsapp_business: "واتساب الأعمال",
  whatsapp_cloud: "واتساب الرسمي",
  whatsapp_admin: "واتساب المدير",
  facebook: "فيسبوك",
  facebook_comments: "تعليقات فيسبوك",
  facebook_messenger: "ماسنجر",
  instagram: "إنستجرام",
  instagram_dm: "رسائل إنستجرام",
  instagram_comments: "تعليقات إنستجرام",
  messenger: "ماسنجر",
  store_chat: "محادثة المتجر",
  storefront_chat: "محادثة المتجر",
  storefront: "المتجر",
  store: "المتجر",
  website: "شات الموقع",
  web_chat: "شات الموقع",
  webchat: "شات الموقع",
  web: "شات الموقع",
  chat: "الشات المباشر",
  live_chat: "الدردشة المباشرة",
  telegram: "تيليجرام",
  tiktok: "تيك توك",
  dashboard: "لوحة التحكم",
  browser: "المتصفح",
  browser_extension: "إضافة المتصفح",
  voice: "مكالمات",
  email: "البريد",
  sms: "رسائل SMS",
};

/** True when `channel` is a recognized merchant-facing channel (hides unmapped internal keys like "other"). */
export const isKnownAgentChannel = (channel: string): boolean => {
  const key = String(channel ?? "").trim().toLowerCase();
  return Boolean(key && key in AGENT_CHANNEL_LABELS);
};

/**
 * Never leak a raw snake_case channel id into the merchant UI — an unmapped
 * id falls back to a neutral Arabic label, and the id stays in the tooltip.
 */
export const getAgentChannelLabel = (channel: string): string => {
  const key = String(channel ?? "").trim().toLowerCase();
  if (!key) return "";
  return AGENT_CHANNEL_LABELS[key] ?? "قناة أخرى";
};

const MODEL_NAME_OVERRIDES: Record<string, string> = {
  deepseek: "DeepSeek",
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  gemini: "Gemini",
  meta: "Meta",
  qwen: "Qwen",
  gpt: "GPT",
  llama: "Llama",
  mistral: "Mistral",
};

/** `deepseek-v4-flash` → `DeepSeek V4 Flash`. */
export const formatAgentModel = (model?: string | null): string | null => {
  if (!model) return null;
  return model
    .split(/[-_/]/)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (MODEL_NAME_OVERRIDES[lower]) return MODEL_NAME_OVERRIDES[lower];
      if (/^v\d/.test(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
};

const ESCALATION_LABELS: Record<string, string> = {
  knowledge_ask: "سؤال التاجر عند نقص معلومة",
  knowledge_ask_merchant: "سؤال التاجر عند نقص معلومة",
  human: "تحويل لموظف من الفريق",
  human_handoff: "تحويل لموظف من الفريق",
  none: "بدون تصعيد",
};

/** Escalation config can be free Arabic text or an internal token — never show the token raw. */
export const formatEscalationTarget = (value: string): string => {
  const key = value.trim().toLowerCase();
  if (ESCALATION_LABELS[key]) return ESCALATION_LABELS[key];
  if (/^[a-z0-9_.]+$/.test(key)) return "فريق المتجر";
  return value;
};
