import { apiClient } from "./apiClient";

export type PlatformKey =
  | "FACEBOOK"
  | "INSTAGRAM"
  | "TIKTOK"
  | "YOUTUBE"
  | "TELEGRAM"
  | "WHATSAPP";

export type PostStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "PUBLISHING"
  | "PUBLISHED"
  | "PARTIAL"
  | "FAILED"
  | "CANCELLED";

export type TargetStatus =
  | "PENDING"
  | "PUBLISHING"
  | "PUBLISHED"
  | "FAILED"
  | "CANCELLED";

export interface PublishTarget {
  ref: string;
  name: string;
  detail?: string | null;
}

export interface PlatformBlock {
  platform: PlatformKey;
  available: boolean;
  reason?: string | null;
  targets: PublishTarget[];
}

export interface SocialPostTarget {
  id: string;
  platform: PlatformKey;
  targetRef: string;
  targetName: string | null;
  privacyLevel?: string | null;
  publishOptions?: TikTokPublishOptions | null;
  status: TargetStatus;
  externalId: string | null;
  permalink: string | null;
  errorMessage: string | null;
  attempts: number;
  publishedAt: string | null;
}

export interface SocialPost {
  id: string;
  body: string;
  linkUrl: string | null;
  mediaUrls: string[];
  status: PostStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  targets: SocialPostTarget[];
}

export interface SocialPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface SocialStats {
  total: number;
  scheduled: number;
  published: number;
  failed: number;
  byPlatform: {
    platform: PlatformKey;
    count: number;
    published: number;
    failed: number;
  }[];
}

export interface TikTokPublishOptions {
  mode?: "DRAFT" | "DIRECT";
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  brandOrganic: boolean;
  brandContent: boolean;
}

export interface SocialPostTargetInput {
  platform: PlatformKey;
  ref: string;
  name?: string;
  privacyLevel?: string;
  brandedContent?: boolean;
  publishOptions?: TikTokPublishOptions;
}

export interface TikTokCreatorInfo {
  accountRef: string;
  displayName?: string | null;
  username?: string | null;
  nickname?: string | null;
  avatarUrl?: string | null;
  privacyLevelOptions: string[];
  commentDisabled?: boolean;
  duetDisabled?: boolean;
  stitchDisabled?: boolean;
  maxVideoPostDurationSec?: number | null;
  directPostAudited?: boolean;
}

export interface CreateSocialPostPayload {
  body: string;
  linkUrl?: string | null;
  mediaUrls: string[];
  scheduledAt?: string | null;
  targets: SocialPostTargetInput[];
  status?: "DRAFT" | "SCHEDULED";
}

export interface UpdateSocialPostPayload {
  body?: string;
  linkUrl?: string | null;
  mediaUrls?: string[];
  scheduledAt?: string | null;
}

export interface SocialAnalyticsPlatformRow {
  platform: PlatformKey;
  count: number;
  published: number;
  failed: number;
  pending: number;
}

export interface SocialAnalyticsDay {
  date: string;
  published: number;
  scheduled: number;
  failed: number;
}

export interface SocialAnalyticsTopPost {
  id: string;
  body: string;
  status: PostStatus;
  publishedAt: string | null;
  scheduledAt: string | null;
  targets: {
    platform: PlatformKey;
    status: TargetStatus;
    permalink: string | null;
  }[];
}

export interface SocialAnalytics {
  range: { from: string; to: string; days: number };
  totals: {
    total: number;
    draft: number;
    scheduled: number;
    publishing: number;
    published: number;
    partial: number;
    failed: number;
    cancelled: number;
  };
  byPlatform: SocialAnalyticsPlatformRow[];
  daily: SocialAnalyticsDay[];
  topPosts: SocialAnalyticsTopPost[];
}

export type SocialPostStatusFilter = "ALL" | PostStatus;

export interface ListSocialPostsParams {
  page?: number;
  limit?: number;
  status?: SocialPostStatusFilter;
}

export interface ListSocialPostsResult {
  data: SocialPost[];
  pagination: SocialPagination;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  pagination?: SocialPagination;
  error?: string;
}

const BASE = "/social-publishing";

const emptyPagination = (page: number, limit: number): SocialPagination => ({
  page,
  limit,
  total: 0,
  totalPages: 1,
});

export const getTargets = async (): Promise<PlatformBlock[]> => {
  const res = await apiClient.get<ApiEnvelope<PlatformBlock[]>>(
    `${BASE}/targets`,
  );
  return res.data.data || [];
};

export const getTikTokCreatorInfo = async (
  accountRef: string,
): Promise<TikTokCreatorInfo> => {
  const res = await apiClient.get<ApiEnvelope<TikTokCreatorInfo>>(
    "/tiktok/publish/creator-info",
    { params: { accountRef } },
  );
  return res.data.data;
};

export const createPost = async (
  payload: CreateSocialPostPayload,
): Promise<SocialPost> => {
  const res = await apiClient.post<ApiEnvelope<SocialPost>>(
    `${BASE}/posts`,
    payload,
  );
  return res.data.data;
};

export const listPosts = async (
  params: ListSocialPostsParams = {},
): Promise<ListSocialPostsResult> => {
  const page = params.page ?? 1;
  const limit = params.limit ?? 20;
  const res = await apiClient.get<ApiEnvelope<SocialPost[]>>(
    `${BASE}/posts`,
    { params },
  );
  return {
    data: res.data.data || [],
    pagination: res.data.pagination || emptyPagination(page, limit),
  };
};

export const getPost = async (id: string): Promise<SocialPost> => {
  const res = await apiClient.get<ApiEnvelope<SocialPost>>(
    `${BASE}/posts/${id}`,
  );
  return res.data.data;
};

export const updatePost = async (
  id: string,
  payload: UpdateSocialPostPayload,
): Promise<SocialPost> => {
  const res = await apiClient.patch<ApiEnvelope<SocialPost>>(
    `${BASE}/posts/${id}`,
    payload,
  );
  return res.data.data;
};

export const getCalendar = async (
  from: string,
  to: string,
): Promise<SocialPost[]> => {
  const res = await apiClient.get<ApiEnvelope<SocialPost[]>>(`${BASE}/calendar`, {
    params: { from, to },
  });
  return res.data.data || [];
};

export const getAnalytics = async (days = 30): Promise<SocialAnalytics> => {
  const res = await apiClient.get<ApiEnvelope<SocialAnalytics>>(
    `${BASE}/analytics`,
    { params: { days } },
  );
  return res.data.data;
};

export const publishPost = async (id: string): Promise<SocialPost> => {
  const res = await apiClient.post<ApiEnvelope<SocialPost>>(
    `${BASE}/posts/${id}/publish`,
  );
  return res.data.data;
};

export const cancelPost = async (id: string): Promise<SocialPost> => {
  const res = await apiClient.post<ApiEnvelope<SocialPost>>(
    `${BASE}/posts/${id}/cancel`,
  );
  return res.data.data;
};

export const retryPost = async (id: string): Promise<SocialPost> => {
  const res = await apiClient.post<ApiEnvelope<SocialPost>>(
    `${BASE}/posts/${id}/retry`,
  );
  return res.data.data;
};

export const deletePost = async (id: string): Promise<void> => {
  await apiClient.delete<ApiEnvelope<unknown>>(`${BASE}/posts/${id}`);
};

export const getStats = async (): Promise<SocialStats> => {
  const res = await apiClient.get<ApiEnvelope<SocialStats>>(`${BASE}/stats`);
  return res.data.data;
};
