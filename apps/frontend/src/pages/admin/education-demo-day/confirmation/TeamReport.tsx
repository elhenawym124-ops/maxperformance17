import { useEffect, useState } from "react";
import { Skeleton } from "../../../../components/ui/skeleton";
import { fetchConfirmationStats } from "./api";
import type { ConfirmationStatsResponse } from "./types";
import { errorMessage } from "./format";
import { formatWaitDuration, addCairoDays, cairoDateKey } from "./time";

type RangeKey = "today" | "7" | "30" | "custom";

function rangeFor(key: RangeKey, customStart: string, customEnd: string): { start: string; end: string } {
  const today = cairoDateKey(new Date());
  if (key === "today") return { start: today, end: today };
  if (key === "7") return { start: addCairoDays(today, -6), end: today };
  if (key === "30") return { start: addCairoDays(today, -29), end: today };
  return { start: customStart, end: customEnd };
}

function averageText(value: number | null, isEn: boolean): string {
  return value === null || value === undefined ? "—" : formatWaitDuration(Math.round(value) * 60000, isEn);
}

export function TeamReport({ isEn }: { isEn: boolean }) {
  const [range, setRange] = useState<RangeKey>("today");
  const [customStart, setCustomStart] = useState(cairoDateKey(new Date()));
  const [customEnd, setCustomEnd] = useState(cairoDateKey(new Date()));
  const [stats, setStats] = useState<ConfirmationStatsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const { start, end } = rangeFor(range, customStart, customEnd);
    if (!start || !end) return;
    let alive = true;
    setLoading(true);
    setError(null);
    fetchConfirmationStats(start, end)
      .then((result) => {
        if (!alive) return;
        setStats(result);
      })
      .catch((err) => {
        if (!alive) return;
        setError(errorMessage(err, isEn ? "Could not load the team report" : "فشل جلب تقرير الفريق"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [range, customStart, customEnd, isEn]);

  const ranges: Array<{ key: RangeKey; ar: string; en: string }> = [
    { key: "today", ar: "اليوم", en: "Today" },
    { key: "7", ar: "7 أيام", en: "7 days" },
    { key: "30", ar: "30 يوم", en: "30 days" },
    { key: "custom", ar: "مخصص", en: "Custom" },
  ];

  const totals = stats?.totals;

  return (
    <div className="flex flex-col gap-3 border-b border-border/70 px-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        {ranges.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={range === item.key}
            onClick={() => setRange(item.key)}
            className={`inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              range === item.key
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border/70 bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {isEn ? item.en : item.ar}
          </button>
        ))}
        {range === "custom" ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={customStart}
              onChange={(event) => setCustomStart(event.target.value)}
              aria-label={isEn ? "Start date" : "تاريخ البداية"}
              className="h-8 rounded-lg border border-border/70 bg-card px-2 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
            <input
              type="date"
              value={customEnd}
              onChange={(event) => setCustomEnd(event.target.value)}
              aria-label={isEn ? "End date" : "تاريخ النهاية"}
              className="h-8 rounded-lg border border-border/70 bg-card px-2 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </div>
        ) : null}
      </div>

      {loading && !stats ? (
        <Skeleton className="h-6 w-full max-w-md" />
      ) : error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : totals ? (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 overflow-x-auto scrollbar-none text-xs">
            <span className="text-muted-foreground">
              {isEn ? "Assigned " : "استلم "}
              <b className="font-mono tabular-nums text-foreground">{totals.assigned}</b>
            </span>
            <span className="text-muted-foreground">
              {isEn ? "Contacted " : "تم التواصل "}
              <b className="font-mono tabular-nums text-foreground">{totals.contacted}</b>
            </span>
            <span className="text-muted-foreground">
              {isEn ? "Confirmed " : "مؤكد "}
              <b className="font-mono tabular-nums text-foreground">{totals.confirmed}</b>
            </span>
            <span className="text-muted-foreground">
              {isEn ? "Converted " : "اشترك "}
              <b className="font-mono tabular-nums text-foreground">{totals.converted}</b>
            </span>
            <span className="text-muted-foreground">
              {isEn ? "Conversion " : "نسبة الاشتراك "}
              <b className="font-mono tabular-nums text-foreground">{totals.conversionRate}%</b>
            </span>
            <span className="text-muted-foreground">
              {isEn ? "Avg first contact " : "متوسط أول تواصل "}
              <b className="tabular-nums text-foreground">
                {averageText(totals.avgSpeedToLeadMinutes, isEn)}
              </b>
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-start" dir={isEn ? "ltr" : "rtl"}>
              <thead>
                <tr className="border-b border-border/70 text-[11px] font-semibold text-muted-foreground">
                  <th className="px-2 py-2 text-start">{isEn ? "Employee" : "الموظف"}</th>
                  <th className="px-2 py-2 text-start">{isEn ? "Assigned" : "استلم"}</th>
                  <th className="px-2 py-2 text-start">{isEn ? "Contacted" : "تم التواصل"}</th>
                  <th className="px-2 py-2 text-start">{isEn ? "Confirmed" : "مؤكد"}</th>
                  <th className="px-2 py-2 text-start">{isEn ? "Converted" : "اشترك"}</th>
                  <th className="px-2 py-2 text-start">{isEn ? "Conversion %" : "نسبة الاشتراك"}</th>
                  <th className="px-2 py-2 text-start">{isEn ? "Avg speed" : "أول تواصل"}</th>
                </tr>
              </thead>
              <tbody>
                {(stats.employees || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-2 py-3 text-xs text-muted-foreground">
                      {isEn ? "No employee data in this range" : "لا توجد بيانات موظفين في هذه الفترة"}
                    </td>
                  </tr>
                ) : (
                  (stats.employees || []).map((employee) => (
                    <tr key={employee.userId} className="border-b border-border/70 last:border-b-0">
                      <td className="px-2 py-2 text-xs font-medium text-foreground">{employee.name}</td>
                      <td className="px-2 py-2 text-start font-mono tabular-nums text-xs text-foreground">{employee.assigned}</td>
                      <td className="px-2 py-2 text-start font-mono tabular-nums text-xs text-foreground">{employee.contacted}</td>
                      <td className="px-2 py-2 text-start font-mono tabular-nums text-xs text-foreground">{employee.confirmed}</td>
                      <td className="px-2 py-2 text-start font-mono tabular-nums text-xs text-foreground">{employee.converted}</td>
                      <td className="px-2 py-2 text-start font-mono tabular-nums text-xs text-foreground">{employee.conversionRate}%</td>
                      <td className="px-2 py-2 text-start tabular-nums text-xs text-foreground">
                        {averageText(employee.avgSpeedToLeadMinutes, isEn)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
