import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Check, Clock, MessageSquare, RefreshCw, SearchX, Settings, Zap } from "lucide-react";
import CommentService from "../../../services/commentService";
import { inCompany } from "../useCommentService";
import { Button } from "../../../components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../../../components/ui/dialog";

function PostThumb({ src }) {
  const [broken, setBroken] = useState(false);
  const base = "h-11 w-11 shrink-0 rounded-lg sm:h-14 sm:w-14";
  if (!src || broken) {
    return (
      <span
        className={`${base} grid place-items-center bg-muted text-muted-foreground`}
        aria-hidden="true"
      >
        <MessageSquare className="h-4 w-4" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
      className={`${base} bg-muted object-cover`}
    />
  );
}

/** Relative time through Intl so Arabic is grammatically correct ("قبل 22 ساعة"). */
function useRelativeTime() {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const locale = (i18n.language || "ar").toLowerCase().startsWith("ar") ? "ar" : "en";
    let formatter = null;
    try {
      formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    } catch {
      formatter = null;
    }
    const table = [
      ["year", 31536000],
      ["month", 2592000],
      ["week", 604800],
      ["day", 86400],
      ["hour", 3600],
      ["minute", 60],
    ];
    return (value) => {
      if (!value) return "";
      const seconds = (new Date(value).getTime() - Date.now()) / 1000;
      if (!Number.isFinite(seconds)) return "";
      const abs = Math.abs(seconds);
      if (!formatter) return new Date(value).toLocaleDateString(locale);
      for (const [unit, size] of table) {
        if (abs >= size) return formatter.format(Math.round(seconds / size), unit);
      }
      return formatter.format(0, "minute");
    };
  }, [i18n.language]);
}

function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-muted text-muted-foreground">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="text-[13px] font-semibold text-foreground">{title}</p>
      {description ? (
        <p className="max-w-[36ch] text-[11px] leading-5 text-muted-foreground">{description}</p>
      ) : null}
      {action}
    </div>
  );
}

function SyncAction({ onSync, syncing }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onSync}
      disabled={syncing}
      className="mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-petrol px-3 text-[11px] font-semibold text-on-petrol transition-colors hover:bg-petrol-hover active:scale-[0.97] disabled:opacity-50"
    >
      <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
      {t("postsManagement.syncNow")}
    </button>
  );
}

