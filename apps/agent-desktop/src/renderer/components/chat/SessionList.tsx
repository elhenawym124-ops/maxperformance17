import React, { useState } from "react";
import { Check, Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import type { UnifiedChatSession } from "./types";
import { relativeAr } from "./relativeTime";

export interface SessionListProps {
  sessions: UnifiedChatSession[];
  activeId: string | null;
  onSelect: (session: UnifiedChatSession) => void;
  onRename: (sessionId: string, title: string) => Promise<void>;
  onDelete: (sessionId: string) => Promise<void>;
  emptyText?: string;
  /** Compact rows for the sidebar instead of the dropdown menu. */
  variant?: "menu" | "sidebar";
}

/** Session rows with inline rename and delete; used by the sidebar and the panel's history menu. */
export const SessionList: React.FC<SessionListProps> = ({
  sessions,
  activeId,
  onSelect,
  onRename,
  onDelete,
  emptyText = "لا توجد محادثات",
  variant = "menu",
}) => {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  if (sessions.length === 0) {
    return <p className="px-2 py-3 text-center text-[11px] text-muted-foreground">{emptyText}</p>;
  }

  return (
    <div className={variant === "sidebar" ? "space-y-0.5" : "max-h-60 space-y-0.5 overflow-y-auto"}>
      {sessions.map((session) => {
        const active = session.id === activeId;
        return (
          <div
            key={session.id}
            className={cn(
              "group flex items-center gap-1 rounded-md px-2 py-1.5 text-xs transition-colors",
              variant === "sidebar" ? "min-h-8" : "",
              active ? "bg-primary/10 font-semibold text-primary" : "text-foreground hover:bg-muted/70",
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
                  className="h-6 min-w-0 flex-1 rounded border border-border/70 bg-card px-1.5 text-xs text-foreground"
                />
                <button type="submit" className="p-0.5 text-primary cursor-pointer" aria-label="حفظ العنوان">
                  <Check className="size-3.5" />
                </button>
              </form>
            ) : deletingId === session.id ? (
              <>
                <span className="min-w-0 flex-1 truncate">حذف «{session.title}»؟</span>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setDeletingId(null)}
                  className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeletingId(null);
                    void onDelete(session.id);
                  }}
                  className="rounded bg-destructive/10 px-1.5 py-0.5 text-[11px] font-semibold text-destructive hover:bg-destructive/20 cursor-pointer"
                >
                  حذف
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSelect(session)}
                  className="min-w-0 flex-1 truncate text-start cursor-pointer"
                  aria-current={active ? "true" : undefined}
                  title={session.title}
                >
                  {session.title}
                </button>
                <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                  {relativeAr(session.updatedAt)}
                </span>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    setRenamingId(session.id);
                    setRenameDraft(session.title);
                  }}
                  className="p-0.5 text-muted-foreground opacity-60 hover:text-foreground hover:opacity-100 cursor-pointer"
                  aria-label="تعديل العنوان"
                >
                  <Pencil className="size-3" />
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    setDeletingId(session.id);
                  }}
                  className="p-0.5 text-muted-foreground opacity-60 hover:text-destructive hover:opacity-100 cursor-pointer"
                  aria-label="حذف المحادثة"
                >
                  <Trash2 className="size-3" />
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
