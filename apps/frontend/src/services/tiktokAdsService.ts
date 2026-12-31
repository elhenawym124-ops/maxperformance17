/**
 * TikTok Ads (TikTok for Business MCP) — frontend wrapper for /api/v1/tiktok-ads.
 */

import { apiClient } from "./apiClient";

export interface TikTokAdsConnection {
  id: string;
  advertiserId: string;
  accountName?: string | null;
  status: "ACTIVE" | "EXPIRED" | "REVOKED";
  tokenExpiresAt?: string | null;
  lastSyncedAt?: string | null;
  lastError?: string | null;
  createdAt?: string;
}

export interface TikTokAdsStatus {
  connected: boolean;
  connections: TikTokAdsConnection[];
}

export interface TikTokCampaignRow {
  campaignId: string;
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number;
  cpm: number;
  cpc: number;
  conversions: number;
  costPerConversion: number;
  cpl: number | null;
}

export interface TikTokReport {
  date: string;
  campaigns: TikTokCampaignRow[];
  totals: {
    spend: number;
    clicks: number;
    impressions: number;
    conversions: number;
    cpl: number | null;
  };
}

export interface TikTokInstantForm {
  pageId: string;
  title: string;
  status: string;
  createdAt?: string | null;
  destinationUrls: string[];
}

export interface TikTokLeadRow {
  id: string;
  leadId: string;
  name?: string | null;
  phone?: string | null;
  phoneNormalized?: string | null;
  childAge?: string | null;
  campaignId?: string | null;
  adId?: string | null;
  formId?: string | null;
  createdAtRaw?: string | null;
  customerId?: string | null;
  syncedAt?: string;
}

interface Envelope<T> {
  success: boolean;
  data: T;
  message?: string;
}

const unwrap = <T>(payload: Envelope<T>): T => {
  if (!payload?.success) throw new Error(payload?.message || "Request failed");
  return payload.data;
};

export const tiktokAdsService = {
  async getStatus(): Promise<TikTokAdsStatus> {
    const { data } = await apiClient.get<Envelope<TikTokAdsStatus>>("/tiktok-ads/status");
    return unwrap(data);
  },

  /** Returns the TikTok consent URL to open in the browser. */
  async startOAuth(): Promise<{ url: string; redirectUri: string }> {
    const { data } = await apiClient.get<Envelope<{ url: string; redirectUri: string }>>(
      "/tiktok-ads/oauth/start"
    );
    return unwrap(data);
  },

  async connect(payload: {
    advertiserId: string;
    accessToken: string;
    refreshToken?: string;
    expiresIn?: number;
    accountName?: string;
  }): Promise<{ id: string; advertiserId: string; status: string }> {
    const { data } = await apiClient.post<Envelope<{ id: string; advertiserId: string; status: string }>>(
      "/tiktok-ads/connect",
      payload
    );
    return unwrap(data);
  },

  async disconnect(advertiserId?: string): Promise<void> {
    await apiClient.post("/tiktok-ads/disconnect", { advertiserId });
  },

  async getReport(date?: string): Promise<TikTokReport> {
    const { data } = await apiClient.get<Envelope<TikTokReport>>("/tiktok-ads/report", {
      params: date ? { date } : undefined
    });
    return unwrap(data);
  },

  async getForms(): Promise<TikTokInstantForm[]> {
    const { data } = await apiClient.get<Envelope<{ forms: TikTokInstantForm[] }>>("/tiktok-ads/forms");
    return unwrap(data).forms;
  },

  async getLeads(limit = 50): Promise<{ leads: TikTokLeadRow[]; total: number }> {
    const { data } = await apiClient.get<Envelope<{ leads: TikTokLeadRow[]; total: number }>>("/tiktok-ads/leads", {
      params: { limit }
    });
    return unwrap(data);
  },

  async syncLeads(payload: { adId?: string; pageId?: string; createCustomers?: boolean }): Promise<{
    fetched: number;
    created: number;
    updated: number;
    customersCreated: number;
  }> {
    const { data } = await apiClient.post<Envelope<{
      fetched: number;
      created: number;
      updated: number;
      customersCreated: number;
    }>>("/tiktok-ads/sync-leads", payload);
    return unwrap(data);
  }
};

export default tiktokAdsService;
