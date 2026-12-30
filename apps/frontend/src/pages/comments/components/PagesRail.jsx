import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Layers, Search } from "lucide-react";
import { CompanyTag } from "../../../components/common/CompanyScopeSelect";

const avatarLetter = (name) => (name || "?").trim().charAt(0);

function PageAvatar({ pageId, pageName, size = "sm" }) {
  const [broken, setBroken] = useState(false);
  const box = size === "lg" ? "h-9 w-9" : "h-7 w-7";
  if (broken) {
    return (
      <span
        aria-hidden="true"
        className={`${box} grid shrink-0 place-items-center rounded-lg bg-muted text-[11px] font-semibold text-foreground`}
      >
        {avatarLetter(pageName)}
      </span>
    );
  }
  return (
    <img
      src={`https://graph.facebook.com/${pageId}/picture?type=small`}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
      className={`${box} shrink-0 rounded-lg bg-muted object-cover`}
    />
  );
}

function PendingChip({ pending, className = "" }) {
  if (!pending || pending <= 0) return null;
  return (
    <span
      className={`tabular-nums rounded-md bg-persimmon/15 px-1.5 py-0.5 text-[10px] font-semibold text-foreground ${className}`}
    >
      {pending}
    </span>
  );
}

/**
 * Pages column (md+) plus the compact page switcher used on mobile.
 * Counts come from the API (`pendingComments`) so a merchant sees where the
 * work is without opening every page.
 */
export default function PagesRail({ pages, loading, selectedPage, onSelect }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pages;
    return pages.filter(
      (page) =>
        [page.pageName, page.companyName].some((name) => (name || "").toLowerCase().includes(q)) || (page.pageId || "").includes(q),
    );
  }, [pages, query]);

  const totalPending = useMemo(
    () => pages.reduce((sum, page) => sum + (page.pendingComments || 0), 0),
    [pages],
  );

  return (
    <>
      {/* Mobile: horizontal page switcher */}
      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border/70 px-3 py-2 scrollbar-none md:hidden">
        {loading
          ? [0, 1, 2].map((key) => (
              <span key={key} className="h-8 w-24 animate-pulse rounded-lg bg-muted" />
            ))
          : filtered.map((page) => {
              const active = page.pageId === selectedPage;
              return (
                <button
                  key={page.pageId}
                  type="button"
                  onClick={() => onSelect(page.pageId)}
                  aria-pressed={active}
                  className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                    active
                      ? "border-petrol bg-petrol/10 text-petrol"
                      : "border-border/70 text-muted-foreground"
                  }`}
                >
                  <span className="max-w-[10rem] truncate">{page.pageName}</span>
                  <CompanyTag name={page.companyName} className="max-w-24" />
                  <PendingChip pending={page.pendingComments} />
                </button>
              );
            })}
      </div>

      {/* Desktop: pages column */}
      <aside className="hidden shrink-0 flex-col border-e border-border/70 md:flex md:w-56 lg:w-64">
        <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <Layers className="h-3.5 w-3.5 text-petrol" aria-hidden="true" />
            {t("postsManagement.pages")}
          </span>
          <span className="tabular-nums text-[10px] text-muted-foreground">
            {pages.length} · {t("postsManagement.needsReply")} {totalPending}
          </span>
        </div>

        <label className="relative m-2 flex items-center">
          <Search
            className="pointer-events-none absolute start-2 h-3.5 w-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("postsManagement.search")}
            aria-label={t("postsManagement.search")}
            className="h-8 w-full rounded-lg border border-border/70 bg-background ps-8 pe-2 text-[11px] text-foreground outline-none placeholder:text-muted-foreground focus:border-petrol focus:ring-1 focus:ring-petrol"
          />
        </label>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex flex-col gap-1 p-2">
              {[0, 1, 2, 3].map((key) => (
                <span key={key} className="h-11 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-[11px] text-muted-foreground">
              {t("postsManagement.noSearchResults")}
            </p>
          ) : (
            <ul>
              {filtered.map((page) => {
                const active = page.pageId === selectedPage;
                const pending = page.pendingComments || 0;
                return (
                  <li key={page.pageId}>
                    <button
                      type="button"
                      onClick={() => onSelect(page.pageId)}
                      aria-current={active ? "true" : undefined}
                      className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-start transition-colors ${
                        active ? "bg-petrol-tint/70" : "hover:bg-muted/60"
                      }`}
                    >
                      <PageAvatar pageId={page.pageId} pageName={page.pageName} />
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block truncate text-[12px] font-medium ${
                            active ? "text-petrol" : "text-foreground"
                          }`}
                        >
                          {page.pageName}
                        </span>
                        <CompanyTag name={page.companyName} className="mt-0.5" />
                        <span className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                          {pending > 0 ? (
                            <>
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-persimmon"
                                aria-hidden="true"
                              />
                              <span className="tabular-nums">
                                {t("postsManagement.needsReply")} {pending}
                              </span>
                            </>
                          ) : (
                            <span>{t("postsManagement.noPending")}</span>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{page.totalComments || 0}</span>
                          <span className="truncate">{t("postsManagement.commentCount")}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
}
