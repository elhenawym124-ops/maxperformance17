import type { TrustPolicyItem } from '@shared/contract';

export const FULL_PERMISSIONS_TOOL = '*';

/**
 * Tools that cannot be automatically approved as a standalone per-tool policy.
 * Authoritative list lives on the server in `agentTrustPolicyService.js`.
 */
export const NEVER_AUTOMATIC_TOOLS: ReadonlySet<string> = new Set([
  'payment_execute',
  'facebook_broadcast_24h_manage',
  'manage_agent_skill',
  'update_agent_instructions',
  'update_agent_capabilities',
  'email_send',
]);

export const AMOUNT_AND_PERCENT_TOOLS: ReadonlySet<string> = new Set([
  'discount_create',
  'product_update_price',
]);

export const AMOUNT_TOOLS: ReadonlySet<string> = new Set([
  'order_refund',
  'returns_request_review',
  'facebook_ad_update_budget',
  'facebook_ad_publish_draft',
  'facebook_ad_bulk_action',
  'ads_manage',
  'ads_bulk',
  'agency_payment_record',
  'agency_client_create',
  'agency_client_update',
  'agency_performance_record',
  'agency_create_client_ad_draft',
  'agency_execute_client_ad_action',
  'agency_execute_pending_actions',
]);

export const CEILING_REQUIRED_TOOLS: ReadonlySet<string> = new Set([
  'order_refund',
  'returns_request_review',
  'product_update_price',
  'discount_create',
  'facebook_ad_publish_draft',
  'facebook_ad_update_budget',
  'agency_payment_record',
]);

export type ToolPolicyKind = 'never' | 'count_only' | 'amount' | 'amount_and_percent' | 'full_permissions';

export interface ToolPolicyProfile {
  tool: string;
  kind: ToolPolicyKind;
  requiresCeiling: boolean;
  supportsAmount: boolean;
  supportsPercent: boolean;
  supportsDailyAmount: boolean;
}

export function getToolPolicyProfile(tool: string): ToolPolicyProfile {
  const norm = String(tool || '').trim().toLowerCase();
  if (norm === FULL_PERMISSIONS_TOOL) {
    return {
      tool: FULL_PERMISSIONS_TOOL,
      kind: 'full_permissions',
      requiresCeiling: false,
      supportsAmount: true,
      supportsPercent: true,
      supportsDailyAmount: true,
    };
  }
  if (!norm || NEVER_AUTOMATIC_TOOLS.has(norm)) {
    return {
      tool: norm,
      kind: 'never',
      requiresCeiling: false,
      supportsAmount: false,
      supportsPercent: false,
      supportsDailyAmount: false,
    };
  }
  if (AMOUNT_AND_PERCENT_TOOLS.has(norm)) {
    return {
      tool: norm,
      kind: 'amount_and_percent',
      requiresCeiling: CEILING_REQUIRED_TOOLS.has(norm),
      supportsAmount: true,
      supportsPercent: true,
      supportsDailyAmount: norm === 'discount_create',
    };
  }
  if (AMOUNT_TOOLS.has(norm)) {
    return {
      tool: norm,
      kind: 'amount',
      requiresCeiling: CEILING_REQUIRED_TOOLS.has(norm),
      supportsAmount: true,
      supportsPercent: false,
      supportsDailyAmount: true,
    };
  }
  return {
    tool: norm,
    kind: 'count_only',
    requiresCeiling: false,
    supportsAmount: false,
    supportsPercent: false,
    supportsDailyAmount: false,
  };
}

export function policyDisplayTitle(item: Pick<TrustPolicyItem, 'tool' | 'allowAllTools'>, fallbackLabel: string): string {
  if (item.tool === FULL_PERMISSIONS_TOOL) {
    return item.allowAllTools ? 'كامل الصلاحيات (بلا استثناء)' : 'صلاحيات تشغيلية كاملة';
  }
  return fallbackLabel;
}
