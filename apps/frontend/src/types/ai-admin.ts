export interface KeyUsageSummary {
  requests: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cached_tokens: number;
  total_cost_usd: number;
  total_allowance_usd?: number;
  last_cost_usd?: number | null;
  billing_source?: string | null;
  initial_balance_usd?: number | null;
  remaining_balance_usd?: number | null;
  last_model?: string | null;
  last_used_at?: string | null;
  rate_limit_window?: string | null;
  rate_limit_resets_at?: string | null;
  rate_limit_retry_after_s?: number | null;
  rate_limit_message?: string | null;
}

export interface KeyQuotaAlert {
  id: string;
  severity: string;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  is_read: boolean;
  created_at?: string | null;
}

export interface KeyQuotaAlertsResponse {
  items: KeyQuotaAlert[];
  unread_count: number;
  rate_limited_keys: number;
  healthy_opencode_keys: number;
}

export interface AiKey {
  id: string;
  name: string;
  provider: string;
  api_key?: string;
  api_key_masked?: string;
  base_url?: string;
  key_type: string;
  company_id?: string;
  is_active: boolean;
  models?: { id: string; model_name: string; is_enabled: boolean }[];
  usage_summary?: KeyUsageSummary;
  max_requests_per_day: number;
  current_usage: number;
  priority: number;
  last_used_at?: string;
  last_tested_at?: string;
  last_test_status?: string;
  created_at?: string;
  updated_at?: string;
}

export interface AiProvider {
  name: string;
  display_name: string;
  adapter_type: string;
  base_url: string;
  default_model: string;
  is_active: boolean;
}

export interface CreateAiKeyPayload {
  provider: string;
  name: string;
  api_key: string;
  base_url?: string;
  key_type?: string;
  company_id?: string;
  max_requests_per_day?: number;
  priority?: number;
  models?: string[];
  initial_balance_usd?: number;
}

export interface AiKeyLog {
  id: string;
  provider: string;
  key_id?: string;
  action: string;
  status: string;
  model?: string;
  latency_ms?: number;
  error?: string;
  response?: string;
  company_id?: string;
  created_at: string;
}

export interface AiTestResult {
  ok?: boolean;
  success?: boolean;
  status?: string;
  latency_ms?: number;
  model?: string;
  reply?: string;
  error?: string;
  [key: string]: unknown;
}

export interface AiKeyUpdatePayload {
  name?: string;
  api_key?: string;
  base_url?: string;
  max_requests_per_day?: number;
  priority?: number;
  is_active?: boolean;
  key_type?: string;
  company_id?: string;
  models?: string[];
  initial_balance_usd?: number;
  reset_usage_cost?: boolean;
}

export interface AgentRoutingEntry {
  kind: "template" | "agent";
  id: string;
  slug?: string | null;
  name: string;
  role: string;
  company_id?: string | null;
  is_active: boolean;
  configured_model: string;
  fallback_model?: string | null;
  resolved_provider?: string | null;
  resolved_key_id?: string | null;
  resolved_key_name?: string | null;
  resolved_model?: string | null;
  status: "ok" | "missing_key";
}

export interface AvailableRoutingModel {
  model_name: string;
  provider: string;
  key_id: string;
  key_name: string;
}

export interface AgentRoutingResponse {
  provider_priority: string[];
  available_models: AvailableRoutingModel[];
  items: AgentRoutingEntry[];
}

export interface ProviderModelCatalogItem {
  id: string;
  name: string;
  type: string;
  description?: string;
  recommended_api?: string | null;
  compatible: boolean;
  is_free: boolean;
  context_length?: number | null;
  supports_tools: boolean;
  supports_reasoning: boolean;
  supports_vision: boolean;
  base_url?: string | null;
  input_price?: number | null;
  output_price?: number | null;
}

export interface ProviderModelsResponse {
  provider: string;
  source: string;
  models: ProviderModelCatalogItem[];
}

export interface GlobalConfig {
  id: string;
  default_provider: string | null;
  enable_failover: boolean;
  provider_priority: string[];
  settings: Record<string, unknown>;
  updated_at: string;
}

export interface DashboardStats {
  total_keys: number;
  active_keys: number;
  keys_by_provider: Record<string, number>;
  keys_by_company: Record<string, number>;
  requests_today: number;
  failures_today: number;
  last_24h_success_rate: number;
}
