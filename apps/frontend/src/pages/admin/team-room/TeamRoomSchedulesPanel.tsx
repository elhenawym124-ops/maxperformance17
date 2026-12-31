import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarClock,
  Clock,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  createTeamSchedule,
  deleteTeamSchedule,
  listTeamSchedules,
  runTeamScheduleNow,
  updateTeamSchedule,
} from "./teamRoomApi";
import type { TeamAgent, TeamEffortLevel, TeamRoomSchedule, TeamScheduleCadence } from "./types";

interface TeamRoomSchedulesPanelProps {
  agents: TeamAgent[];
  companyIdOverride?: string | null;
  onOpenRoom?: (roomId: string) => void;
}

const WEEKDAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

const PRESETS = [
  {
    title: "مراجعة الراكد وعرض نهاية الأسبوع",
    goal: "افحص الأصناف الراكدة في المخزون خلال آخر 30 يومًا، اقترح كوبون خصم يحافظ على الهامش، وجهّز مسودة حملة إعلانية جاهزة للاعتماد.",
    cadence: "weekly" as TeamScheduleCadence,
    dayOfWeek: 4,
    timeOfDay: "09:00",
    effort: "standard" as TeamEffortLevel,
    peerReview: true,
    pauseForApprovals: true,
  },
  {
    title: "تقرير المرتجعات والشحنات المتأخرة",
    goal: "راجع الشحنات المتأخرة والمرتجعات خلال آخر 24 ساعة، حدّد أبرز المشاكل حسب شركة الشحن والمنطقة، واقترح خطوات معالجة فورية.",
    cadence: "daily" as TeamScheduleCadence,
    dayOfWeek: 0,
    timeOfDay: "09:00",
    effort: "fast" as TeamEffortLevel,
    peerReview: false,
    pauseForApprovals: false,
  },
];

function formatScheduleCadence(s: TeamRoomSchedule): string {
  if (s.cadence === "daily") return `يوميًا الساعة ${s.timeOfDay}`;
  if (s.cadence === "monthly") return `شهريًا يوم ${s.dayOfMonth || 1} الساعة ${s.timeOfDay}`;
  const day = WEEKDAYS_AR[Number(s.dayOfWeek ?? 4)] || "الخميس";
  return `كل ${day} الساعة ${s.timeOfDay}`;
}

