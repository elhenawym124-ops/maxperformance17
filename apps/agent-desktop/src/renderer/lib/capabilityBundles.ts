/**
 * Merchant-friendly Arabic capability bundles shared by:
 * - AgentToolsDialog (default bundle mode instead of 180 raw English tool names)
 * - CreateAgentDialog (guided Custom Agent builder so custom agents start capable)
 */
export interface CapabilityBundle {
  id: string;
  label: string;
  description: string;
  tools: string[];
  defaultForCustom?: boolean;
}

export const CAPABILITY_BUNDLES: CapabilityBundle[] = [
  {
    id: 'sales_reports',
    label: 'المبيعات والتقارير والأرباح',
    description: 'قراءة مؤشرات المتجر، الإيرادات، الأرباح، وأكثر العملاء شراءً وتصدير تقارير مرئية.',
    defaultForCustom: true,
    tools: [
      'company_snapshot',
      'sales_revenue',
      'store_profit_analytics',
      'customer_top_buyers',
      'export_report_visual',
      'audit_read',
    ],
  },
  {
    id: 'orders_shipping',
    label: 'إدارة الطلبات والشحن والمرتجعات',
    description: 'البحث في الأوردرات، التأكيد والتحديث، تتبع الشحنات، تذاكر الشحن، والمرتجعات.',
    tools: [
      'order_summary',
      'order_recent_list',
      'order_lookup',
      'order_lookup_by_phone',
      'order_confirm',
      'order_update_details',
      'shipment_track',
      'shipping_rates',
      'shipping_companies_list',
      'shipping_ticket_list',
      'returns_requests_list',
    ],
  },
  {
    id: 'products_pricing',
    label: 'المنتجات والمخزون والتسعير والعروض',
    description: 'البحث في الكتالوج، رصد النواقص، فحص المخزون، وإدارة العروض والخصومات.',
    tools: [
      'product_search',
      'product_low_stock',
      'product_top_selling',
      'product_performance',
      'inventory_check',
      'category_list',
      'offers_list_active',
      'discount_create_draft',
      'conversion_tools_read',
    ],
  },
  {
    id: 'ads_marketing',
    label: 'الإعلانات والتسويق والمنافسين',
    description: 'تقارير Meta وTikTok وGoogle، إسناد المبيعات للحملات، ورصد أسعار وإعلانات المنافسين.',
    tools: [
      'orders_campaign_attribution_report',
      'facebook_ad_account_info',
      'facebook_ad_daily_insights',
      'facebook_ad_analyze_product',
      'facebook_ad_create_full_draft',
      'ads_cross_platform_summary',
      'competitor_search',
      'competitor_get_ads',
      'competitor_price_compare',
      'content_analytics_overview',
    ],
  },
  {
    id: 'web_knowledge',
    label: 'البحث في الإنترنت وقاعدة المعرفة',
    description: 'البحث الحي على الويب، قراءة الصفحات، قاعدة معرفة الشركة، والبحث في الجلسات السابقة.',
    defaultForCustom: true,
    tools: [
      'web_search',
      'web_fetch',
      'knowledge_search',
      'knowledge_ask_merchant',
      'session_search',
    ],
  },
  {
    id: 'desktop_mcp',
    label: 'أدوات الديسكتوب (المتصفح ومجلد العمل وMCP)',
    description: 'قيادة المتصفح المعزول، قراءة وحفظ تقارير مجلد العمل المحلي، واستدعاء خوادم MCP المحلية والسحابية.',
    tools: [
      'desktop_bridge_status',
      'desktop_browser_open',
      'desktop_browser_snapshot',
      'desktop_browser_screenshot',
      'desktop_browser_act',
      'desktop_workspace_list',
      'desktop_workspace_read',
      'desktop_workspace_write',
      'desktop_local_mcp_list',
      'desktop_local_mcp_call',
      'remote_mcp_tools_list',
      'remote_mcp_call_tool',
      'company_connections_list',
    ],
  },
  {
    id: 'team_orchestration',
    label: 'القيادة والتنسيق والوعي الذاتي',
    description: 'تفويض المهام لباقي الوكلاء، جدولة المهام الدورية، تسجيل القواعد الدائمة، والتطور الذاتي.',
    tools: [
      'delegate_task',
      'handoff_to_agent',
      'manage_todo',
      'scheduler_create_job',
      'agent_spawn',
      'my_companies_read',
      'record_learned_rule',
      'manage_agent_skill',
      'read_agent_instructions',
      'update_agent_instructions',
      'update_agent_capabilities',
    ],
  },
];

export const normalizeToolKey = (name: string): string =>
  String(name || '').trim().toLowerCase().replace(/[.-]/g, '_');

export function toolsForBundles(bundleIds: Iterable<string>): string[] {
  const chosen = new Set(bundleIds);
  const out = new Set<string>();
  for (const bundle of CAPABILITY_BUNDLES) {
    if (!chosen.has(bundle.id)) continue;
    for (const tool of bundle.tools) out.add(normalizeToolKey(tool));
  }
  return [...out];
}
