import { apiClient } from "./apiClient";

export interface ReadinessRequirement {
  key: string;
  label: string;
  met: boolean;
  critical: boolean;
  hint?: string | null;
}

export interface PlatformReadiness {
  platform: string;
  label: string;
  settingsPath: string;
  appMode?: "platform" | "own";
  requirements: ReadinessRequirement[];
  ready: boolean;
  missing: string[];
  warnings: string[];
  met: number;
  total: number;
  connected: number;
  accounts: string[];
  credentials?: Record<string, unknown>;
  accountScopes?: string | null;
  groups?: number;
}

export interface Readiness {
  global: {
    publicUrl: string;
    requirements: ReadinessRequirement[];
    ready: boolean;
    missing: string[];
    warnings: string[];
    met: number;
    total: number;
  };
  platforms: PlatformReadiness[];
}

export interface TikTokPublishingSettings {
  appMode: "platform" | "own";
  clientKey: string;
  hasClientSecret: boolean;
  platformConfigured: boolean;
  ownConfigured: boolean;
  redirectUri: string;
  publishScopes: string;
  account: {
    openId: string;
    displayName: string | null;
    scopes: string | null;
    hasPublishScope: boolean;
    status: string;
  } | null;
}

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: string;
}

export const getReadiness = async (): Promise<Readiness> => {
  const res = await apiClient.get<Envelope<Readiness>>(
    "/social-publishing/readiness",
  );
  return res.data.data;
};

export const getTikTokPublishingSettings =
  async (): Promise<TikTokPublishingSettings> => {
    const res = await apiClient.get<Envelope<TikTokPublishingSettings>>(
      "/tiktok/auth/settings",
    );
    return res.data.data;
  };

export const saveTikTokPublishingSettings = async (input: {
  appMode?: "platform" | "own";
  clientKey?: string;
  clientSecret?: string;
}): Promise<void> => {
  await apiClient.put("/tiktok/auth/settings", input);
};

export const getTikTokPublishUrl = async (): Promise<{ url: string; scopes: string }> => {
  const res = await apiClient.get<Envelope<{ url: string; scopes: string }>>(
    "/tiktok/auth/publish-url",
  );
  return res.data.data;
};
