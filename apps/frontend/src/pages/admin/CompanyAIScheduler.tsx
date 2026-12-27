import React, { useEffect, useState } from "react";
import {
  CalendarClock,
  Play,
  Trash2,
  Plus,
  Languages,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Pause,
} from "lucide-react";
import { toast } from "sonner";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

function formatSafeDate(value?: string | null, fallback = "…"): string {
  if (!value) return fallback;
  const trimmed = String(value).trim();
  if (!trimmed || trimmed === "…" || trimmed === "قريباً") return trimmed || fallback;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return trimmed;
  return d.toLocaleString("ar-EG");
}

interface ScheduledJob {
  id: string;
  naturalInput: string;
  cronExpression: string;
  taskType: string;
  enabled: boolean;
  lastRun: string | null;
  lastStatus: "SUCCESS" | "FAILED" | null;
  nextRun: string;
  runCount: number;
}

const EXAMPLE_COMMANDS = [
  "كل يوم جمعة الساعة 10 صباحاً، أرسل عرض الأسبوع للعملاء المميزين",
  "كل ساعة، تحقق من حالة المخزون وأرسل تنبيه إذا انخفض عن 10 قطع",
  "كل يوم الساعة 8 صباحاً، أرسل ملخص الطلبات الجديدة لقناة تلغرام",
];

interface EventTriggerRow {
  id: string;
  taskType: string;
  instruction?: string;
  enabled: boolean;
  lastRunAt?: string | null;
  lastResult?: string | null;
  lastFailed?: boolean;
}

const EVENT_TRIGGER_OPTIONS = [
  { id: "shipment.delayed", label: "تأخر شحنة عن موعدها (ساعة)", defaultThreshold: 72, sample: "افحص الشحنات المتأخرة وافتح تذكرة شحن وجهّز رسالة طمأنة للعميل" },
  { id: "inventory.low_stock", label: "انخفاض مخزون منتج/مقاس (قطعة)", defaultThreshold: 3, sample: "نبّهني بالأصناف القاربة على النفاد واقترح إيقاف إعلانها أو إعادة الطلب" },
  { id: "ads.roas_drop", label: "هبوط عائد الإعلانات ROAS", defaultThreshold: 2, sample: "حلّل الحملة التي هبط أداؤها وجهّز توصية بتعديل الميزانية" },
  { id: "competitor.price_changed", label: "تغيّر سعر أو صفحة منافس (%)", defaultThreshold: 5, sample: "قارن تغيّر سعر المنافس بمنتجاتنا واقترح ردًا تسعيريًا" },
  { id: "return.high_value", label: "مرتجع بقيمة مرتفعة (ج.م)", defaultThreshold: 1000, sample: "راجع سبب المرتجع وتواصل مع شركة الشحن" },
  { id: "order.unconfirmed_timeout", label: "طلب غير مؤكد منذ مدة (ساعة)", defaultThreshold: 24, sample: "جهّز رسالة متابعة لطيفة لتأكيد الطلب" },
];

