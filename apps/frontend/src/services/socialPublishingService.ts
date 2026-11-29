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

export interface SocialPostTargetInput {
  platform: PlatformKey;
  ref: string;
  name?: string;
}

export interface CreateSocialPostPayload {
  body: string;
  linkUrl?: string | null;
  mediaUrls: string[];
  scheduledAt?: string | null;
  targets: SocialPostTargetInput[];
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
