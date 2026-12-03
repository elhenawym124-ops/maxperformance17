import { apiClient } from "./apiClient";

export type ThemeGateReport = {
  valid: boolean;
  errors: string[];
  warnings: string[];
  score: number;
};

export type ThemeReleaseRecord = {
  id: string;
  slug: string;
  version: string;
  status: string;
  checksum?: string | null;
  gateReport?: ThemeGateReport | null;
  publishedAt?: string | null;
  createdAt?: string | null;
};

export const themeMarketplaceService = {
  listReleases: async (params?: { slug?: string; status?: string }): Promise<ThemeReleaseRecord[]> => {
    const response = await apiClient.get("/super-admin/theme-marketplace/releases", { params });
    return Array.isArray(response?.data?.data) ? response.data.data : [];
  },

  createRelease: async (payload: unknown): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post("/super-admin/theme-marketplace/releases", payload);
    return response?.data?.data;
  },

  publishRelease: async (releaseId: string): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post(`/super-admin/theme-marketplace/releases/${releaseId}/publish`);
    return response?.data?.data;
  },
};
