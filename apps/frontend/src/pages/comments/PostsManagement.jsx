import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AlertCircle, Bot, Facebook, Filter, MessageSquare, RefreshCw, Search } from "lucide-react";
import { CompanyScopeSelect } from "../../components/common/CompanyScopeSelect";
import { useSocket } from "../../hooks/useSocket";
import { useWorkScope } from "../../hooks/useWorkCompanies";
import CommentService from "../../services/commentService";
import PageFilterSettings from "./components/PageFilterSettings";
import PageReplySettings from "./components/PageReplySettings";
import PagesRail from "./components/PagesRail";
import PostsList from "./components/PostsList";

const PAGE_SIZE = 30;
const FILTERS = [
  { key: "all", labelKey: "filterAll" },
  { key: "pending", labelKey: "filterPending" },
  { key: "replied", labelKey: "filterReplied" },
];

/**
 * Facebook comments workspace: pages -> posts -> comments.
 * Pending counts come from the API so "what needs a reply" is visible without
 * opening every page. Tokens only (no raw hex) and dark-mode aware.
 */
const PostsManagement = ({ embedded = false }) => {
  const { t, i18n } = useTranslation();
  const work = useWorkScope();
  const { shown } = work;
  const pagesRef = useRef([]);
  const serviceOf = useCallback(
    (pageId) => CommentService.in(pagesRef.current.find((page) => page.pageId === pageId)?.companyId),
    [],
  );

  const [pages, setPages] = useState([]);
  const [posts, setPosts] = useState([]);
  const [selectedPage, setSelectedPage] = useState(null);
  const [pageSettings, setPageSettings] = useState(null);

  const [loadingPages, setLoadingPages] = useState(true);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [delayReply, setDelayReply] = useState(false);
  const [error, setError] = useState(null);
  const [errorType, setErrorType] = useState("pages");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [replyOpen, setReplyOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const { socket } = useSocket();

  const activePageRef = useRef(null);
  const syncedPagesRef = useRef(new Set());

  const loadPosts = useCallback(
    async (pageId, { silent = false } = {}) => {
      if (!pageId) return;
      if (!silent) setLoading(true);
      try {
        const response = await serviceOf(pageId).getPostsByPageId(pageId);
        if (activePageRef.current !== pageId) return;
        setPosts(response?.data || []);
        setLastSyncAt(new Date());
        setError(null);
      } catch (loadError) {
        console.error("Error fetching posts:", loadError);
        if (activePageRef.current !== pageId) return;
        if (!silent) {
          setError(loadError?.message || t("postsManagement.postsLoadError"));
          setErrorType("posts");
          setPosts([]);
        }
      } finally {
        if (!silent && activePageRef.current === pageId) setLoading(false);
      }
    },
    [serviceOf, t],
  );

  const pagesRequestRef = useRef(0);
  const loadPages = useCallback(async () => {
    pagesRequestRef.current += 1;
    const request = pagesRequestRef.current;
    setLoadingPages(true);
    setError(null);
    try {
      const answers = await Promise.allSettled(
        shown.length
          ? shown.map(async ({ id, name }) =>
              ((await CommentService.in(id).getFacebookPages())?.data || []).map((page) => ({ ...page, companyId: id, companyName: name })))
          : [CommentService.getFacebookPages().then((response) => response?.data || [])],
      );
      if (request !== pagesRequestRef.current) return;
      const failed = answers.filter(({ status }) => status === "rejected");
      if (failed.length === answers.length) throw failed[0].reason;
      const list = answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []));
      pagesRef.current = list;
      setPages(list);
      const lost = shown.filter((_, index) => answers[index].status === "rejected" && answers[index].reason?.status !== 403);
      if (lost.length) {
        setError(t("postsManagement.companiesMissing", { names: lost.map(({ name }) => name).join("، ") }));
        setErrorType("pages");
      }
      setSelectedPage((current) => {
        if (current && list.some((page) => page.pageId === current)) return current;
        const withPosts = list.find((page) => (page.totalPosts || 0) > 0);
        return withPosts?.pageId || list[0]?.pageId || null;
      });
    } catch (loadError) {
      console.error("Error fetching pages:", loadError);
      if (request !== pagesRequestRef.current) return;
      setError(loadError?.message || t("postsManagement.loadError"));
      setErrorType("pages");
    } finally {
      if (request === pagesRequestRef.current) setLoadingPages(false);
    }
  }, [shown, t]);

  const loadSettings = useCallback(async (pageId) => {
    if (!pageId) return;
    try {
      const response = await serviceOf(pageId).getPageResponseMethod(pageId);
      const data = response?.data;
      if (activePageRef.current !== pageId) return;
      setPageSettings(data || null);
      setDelayReply(Boolean(data?.delayReply));
    } catch (settingsError) {
      // Page settings are optional; the workspace still works without them.
      console.error("Error fetching page settings:", settingsError);
    }
  }, [serviceOf]);

  const runSync = useCallback(
    async (pageId, { silent = false } = {}) => {
      if (!pageId) return;
      setSyncing(true);
      try {
        const result = await serviceOf(pageId).syncPagePosts(pageId);
        if (result && result.success === false) throw new Error(result.error || "sync failed");
        await loadPosts(pageId);
        if (!silent) toast.success(t("postsManagement.syncDone"));
      } catch (syncError) {
        console.error("Error syncing page posts:", syncError);
        if (!silent) toast.error(syncError?.message || t("postsManagement.syncFailed"));
      } finally {
        setSyncing(false);
      }
    },
    [loadPosts, serviceOf, t],
  );

  useEffect(() => {
    void loadPages();
  }, [loadPages]);

  useEffect(() => {
    if (!selectedPage) {
      setPosts([]);
      setPageSettings(null);
      setDelayReply(false);
      return;
    }
    activePageRef.current = selectedPage;
    setFilter("all");
    setSearch("");
    setVisible(PAGE_SIZE);
    setPageSettings(null);
    setDelayReply(false);
    void loadPosts(selectedPage);
    void loadSettings(selectedPage);
  }, [selectedPage, loadPosts, loadSettings]);

  useEffect(() => {
    if (!selectedPage || syncedPagesRef.current.has(selectedPage)) return;
    syncedPagesRef.current.add(selectedPage);
    void runSync(selectedPage, { silent: true });
  }, [selectedPage, runSync]);

  useEffect(() => {
    if (!socket || !selectedPage) return undefined;
    let timer;
    const onComment = (payload) => {
      if (String(payload?.pageId) !== String(selectedPage)) return;
      clearTimeout(timer);
      timer = setTimeout(() => void loadPosts(selectedPage, { silent: true }), 1500);
    };
    socket.on("facebook_comment", onComment);
    return () => {
      clearTimeout(timer);
      socket.off("facebook_comment", onComment);
    };
  }, [socket, selectedPage, loadPosts]);

  // Keep the inbox fresh without flashing skeletons; paused when the tab is hidden.
  useEffect(() => {
    if (!selectedPage) return undefined;
    const interval = setInterval(() => {
      if (document.visibilityState !== "visible" || syncing || replyOpen) return;
      void loadPosts(selectedPage, { silent: true });
    }, 60000);
    return () => clearInterval(interval);
  }, [selectedPage, loadPosts, syncing, replyOpen]);

  const toggleDelayReply = async () => {
    if (!selectedPage) return;
    const next = !delayReply;
    const previous = pageSettings;
    setDelayReply(next);
    setSavingSettings(true);
    try {
      const result = await serviceOf(selectedPage).setPageResponseMethod(selectedPage, {
        ...(pageSettings || {}),
        delayReply: next,
      });
      if (result && result.success === false) throw new Error(result.error || "save failed");
      setPageSettings((current) => ({ ...(current || {}), delayReply: next }));
      toast.success(t("postsManagement.settingsSaved"));
    } catch (saveError) {
      console.error("Error saving delay reply setting:", saveError);
      setDelayReply(!next);
      setPageSettings(previous);
      toast.error(saveError?.message || t("postsManagement.settingsSaveFailed"));
    } finally {
      setSavingSettings(false);
    }
  };

  const pendingCount = useMemo(
    () => posts.filter((post) => (post.pendingComments || 0) > 0).length,
    [posts],
  );

  const filteredPosts = useMemo(() => {
    const query = search.trim().toLowerCase();
    let list = posts;
    if (filter === "pending") list = list.filter((post) => (post.pendingComments || 0) > 0);
    else if (filter === "replied") list = list.filter((post) => (post.pendingComments || 0) === 0);

    if (query) {
      list = list.filter(
        (post) =>
          (post.message || "").toLowerCase().includes(query) ||
          (post.latestComment?.message || "").toLowerCase().includes(query) ||
          (post.latestComment?.senderName || "").toLowerCase().includes(query),
      );
    }
    // Oldest unanswered first: that is the reply queue order.
    if (filter === "pending") {
      list = [...list].sort(
        (first, second) =>
          new Date(first.lastCommentTime || 0).getTime() -
          new Date(second.lastCommentTime || 0).getTime(),
      );
    }
    return list;
  }, [posts, filter, search]);

  const visiblePosts = useMemo(() => filteredPosts.slice(0, visible), [filteredPosts, visible]);

  const selectedPageObj = useMemo(
    () => pages.find((page) => page.pageId === selectedPage),
    [pages, selectedPage],
  );

  const filterCount = (key) => {
    if (key === "pending") return pendingCount;
    if (key === "replied") return posts.length - pendingCount;
    return posts.length;
  };

  const syncTime = useMemo(() => {
    if (!lastSyncAt) return "";
    const locale = (i18n.language || "ar").toLowerCase().startsWith("ar") ? "ar" : "en";
    try {
      return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(
        lastSyncAt,
      );
    } catch {
      return lastSyncAt.toLocaleTimeString();
    }
  }, [lastSyncAt, i18n.language]);

  const hasPages = pages.length > 0;

  const methodLabel = useMemo(() => {
    const method = pageSettings?.responseMethod;
    const key = method === "ai" ? "methodAi" : method === "fixed" ? "methodFixed" : "methodManual";
    return t(`postsManagement.${key}`);
  }, [pageSettings, t]);

  return (
    <div
      className={`flex min-h-0 flex-col bg-card ${
        embedded ? "h-full" : "h-full overflow-hidden rounded-xl border border-border/70"
      }`}
    >
      <header className="flex shrink-0 flex-col gap-2 border-b border-border/70 px-3 py-2.5 sm:px-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <Facebook className="h-4 w-4 shrink-0 text-petrol" aria-hidden="true" />
          <h1 className="truncate text-sm font-semibold text-foreground">{t("postsManagement.pageTitle")}</h1>
          {selectedPageObj && hasPages ? (
            <span className="hidden truncate text-[11px] text-muted-foreground sm:inline">
              · {selectedPageObj.pageName}
              {selectedPageObj.companyName ? ` · ${selectedPageObj.companyName}` : ""}
            </span>
          ) : null}
        </div>

        {hasPages ? (
          <div className="flex items-center gap-1.5 md:justify-end">
            <label className="relative flex min-w-0 flex-1 items-center md:w-52 md:flex-none">
              <Search
                className="pointer-events-none absolute start-2 h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setVisible(PAGE_SIZE);
                }}
                placeholder={t("postsManagement.search")}
                aria-label={t("postsManagement.search")}
                className="h-9 w-full rounded-lg border border-border/70 bg-background ps-8 pe-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-petrol focus:ring-1 focus:ring-petrol"
              />
            </label>
            <button
              type="button"
              onClick={() => runSync(selectedPage)}
              disabled={syncing || !selectedPage}
              aria-label={t("postsManagement.refresh")}
              title={t("postsManagement.refresh")}
              className="inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border/70 px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.97] disabled:opacity-50 md:h-9 md:min-w-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
              <span className="hidden sm:inline">{t("postsManagement.refresh")}</span>
            </button>
          </div>
        ) : null}
        <CompanyScopeSelect work={work} className="md:w-48 md:shrink-0" />
      </header>

      {error ? (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-2 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-[11px] text-foreground"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden="true" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={() => (errorType === "pages" ? loadPages() : loadPosts(selectedPage))}
            className="inline-flex min-h-9 shrink-0 items-center font-semibold text-petrol hover:underline"
          >
            {t("postsManagement.retry")}
          </button>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label={t("postsManagement.close")}
            className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            ×
          </button>
        </div>
      ) : null}

      {!loadingPages && !hasPages ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-petrol-tint text-petrol">
            <MessageSquare className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <p className="text-[13px] font-semibold text-foreground">{t("postsManagement.noPages")}</p>
            <p className="max-w-[42ch] text-[11px] leading-5 text-muted-foreground">
              {t("postsManagement.noPagesDesc")}
            </p>
          </div>
          <Link
            to="/settings/facebook-oauth"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-petrol px-3.5 text-[11px] font-semibold text-on-petrol transition-colors hover:bg-petrol-hover active:scale-[0.97]"
          >
            <Facebook className="h-3.5 w-3.5" aria-hidden="true" />
            {t("postsManagement.connectPage")}
          </Link>
        </div>
      ) : (
        <>
          <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-border/70 px-3 py-2 scrollbar-none sm:px-4">
            {FILTERS.map(({ key, labelKey }) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setFilter(key);
                    setVisible(PAGE_SIZE);
                  }}
                  className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                    active
                      ? "border-petrol bg-petrol/10 text-petrol"
                      : "border-border/70 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t(`postsManagement.${labelKey}`)}
                  <span className="tabular-nums text-[10px] opacity-70">{filterCount(key)}</span>
                </button>
              );
            })}

            <span className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />

            <div className="flex shrink-0 items-center gap-1.5">
              <span id="delay-reply-label" className="text-[11px] text-muted-foreground">
                {t("postsManagement.delayReply")}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={delayReply}
                aria-labelledby="delay-reply-label"
                disabled={savingSettings || !selectedPage}
                onClick={toggleDelayReply}
                className="inline-flex h-9 w-11 shrink-0 items-center justify-center rounded-lg transition-colors disabled:opacity-50"
              >
                <span
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                    delayReply ? "bg-petrol" : "bg-muted"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-card shadow transition-all ${
                      delayReply ? "start-[18px]" : "start-[2px]"
                    }`}
                    aria-hidden="true"
                  />
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setReplyOpen(true)}
              disabled={!selectedPage}
              className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-border/70 px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              <Bot className="h-3.5 w-3.5 text-petrol" aria-hidden="true" />
              {t("postsManagement.replyMethod")}
              <span className="font-semibold text-petrol">{methodLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              disabled={!selectedPage}
              className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-border/70 px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              <Filter className="h-3.5 w-3.5 text-petrol" aria-hidden="true" />
              {t("postsManagement.filterWords")}
            </button>

            {syncTime ? (
              <span className="ms-auto hidden shrink-0 text-[10px] text-muted-foreground sm:block">
                {t("postsManagement.lastUpdate")}{" "}
                <span className="tabular-nums">{syncTime}</span>
              </span>
            ) : null}
          </div>

          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <PagesRail
              pages={pages}
              loading={loadingPages}
              selectedPage={selectedPage}
              onSelect={setSelectedPage}
            />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <PostsList
                posts={visiblePosts}
                totalPosts={posts.length}
                selectedPage={selectedPage}
                companyId={selectedPageObj?.companyId}
                loading={loading || loadingPages}
                search={search}
                filter={filter}
                hasMore={filteredPosts.length > visible}
                onLoadMore={() => setVisible((current) => current + PAGE_SIZE)}
                onSync={() => runSync(selectedPage)}
                syncing={syncing}
                onApplied={() => loadPosts(selectedPage, { silent: true })}
              />
            </div>
          </div>
        </>
      )}

      {replyOpen && selectedPage ? (
        <PageReplySettings
          open={replyOpen}
          onOpenChange={setReplyOpen}
          pageId={selectedPage}
          pageName={selectedPageObj?.pageName}
          companyId={selectedPageObj?.companyId}
          settings={pageSettings}
          onSaved={(next) => setPageSettings(next)}
        />
      ) : null}

      {filterOpen && selectedPage ? (
        <PageFilterSettings
          open={filterOpen}
          onOpenChange={setFilterOpen}
          pageId={selectedPage}
          pageName={selectedPageObj?.pageName}
          companyId={selectedPageObj?.companyId}
        />
      ) : null}
    </div>
  );
};

export default PostsManagement;
