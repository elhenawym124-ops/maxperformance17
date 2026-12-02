import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  RefreshCcw,
} from "lucide-react";
import { toast } from "sonner";
import {
  getCalendar,
  updatePost,
  type SocialPost,
} from "../../services/socialPublishingService";
import PostDetailDrawer from "./PostDetailDrawer";
import PublishingTabs from "./PublishingTabs";
import { extractErrorMessage } from "./publishingUtils";
import {
  buildMonthMatrix,
  groupPostsByDay,
  monthLabel,
  monthRange,
  movePostToDay,
  nextMonth,
  previousMonth,
} from "./calendarUtils";

const WEEKDAYS = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];

const STATUS_DOT: Record<string, string> = {
  DRAFT: "bg-muted-foreground",
  SCHEDULED: "bg-petrol",
  PUBLISHING: "bg-warning",
  PUBLISHED: "bg-success",
  PARTIAL: "bg-warning",
  FAILED: "bg-destructive",
  CANCELLED: "bg-muted-foreground",
};

const statusLabel: Record<string, string> = {
  DRAFT: "مسودة",
  SCHEDULED: "مجدول",
  PUBLISHING: "جاري النشر",
  PUBLISHED: "منشور",
  PARTIAL: "جزئي",
  FAILED: "فشل",
  CANCELLED: "ملغي",
};

function postTime(post: SocialPost): string {
  const value = post.scheduledAt || post.publishedAt;
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
}

export default function ContentCalendar() {
  const [month, setMonth] = useState(() => new Date());
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [openPostId, setOpenPostId] = useState<string | null>(null);

  const load = useCallback(async (targetMonth: Date) => {
    setLoading(true);
    try {
      const range = monthRange(targetMonth);
      setPosts(await getCalendar(range.from, range.to));
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(month);
  }, [load, month]);

  const days = useMemo(() => buildMonthMatrix(month), [month]);
  const grouped = useMemo(() => groupPostsByDay(posts), [posts]);
  const openPost = posts.find((post) => post.id === openPostId) ?? null;

  const reschedule = async (postId: string, target: Date) => {
    const post = posts.find((item) => item.id === postId);
    if (!post) return;
    if (!["DRAFT", "SCHEDULED", "FAILED", "CANCELLED"].includes(post.status)) {
      toast.error("لا يمكن تحريك منشور بدأ النشر");
      return;
    }
    setMovingId(postId);
    try {
      const updated = await updatePost(postId, {
        scheduledAt: movePostToDay(post, target),
      });
      setPosts((prev) =>
        prev.map((item) => (item.id === postId ? updated : item)),
      );
      toast.success("تم تحديث موعد النشر");
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setMovingId(null);
      setDraggingId(null);
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-background font-sans text-foreground">
      <div className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-6 sm:py-6">
        <div className="overflow-hidden rounded-lg border border-border/70 bg-card">
          <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
              <h1 className="text-sm font-semibold text-foreground">تقويم المحتوى</h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMonth((value) => previousMonth(value))}
                className="inline-flex h-9 w-9 items-center justify-center rounded border border-border/70 bg-card text-foreground transition-colors hover:bg-muted active:scale-[0.97]"
                aria-label="الشهر السابق"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <span className="min-w-36 text-center text-xs font-semibold text-foreground">
                {monthLabel(month)}
              </span>
              <button
                type="button"
                onClick={() => setMonth((value) => nextMonth(value))}
                className="inline-flex h-9 w-9 items-center justify-center rounded border border-border/70 bg-card text-foreground transition-colors hover:bg-muted active:scale-[0.97]"
                aria-label="الشهر التالي"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setMonth(new Date())}
                className="inline-flex min-h-9 items-center rounded border border-border/70 bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
              >
                اليوم
              </button>
              <button
                type="button"
                onClick={() => void load(month)}
                disabled={loading}
                aria-label="تحديث"
                className="inline-flex min-h-9 items-center gap-1.5 rounded border border-border/70 bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              >
                <RefreshCcw className="h-3.5 w-3.5 text-muted-foreground" />
                تحديث
              </button>
            </div>
          </header>

          <PublishingTabs />

          <div className="grid grid-cols-7 border-b border-border/70 bg-muted/30">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="px-2 py-2 text-center text-[10px] font-medium text-muted-foreground"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {days.map((day) => {
              const items = grouped[day.key] || [];
              return (
                <div
                  key={day.key}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const id = event.dataTransfer.getData("text/plain") || draggingId;
                    if (id) void reschedule(id, day.date);
                  }}
                  className={`min-h-24 border-b border-e border-border/60 p-1.5 last:border-e-0 ${
                    day.inMonth ? "bg-card" : "bg-muted/20 text-muted-foreground"
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span
                      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 font-mono text-[10px] tabular-nums ${
                        day.isToday
                          ? "bg-petrol text-on-petrol"
                          : "text-muted-foreground"
                      }`}
                    >
                      {day.date.getDate()}
                    </span>
                    {items.length > 0 && (
                      <span className="font-mono text-[9px] tabular-nums text-muted-foreground">
                        {items.length}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {items.slice(0, 3).map((post) => (
                      <button
                        key={post.id}
                        type="button"
                        draggable
                        onDragStart={(event) => {
                          setDraggingId(post.id);
                          event.dataTransfer.setData("text/plain", post.id);
                          event.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => setDraggingId(null)}
                        onClick={() => setOpenPostId(post.id)}
                        className={`block w-full rounded border border-border/60 bg-background px-1.5 py-1 text-start transition-opacity hover:bg-muted/60 ${
                          movingId === post.id ? "opacity-50" : ""
                        }`}
                      >
                        <span className="flex items-center gap-1">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              STATUS_DOT[post.status] || "bg-muted-foreground"
                            }`}
                          />
                          <span className="truncate text-[10px] font-medium text-foreground">
                            {post.body.trim().slice(0, 40) || statusLabel[post.status]}
                          </span>
                        </span>
                        <span className="mt-0.5 flex items-center justify-between font-mono text-[9px] tabular-nums text-muted-foreground">
                          <span>{postTime(post)}</span>
                          <span>{post.targets.length} قناة</span>
                        </span>
                      </button>
                    ))}
                    {items.length > 3 && (
                      <span className="block px-1 text-[9px] text-muted-foreground">
                        +{items.length - 3} أخرى
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {loading && (
            <div className="px-4 py-3 text-center text-[11px] text-muted-foreground">
              جاري تحميل التقويم…
            </div>
          )}
          {!loading && posts.length === 0 && (
            <div className="px-4 py-4 text-center text-[11px] text-muted-foreground">
              لا توجد منشورات مجدولة في هذا الشهر — أنشئ منشوراً من لوحة النشر.
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 px-4 py-2 text-[10px] text-muted-foreground">
            {Object.entries(statusLabel).map(([key, label]) => (
              <span key={key} className="inline-flex items-center gap-1">
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[key]}`} />
                {label}
              </span>
            ))}
          </div>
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
