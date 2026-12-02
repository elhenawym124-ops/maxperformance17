import { apiClient } from "./apiClient";

export type SocialPlatformKey = "TIKTOK" | "YOUTUBE" | "FACEBOOK";

export interface SocialPlatformApp {
  id: string;
  platform: SocialPlatformKey;
  key: string;
  name: string | null;
  clientId: string | null;
  hasClientSecret: boolean;
  redirectUri: string | null;
  scopes: string | null;
  isActive: boolean;
  isDefault: boolean;
  updatedAt: string;
  updatedBy: string | null;
}

export interface SocialPlatformAppInput {
  name?: string;
  clientId?: string;
  clientSecret?: string;
  clearSecret?: boolean;
  redirectUri?: string;
  scopes?: string;
  isActive?: boolean;
  isDefault?: boolean;
}

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: string;
}

const BASE = "/super-admin/social-platform-apps";

export const listPlatformApps = async (): Promise<SocialPlatformApp[]> => {
  const res = await apiClient.get<Envelope<SocialPlatformApp[]>>(BASE);
  return res.data.data || [];
};

export const savePlatformApp = async (
  platform: SocialPlatformKey,
  input: SocialPlatformAppInput,
): Promise<SocialPlatformApp> => {
  const res = await apiClient.put<Envelope<SocialPlatformApp>>(
    `${BASE}/${platform}`,
    input,
  );
  return res.data.data;
};

export const deletePlatformApp = async (id: string): Promise<void> => {
  await apiClient.delete(`${BASE}/${id}`);
};
