import { apiClient } from "./apiClient";
import type { AiKey, AiKeyLog, AiProvider, CreateAiKeyPayload, AiTestResult, DashboardStats, GlobalConfig, AiKeyUpdatePayload, ProviderModelsResponse, AgentRoutingResponse, KeyQuotaAlertsResponse } from "../types/ai-admin";

export const aiAdminService = {
  getProviders: async (): Promise<AiProvider[]> => {
    const response = await apiClient.get<AiProvider[]>("/ai-admin/providers");
    return response.data;
  },

  getProviderModels: async (
    provider: string,
    options?: {
      api_key?: string;
      base_url?: string;
      key_id?: string;
      force_refresh?: boolean;
    },
  ): Promise<ProviderModelsResponse> => {
    const response = await apiClient.post<ProviderModelsResponse>(
      `/ai-admin/providers/${encodeURIComponent(provider)}/models`,
      options || {},
    );
    return response.data;
  },

  getKeys: async (): Promise<AiKey[]> => {
    const response = await apiClient.get<AiKey[]>("/ai-admin/keys");
    return response.data;
  },

  createKey: async (payload: CreateAiKeyPayload): Promise<AiKey> => {
    const response = await apiClient.post<AiKey>("/ai-admin/keys", payload);
    return response.data;
  },

  setKeyStatus: async (id: string, isActive: boolean): Promise<void> => {
    await apiClient.patch(`/ai-admin/keys/${encodeURIComponent(id)}/status`, {
      is_active: isActive,
    });
  },

  deleteKey: async (id: string): Promise<void> => {
    await apiClient.delete(`/ai-admin/keys/${encodeURIComponent(id)}`);
  },

  getKeyLogs: async (params?: {
    provider?: string;
    key_id?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<{
    items: AiKeyLog[];
    total: number;
    success_count?: number;
    failed_count?: number;
    avg_latency?: number;
  }> => {
    const response = await apiClient.get<{
      items: AiKeyLog[];
      total: number;
      success_count?: number;
      failed_count?: number;
      avg_latency?: number;
    }>("/ai-admin/logs", { params });
    return response.data;
  },

  testKeyById: async (id: string): Promise<AiTestResult> => {
    const response = await apiClient.post<AiTestResult>(
      `/ai-admin/keys/${encodeURIComponent(id)}/test`,
    );
    return response.data;
  },

  testKey: async (
    provider: string,
    apiKey: string,
    options?: { model?: string; base_url?: string },
  ): Promise<AiTestResult> => {
    const body: Record<string, unknown> = {
      provider,
      api_key: apiKey,
    };
    if (options?.model) body.model = options.model;
    if (options?.base_url) body.base_url = options.base_url;
    const response = await apiClient.post<AiTestResult>("/ai-admin/test", body);
    return response.data;
  },

  getDashboard: async (): Promise<DashboardStats> => {
    const response = await apiClient.get<DashboardStats>("/ai-admin/dashboard");
    return response.data;
  },

  batchTestKeys: async (keyIds: string[]): Promise<Record<string, AiTestResult>> => {
    const results: Record<string, AiTestResult> = {};
    await Promise.allSettled(
      keyIds.map(async (id) => {
        try {
          const r = await aiAdminService.testKeyById(id);
          results[id] = r;
        } catch (err: any) {
          results[id] = { error: err?.message || "فشل الاختبار" };
        }
      }),
    );
    return results;
  },

  updateKey: async (id: string, payload: AiKeyUpdatePayload): Promise<AiKey> => {
    const response = await apiClient.patch<AiKey>(`/ai-admin/keys/${encodeURIComponent(id)}`, payload);
    return response.data;
  },

  getGlobalConfig: async (): Promise<GlobalConfig> => {
    const response = await apiClient.get<GlobalConfig>("/ai-admin/config");
    return response.data;
  },

  updateGlobalConfig: async (payload: Partial<GlobalConfig>): Promise<GlobalConfig> => {
    const response = await apiClient.patch<GlobalConfig>("/ai-admin/config", payload);
    return response.data;
  },

  setProviderPriority: async (providers: string[]): Promise<GlobalConfig> => {
    const response = await apiClient.post<GlobalConfig>("/ai-admin/provider-priority", { providers });
    return response.data;
  },

  getAgentRouting: async (): Promise<AgentRoutingResponse> => {
    const response = await apiClient.get<AgentRoutingResponse>("/ai-admin/agent-routing");
    return response.data;
  },

  getKeyAlerts: async (includeRead = false): Promise<KeyQuotaAlertsResponse> => {
    const response = await apiClient.get<KeyQuotaAlertsResponse>("/ai-admin/keys/alerts", {
      params: includeRead ? { include_read: true } : undefined,
    });
    return response.data;
  },

  markKeyAlertRead: async (alertId: string): Promise<void> => {
    await apiClient.post(`/ai-admin/keys/alerts/${encodeURIComponent(alertId)}/read`);
  },

  updateAgentRouting: async (payload: {
    targets: { kind: "template" | "agent"; id: string }[];
    model: string;
    fallback_model?: string;
  }): Promise<{ updated: number; model: string }> => {
    const response = await apiClient.patch<{ updated: number; model: string }>(
      "/ai-admin/agent-routing",
      payload,
    );
    return response.data;
  },
};
