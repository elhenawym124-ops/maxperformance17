import React, { useMemo, useState } from "react";
import { Check, ChevronDown, History, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { relativeAr } from "./relativeTime";
import type { UnifiedChatSession } from "./types";

interface ChatSessionMenuProps {
  sessions: UnifiedChatSession[];
  activeId: string | null;
  activeSession: UnifiedChatSession | null;
  applySession: (session: UnifiedChatSession | null) => void;
  renameSession: (sessionId: string, title: string) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
}

/** Conversation picker of the docked chat pane; the full page lists them in its sidebar. */
export const ChatSessionMenu: React.FC<ChatSessionMenuProps> = ({
  sessions,
  activeId,
  activeSession,
  applySession,
  renameSession,
  deleteSession,
}) => {
  const [sessionSearch, setSessionSearch] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => s.title.toLowerCase().includes(q) || s.preview.toLowerCase().includes(q));
  }, [sessions, sessionSearch]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 min-w-0 max-w-[55%] justify-start gap-1.5 px-1.5"
          aria-label="سجل المحادثات"
        >
          <History className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate text-xs font-semibold text-foreground" dir="auto" title={activeId || undefined}>
            {activeSession?.title || "محادثة جديدة"}
          </span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 p-1.5" dir="rtl">
        <div className="mb-1.5 flex items-center gap-1.5 rounded-md border border-border/70 bg-muted/30 px-2 py-1">
          <Search className="size-3 text-muted-foreground" />
          <input
            type="text"
            value={sessionSearch}
            onChange={(e) => setSessionSearch(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder="بحث في المحادثات..."
            className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>
        <DropdownMenuItem onClick={() => applySession(null)} className="gap-1.5 text-xs">
          <Plus className="size-3.5" />
          محادثة جديدة
        </DropdownMenuItem>
        {filteredSessions.length > 0 && <DropdownMenuSeparator />}
        <div className="max-h-60 overflow-y-auto space-y-0.5">
          {filteredSessions.length === 0 ? (
            <p className="px-2 py-3 text-center text-[11px] text-muted-foreground">لا توجد محادثات</p>
          ) : (
            filteredSessions.map((session) => (
              <div
                key={session.id}
                className={cn(
                  "group flex items-center gap-1 rounded-md px-2 py-1.5 text-xs hover:bg-muted/70",
                  session.id === activeId && "bg-primary/10 font-semibold text-primary",
                )}
              >
                {renamingId === session.id ? (
                  <form
                    className="flex flex-1 items-center gap-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      renameSession(session.id, renameDraft).then(() => setRenamingId(null));
                    }}
                  >
                    <input
                      type="text"
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                      className="h-6 flex-1 rounded border border-border/70 bg-card px-1.5 text-xs text-foreground"
                    />
                    <button type="submit" className="p-0.5 text-primary cursor-pointer" aria-label="حفظ">
                      <Check className="size-3.5" />
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => applySession(session)}
                      className="min-w-0 flex-1 truncate text-start cursor-pointer"
                    >
                      {session.title}
                    </button>
                    <span className="shrink-0 text-[10px] text-muted-foreground font-mono tabular-nums">
                      {relativeAr(session.updatedAt)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingId(session.id);
                        setRenameDraft(session.title);
                      }}
                      className="opacity-60 hover:opacity-100 p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                      aria-label="تعديل العنوان"
                    >
                      <Pencil className="size-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteSession(session.id);
                      }}
                      className="opacity-60 hover:opacity-100 p-0.5 text-muted-foreground hover:text-destructive cursor-pointer"
                      aria-label="حذف المحادثة"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
