import { ArrowDown, BookOpen, CheckCircle2, GraduationCap, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { asNumber, asPercentLabel, asPercentValue } from "./labels";
import { BandHeader, HAIRLINE_GRID, StatCell } from "./primitives";

const L = (isEn: boolean, ar: string, en: string) => (isEn ? en : ar);

type Stage = { key: string; label: string; value: number; rate: number | null; Icon: LucideIcon };

function Connector({ rate, weakest, isEn }: { rate: number; weakest: boolean; isEn: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center gap-1.5 ps-5",
        weakest ? "text-persimmon" : "text-muted-foreground",
      )}
      title={L(isEn, "نسبة التحويل من المرحلة السابقة", "Conversion from the previous stage")}
    >
      <ArrowDown className="size-3 shrink-0" strokeWidth={2.5} />
      <span className="font-mono text-[11px] font-semibold tabular-nums">{asPercentLabel(rate)}</span>
      {weakest ? (
        <span className="text-[10px] font-medium">{L(isEn, "أضعف مرحلة", "weakest step")}</span>
      ) : null}
    </div>
  );
}

function Track({ stages, isEn, compact }: { stages: Stage[]; isEn: boolean; compact?: boolean }) {
  const firstValue = stages[0]?.value ?? 0;
  const base = Math.max(firstValue, 1);
  const rated = stages.filter((stage) => stage.rate !== null);
  const weakestKey =
    !compact && firstValue > 0 && rated.length > 1
      ? rated.reduce((worst, stage) => ((stage.rate as number) < (worst.rate as number) ? stage : worst)).key
      : null;

  return (
    <div className={cn("flex flex-col", compact ? "gap-0" : "gap-0.5")}>
      {stages.map((stage) => {
        const pct = Math.min(100, Math.max(stage.value > 0 ? 1.5 : 0, (stage.value / base) * 100));
        const weakest = stage.key === weakestKey;
        const StageIcon = stage.Icon;
        return (
          <div key={stage.key} className="py-1.5">
            {stage.rate !== null ? <Connector rate={stage.rate} weakest={weakest} isEn={isEn} /> : null}
            <div className="mt-0.5 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-1.5">
                {compact ? null : <StageIcon className="size-3.5 shrink-0 text-muted-foreground" />}
                <span className={cn("truncate text-foreground", compact ? "text-[11px]" : "text-xs font-medium")}>
                  {stage.label}
                </span>
              </div>
              <span
                className={cn(
                  "shrink-0 font-mono font-bold tabular-nums text-foreground",
                  compact ? "text-xs" : "text-sm",
                )}
              >
                {stage.value}
              </span>
            </div>
            <div className={cn("mt-1 overflow-hidden rounded-full bg-muted/70", compact ? "h-1.5" : "h-2")}>
              <div
                className="h-full rounded-full bg-petrol transition-[width] duration-500 ease-out"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function FunnelView({ funnel, isEn }: { funnel: any; isEn: boolean }) {
  const f = funnel?.funnel ?? {};
  const c = funnel?.conversion ?? {};
  const repeat = funnel?.repeat ?? {};

  const customers = asNumber(f.totalCustomers);
  const students = asNumber(f.totalStudents);
  const enrollments = asNumber(f.totalEnrollments);

  const stages: Stage[] = [
    { key: "customers", label: L(isEn, "العملاء", "Customers"), value: customers, rate: null, Icon: Users },
    {
      key: "students",
      label: L(isEn, "الطلاب المسجلين", "Registered students"),
      value: students,
      rate: asPercentValue(c.customersToStudents),
      Icon: GraduationCap,
    },
    {
      key: "enrollments",
      label: L(isEn, "الباقات والتسجيلات", "Packages & enrollments"),
      value: enrollments,
      rate: asPercentValue(c.studentsToEnrollments),
      Icon: BookOpen,
    },
  ];

  const demoStages: Stage[] = [
    {
      key: "demoLeads",
      label: L(isEn, "مسجلو الديمو داي", "Demo day leads"),
      value: asNumber(f.totalDemoAttendees),
      rate: null,
      Icon: Users,
    },
    {
      key: "demoAttended",
      label: L(isEn, "الحضور الفعلي", "Attended"),
      value: asNumber(f.attendedDemoAttendees),
      rate: asPercentValue(c.demoAttendanceRate),
      Icon: CheckCircle2,
    },
    {
      key: "demoConverted",
      label: L(isEn, "تحولوا لاشتراك", "Converted"),
      value: asNumber(f.convertedDemoAttendees),
      rate: asPercentValue(c.demoConversionRate),
      Icon: GraduationCap,
    },
  ];

  const overallRate = customers > 0 ? (enrollments / customers) * 100 : 0;

  return (
    <>
      <BandHeader
        title={<span className="text-petrol">{L(isEn, "مسار التحويل", "Conversion funnel")}</span>}
        trailing={
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {L(isEn, "تحويل كلي", "total")}{" "}
            <span className="font-bold text-foreground">{overallRate.toFixed(1)}%</span>
          </span>
        }
      />
      <div className="px-3 py-2 sm:px-4">
        <Track stages={stages} isEn={isEn} />
      </div>

      <div className={cn(HAIRLINE_GRID, "grid-cols-1 lg:grid-cols-2 border-t border-border/70")}>
        <div className="bg-card">
          <BandHeader title={L(isEn, "الديمو داي", "Demo day")} className="py-2" />
          <div className="px-3 py-2 sm:px-4">
            <Track stages={demoStages} isEn={isEn} compact />
          </div>
        </div>

        <div className={cn("bg-card")}>
          <BandHeader title={L(isEn, "تشغيل الحصص والولاء", "Sessions & loyalty")} className="py-2" />
          <div className={cn(HAIRLINE_GRID, "grid-cols-2")}>
            <StatCell
              label={L(isEn, "إنجاز الحصص", "Completion")}
              value={asPercentLabel(c.completionRate)}
            />
            <StatCell label={L(isEn, "حصص مجدولة", "Scheduled")} value={asNumber(f.scheduledSessions)} />
            <StatCell label={L(isEn, "حصص مؤكدة", "Confirmed")} value={asNumber(f.confirmedSessions)} />
            <StatCell
              label={L(isEn, "طلاب باشتراكات متعددة", "Repeat students")}
              value={asNumber(repeat.studentsWithMultipleEnrollments)}
            />
          </div>
        </div>
      </div>
    </>
  );
}
