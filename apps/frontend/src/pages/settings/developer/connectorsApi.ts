/**
 * Fetch helpers for the per-company MCP Connectors endpoints
 * (`/api/v1/connectors/mcp/*`). Same token-manager pattern as devApi.ts.
 */
import { getApiUrl } from "../../../config/environment";
import tokenManager from "../../../utils/tokenManager";

export interface ConnectorFetchError extends Error {
  status?: number;
  code?: string;
}

export interface McpConnectorServer {
  id: string;
  slug: string;
  name: string;
  presetId: string | null;
  endpointUrl: string;
  authType: "none" | "bearer" | "header" | "oauth";
  isEnabled: boolean;
  status: "CONNECTED" | "ERROR" | "PENDING" | "DISABLED";
  lastError: string | null;
  lastSyncedAt: string | null;
  hasAuthToken: boolean;
  hasOAuth: boolean;
  toolCount: number;
  discoveredTools: Array<{ name: string; description: string }>;
  allowedAgentRoles: string[];
}

export interface McpConnectorPreset {
  id: string;
  name_ar: string;
  name_en: string;
  category: string;
  description_ar: string;
  description_en: string;
  defaultUrl: string;
  authType: string;
  tokenHint_ar: string;
  oauthHint?: boolean;
}

const connectorsFetch = async <T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> => {
  const response = await fetch(`${getApiUrl()}/connectors/mcp${path}`, {
    ...options,
    headers: {
      ...tokenManager.createAuthHeaders({}),
      "Content-Type": "application/json",
      ...((options.headers as Record<string, string>) || {}),
    },
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      (data && (data.error || data.message)) || `HTTP ${response.status}`,
    ) as ConnectorFetchError;
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }

  return data as T;
};

export const listConnectors = () =>
  connectorsFetch<{ success: boolean; servers: McpConnectorServer[] }>("/", { method: "GET" });

export const getConnectorPresets = () =>
  connectorsFetch<{ success: boolean; presets: McpConnectorPreset[] }>("/presets", { method: "GET" });

export interface CreateConnectorInput {
  name: string;
  endpointUrl: string;
  authType?: string;
  authHeaderName?: string | null;
  authToken?: string | null;
  oauthClientId?: string | null;
  presetId?: string | null;
  autoSync?: boolean;
}

export const createConnector = (input: CreateConnectorInput) =>
  connectorsFetch<{ success: boolean; server: McpConnectorServer; syncError: string | null }>("/", {
    method: "POST",
    body: JSON.stringify(input),
  });

export const syncConnector = (id: string) =>
  connectorsFetch<{ success: boolean; server: McpConnectorServer; syncError: string | null }>(
    `/${id}/sync`,
    { method: "POST" },
  );

export const deleteConnector = (id: string) =>
  connectorsFetch<{ success: boolean; deleted: boolean }>(`/${id}`, { method: "DELETE" });

export const startConnectorOAuth = (id: string, returnOrigin: string, clientId?: string) =>
  connectorsFetch<{ success: boolean; authUrl: string; redirectUri: string; clientId: string }>(
    `/${id}/oauth/start`,
    { method: "POST", body: JSON.stringify({ returnOrigin, ...(clientId ? { clientId } : {}) }) },
  );

export const disconnectConnectorOAuth = (id: string) =>
  connectorsFetch<{ success: boolean; server: McpConnectorServer }>(`/${id}/oauth/disconnect`, {
    method: "POST",
  });
