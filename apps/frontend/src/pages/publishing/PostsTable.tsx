import { useState } from "react";
import type {
  SocialPagination,
  SocialPost,
  SocialPostStatusFilter,
} from "../../services/socialPublishingService";
import {
  STATUS_FILTERS,
  actionLabelByStatus,
  formatDateTime,
  postStatusLabel,
} from "./publishingUtils";
import { PostStatusPill } from "./StatusPill";

export type PostAction = "publish" | "cancel" | "retry" | "delete";

interface PostsTableProps {
  posts: SocialPost[];
  pagination: SocialPagination | null;
  loading: boolean;
  statusFilter: SocialPostStatusFilter;
  onStatusFilterChange: (filter: SocialPostStatusFilter) => void;
  onOpen: (post: SocialPost) => void;
  onAction: (post: SocialPost, action: PostAction) => void;
  actionId: string | null;
  onPageChange: (page: number) => void;
}

const rowActionClass =
  "inline-flex min-h-9 shrink-0 items-center justify-center rounded border border-border/70 bg-card px-2 text-[11px] font-medium text-foreground transition-colors active:scale-[0.97] hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40";

export default function PostsTable({
  posts,
  pagination,
  loading,
  statusFilter,
  onStatusFilterChange,
  onOpen,
  onAction,
  actionId,
  onPageChange,
}: PostsTableProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);

  return (
    <section className="border-t border-border/70">
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <h2 className="text-xs font-medium text-foreground">أحدث المنشورات</h2>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
          {pagination?.total ?? posts.length}
        </span>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto border-t border-border/70 px-4 py-2 scrollbar-none sm:px-5">
        {STATUS_FILTERS.map((filter) => {
          const active = statusFilter === filter.value;
          return (
            <button
              key={filter.value}
              type="button"
              onClick={() => onStatusFilterChange(filter.value)}
              className={`inline-flex min-h-8 shrink-0 items-center rounded border px-2.5 text-[11px] font-medium transition-colors active:scale-[0.97] ${
                active
                  ? "border-petrol bg-petrol/10 text-petrol"
                  : "border-border/70 bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {filter.label}
            </button>
          );
        })}
      </div>

      {loading && posts.length === 0 && (
        <p className="border-t border-border/70 px-4 py-4 text-xs text-muted-foreground sm:px-5">
          جاري التحميل…
        </p>
      )}

      {!loading && posts.length === 0 && (
        <p className="border-t border-border/70 px-4 py-4 text-xs text-muted-foreground sm:px-5">
          لا توجد منشورات
        </p>
      )}

      {posts.map((post) => {
        const flags = actionLabelByStatus[post.status];
        const busy = actionId === post.id;
        return (
          <article
            key={post.id}
            className="border-t border-border/70 px-4 py-3 sm:px-5"
          >
            <div className="flex flex-wrap items-start gap-2 sm:flex-nowrap sm:gap-3">
              <button
                type="button"
                onClick={() => onOpen(post)}
                className="min-w-0 flex-1 text-start active:scale-[0.97]"
              >
                <p className="line-clamp-2 text-xs text-foreground">
                  {post.body || "بدون نص"}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <PostStatusPill
                    status={post.status}
                    label={postStatusLabel(post)}
                  />
                  <span>
                    <span className="font-mono tabular-nums">
                      {post.targets.length}
                    </span>{" "}
                    وجهة
                  </span>
                  <span>
                    {formatDateTime(
                      post.publishedAt || post.scheduledAt || post.createdAt,
                    )}
                  </span>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto scrollbar-none">
                {confirmId === post.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmId(null);
                        onAction(post, "delete");
                      }}
                      disabled={busy}
                      className="inline-flex min-h-9 shrink-0 items-center rounded border border-destructive/30 bg-destructive/10 px-2 text-[11px] font-medium text-destructive active:scale-[0.97]"
                    >
                      تأكيد الحذف
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(null)}
                      className={rowActionClass}
                    >
                      تراجع
                    </button>
                  </>
                ) : (
                  <>
                    {flags.canPublish && (
                      <button
                        type="button"
                        onClick={() => onAction(post, "publish")}
                        disabled={busy}
                        className={rowActionClass}
                      >
                        نشر الآن
                      </button>
                    )}
                    {flags.canCancel && (
                      <button
                        type="button"
                        onClick={() => onAction(post, "cancel")}
                        disabled={busy}
                        className={rowActionClass}
                      >
                        إلغاء
                      </button>
                    )}
                    {flags.canRetry && (
                      <button
                        type="button"
                        onClick={() => onAction(post, "retry")}
                        disabled={busy}
                        className={rowActionClass}
                      >
                        إعادة
                      </button>
                    )}
                    {flags.canDelete && (
                      <button
                        type="button"
                        onClick={() => setConfirmId(post.id)}
                        disabled={busy}
                        className={`${rowActionClass} text-destructive`}
                      >
                        حذف
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpen(post)}
                      className={rowActionClass}
                    >
                      التفاصيل
                    </button>
                  </>
                )}
              </div>
            </div>
          </article>
        );
      })}

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 border-t border-border/70 px-4 py-2.5 sm:px-5">
          <button
            type="button"
            onClick={() => onPageChange(pagination.page - 1)}
            disabled={pagination.page <= 1 || loading}
            className={rowActionClass}
          >
            السابق
          </button>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {pagination.page}/{pagination.totalPages}
          </span>
          <button
            type="button"
            onClick={() => onPageChange(pagination.page + 1)}
            disabled={pagination.page >= pagination.totalPages || loading}
            className={rowActionClass}
          >
            التالي
          </button>
        </div>
      )}
    </section>
  );
}
