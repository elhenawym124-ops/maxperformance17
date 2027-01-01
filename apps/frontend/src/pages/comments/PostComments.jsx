import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Settings, RefreshCw, MessageSquare, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { inCompany, useCommentService } from "./useCommentService";
import { useSocket } from "../../hooks/useSocket";
import CommentCard from "./components/CommentCard";

const TABS = ["all", "pending", "responded", "hidden"];

const PostComments = () => {
  const { t } = useTranslation();
  const { postId } = useParams();
  const { service, companyId } = useCommentService();
  const { socket } = useSocket();
  const navigate = useNavigate();

  const [comments, setComments] = useState([]);
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedComments, setSelectedComments] = useState([]);
  const [tab, setTab] = useState("all");
  const [deletingBulk, setDeletingBulk] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setComments([]);
    setPost(null);
    setTab("all");
    setSelectedComments([]);

    (async () => {
      try {
        const res = await service.getCommentsByPostId(postId, {});
        if (cancelled) return;
        if (res?.success) setComments(res.data || []);
        else toast.error(res?.error || t("postComments.loadError"));
      } catch (err) {
        if (!cancelled) toast.error(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    service
      .getPostResponseMethod(postId)
      .then((res) => {
        if (!cancelled) setPost(res?.post || null);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [service, postId, t]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const res = await service.getCommentsByPostId(postId, {});
      if (res?.success) setComments(res.data || []);
      else toast.error(res?.error || t("postComments.loadError"));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRefreshing(false);
    }
  };

  const quietReload = useCallback(async () => {
    try {
      const res = await service.getCommentsByPostId(postId, {});
      if (res?.success) setComments(res.data || []);
    } catch {
      /* quiet */
    }
  }, [service, postId]);

  useEffect(() => {
    if (!socket) return undefined;
    let timer;
    const onEvent = (payload) => {
      if (String(payload?.postId) !== String(postId)) return;
      clearTimeout(timer);
      timer = setTimeout(quietReload, 800);
    };
    socket.on("facebook_comment", onEvent);
    return () => {
      clearTimeout(timer);
      socket.off("facebook_comment", onEvent);
    };
  }, [socket, postId, quietReload]);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") quietReload();
    }, 60000);
    return () => clearInterval(id);
  }, [quietReload]);

  const tabs = useMemo(() => {
    const pending = comments.filter((c) => !c.respondedAt && !c.isFiltered).length;
    const responded = comments.filter((c) => !!c.respondedAt).length;
    const hidden = comments.filter((c) => !!c.isFiltered).length;
    const counts = { all: comments.length, pending, responded, hidden };
    const labels = {
      all: "postComments.tabAll",
      pending: "postComments.tabPending",
      responded: "postComments.tabResponded",
      hidden: "postComments.tabHidden",
    };
    return TABS.map((val) => ({ val, label: t(labels[val]), count: counts[val] }));
  }, [comments, t]);

  const visibleComments = useMemo(() => {
    if (tab === "pending") return comments.filter((c) => !c.respondedAt && !c.isFiltered);
    if (tab === "responded") return comments.filter((c) => !!c.respondedAt);
    if (tab === "hidden") return comments.filter((c) => !!c.isFiltered);
    return comments;
  }, [comments, tab]);

  const changeTab = (val) => {
    setTab(val);
    setSelectedComments([]);
  };

  const toggleSelect = (id) =>
    setSelectedComments((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const allVisibleSelected =
    visibleComments.length > 0 &&
    visibleComments.every((c) => selectedComments.includes(c.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const ids = visibleComments.map((c) => c.id);
      setSelectedComments((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedComments(visibleComments.map((c) => c.id));
    }
  };

  const removeComment = (id) => {
    setComments((prev) => prev.filter((c) => c.id !== id));
    setSelectedComments((prev) => prev.filter((x) => x !== id));
  };

  const updateComment = (updated) => {
    setComments((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const bulkDelete = async (ids) => {
    setDeletingBulk(true);
    try {
      const result = await service.bulkDeleteFacebookComments(ids);
      const deletedIds = result?.deletedIds || [];
      if (deletedIds.length) {
        setComments((prev) => prev.filter((c) => !deletedIds.includes(c.id)));
        setSelectedComments((prev) => prev.filter((id) => !deletedIds.includes(id)));
      }
      const failedCount = result?.failedCount || 0;
      if (failedCount > 0) {
        toast.error(
          t("postComments.bulkFailed", { count: failedCount, error: result?.error || "" })
        );
      } else if (deletedIds.length) {
        toast.success(t("postComments.deletedMany", { count: deletedIds.length }));
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeletingBulk(false);
    }
  };

  const confirmBulkDelete = () => {
    if (selectedComments.length === 0) {
      toast.warning(t("postComments.selectFirst"));
      return;
    }
    const ids = [...selectedComments];
    toast(
      <div className="text-start" dir="rtl">
        <p className="mb-1 font-bold text-foreground">
          {t("postComments.deleteConfirmBulk", { count: ids.length })}
        </p>
        <p className="mb-3 text-sm text-muted-foreground">
          {t("postComments.deleteConfirmNote")}
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => toast.dismiss()}
            className="h-9 rounded-lg bg-muted px-3 text-sm text-foreground"
          >
            {t("postComments.cancel")}
          </button>
          <button
            type="button"
            onClick={() => {
              toast.dismiss();
              bulkDelete(ids);
            }}
            className="h-9 rounded-lg border border-border/70 px-3 text-sm font-bold text-destructive"
          >
            {t("postComments.delete")}
          </button>
        </div>
      </div>,
      { duration: 8000 }
    );
  };

  return (
    <div className="min-h-full bg-background" dir="rtl">
      <div className="sticky top-0 z-20 border-b border-border/70 bg-card">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-2 md:px-6">
          <button
            type="button"
            onClick={() => navigate("/unified-comments")}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-petrol"
            title={t("postComments.backToPosts")}
            aria-label={t("postComments.backToPosts")}
          >
            <ArrowRight className="h-5 w-5" />
          </button>
          {post?.mediaUrl && (
            <img
              src={post.mediaUrl}
              alt={t("postComments.post")}
              className="h-9 w-9 shrink-0 rounded-lg border border-border/70 object-cover"
            />
          )}
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground md:text-base">
            {post?.message || t("postComments.post")}
          </h1>
          <button
            type="button"
            onClick={() => navigate(inCompany(`/posts/${postId}/settings`, companyId))}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border/70 px-3 text-xs font-bold text-petrol transition-colors hover:bg-muted"
          >
            <Settings className="h-3.5 w-3.5" />
            {t("postComments.settings")}
          </button>
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            aria-label={t("postComments.refresh")}
            title={t("postComments.refresh")}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-petrol"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-5xl space-y-4 px-3 py-4 pb-24 md:px-6 md:pb-6">
        <div className="bg-card sm:rounded-xl sm:border sm:border-border/70">
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none border-b border-border/70 p-1.5">
            {tabs.map(({ val, label, count }) => (
              <button
                key={val}
                type="button"
                onClick={() => changeTab(val)}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-bold transition-colors ${
                  tab === val ? "bg-petrol text-on-petrol" : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {label}
                <span className="tabular-nums">{count}</span>
              </button>
            ))}
          </div>

          {comments.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              <label className="flex min-h-[36px] cursor-pointer select-none items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  className="h-4 w-4 rounded border-border/70 accent-petrol"
                />
                {t("postComments.selectAll")}
              </label>
              {selectedComments.length > 0 && (
                <button
                  type="button"
                  onClick={confirmBulkDelete}
                  disabled={deletingBulk}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 px-3 text-xs font-bold text-destructive transition-colors hover:bg-muted"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t("postComments.deleteSelected")} ({selectedComments.length})
                </button>
              )}
              <span className="ms-auto text-xs text-muted-foreground">
                {t("postComments.results", { count: visibleComments.length })}
              </span>
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-4 py-20">
            <div className="h-12 w-12 animate-spin rounded-full border-4 border-border/70 border-t-petrol" />
            <p className="text-sm font-medium text-muted-foreground">
              {t("postComments.loadingComments")}
            </p>
          </div>
        ) : visibleComments.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-20">
            <MessageSquare className="h-8 w-8 text-muted-foreground" />
            <p className="text-base font-bold text-foreground">
              {tab === "all" ? t("postComments.noComments") : t("postComments.noCategory")}
            </p>
          </div>
        ) : (
          <div className="border-y border-border/70 bg-card sm:rounded-xl sm:border sm:border-border/70">
            {visibleComments.map((comment) => (
              <CommentCard
                key={comment.id}
                comment={comment}
                selected={selectedComments.includes(comment.id)}
                onToggleSelect={() => toggleSelect(comment.id)}
                onDelete={removeComment}
                onUpdate={updateComment}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default PostComments;
