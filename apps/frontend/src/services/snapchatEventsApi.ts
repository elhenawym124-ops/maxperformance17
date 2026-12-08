import { apiClient } from "./apiClient";

export interface SnapPixelConfig {
  id: string;
  companyId: string;
  pixelId: string;
  pixelName: string | null;
  hasAccessToken?: boolean;
  apiEndpoint: string | null;
  testEventCode: string | null;
  isActive: boolean;
  trackPageView: boolean;
  trackViewContent: boolean;
  trackAddToCart: boolean;
  trackInitiateCheckout: boolean;
  trackPurchase: boolean;
  trackSearch: boolean;
  lastTestAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSnapchatConfigPayload {
  pixelId: string;
  pixelName?: string;
  accessToken?: string;
  apiEndpoint?: string;
  testEventCode?: string;
  isActive?: boolean;
}

export type UpdateSnapchatConfigPayload = Partial<CreateSnapchatConfigPayload>;

export interface SnapchatEventResult {
  success: boolean;
  skipped?: boolean;
  deduplicated?: boolean;
  reason?: string;
  error?: string;
  data?: unknown;
}

export interface TrackSnapchatEventPayload {
  eventName: string;
  userData?: Record<string, unknown>;
  properties?: Record<string, unknown>;
  eventId?: string;
}

interface TestSnapchatConfigResult {
  result: SnapchatEventResult;
  config: SnapPixelConfig;
}

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

const unwrap = <T>(response: { data: ApiEnvelope<T> }, fallback: T): T =>
  response.data?.data ?? fallback;

export async function listSnapchatConfigs(): Promise<SnapPixelConfig[]> {
  const response = await apiClient.get<ApiEnvelope<SnapPixelConfig[]>>(
    "/snapchat/events/configs",
  );
  return unwrap(response, []);
}

export async function createSnapchatConfig(
  payload: CreateSnapchatConfigPayload,
): Promise<SnapPixelConfig> {
  const response = await apiClient.post<ApiEnvelope<SnapPixelConfig>>(
    "/snapchat/events/configs",
    payload,
  );
  return unwrap(response, {} as SnapPixelConfig);
}

export async function updateSnapchatConfig(
  id: string,
  payload: UpdateSnapchatConfigPayload,
): Promise<SnapPixelConfig> {
  const response = await apiClient.patch<ApiEnvelope<SnapPixelConfig>>(
    `/snapchat/events/configs/${id}`,
    payload,
  );
  return unwrap(response, {} as SnapPixelConfig);
}

export async function deleteSnapchatConfig(id: string): Promise<SnapPixelConfig> {
  const response = await apiClient.delete<ApiEnvelope<SnapPixelConfig>>(
    `/snapchat/events/configs/${id}`,
  );
  return unwrap(response, {} as SnapPixelConfig);
}

export async function testSnapchatConfig(
  id: string,
): Promise<TestSnapchatConfigResult> {
  const response = await apiClient.post<ApiEnvelope<TestSnapchatConfigResult>>(
    `/snapchat/events/configs/${id}/test`,
  );
  return unwrap(response, {
    result: { success: false },
    config: {} as SnapPixelConfig,
  });
}

export async function trackSnapchatEvent(
  payload: TrackSnapchatEventPayload,
): Promise<SnapchatEventResult> {
  const response = await apiClient.post<ApiEnvelope<SnapchatEventResult>>(
    "/snapchat/events/track",
    payload,
  );
  return unwrap(response, { success: false });
}
