import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { RefreshCcw } from "lucide-react";
import { toast } from "sonner";
import {
  cancelPost,
  deletePost,
  getStats,
  getTargets,
  listPosts,
  publishPost,
  retryPost,
  type PlatformBlock,
  type PlatformKey,
  type SocialPagination,
  type SocialPost,
  type SocialPostStatusFilter,
  type SocialStats,
} from "../../services/socialPublishingService";
import ComposerCard from "./ComposerCard";
import PostDetailDrawer from "./PostDetailDrawer";
import PostsTable, { type PostAction } from "./PostsTable";
import PublishingTabs from "./PublishingTabs";
import StatsRow from "./StatsRow";
import { extractErrorMessage, isPostLive } from "./publishingUtils";

const POLL_INTERVAL_MS = 15000;
const PAGE_SIZE = 20;

export default function PublishingHub() {
  const [searchParams] = useSearchParams();
  const requestedPlatform = (searchParams.get("platform") || "").toUpperCase();
  const initialPlatform = (
    ["FACEBOOK", "INSTAGRAM", "TIKTOK", "YOUTUBE", "TELEGRAM", "WHATSAPP"] as const
  ).includes(requestedPlatform as PlatformKey)
    ? (requestedPlatform as PlatformKey)
    : null;
  const requestedMedia = searchParams.get("media");
  const initialMedia = requestedMedia ? [requestedMedia] : [];
  const requestedBody = searchParams.get("body") || "";
  const [blocks, setBlocks] = useState<PlatformBlock[]>([]);
  const [targetsLoading, setTargetsLoading] = useState(true);
  const [stats, setStats] = useState<SocialStats | null>(null);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [pagination, setPagination] = useState<SocialPagination | null>(null);
  const [statusFilter, setStatusFilter] =
    useState<SocialPostStatusFilter>("ALL");
  const [page, setPage] = useState(1);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [openPostId, setOpenPostId] = useState<string | null>(null);

  const loadTargets = useCallback(async () => {
    setTargetsLoading(true);
    try {
      setBlocks(await getTargets());
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setTargetsLoading(false);
    }
  }, []);

  const loadStats = useCallback(async () => {
    try {
      setStats(await getStats());
    } catch {
      setStats(null);
    }
  }, []);

  const loadPosts = useCallback(
    async (
      filter: SocialPostStatusFilter,
      pageArg: number,
      silent = false,
    ) => {
      if (!silent) setLoadingPosts(true);
      try {
        const res = await listPosts({
          page: pageArg,
          limit: PAGE_SIZE,
          status: filter,
        });
        setPosts(res.data);
        setPagination(res.pagination);
      } catch (err) {
        if (!silent) toast.error(extractErrorMessage(err));
      } finally {
        if (!silent) setLoadingPosts(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadTargets();
    void loadStats();
  }, [loadTargets, loadStats]);

  useEffect(() => {
    void loadPosts(statusFilter, page);
  }, [loadPosts, statusFilter, page]);

  const hasLivePost = posts.some(isPostLive);

  useEffect(() => {
    if (!hasLivePost) return;
    const timer = window.setInterval(() => {
      void loadPosts(statusFilter, page, true);
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [hasLivePost, loadPosts, statusFilter, page]);

  const handleCreated = useCallback(() => {
    setPage(1);
    void loadPosts(statusFilter, 1);
    void loadStats();
  }, [loadStats, loadPosts, statusFilter]);

  const handleAction = async (post: SocialPost, action: PostAction) => {
    setActionId(post.id);
    try {
      if (action === "delete") {
        await deletePost(post.id);
        setPosts((prev) => prev.filter((item) => item.id !== post.id));
        if (openPostId === post.id) setOpenPostId(null);
        toast.success("تم حذف المنشور");
      } else {
        const updated =
          action === "publish"
            ? await publishPost(post.id)
            : action === "cancel"
              ? await cancelPost(post.id)
              : await retryPost(post.id);
        setPosts((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
        const isDraft = post.targets.some(
          (target) =>
            target.platform === "TIKTOK" &&
            target.publishOptions?.mode === "DRAFT",
        );
        const isTikTok = post.targets.some((target) => target.platform === "TIKTOK");
        toast.success(
          action === "publish"
            ? isDraft
              ? "تم إرسال المسودة، كمّل من تطبيق تيك توك"
              : isTikTok
                ? "تم بدء النشر — ظهور الفيديو على TikTok قد يستغرق دقايق"
                : "تم بدء النشر"
            : action === "cancel"
              ? "تم إلغاء المنشور"
              : "تمت إعادة المحاولة",
        );
      }
      void loadStats();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setActionId(null);
    }
  };

  const openPost = posts.find((item) => item.id === openPostId) ?? null;

  return (
    <div dir="rtl" className="min-h-screen bg-background font-sans text-foreground">
      <div className="mx-auto w-full max-w-5xl px-3 py-4 sm:px-6 sm:py-6">
        <div className="overflow-hidden rounded-lg border border-border/70 bg-card">
          <header className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <h1 className="text-sm font-semibold text-foreground">
              إدارة النشر
            </h1>
            <button
              type="button"
              onClick={() => {
                void loadPosts(statusFilter, page);
                void loadStats();
                void loadTargets();
              }}
              disabled={loadingPosts}
              aria-label="تحديث"
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded border border-border/70 bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors active:scale-[0.97] hover:bg-muted disabled:opacity-50"
            >
              <RefreshCcw className="h-3.5 w-3.5 text-muted-foreground" />
              تحديث
            </button>
          </header>

          <StatsRow stats={stats} />

          <PublishingTabs />

          <ComposerCard
            blocks={blocks}
            targetsLoading={targetsLoading}
            initialPlatform={initialPlatform}
            initialMedia={initialMedia}
            initialBody={requestedBody}
            onCreated={handleCreated}
          />

          <PostsTable
            posts={posts}
            pagination={pagination}
            loading={loadingPosts}
            statusFilter={statusFilter}
            onStatusFilterChange={(filter) => {
              setStatusFilter(filter);
              setPage(1);
            }}
            onOpen={(post) => setOpenPostId(post.id)}
            onAction={(post, action) => void handleAction(post, action)}
            actionId={actionId}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        </div>
      </div>

      {openPost && (
        <PostDetailDrawer
          post={openPost}
          onClose={() => setOpenPostId(null)}
          onUpdated={(updated) =>
            setPosts((prev) =>
              prev.map((item) => (item.id === updated.id ? updated : item)),
            )
          }
        />
      )}
    </div>
  );
}