function PostRow({ post, companyId, onApplied }) {
  const { t } = useTranslation();
  const ago = useRelativeTime();
  const pending = post.pendingComments || 0;
  const total = post.totalComments || 0;
  const lastComment = post.lastCommentTime || post.firstCommentTime;
  const lastCommentLabel = ago(lastComment);
  const [applying, setApplying] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const applyReplyToPending = async () => {
    setApplying(true);
    try {
      const result = await CommentService.in(companyId).applyPostResponseMethod(post.postId);
      if (result && result.success === false) throw new Error(result.error || "apply failed");
      const processed = result?.data?.processedComments ?? 0;
      if (processed > 0) {
        toast.success(`${t("postsManagement.applyReplySuccess")} ${processed}`);
        onApplied?.();
      } else {
        toast.warning(t("postsManagement.applyReplyNothing"));
      }
    } catch (applyError) {
      const message = String(applyError?.message || "");
      console.error("Error applying post reply:", applyError);
      toast.error(
        message.toLowerCase().includes("not found")
          ? t("postsManagement.applyReplyNoSettings")
          : t("postsManagement.applyReplyFailed"),
      );
    } finally {
      setApplying(false);
    }
  };

  return (
    <li className="flex items-center gap-1 border-b border-border/70 transition-colors last:border-0 hover:bg-muted/40 focus-within:bg-muted/40">
      <Link
        to={inCompany(`/posts/${post.postId}/comments`, companyId)}
        aria-label={`${t("postsManagement.openComments")}: ${post.message || t("postsManagement.noText")}`}
        className="flex min-w-0 flex-1 items-center gap-3 py-3 ps-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-petrol/40"
      >
        <PostThumb src={post.pictureUrl} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[12.5px] leading-5 text-foreground md:text-[13px]">
            {post.message || t("postsManagement.noText")}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-muted-foreground">
            {pending > 0 ? (
              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-persimmon"
                  aria-hidden="true"
                />
                {t("postsManagement.needsReply")}
                <span className="tabular-nums">{pending}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Check className="h-3 w-3 text-petrol" aria-hidden="true" />
                {t("postsManagement.replied")}
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {total} {t("postsManagement.commentCount")}
            </span>
            {lastCommentLabel ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  <span className="hidden sm:inline">{t("postsManagement.lastComment")}</span>
                  <span className="tabular-nums">{lastCommentLabel}</span>
                </span>
              </>
            ) : null}
          </span>
        </span>
      </Link>
      <span className="flex shrink-0 items-center gap-0.5 pe-2">
        {pending > 0 ? (
          <>
            <button
              type="button"
              disabled={applying}
              onClick={() => setConfirmOpen(true)}
              aria-label={t("postsManagement.applyReply")}
              title={t("postsManagement.applyReply")}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-petrol transition-colors hover:bg-petrol/10 disabled:opacity-50 md:h-8 md:w-8"
            >
              {applying ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle className="text-sm">
                    {t("postsManagement.applyReplyTitle", { count: pending })}
                  </DialogTitle>
                  <p className="text-[11px] leading-5 text-muted-foreground">
                    {t("postsManagement.applyReplyDesc")}
                  </p>
                </DialogHeader>
                <DialogFooter className="gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    onClick={() => setConfirmOpen(false)}
                    disabled={applying}
                  >
                    {t("postsManagement.cancel")}
                  </Button>
                  <Button
                    type="button"
                    size="md"
                    disabled={applying}
                    onClick={async () => {
                      await applyReplyToPending();
                      setConfirmOpen(false);
                    }}
                    className="bg-petrol text-on-petrol hover:bg-petrol-hover"
                  >
                    {t("postsManagement.apply")}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </>
        ) : null}
        <Link
          to={inCompany(`/posts/${post.postId}/settings`, companyId)}
          aria-label={t("postsManagement.settings")}
          title={t("postsManagement.settings")}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:h-8 md:w-8"
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </span>
    </li>
  );
}

export default function PostsList({
  companyId,
  posts,
  totalPosts,
  selectedPage,
  loading,
  search,
  filter,
  hasMore,
  onLoadMore,
  onSync,
  syncing,
  onApplied,
}) {
  const { t } = useTranslation();

  if (loading) {
    return (
      <div className="flex flex-col gap-2 p-3">
        {[0, 1, 2, 3, 4].map((key) => (
          <span key={key} className="h-16 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
    );
  }

  if (!selectedPage) {
    return <EmptyState icon={MessageSquare} title={t("postsManagement.selectPage")} />;
  }

  if (totalPosts === 0) {
    return (
      <EmptyState
        icon={MessageSquare}
        title={t("postsManagement.noPosts")}
        description={t("postsManagement.noPostsDesc")}
        action={<SyncAction onSync={onSync} syncing={syncing} />}
      />
    );
  }

  if (posts.length === 0) {
    if (search) {
      return <EmptyState icon={SearchX} title={t("postsManagement.noSearchResults")} />;
    }
    if (filter === "pending") {
      return <EmptyState icon={Check} title={t("postsManagement.noPendingPosts")} />;
    }
    if (filter === "replied") {
      return <EmptyState icon={MessageSquare} title={t("postsManagement.noRepliedPosts")} />;
    }
    return <EmptyState icon={SearchX} title={t("postsManagement.noSearchResults")} />;
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <ul>
        {posts.map((post) => (
          <PostRow key={post.postId} post={post} companyId={companyId} onApplied={onApplied} />
        ))}
      </ul>
      {hasMore ? (
        <div className="p-3">
          <button
            type="button"
            onClick={onLoadMore}
            className="min-h-9 w-full rounded-lg border border-border/70 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {t("postsManagement.loadMore")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
