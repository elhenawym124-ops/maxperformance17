/** What a parked agent action is called, and its one-line detail, for the people who decide it. */
// Generated from the tool definitions: apps/ai-service, python -m scripts.build_tool_labels.
const TOOL_LABELS = require('./agentToolLabels.json');

const APPROVAL_ACTION_LABELS = {
  ...TOOL_LABELS,
  // A tool of the database catalog, which has no definition in the code.
  returns_request_review: 'مراجعة طلب مرتجع',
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
  if (actionType === 'channel_listing_image_use') {
    const summary = String(args.summary || '').trim().slice(0, 300);
    const count = Array.isArray(args.urls) ? args.urls.length : 0;
    return count > 1 ? `${summary} — عدد الصور: ${count}` : summary;
  }
  if (actionType === 'channel_listing_publish' || actionType === 'channel_listing_offer_update' || actionType === 'agent_spawn') {
    return String(args.summary || '').trim().slice(0, 300);
  }
  // Names and prices as they will be saved, not as the agent describes them.
  if (actionType === 'telegram_products_import' && Array.isArray(args.items)) {
    return args.items.map((item) => `«${String(item?.name || '').slice(0, 60)}» ${item?.price}`).join(' · ').slice(0, 800);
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
