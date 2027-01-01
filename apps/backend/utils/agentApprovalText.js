/** What a parked agent action is called, and its one-line detail, for the people who decide it. */
const APPROVAL_ACTION_LABELS = {
  order_cancel: 'إلغاء طلب',
  order_refund: 'استرداد مبلغ طلب',
  order_update_details: 'تعديل بيانات طلب',
  discount_create: 'إنشاء كوبون خصم',
  shipping_update: 'تعديل بيانات الشحن',
  returns_request_review: 'مراجعة طلب مرتجع',
  scheduler_create_job: 'جدولة مهمة للوكيل',
  email_send: 'إرسال بريد إلكتروني',
  workspace_app_manage: 'إدارة تطبيقات مساحة العمل',
  agency_client_create: 'إضافة عميل جديد للوكالة',
  agency_client_update: 'تحديث بيانات ونموذج سعر العميل',
  agency_client_link_partnership: 'ربط العميل بالشراكة النشطة',
  agency_partnership_request: 'طلب شراكة وكالة',
  agency_payment_record: 'تسجيل دفعة',
  agency_task_create: 'إضافة مهمة للوكالة',
  agency_performance_record: 'تسجيل أداء عميل',
  education_demo_day_create: 'إنشاء ديمو داي',
  education_demo_day_update: 'تعديل ديمو داي',
  education_enroll: 'تسجيل طالب',
  education_package_create: 'إنشاء باقة تعليمية',
  education_package_update_price: 'تعديل سعر باقة',
  loyalty_retention_manage: 'برنامج الولاء',
  facebook_broadcast_24h_manage: 'رسائل ماسنجر الجماعية',
  bot_automation_manage: 'الردود التلقائية',
  returns_settings_manage: 'إعدادات المرتجعات',
  order_set_preparation_hold: 'تجهيز أو تعليق طلب',
  shipping_thread_reply: 'رد على شركة الشحن',
  conversion_tool_toggle: 'تشغيل/إيقاف أداة تحويل',
  conversion_tool_set_threshold: 'ضبط عتبة أداة تحويل',
  product_configure_conversion: 'إعداد أداة تحويل لمنتج',
  product_create: 'إنشاء منتج جديد',
  product_update: 'تعديل منتج في الكتالوج',
  product_update_price: 'تعديل سعر منتج',
  competitor_save: 'حفظ بيانات منافس',
  competitor_generate_report: 'تقرير المنافسين',
  competitor_schedule_tracking: 'جدولة متابعة المنافسين الدورية',
  inventory_adjust: 'تعديل مخزون',
  record_learned_rule: 'تثبيت قاعدة تشغيلية',
  agent_spawn: 'تعيين وكيل جديد',
  manage_agent_skill: 'تعديل مهارة الوكيل',
  update_agent_identity: 'تعديل هوية الوكيل',
  update_agent_instructions: 'تعديل ملفات تعليمات الوكيل',
  update_agent_capabilities: 'تعديل قدرات الوكيل',
  unlock_advanced_tools: 'فتح أدوات متقدمة',
  report_platform_request: 'رفع طلب أو مشكلة لفريق منصة MaxP',
  growth_automation_manage: 'أتمتة واتساب وقوالب ميتا',
  store_design_publish: 'نشر التصميم على المتجر',
  store_design_restore: 'الرجوع لتصميم سابق',
  channel_listing_publish: 'نشر المنتج على منصة البيع',
  facebook_ad_create_full_draft: 'تجهيز مسودات إعلان',
  facebook_ad_publish_draft: 'نشر إعلان على فيسبوك',
  facebook_ad_delete_draft: 'حذف أو أرشفة مسودة إعلان',
  facebook_ad_update_status: 'تشغيل أو إيقاف حملة',
  facebook_ad_update_budget: 'تعديل ميزانية حملة',
  facebook_ad_bulk_action: 'إجراء جماعي على الإعلانات',
  facebook_ad_account_connect: 'ربط حساب إعلاني',
  facebook_ad_schedule_review: 'جدولة مراجعة الحملات',
  facebook_ad_record_learned_rule: 'تثبيت قاعدة تشغيلية',
  storefront_pixel_configure: 'تركيب وتفعيل بيكسل ميتا على المتجر',
  desktop_browser_act: 'التحكم في المتصفح المكتبي',
  desktop_local_mcp_call: 'تشغيل أداة MCP محلية',
  desktop_workspace_write: 'حفظ ملف في مجلد العمل المحلي',
  browser_fill_and_click: 'تعبئة نموذج المتصفح والضغط',
  browser_submit_form: 'إرسال نموذج المتصفح',
};

