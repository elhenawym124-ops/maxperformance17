import React, { useMemo, useState } from "react";
import {
  Check,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { TeamRoomSummary } from "./types";

interface TeamRoomSidebarProps {
  rooms: TeamRoomSummary[];
  loading: boolean;
  activeRoomId: string | null;
  runningRoomId: string | null;
  onSelectRoom: (roomId: string) => void;
  onNewRoom: () => void;
  onRenameRoom: (roomId: string, title: string) => Promise<void>;
  onDeleteRoom: (roomId: string) => Promise<void>;
}

export const TeamRoomSidebar: React.FC<TeamRoomSidebarProps> = ({
  rooms,
  loading,
  activeRoomId,
  runningRoomId,
  onSelectRoom,
  onNewRoom,
  onRenameRoom,
  onDeleteRoom,
}) => {
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        (r.lastGoal || "").toLowerCase().includes(q),
    );
  }, [rooms, query]);

  const commitRename = async (roomId: string) => {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    await onRenameRoom(roomId, trimmed);
    setEditingId(null);
  };

  return (
    <aside className="flex h-full w-full flex-col bg-card border-e border-border/70 overflow-hidden">
      <div className="p-3 border-b border-border/60 space-y-2 shrink-0">
        <Button type="button" onClick={onNewRoom} size="sm" className="w-full justify-start gap-2">
          <Plus className="size-4" />
          <span>غرفة تنسيق جديدة</span>
        </Button>

        <div className="relative">
          <Search className="size-3.5 text-muted-foreground absolute start-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث في سجل الغرف…"
            className="h-8 w-full rounded-lg border border-border/70 bg-background ps-8 pe-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
        {loading && rooms.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span>جاري التحميل…</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-3 py-8 text-center space-y-1.5">
            <Users className="size-6 mx-auto text-muted-foreground/50" />
            <p className="text-xs text-muted-foreground">
              {query ? "لا توجد نتائج مطابقة" : "لم تبدأ أي جولة فريق بعد"}
            </p>
          </div>
        ) : (
          filtered.map((room) => {
            const active = room.id === activeRoomId;
            const isRunning = room.id === runningRoomId;
            const isEditing = editingId === room.id;

            return (
              <div
                key={room.id}
                className={cn(
                  "group rounded-lg border transition-colors",
                  active
                    ? "border-primary/40 bg-primary/10"
                    : "border-transparent hover:bg-muted/60",
                )}
              >
                {isEditing ? (
                  <div className="flex items-center gap-1 p-2">
                    <input
                      type="text"
                      value={draftTitle}
                      autoFocus
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void commitRename(room.id);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                      className="h-7 flex-1 min-w-0 rounded border border-primary bg-background px-2 text-xs text-foreground focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void commitRename(room.id)}
                      aria-label="حفظ"
                      className="p-1 text-primary hover:bg-primary/10 rounded"
                    >
                      <Check className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="إلغاء"
                      className="p-1 text-muted-foreground hover:bg-muted rounded"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start gap-1.5 p-2">
                    <button
                      type="button"
                      onClick={() => onSelectRoom(room.id)}
                      className="min-w-0 flex-1 text-start space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        {isRunning && (
                          <span
                            className="size-2 shrink-0 rounded-full bg-primary animate-pulse"
                            title="يعمل الآن"
                          />
                        )}
                        <span className="truncate text-xs font-medium text-foreground">
                          {room.title}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                        <span>{room.runCount ?? 0} جولة</span>
                        {room.pendingDraftsCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-primary font-medium">
                            <ShieldCheck className="size-3" />
                            {room.pendingDraftsCount} اعتماد
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingId(room.id);
                          setDraftTitle(room.title);
                        }}
                        aria-label="إعادة تسمية"
                        className="p-1 text-muted-foreground hover:text-foreground rounded cursor-pointer"
                      >
                        <Pencil className="size-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void onDeleteRoom(room.id);
                        }}
                        aria-label="حذف الغرفة"
                        className="p-1 text-muted-foreground hover:text-destructive rounded cursor-pointer"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
