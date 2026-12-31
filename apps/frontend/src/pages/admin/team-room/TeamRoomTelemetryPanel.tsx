import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Coins,
  Copy,
  GitBranch,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fetchTeamTelemetry } from "./teamRoomApi";
import type { TeamRoomTelemetrySummary } from "./types";

interface TeamRoomTelemetryPanelProps {
  companyIdOverride?: string | null;
  allowPlatformScope?: boolean;
  onOpenRoom?: (roomId: string) => void;
}

export const TeamRoomTelemetryPanel: React.FC<TeamRoomTelemetryPanelProps> = ({
  companyIdOverride = null,
  allowPlatformScope = false,
  onOpenRoom,
}) => {
  const [days, setDays] = useState<number>(30);
  const [scope, setScope] = useState<"company" | "all">(allowPlatformScope ? "all" : "company");
  const [data, setData] = useState<TeamRoomTelemetrySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const summary = await fetchTeamTelemetry(
        { days, scope: allowPlatformScope ? scope : "company", limit: 30 },
        companyIdOverride,
      );
      setData(summary);
    } catch (err: any) {
      setError(err?.message || "تعذر تحميل بيانات القياس");
    } finally {
      setLoading(false);
    }
  }, [days, scope, allowPlatformScope, companyIdOverride]);

  useEffect(() => {
    void load();
  }, [load]);

  const copyTrace = async (traceId: string) => {
    try {
      await navigator.clipboard.writeText(traceId);
      toast.success("تم نسخ معرّف التتبع");
    } catch {
      // ignore
    }
  };

  return (
    <div className="h-full overflow-y-auto px-3 py-4 sm:px-6" dir="rtl">
      <div className="mx-auto max-w-6xl space-y-4">
        {/* Controls Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="size-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">قياس أداء وتكلفة غرفة الفريق</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {allowPlatformScope && (
              <div className="inline-flex rounded-lg border border-border/80 bg-muted/40 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className={cn(
                    "rounded-md px-2.5 py-1 cursor-pointer transition-colors",
                    scope === "all" ? "bg-card font-semibold text-foreground shadow-xs" : "text-muted-foreground",
                  )}
                >
                  كل المنصة
                </button>
                <button
                  type="button"
                  onClick={() => setScope("company")}
                  className={cn(
                    "rounded-md px-2.5 py-1 cursor-pointer transition-colors",
                    scope === "company" ? "bg-card font-semibold text-foreground shadow-xs" : "text-muted-foreground",
                  )}
                >
                  الشركة المختارة
                </button>
              </div>
            )}

            <div className="inline-flex rounded-lg border border-border/80 bg-muted/40 p-0.5 text-xs">
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={cn(
                    "rounded-md px-2 py-1 font-mono tabular-nums cursor-pointer transition-colors",
                    days === d ? "bg-card font-semibold text-foreground shadow-xs" : "text-muted-foreground",
                  )}
                >
                  {d}d
                </button>
              ))}
            </div>

            <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => void load()} className="h-8 gap-1 text-xs">
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
              <span>تحديث</span>
            </Button>
          </div>
        </div>

        {error && (
          <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
            <AlertTriangle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span>جاري تجميع قياسات غرفة الفريق…</span>
          </div>
        ) : data ? (
          <>
            {/* Single-Surface Hairline KPI Strip */}
            <div className="grid grid-cols-2 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-border/70 rounded-xl border border-border/70 bg-card md:grid-cols-4">
              <div className="p-3.5 space-y-1">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <CheckCircle2 className="size-3.5 text-primary" />
                  <span>إجمالي الجولات</span>
                </p>
                <p className="font-mono text-xl font-bold tabular-nums text-foreground" dir="ltr">
                  {data.totals.totalRuns.toLocaleString("en-US")}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  مكتمل {data.totals.completed} · متوقف للاعتماد {data.totals.awaitingApproval} · فشل {data.totals.failed}
                </p>
              </div>

              <div className="p-3.5 space-y-1">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Activity className="size-3.5 text-primary" />
                  <span>إجمالي التوكنز</span>
                </p>
                <p className="font-mono text-xl font-bold tabular-nums text-foreground" dir="ltr">
                  {data.totals.totalTokens.toLocaleString("en-US")}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  المتوسط/جولة:{" "}
                  <span className="font-mono tabular-nums">{data.totals.avgTokensPerRun.toLocaleString("en-US")}</span>
                </p>
              </div>

              <div className="p-3.5 space-y-1">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Coins className="size-3.5 text-primary" />
                  <span>التكلفة التقديرية</span>
                </p>
                <p className="font-mono text-xl font-bold tabular-nums text-foreground" dir="ltr">
                  ${data.totals.estimatedCostUsd.toFixed(4)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  تجاوز الميزانية: <span className="font-mono tabular-nums">{data.totals.budgetExceededCount}</span>
                </p>
              </div>

              <div className="p-3.5 space-y-1">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <ShieldCheck className="size-3.5 text-primary" />
                  <span>الاعتمادات والتحقق</span>
                </p>
                <p className="font-mono text-xl font-bold tabular-nums text-foreground" dir="ltr">
                  {data.totals.approvedDrafts} / {data.totals.totalDrafts}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  تحقق تعارضات: {data.totals.verificationRounds} · إيقاف مبكر: {data.byWaveAction.halt_early}
                </p>
              </div>
            </div>

            {/* Effort & Adaptive Decisions Breakdown */}
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-border/70 bg-card p-3.5 space-y-2">
                <p className="text-xs font-semibold text-foreground">توزيع مستويات الجهد</p>
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="outline" className="gap-1.5">
                    <span>سريع</span>
                    <span className="font-mono tabular-nums font-semibold">{data.byEffort.fast}</span>
                  </Badge>
                  <Badge variant="outline" className="gap-1.5">
                    <span>قياسي</span>
                    <span className="font-mono tabular-nums font-semibold">{data.byEffort.standard}</span>
                  </Badge>
                  <Badge variant="outline" className="gap-1.5">
                    <span>عميق</span>
                    <span className="font-mono tabular-nums font-semibold">{data.byEffort.deep}</span>
                  </Badge>
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-card p-3.5 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <GitBranch className="size-3.5 text-primary" />
                  <span>قرارات التخطيط التكيّفي بين الموجات</span>
                </p>
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="secondary" className="gap-1">
                    <span>إيقاف مبكر</span>
                    <span className="font-mono tabular-nums">{data.byWaveAction.halt_early}</span>
                  </Badge>
                  <Badge variant="secondary" className="gap-1">
                    <span>تعديل موجة</span>
                    <span className="font-mono tabular-nums">{data.byWaveAction.adjust}</span>
                  </Badge>
                  <Badge variant="secondary" className="gap-1">
                    <span>إضافة وكيل</span>
                    <span className="font-mono tabular-nums">{data.byWaveAction.spawn_agent}</span>
                  </Badge>
                  <Badge variant="secondary" className="gap-1">
                    <span>تحقق تعارض</span>
                    <span className="font-mono tabular-nums">{data.byWaveAction.peer_verify}</span>
                  </Badge>
                  <Badge variant="secondary" className="gap-1">
                    <span>توقف للاعتماد</span>
                    <span className="font-mono tabular-nums">{data.byWaveAction.checkpoint_pause}</span>
                  </Badge>
                </div>
              </div>
            </div>

            {/* Recent Runs Table */}
            <div className="rounded-xl border border-border/70 bg-card overflow-hidden">
              <div className="border-b border-border/60 px-4 py-2.5 text-xs font-semibold text-foreground">
                أحدث الجولات ({data.recentRuns.length})
              </div>
              {data.recentRuns.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">
                  لا توجد جولات مسجّلة خلال آخر {data.days} يومًا.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-border/60 bg-muted/30 text-[11px] text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-start font-medium">الهدف</th>
                        <th className="px-3 py-2 text-start font-medium">الحالة</th>
                        <th className="px-3 py-2 text-start font-medium">الجهد</th>
                        <th className="px-3 py-2 text-start font-medium">التوكنز</th>
                        <th className="px-3 py-2 text-start font-medium">التكلفة</th>
                        <th className="px-3 py-2 text-start font-medium">Trace ID</th>
                        {onOpenRoom && <th className="px-3 py-2 text-end font-medium">إجراء</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {data.recentRuns.map((run) => (
                        <tr key={run.id} className="hover:bg-muted/20">
                          <td className="max-w-[260px] truncate px-3 py-2 font-medium text-foreground">
                            {run.goal}
                          </td>
                          <td className="px-3 py-2">
                            <Badge
                              variant={run.status === "failed" ? "destructive" : run.status === "completed" ? "secondary" : "outline"}
                              className="text-[10px]"
                            >
                              {run.status}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">{run.effort}</td>
                          <td className="px-3 py-2 font-mono tabular-nums" dir="ltr">
                            {run.totalTokens.toLocaleString("en-US")}
                            {run.budgetExceeded && <span className="text-destructive ms-1">!</span>}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums" dir="ltr">
                            ${run.estimatedCostUsd.toFixed(4)}
                          </td>
                          <td className="px-3 py-2">
                            {run.traceId ? (
                              <button
                                type="button"
                                onClick={() => void copyTrace(run.traceId!)}
                                className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
                                dir="ltr"
                              >
                                <Copy className="size-2.5" />
                                <span>{run.traceId.slice(0, 16)}</span>
                              </button>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          {onOpenRoom && (
                            <td className="px-3 py-2 text-end">
                              <button
                                type="button"
                                onClick={() => onOpenRoom(run.roomId)}
                                className="text-primary hover:underline cursor-pointer"
                              >
                                فتح
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};
