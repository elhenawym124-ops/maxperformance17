import type {
  PlatformKey,
  PostStatus,
  SocialPost,
  SocialPostStatusFilter,
  SocialPostTarget,
  TargetStatus,
} from "../../services/socialPublishingService";

export const PLATFORM_LABELS: Record<PlatformKey, string> = {
  FACEBOOK: "فيسبوك",
  INSTAGRAM: "إنستجرام",
  TIKTOK: "تيك توك",
  YOUTUBE: "يوتيوب",
  TELEGRAM: "تيليجرام",
  WHATSAPP: "واتساب",
};

export const platformLabel = (platform: PlatformKey): string =>
  PLATFORM_LABELS[platform] ?? platform;

interface StatusMeta {
  label: string;
  pill: string;
}

export const POST_STATUS_META: Record<PostStatus, StatusMeta> = {
  DRAFT: {
    label: "مسودة",
    pill: "border-border/70 bg-muted/60 text-muted-foreground",
  },
  SCHEDULED: {
    label: "مجدول",
    pill: "border-persimmon/30 bg-persimmon/10 text-persimmon",
  },
  PUBLISHING: {
    label: "قيد النشر",
    pill: "border-petrol/30 bg-petrol/10 text-petrol",
  },
  PUBLISHED: {
    label: "منشور",
    pill: "border-success/30 bg-success/10 text-success",
  },
  PARTIAL: {
    label: "جزئي",
    pill: "border-warning/30 bg-warning/10 text-warning",
  },
  FAILED: {
    label: "فشل",
    pill: "border-destructive/30 bg-destructive/10 text-destructive",
  },
  CANCELLED: {
    label: "ملغي",
    pill: "border-border/70 bg-background text-muted-foreground",
  },
};

export const TARGET_STATUS_META: Record<TargetStatus, StatusMeta> = {
  PENDING: {
    label: "بالانتظار",
    pill: "border-border/70 bg-muted/60 text-muted-foreground",
  },
  PUBLISHING: {
    label: "قيد النشر",
    pill: "border-petrol/30 bg-petrol/10 text-petrol",
  },
  PUBLISHED: {
    label: "منشور",
    pill: "border-success/30 bg-success/10 text-success",
  },
  FAILED: {
    label: "فشل",
    pill: "border-destructive/30 bg-destructive/10 text-destructive",
  },
  CANCELLED: {
    label: "ملغي",
    pill: "border-border/70 bg-background text-muted-foreground",
  },
};

export const STATUS_FILTERS: { value: SocialPostStatusFilter; label: string }[] =
  [
    { value: "ALL", label: "الكل" },
    { value: "SCHEDULED", label: "مجدول" },
    { value: "PUBLISHING", label: "قيد النشر" },
    { value: "PUBLISHED", label: "منشور" },
    { value: "PARTIAL", label: "جزئي" },
    { value: "FAILED", label: "فشل" },
    { value: "DRAFT", label: "مسودة" },
    { value: "CANCELLED", label: "ملغي" },
  ];

export const targetKey = (platform: PlatformKey, ref: string): string =>
  `${platform}:${ref}`;

const TIKTOK_PRIVACY_LABELS: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "عام",
  MUTUAL_FOLLOW_FRIENDS: "الأصدقاء المتبادلون",
  FOLLOWERS: "المتابعون",
  SELF_ONLY: "أنا فقط",
  PRIVATE_TO_EVERYONE: "خاص",
};

export const tiktokPrivacyLabel = (code: string): string =>
  TIKTOK_PRIVACY_LABELS[code] || code;

const VIDEO_URL_PATTERN = /\.(mp4|mov|webm|m4v|avi|mkv)(\?|#|$)/i;

export const findVideoUrl = (urls: string[]): string | null =>
  urls.find((url) => VIDEO_URL_PATTERN.test(String(url || ""))) || null;

export const isTikTokDraftTarget = (target: SocialPostTarget): boolean =>
  target.platform === "TIKTOK" && target.publishOptions?.mode === "DRAFT";

export const isTikTokDraftPost = (post: SocialPost): boolean =>
  post.targets.length > 0 && post.targets.every(isTikTokDraftTarget);

export const postStatusLabel = (post: SocialPost): string | undefined =>
  post.status === "PUBLISHED" && isTikTokDraftPost(post)
    ? "وصلت كمسودة"
    : undefined;

export const targetStatusLabel = (
  target: SocialPostTarget,
): string | undefined =>
  target.status === "PUBLISHED" && isTikTokDraftTarget(target)
    ? "وصلت كمسودة"
    : undefined;

export function formatDateTime(value?: string | null): string {
  if (!value) return "…";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "…";
  return date.toLocaleString("ar-EG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function extractErrorMessage(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as {
      response?: {
        data?: {
          error?: string | { message?: string };
          message?: string;
        };
      };
      message?: string;
    };
    const errField = e.response?.data?.error;
    if (typeof errField === "string" && errField.trim()) return errField;
    if (errField && typeof errField === "object" && errField.message)
      return errField.message;
    if (e.response?.data?.message) return e.response.data.message;
    if (e.message) return e.message;
  }
  return "حدث خطأ غير متوقع";
}

export function defaultScheduleValue(): string {
  const d = new Date(Date.now() + 30 * 60 * 1000);
  d.setSeconds(0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function isPostLive(post: SocialPost): boolean {
  return (
    post.status === "PUBLISHING" ||
    post.targets.some((target) => target.status === "PUBLISHING")
  );
}

export const actionLabelByStatus: Record<
  PostStatus,
  { canPublish: boolean; canCancel: boolean; canRetry: boolean; canDelete: boolean }
> = {
  DRAFT: { canPublish: true, canCancel: false, canRetry: false, canDelete: true },
  SCHEDULED: {
    canPublish: true,
    canCancel: true,
    canRetry: false,
    canDelete: true,
  },
  PUBLISHING: {
    canPublish: false,
    canCancel: true,
    canRetry: false,
    canDelete: false,
  },
  PUBLISHED: {
    canPublish: false,
    canCancel: false,
    canRetry: false,
    canDelete: true,
  },
  PARTIAL: {
    canPublish: false,
    canCancel: false,
    canRetry: true,
    canDelete: true,
  },
  FAILED: {
    canPublish: false,
    canCancel: false,
    canRetry: true,
    canDelete: true,
  },
  CANCELLED: {
    canPublish: true,
    canCancel: false,
    canRetry: true,
    canDelete: true,
  },
};