export const TeamRoomSchedulesPanel: React.FC<TeamRoomSchedulesPanelProps> = ({
  agents,
  companyIdOverride = null,
  onOpenRoom,
}) => {
  const [schedules, setSchedules] = useState<TeamRoomSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [cadence, setCadence] = useState<TeamScheduleCadence>("weekly");
  const [dayOfWeek, setDayOfWeek] = useState<number>(4);
  const [dayOfMonth, setDayOfMonth] = useState<number>(1);
  const [timeOfDay, setTimeOfDay] = useState("09:00");
  const [effort, setEffort] = useState<TeamEffortLevel>("standard");
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [peerReview, setPeerReview] = useState(true);
  const [pauseForApprovals, setPauseForApprovals] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listTeamSchedules(companyIdOverride);
      setSchedules(list);
    } catch (err: any) {
      toast.error(err?.message || "تعذر تحميل الجولات المجدولة");
    } finally {
      setLoading(false);
    }
  }, [companyIdOverride]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim() || creating) return;
    setCreating(true);
    try {
      const created = await createTeamSchedule(
        {
          title: title.trim() || goal.trim().slice(0, 72),
          goal: goal.trim(),
          cadence,
          timeOfDay,
          dayOfWeek: cadence === "weekly" ? dayOfWeek : null,
          dayOfMonth: cadence === "monthly" ? dayOfMonth : null,
          agentIds: selectedAgents,
          effort,
          peerReview,
          pauseForApprovals,
          enabled: true,
        },
        companyIdOverride,
      );
      setSchedules((prev) => [created, ...prev]);
      setTitle("");
      setGoal("");
      setSelectedAgents([]);
      toast.success("تم حفظ الجولة المجدولة");
    } catch (err: any) {
      toast.error(err?.message || "تعذر حفظ الجولة المجدولة");
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (item: TeamRoomSchedule) => {
    setBusyId(item.id);
    try {
      const updated = await updateTeamSchedule(item.id, { enabled: !item.enabled }, companyIdOverride);
      setSchedules((prev) => prev.map((s) => (s.id === item.id ? updated : s)));
      toast.success(updated.enabled ? "تم تفعيل الجدولة" : "تم إيقاف الجدولة مؤقتًا");
    } catch (err: any) {
      toast.error(err?.message || "تعذر تحديث الجدولة");
    } finally {
      setBusyId(null);
    }
  };

  const handleRunNow = async (item: TeamRoomSchedule) => {
    setBusyId(item.id);
    try {
      const res = await runTeamScheduleNow(item.id, companyIdOverride);
      if (res.alreadyRunning) {
        toast.info("هذه الجولة قيد التشغيل بالفعل");
      } else {
        toast.success("بدأ تشغيل الجولة المجدولة الآن");
      }
      await load();
      if (res.roomId && onOpenRoom) {
        onOpenRoom(res.roomId);
      }
    } catch (err: any) {
      toast.error(err?.message || "تعذر تشغيل الجولة الآن");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: TeamRoomSchedule) => {
    setBusyId(item.id);
    try {
      await deleteTeamSchedule(item.id, companyIdOverride);
      setSchedules((prev) => prev.filter((s) => s.id !== item.id));
      toast.success("تم حذف الجدولة");
    } catch (err: any) {
      toast.error(err?.message || "تعذر حذف الجدولة");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Quick Presets */}
        <div className="grid gap-2.5 sm:grid-cols-2">
          {PRESETS.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setTitle(p.title);
                setGoal(p.goal);
                setCadence(p.cadence);
                setDayOfWeek(p.dayOfWeek);
                setTimeOfDay(p.timeOfDay);
                setEffort(p.effort);
                setPeerReview(p.peerReview);
                setPauseForApprovals(p.pauseForApprovals);
              }}
              className="rounded-xl border border-border/70 bg-card p-3 text-start space-y-1 hover:border-primary/50 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Sparkles className="size-3.5 shrink-0" />
                <span>{p.title}</span>
              </div>
              <p className="text-[11px] text-muted-foreground line-clamp-2">{p.goal}</p>
            </button>
          ))}
        </div>

        {/* Create Schedule Form */}
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-xl border border-border/70 bg-card p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <CalendarClock className="size-4 text-primary" />
            <span>جدولة جولة فريق متكررة (توقيت القاهرة)</span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="عنوان مختصر (مثل: مراجعة الخميس الأسبوعية)"
              className="h-9 rounded-lg border border-border/80 bg-background px-3 text-xs text-foreground focus:border-primary focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="تكرار الجدولة"
                value={cadence}
                onChange={(e) => setCadence(e.target.value as TeamScheduleCadence)}
                className="h-9 rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground"
              >
                <option value="daily">يوميًا</option>
                <option value="weekly">أسبوعيًا</option>
                <option value="monthly">شهريًا</option>
              </select>

              {cadence === "weekly" && (
                <select
                  aria-label="يوم الأسبوع"
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(Number(e.target.value))}
                  className="h-9 rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground"
                >
                  {WEEKDAYS_AR.map((day, idx) => (
                    <option key={idx} value={idx}>
                      {day}
                    </option>
                  ))}
                </select>
              )}

              {cadence === "monthly" && (
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(Number(e.target.value))}
                  aria-label="يوم الشهر"
                  className="h-9 w-16 rounded-lg border border-border/80 bg-background px-2 text-xs font-mono tabular-nums text-foreground"
                />
              )}

              <input
                type="time"
                value={timeOfDay}
                onChange={(e) => setTimeOfDay(e.target.value)}
                aria-label="وقت التشغيل"
                className="h-9 rounded-lg border border-border/80 bg-background px-2.5 text-xs font-mono tabular-nums text-foreground"
              />
            </div>
          </div>

          <textarea
            rows={2}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="هدف الجولة المجدولة (سيُنفذ تلقائيًا ويجهّز التقرير والمسودات للاعتماد)…"
            className="w-full resize-none rounded-lg border border-border/80 bg-background p-2.5 text-xs text-foreground focus:border-primary focus:outline-none"
          />

          {agents.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">الوكلاء:</span>
              {agents.map((a) => {
                const active = selectedAgents.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() =>
                      setSelectedAgents((prev) =>
                        prev.includes(a.id) ? prev.filter((id) => id !== a.id) : [...prev, a.id],
                      )
                    }
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px] cursor-pointer transition-colors",
                      active
                        ? "border-primary bg-primary/10 font-medium text-primary"
                        : "border-border/70 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {a.name}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <select
                aria-label="مستوى الجهد"
                value={effort}
                onChange={(e) => setEffort(e.target.value as TeamEffortLevel)}
                className="h-8 rounded-md border border-border/80 bg-background px-2 text-xs text-foreground"
              >
                <option value="fast">سريع</option>
                <option value="standard">قياسي</option>
                <option value="deep">عميق</option>
              </select>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={peerReview}
                  onChange={(e) => setPeerReview(e.target.checked)}
                  className="size-3.5 accent-primary"
                />
                <span>مراجعة متبادلة</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pauseForApprovals}
                  onChange={(e) => setPauseForApprovals(e.target.checked)}
                  className="size-3.5 accent-primary"
                />
                <span>إيقاف للاعتماد بين الموجات</span>
              </label>
            </div>

            <Button type="submit" size="sm" disabled={creating || !goal.trim()} className="gap-1.5">
              {creating ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
              <span>إضافة جدولة</span>
            </Button>
          </div>
        </form>

        {/* Active Schedules List */}
        <section aria-label="قائمة الجولات المجدولة" className="space-y-2.5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              <span>جاري تحميل الجولات المجدولة…</span>
            </div>
          ) : schedules.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/80 bg-card/40 py-10 text-center text-xs text-muted-foreground">
              لا توجد جولات مجدولة بعد — اختر قالبًا جاهزًا بالأعلى أو أنشئ جدولة جديدة.
            </div>
          ) : (
            schedules.map((item) => {
              const rowBusy = busyId === item.id;
              return (
                <article
                  key={item.id}
                  className="rounded-xl border border-border/70 bg-card p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-foreground">{item.title}</span>
                        <Badge variant={item.enabled ? "secondary" : "outline"} className="text-[10px]">
                          {item.enabled ? "مفعّل" : "متوقف"}
                        </Badge>
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {formatScheduleCadence(item)}
                        </Badge>
                        {item.lastStatus && (
                          <Badge
                            variant={item.lastStatus === "failed" ? "destructive" : "outline"}
                            className="text-[10px]"
                          >
                            آخر جولة: {item.lastStatus}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">{item.goal}</p>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                        {item.nextRunAt && item.enabled && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3" />
                            التشغيل القادم:{" "}
                            <span className="font-mono tabular-nums">
                              {new Date(item.nextRunAt).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" })}
                            </span>
                          </span>
                        )}
                        {item.lastRoomId && onOpenRoom && (
                          <button
                            type="button"
                            onClick={() => onOpenRoom(item.lastRoomId!)}
                            className="inline-flex items-center gap-1 text-primary hover:underline cursor-pointer"
                          >
                            <ExternalLink className="size-3" />
                            <span>فتح آخر غرفة</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={rowBusy}
                        onClick={() => void handleRunNow(item)}
                        className="h-7 px-2 text-[11px] gap-1"
                      >
                        {rowBusy ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
                        <span>تشغيل الآن</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={rowBusy}
                        onClick={() => void handleToggle(item)}
                        aria-label={item.enabled ? "إيقاف مؤقت" : "تفعيل"}
                        className="h-7 px-2 text-[11px]"
                      >
                        {item.enabled ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={rowBusy}
                        onClick={() => void handleDelete(item)}
                        aria-label="حذف الجدولة"
                        className="h-7 px-2 text-destructive hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
};