function summarizeApprovalArgs(actionType, args = {}) {
  // The reason tells a real cancellation from a customer who only wants another size.
  if (actionType === 'order_cancel') {
    return [args.order_number, args.reason].map((part) => String(part || '').trim()).filter(Boolean).join(' — ').slice(0, 300);
  }
  if (actionType === 'conversion_tool_toggle') {
    return `${args.enable ? 'تفعيل' : 'إيقاف'} «${args.tool_key || args.toolKey || ''}»`;
  }
  if (actionType === 'store_design_publish' || actionType === 'store_design_restore') {
    return String(args.summary || '').trim().slice(0, 300);
  }
  if (actionType === 'channel_listing_publish' || actionType === 'agent_spawn') {
    return String(args.summary || '').trim().slice(0, 300);
  }
  if (actionType === 'product_create') return args.name ? `«${args.name}»` : '';
  if (actionType === 'product_update') return args.name || args.product_id || '';
  if (actionType === 'storefront_pixel_configure') {
    const pid = args.pixel_id || args.pixelId || '';
    return pid ? `Pixel ${pid}` : '';
  }
  if (actionType === 'competitor_save') {
    const products = Array.isArray(args.products) ? args.products.length : 0;
    const ads = Array.isArray(args.ads) ? args.ads.length : 0;
    return [args.name ? `«${args.name}»` : '', products ? `${products} منتج` : '', ads ? `${ads} إعلان` : '']
      .filter(Boolean)
      .join(' · ');
  }
  if (actionType === 'record_learned_rule') return args.rule_title ? `«${args.rule_title}»` : '';
  if (actionType === 'report_platform_request') return args.title ? `«${args.title}»` : '';
  if (actionType === 'update_agent_instructions') {
    const mode = String(args.mode || 'append').toLowerCase();
    const modeLabel =
      mode === 'patch'
        ? (args.new_snippet === '' ? 'حذف سطور من' : 'تعديل جزئي في')
        : mode === 'revert'
          ? 'استرجاع النسخة السابقة من'
          : mode === 'replace'
            ? 'استبدال'
            : 'إضافة إلى';
    return args.target ? `${modeLabel} ملف «${args.target}»` : modeLabel;
  }
  if (actionType === 'update_agent_capabilities') {
    const tools = Array.isArray(args.tools) ? args.tools.length : 0;
    const skills = Array.isArray(args.skills) ? args.skills.length : 0;
    return [tools ? `${tools} أداة` : '', skills ? `${skills} مهارة` : ''].filter(Boolean).join(' · ');
  }
  if (actionType === 'inventory_adjust' || actionType === 'product_configure_conversion') {
    return args.product_id || args.productId || '';
  }
  if (actionType === 'desktop_browser_act') {
    const act = String(args.action || '').toLowerCase();
    const profile = String(args.profile_id || args.profileId || 'default');
    if (act === 'batch' && Array.isArray(args.steps)) {
      return `تنفيذ ${args.steps.length} خطوات (${profile})`;
    }
    return act ? `${act} (${profile})` : profile;
  }
  return '';
}

module.exports = { APPROVAL_ACTION_LABELS, summarizeApprovalArgs };
