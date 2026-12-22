import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, MoreHorizontal, Pencil, Search, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { relativeAr, shortRelativeAr } from "@/components/unified-agent-chat/relativeTime";
import type { AgentChatNav, UnifiedChatSession } from "@/components/unified-agent-chat/types";

interface AgentConversationListProps {
  nav: AgentChatNav | null;
  /** The chat is the open section, so its conversation is highlighted. */
  chatOpen: boolean;
  onOpen: (session: UnifiedChatSession) => void;
  /** Touch drawer: no hover, so the row menu is always visible. */
  touch?: boolean;
}

export const AgentConversationList: React.FC<AgentConversationListProps> = ({
  nav,
  chatOpen,
  onOpen,
  touch = false,
}) => {
  const { t } = useTranslation();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const sessions = nav?.sessions ?? [];
  const q = query.trim().toLowerCase();
  const visible = q
    ? sessions.filter((s) => s.title.toLowerCase().includes(q) || s.preview.toLowerCase().includes(q))
    : sessions;

  const searchLabel = t("agentProfiles.sidebar.searchChats", "بحث في المحادثات");
  const renameLabel = t("agentProfiles.sidebar.renameChat", "تعديل العنوان");
  const saveLabel = t("agentProfiles.header.save", "حفظ");
  const actionsLabel = t("agentProfiles.sidebar.chatActions", "خيارات المحادثة");

  return (
    <section>
      <div className="flex h-8 items-center gap-1 ps-2.5">
        <h3 className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">
          {t("agentProfiles.sidebar.chats", "المحادثات")}
        </h3>
        {sessions.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setSearching(!searching);
              setQuery("");
            }}
            aria-label={searchLabel}
            aria-expanded={searching}
            title={searchLabel}
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
          >
            <Search className="size-3.5" />
          </button>
        )}
      </div>

      {searching && (
        <input
          type="text"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={searchLabel}
          aria-label={searchLabel}
          className="mb-1 h-8 w-full rounded-lg border border-border/70 bg-transparent px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
        />
      )}

      {!nav?.ready ? (
        [1, 2, 3].map((i) => (
          <div key={i} className="flex h-8 animate-pulse items-center px-2.5">
            <div className="h-3 w-3/4 rounded bg-muted" />
          </div>
        ))
      ) : visible.length === 0 ? (
        <p className="px-2.5 py-2 text-xs text-muted-foreground">
          {t("agentProfiles.sidebar.noChats", "لا توجد محادثات")}
        </p>
      ) : (
        visible.map((session) => {
          const active = chatOpen && session.id === nav.activeId;
          if (renamingId === session.id) {
            return (
              <form
                key={session.id}
                className="flex h-10 items-center gap-1 px-1 lg:h-8"
                onSubmit={(e) => {
                  e.preventDefault();
                  void nav.rename(session.id, draft).then(() => setRenamingId(null));
                }}
              >
                <input
                  type="text"
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      setRenamingId(null);
                    }
                  }}
                  aria-label={renameLabel}
                  className="h-7 min-w-0 flex-1 rounded-md border border-border/70 bg-card px-2 text-xs text-foreground focus:border-primary focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label={saveLabel}
                  className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-primary hover:bg-muted"
                >
                  <Check className="size-3.5" />
                </button>
              </form>
            );
          }
          return (
            <div
              key={session.id}
              className={cn(
                "group flex h-10 items-center gap-1 rounded-lg pe-1 transition-colors lg:h-8",
                active
                  ? "bg-muted font-semibold text-foreground"
                  : "text-foreground/75 hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <button
                type="button"
                onClick={() => onOpen(session)}
                aria-current={active ? "true" : undefined}
                title={`${session.title} · ${relativeAr(session.updatedAt)}`}
                className="h-full min-w-0 flex-1 cursor-pointer truncate rounded-lg ps-2.5 text-start text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <bdi>{session.title}</bdi>
              </button>
              {/* Time at rest, menu on hover — both share one cell so the title never jumps. */}
              <span className={cn("shrink-0 items-center", touch ? "flex gap-1" : "grid justify-items-end")}>
                <span
                  className={cn(
                    "text-[11px] font-normal tabular-nums text-muted-foreground",
                    !touch &&
                      "col-start-1 row-start-1 pe-1 group-focus-within:opacity-0 group-hover:opacity-0",
                  )}
                >
                  {shortRelativeAr(session.updatedAt)}
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={actionsLabel}
                      className={cn(
                        "grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:text-foreground",
                        !touch &&
                          "col-start-1 row-start-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100",
                      )}
                    >
                      <MoreHorizontal className="size-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-40" dir="rtl">
                    <DropdownMenuItem
                      className="gap-2 text-xs"
                      onClick={() => {
                        setDraft(session.title);
                        setRenamingId(session.id);
                      }}
                    >
                      <Pencil className="size-3.5" />
                      {renameLabel}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="gap-2 text-xs text-destructive focus:bg-destructive/10 focus:text-destructive"
                      onClick={() => void nav.remove(session.id)}
                    >
                      <Trash2 className="size-3.5" />
                      {t("agentProfiles.sidebar.deleteChat", "حذف المحادثة")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </div>
          );
        })
      )}
    </section>
  );
};
