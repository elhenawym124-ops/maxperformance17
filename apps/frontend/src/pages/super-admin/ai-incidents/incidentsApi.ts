import { apiClient } from '../../../services/apiClient';

export interface ToolBlock {
  companyId: string;
  companyName: string;
  toolName: string;
  byPlatform: boolean;
}

export interface ToolStatus {
  state: 'unused' | 'working' | 'failing';
  okCount: number;
  failedCount: number;
  lastAt: string | null;
  lastError: string | null;
}

/** The platform reads every company; everyone else reads their own through the company route. */
export const incidentsApi = (isSuperAdmin: boolean) => {
  const base = isSuperAdmin ? '/super-admin/ai' : '/ai/chat';
  return {
    list: (params: Record<string, string | undefined>) => apiClient.get<any>(`${base}/incidents`, { params }),
    toolStatus: (id: string) => apiClient.get<{ status: ToolStatus }>(`${base}/incidents/${id}/tool-status`),
    notify: (id: string) => apiClient.post<{ message: string }>(`${base}/incidents/${id}/notify-tenant`),
    stopTool: (id: string, allCompanies: boolean) =>
      apiClient.post<{ message: string }>(`${base}/incidents/${id}/kill-switch`, { disableTool: true, allCompanies }),
    liftBlock: ({ toolName, companyId }: ToolBlock) =>
      apiClient.post<{ message: string }>(`${base}/tool-blocks/lift`, { toolName, companyId }),
  };
};

export const errorText = (error: any, fallback: string): string => error?.response?.data?.error || fallback;
