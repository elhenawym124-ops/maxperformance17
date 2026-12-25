import React, { useState } from "react";
import { Check, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/cn";
import type { UnifiedChatSession } from "./types";
import { shortAgo } from "./relativeTime";

export interface SessionListProps {
  sessions: UnifiedChatSession[];
  activeId: string | null;
  loading: boolean;
  pinnedIds: string[];
  onSelect: (session: UnifiedChatSession) => void;
  onTogglePin: (session: UnifiedChatSession) => void;
  onRename: (sessionId: string, title: string) => Promise<void>;
  onDelete: (sessionId: string) => Promise<void>;
}

const SHOWN = 5;
/** The server lists an agent's latest conversations only. */
const SERVER_LIMIT = 20;

/** The open agent's conversations: the latest few, the rest on demand, each with its own menu. */
export const SessionList: React.FC<SessionListProps> = ({
  sessions,
  activeId,
  loading,
  pinnedIds,
  onSelect,
  onTogglePin,
  onRename,
  onDelete,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const visible = expanded ? sessions : sessions.filter((session, index) => index < SHOWN || session.id === activeId);

  return (
    <div className="-mx-2">
      {loading && sessions.length === 0 && <p className="px-2 py-1 text-[13px] text-muted-foreground">جارٍ التحميل…</p>}
      {!loading && sessions.length === 0 && <p className="px-2 py-1 text-[13px] text-muted-foreground">لا محادثات بعد</p>}
      {visible.map((session) => {
        const active = session.id === activeId;
        const pinned = pinnedIds.includes(session.id);
        return (
          <div
            key={session.id}
            className={cn(
              "group flex min-h-8 items-center gap-1 rounded-lg px-2 text-[13px] transition-colors",
              active ? "bg-petrol-tint font-medium text-petrol" : "text-foreground hover:bg-surface-hover",
            )}
          >
            {renamingId === session.id ? (
              <form
                className="flex flex-1 items-center gap-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  onRename(session.id, renameDraft).then(() => setRenamingId(null));
                }}
              >
                <input
                  type="text"
                  autoFocus
                  value={renameDraft}
                  onChange={(event) => setRenameDraft(event.target.value)}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === "Escape") setRenamingId(null);
                  }}
                  aria-label="عنوان المحادثة"
                  className="h-7 min-w-0 flex-1 rounded-md border border-border bg-card px-2 text-[13px] text-foreground outline-none focus:border-ring"
                />
                <button type="submit" className="p-1 text-petrol cursor-pointer" aria-label="حفظ العنوان">
                  <Check className="size-4" />
                </button>
              </form>
            ) : deletingId === session.id ? (
              <>
                <span className="min-w-0 flex-1 truncate">حذف «{session.title}»؟</span>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setDeletingId(null)}
                  className="rounded-md px-1.5 py-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeletingId(null);
                    void onDelete(session.id);
                  }}
                  className="rounded-md bg-destructive/10 px-1.5 py-1 font-semibold text-destructive hover:bg-destructive/20 cursor-pointer"
                >
                  حذف
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSelect(session)}
                  className="min-w-0 flex-1 truncate py-1.5 text-start cursor-pointer"
                  aria-current={active ? "true" : undefined}
                  title={session.title}
                >
                  {session.title}
                  {session.startedBy && <span className="font-normal text-muted-foreground"> · {session.startedBy}</span>}
                </button>
                <span className="shrink-0 text-[12px] font-normal tabular-nums text-muted-foreground group-focus-within:hidden group-hover:hidden">
                  {shortAgo(session.updatedAt)}
                </span>
                <DropdownMenu dir="rtl">
                  <DropdownMenuTrigger
                    aria-label={`خيارات «${session.title}»`}
                    className="sr-only rounded-md p-1 text-muted-foreground cursor-pointer hover:text-foreground group-focus-within:not-sr-only group-focus-within:p-1 group-hover:not-sr-only group-hover:p-1 data-[state=open]:not-sr-only data-[state=open]:p-1"
                  >
                    <MoreHorizontal className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => onTogglePin(session)}>
                      {pinned ? <PinOff /> : <Pin />}
                      {pinned ? "إلغاء التثبيت" : "تثبيت"}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        setRenameDraft(session.title);
                        setRenamingId(session.id);
                      }}
                    >
                      <Pencil />
                      تعديل العنوان
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onSelect={() => setDeletingId(session.id)}>
                      <Trash2 />
                      حذف
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        );
      })}
      {sessions.length > SHOWN && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="px-2 py-1.5 text-[13px] text-muted-foreground cursor-pointer hover:text-foreground"
        >
          {expanded ? "عرض أقل" : sessions.length >= SERVER_LIMIT ? `عرض آخر ${SERVER_LIMIT}` : `عرض الكل (${sessions.length})`}
        </button>
      )}
    </div>
  );
};