export default function CompanyAIScheduler() {
  const [jobs, setJobs] = useState<ScheduledJob[]>([]);
  const [eventTriggers, setEventTriggers] = useState<EventTriggerRow[]>([]);
  const [evtType, setEvtType] = useState(EVENT_TRIGGER_OPTIONS[0].id);
  const [evtThreshold, setEvtThreshold] = useState(String(EVENT_TRIGGER_OPTIONS[0].defaultThreshold));
  const [evtInstruction, setEvtInstruction] = useState(EVENT_TRIGGER_OPTIONS[0].sample);
  const [creatingEvt, setCreatingEvt] = useState(false);
  const [naturalInput, setNaturalInput] = useState("");
  const [parsedCron, setParsedCron] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchEventTriggers = async () => {
    try {
      const response = await fetch(buildApiUrl("agent/schedules"), {
        headers: tokenManager.createAuthHeaders(),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && Array.isArray(data?.schedules)) {
        setEventTriggers(data.schedules.filter((s: any) => s.source === "event"));
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchJobs();
    void fetchEventTriggers();
  }, []);

  const handleCreateEventTrigger = async () => {
    if (!evtInstruction.trim()) {
      toast.error("اكتب المطلوب من الوكيل تنفيذه");
      return;
    }
    setCreatingEvt(true);
    try {
      const res = await fetch(buildApiUrl("agent/schedules"), {
        method: "POST",
        headers: tokenManager.createAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          scheduleType: "EVENT",
          eventType: evtType,
          threshold: evtThreshold.trim() ? Number(evtThreshold) : undefined,
          instruction: evtInstruction.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        toast.error(data.error || "تعذر إنشاء أتمتة الحدث");
        return;
      }
      toast.success("تم تفعيل أتمتة الحدث بنجاح");
      await fetchEventTriggers();
    } finally {
      setCreatingEvt(false);
    }
  };

  const handleToggleEventTrigger = async (row: EventTriggerRow) => {
    const res = await fetch(buildApiUrl(`agent/schedules/event/${row.id}`), {
      method: "PATCH",
      headers: tokenManager.createAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ enabled: !row.enabled }),
    });
    if (res.ok) {
      setEventTriggers((prev) => prev.map((it) => (it.id === row.id ? { ...it, enabled: !row.enabled } : it)));
    }
  };

  const handleRunEventTrigger = async (row: EventTriggerRow) => {
    const res = await fetch(buildApiUrl(`agent/schedules/event/${row.id}/run`), {
      method: "POST",
      headers: tokenManager.createAuthHeaders(),
    });
    if (res.ok) {
      toast.success("تم تشغيل الوكيل لفحص الحدث الآن");
      setTimeout(() => void fetchEventTriggers(), 2500);
    } else {
      toast.error("تعذر تشغيل الحدث (تأكد أنه مفعّل)");
    }
  };

  const normalizeJob = (job: any): ScheduledJob => ({
    id: String(job.id),
    naturalInput: String(job.description || job.naturalInput || job.parsedDescription || ""),
    cronExpression: String(job.cronExpression || job.cron || "…"),
    taskType: String(job.taskType || "GENERAL"),
    enabled: job.status !== "CANCELLED",
    lastRun: job.lastRun || null,
    lastStatus: job.lastStatus || null,
    nextRun: job.nextRun || "…",
    runCount: Number(job.runCount || 0),
  });

  const fetchJobs = async () => {
    try {
      const response = await fetch(buildApiUrl("agent/scheduler/jobs"), {
        headers: tokenManager.createAuthHeaders(),
      });
      if (!response.ok) throw new Error("Failed to load scheduled jobs");
      const data = await response.json();
      setJobs(Array.isArray(data?.jobs) ? data.jobs.map(normalizeJob) : []);
    } catch (err) {
      console.warn("Agent scheduler API offline.", err);
      setError("تعذر تحميل المهام المجدولة من الخادم.");
    }
  };

  const handleParseAndSchedule = async () => {
    if (!naturalInput.trim()) {
      setError("يرجى كتابة أمر الجدولة باللغة الطبيعية.");
      return;
    }

    setIsParsing(true);
    setError(null);

    try {
      const response = await fetch(buildApiUrl("agent/scheduler/jobs"), {
        method: "POST",
        headers: tokenManager.createAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          description: naturalInput.trim(),
          taskType: "CUSTOM_NL_TASK",
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Failed to schedule job");

      const scheduledJob = normalizeJob(data.job);
      setParsedCron(scheduledJob.cronExpression);
      setJobs((prev) => [scheduledJob, ...prev]);
      setNaturalInput("");
      setSuccess("تم ترجمة الأمر اللغوي بنجاح وجدولة المهمة.");
    } catch (err) {
      setError("فشل تحليل أو جدولة الأمر اللغوي.");
    } finally {
      setIsParsing(false);
      setTimeout(() => setSuccess(null), 4000);
    }
  };

  const handleToggleJob = async (id: string) => {
    const job = jobs.find((item) => item.id === id);
    if (!job) return;
    if (!job.enabled) {
      setError("لإعادة تفعيل مهمة ملغاة، أنشئها مرة أخرى من الأمر اللغوي.");
      return;
    }

    await handleDeleteJob(id, false);
  };

  const handleDeleteJob = async (id: string, removeFromList = true) => {
    try {
      const response = await fetch(buildApiUrl(`agent/scheduler/jobs/${id}`), {
        method: "DELETE",
        headers: tokenManager.createAuthHeaders(),
      });
      if (!response.ok) throw new Error("Failed to cancel job");
      setJobs((prev) =>
        removeFromList
          ? prev.filter((job) => job.id !== id)
          : prev.map((job) => (job.id === id ? { ...job, enabled: false, nextRun: "…" } : job))
      );
      setSuccess(removeFromList ? "تم حذف المهمة المجدولة بنجاح." : "تم تعطيل المهمة المجدولة.");
    } catch (err) {
      setError("فشل حذف أو تعطيل المهمة المجدولة.");
    } finally {
      setTimeout(() => setSuccess(null), 3000);
    }
  };

  const handleRunNow = async (id: string) => {
    try {
      const response = await fetch(buildApiUrl(`agent/scheduler/jobs/${id}/run`), {
        method: "POST",
        headers: tokenManager.createAuthHeaders(),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Failed to run job");
      const executionStatus: ScheduledJob["lastStatus"] =
        data.execution?.status === "FAILED" ? "FAILED" : "SUCCESS";
      setJobs((prev) =>
        prev.map((job) =>
          job.id === id
            ? { ...job, lastRun: new Date().toISOString(), lastStatus: executionStatus, runCount: job.runCount + 1 }
            : job
        )
      );
      setSuccess("تم إطلاق تنفيذ يدوي فوري للمهمة بنجاح!");
    } catch (err) {
      setError("فشل التشغيل اليدوي للمهمة.");
    } finally {
      setTimeout(() => setSuccess(null), 3000);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 md:p-8" dir="rtl">
      {/* Header */}
      <div className="mb-8">
        <h1 className="mb-2 text-3xl font-bold text-primary" style={{ fontFamily: "Cairo, sans-serif" }}>
          📅 الجدولة التلقائية باللغة الطبيعية (NL Cron Scheduler)
        </h1>
        <p className="text-muted-foreground" style={{ fontFamily: "Cairo, sans-serif" }}>
          اكتب أمرك باللغة العربية وسيقوم النظام بترجمته لمهمة دورية مجدولة تعمل تلقائياً.
        </p>
      </div>

      {/* Notifications */}
      {success && (
        <div className="mb-4 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success" style={{ fontFamily: "Cairo, sans-serif" }}>
          {success}
        </div>
      )}
      {error && (
        <div
          className="mb-4 flex items-center justify-between rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          style={{ fontFamily: "Cairo, sans-serif" }}
          role="alert"
        >
          <span>{error}</span>
          <Button variant="ghost" size="icon-xs" onClick={() => setError(null)}>
            <Trash2 className="size-3" />
          </Button>
        </div>
      )}

      {/* Smart Input Section */}
      <Card
        className="mb-8 overflow-visible"
        style={{
          borderRadius: 16,
          boxShadow: "0 8px 30px rgba(0,0,0,0.06)",
          border: "1px solid rgba(79, 70, 229, 0.15)",
        }}
      >
        <CardContent className="p-6 md:p-8">
          <h2 className="mb-4 text-lg font-bold" style={{ fontFamily: "Cairo, sans-serif" }}>
            ✨ اكتب أمر الجدولة باللغة العربية البسيطة:
          </h2>

          <Textarea
            rows={3}
            value={naturalInput}
            onChange={(e) => setNaturalInput(e.target.value)}
            placeholder={'مثال: "كل يوم ثلاثاء الساعة 6 مساءً، أرسل رسالة واتساب للعملاء الذين تركوا سلاتهم فارغة اليوم"'}
            className="mb-4 text-base"
            style={{ fontFamily: "Cairo, sans-serif", borderRadius: 8 }}
            dir="rtl"
          />

          <div className="flex flex-wrap items-center justify-between gap-4">
            <Button
              variant="default"
              onClick={handleParseAndSchedule}
              disabled={isParsing || !naturalInput.trim()}
              className="rounded-lg px-8 py-3 shadow-md"
              style={{ fontFamily: "Cairo, sans-serif" }}
            >
              {isParsing ? (
                <LoadingSpinner size="sm" color="white" className="ms-2" />
              ) : (
                <Languages className="ms-2 size-4" />
              )}
              {isParsing ? "جارٍ الترجمة والتحليل..." : "ترجمة وجدولة المهمة"}
            </Button>

            {parsedCron && (
              <Badge variant="outline" className="font-mono text-sm">
                <CalendarClock className="ms-1 size-3.5" />
                {`Cron: ${parsedCron}`}
              </Badge>
            )}
          </div>

          <Separator className="my-6" />

          <span className="mb-2 block text-xs text-muted-foreground" style={{ fontFamily: "Cairo, sans-serif" }}>
            💡 أمثلة سريعة (اضغط للنسخ):
          </span>
          <div className="flex flex-wrap gap-2">
            {EXAMPLE_COMMANDS.map((cmd, i) => (
              <Badge
                key={i}
                variant="outline"
                className="cursor-pointer text-xs hover:bg-primary/5"
                style={{ fontFamily: "Cairo, sans-serif" }}
                onClick={() => setNaturalInput(cmd)}
              >
                {cmd.length > 60 ? cmd.slice(0, 60) + "..." : cmd}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Active Jobs Table */}
      <h2 className="mb-4 text-lg font-bold" style={{ fontFamily: "Cairo, sans-serif" }}>
        📋 المهام المجدولة النشطة ({jobs.length} مهمة)
      </h2>

      <div className="overflow-hidden rounded-xl border" style={{ boxShadow: "0 4px 20px rgba(0,0,0,0.04)" }}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="font-bold" style={{ fontFamily: "Cairo, sans-serif" }}>الأمر اللغوي</TableHead>
                <TableHead className="font-bold" style={{ fontFamily: "Cairo, sans-serif" }}>Cron Expression</TableHead>
                <TableHead className="font-bold" style={{ fontFamily: "Cairo, sans-serif" }}>آخر تشغيل</TableHead>
                <TableHead className="font-bold" style={{ fontFamily: "Cairo, sans-serif" }}>النتيجة</TableHead>
                <TableHead className="font-bold" style={{ fontFamily: "Cairo, sans-serif" }}>التشغيل التالي</TableHead>
                <TableHead className="text-center font-bold" style={{ fontFamily: "Cairo, sans-serif" }}>عدد التشغيلات</TableHead>
                <TableHead className="font-bold" style={{ fontFamily: "Cairo, sans-serif" }}>حالة</TableHead>
                <TableHead className="font-bold" style={{ fontFamily: "Cairo, sans-serif" }}>إجراءات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobs.map((job) => (
                <TableRow
                  key={job.id}
                  className={cn(
                    "transition-opacity",
                    !job.enabled && "opacity-50",
                  )}
                >
                  <TableCell
                    className="max-w-[300px] overflow-hidden text-ellipsis"
                    style={{ fontFamily: "Cairo, sans-serif" }}
                  >
                    {job.naturalInput}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-mono text-xs">{job.cronExpression}</Badge>
                  </TableCell>
                  <TableCell className="text-sm" style={{ fontFamily: "Cairo, sans-serif" }}>
                    {formatSafeDate(job.lastRun, "…")}
                  </TableCell>
                  <TableCell>
                    {job.lastStatus === "SUCCESS" && (
                      <Badge variant="outline" className="text-success">
                        <CheckCircle2 className="ms-1 size-3" />
                        نجح
                      </Badge>
                    )}
                    {job.lastStatus === "FAILED" && (
                      <Badge variant="outline" className="text-destructive">
                        <AlertCircle className="ms-1 size-3" />
                        فشل
                      </Badge>
                    )}
                    {!job.lastStatus && (
                      <span className="text-xs text-muted-foreground/50">-</span>
                    )}
                  </TableCell>
                  <TableCell className="text-sm" style={{ fontFamily: "Cairo, sans-serif" }}>
                    {formatSafeDate(job.nextRun, "…")}
                  </TableCell>
                  <TableCell className="text-center font-bold">{job.runCount}</TableCell>
                  <TableCell>
                    <Switch
                      size="sm"
                      checked={job.enabled}
                      onCheckedChange={() => handleToggleJob(job.id)}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleRunNow(job.id)}
                        disabled={!job.enabled}
                      >
                        <Play className="size-4 text-primary" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleDeleteJob(job.id)}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Event-Driven Triggers (v3.2.0 Web Parity with Desktop) */}
      <Card className="mt-8">
        <CardContent className="p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold" style={{ fontFamily: "Cairo, sans-serif" }}>
              ⚡ الأتمتة بالأحداث (Event-Driven Triggers)
            </h2>
            <p className="text-xs text-muted-foreground">
              شغّل الوكيل تلقائيًا فور وقوع حدث حقيقي (تغيّر سعر منافس، تأخر شحنة، انخفاض مخزون، هبوط ROAS).
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <select
              value={evtType}
              onChange={(e) => {
                const next = EVENT_TRIGGER_OPTIONS.find((o) => o.id === e.target.value);
                setEvtType(e.target.value);
                if (next) {
                  setEvtThreshold(String(next.defaultThreshold));
                  setEvtInstruction(next.sample);
                }
              }}
              className="rounded-lg border border-border/70 bg-card px-3 py-2 text-xs text-foreground"
            >
              {EVENT_TRIGGER_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
            <Input
              type="number"
              value={evtThreshold}
              onChange={(e) => setEvtThreshold(e.target.value)}
              placeholder="العتبة الرقمية"
            />
            <Button onClick={() => void handleCreateEventTrigger()} disabled={creatingEvt}>
              <Plus className="ms-1 size-4" />
              {creatingEvt ? "جارٍ الحفظ..." : "إضافة أتمتة حدث"}
            </Button>
          </div>
          <Textarea
            rows={2}
            value={evtInstruction}
            onChange={(e) => setEvtInstruction(e.target.value)}
            placeholder="ما المطلوب من الوكيل تنفيذه عند وقوع هذا الحدث؟"
          />
          {eventTriggers.length > 0 && (
            <ul className="divide-y divide-border/60 rounded-lg border border-border/70">
              {eventTriggers.map((tr) => (
                <li key={tr.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-foreground">{EVENT_TRIGGER_OPTIONS.find((o) => o.id === tr.taskType)?.label || tr.taskType}</p>
                    {tr.instruction && <p className="text-muted-foreground">{tr.instruction}</p>}
                    {tr.lastResult && <p className="mt-0.5 text-[11px] text-primary">آخر نتيجة: {tr.lastResult.slice(0, 140)}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Switch size="sm" checked={tr.enabled} onCheckedChange={() => void handleToggleEventTrigger(tr)} />
                    <Button variant="ghost" size="icon-sm" disabled={!tr.enabled} onClick={() => void handleRunEventTrigger(tr)}>
                      <Play className="size-4 text-primary" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
