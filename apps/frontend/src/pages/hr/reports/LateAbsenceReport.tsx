import React from "react";
import {
  CsvRows,
  MonthlyReport,
  Row,
  Section,
  Stat,
  StatGrid,
  percentOf,
} from "./MonthlyReport";

interface LateAbsenceEmployee {
  id: string;
  name: string;
  department: string;
  lateCount: number;
  totalMinutes: number;
  absenceCount: number;
}

interface LateAbsenceReportData {
  totalLateArrivals: number;
  totalAbsences: number;
  totalLateMinutes: number;
  averageLateMinutes: number;
  byDepartment: {
    department: string;
    lateCount: number;
    absenceCount: number;
    avgLateMinutes: number;
  }[];
  employees: LateAbsenceEmployee[];
  byDayOfWeek: { day: string; lateCount: number; absenceCount: number }[];
}

const TOP = 5;

const most = (employees: LateAbsenceEmployee[], key: "lateCount" | "absenceCount") =>
  employees
    .filter((e) => e[key] > 0)
    .sort((a, b) => b[key] - a[key] || b.totalMinutes - a.totalMinutes)
    .slice(0, TOP);

const toCsv = (r: LateAbsenceReportData): CsvRows => [
  ["الموظف", "القسم", "مرات التأخير", "دقائق التأخير", "أيام الغياب"],
  ...r.employees.map((e) => [e.name, e.department, e.lateCount, e.totalMinutes, e.absenceCount]),
  ["الإجمالي", "", r.totalLateArrivals, r.totalLateMinutes, r.totalAbsences],
  [],
  ["اليوم", "مرات التأخير", "أيام الغياب"],
  ...r.byDayOfWeek.map((d) => [d.day, d.lateCount, d.absenceCount]),
];

const LateAbsenceReport: React.FC = () => (
  <MonthlyReport<LateAbsenceReportData>
    name="late-absence"
    emptyText="لا يوجد تأخير أو غياب في هذا الشهر"
    isEmpty={(r) => r.employees.length === 0}
    toCsv={toCsv}
  >
    {(r) => {
      const busiest = Math.max(...r.byDayOfWeek.map((d) => d.lateCount + d.absenceCount));
      const late = most(r.employees, "lateCount");
      const absent = most(r.employees, "absenceCount");
      return (
        <>
          <StatGrid>
            <Stat label="مرات التأخير" value={r.totalLateArrivals} tone="destructive" />
            <Stat label="أيام الغياب" value={r.totalAbsences} tone="warning" />
            <Stat label="إجمالي دقائق التأخير" value={r.totalLateMinutes} />
            <Stat label="متوسط التأخير" value={`${r.averageLateMinutes} دقيقة`} />
          </StatGrid>

          <Section title="التأخير والغياب حسب القسم">
            {r.byDepartment.map((d) => (
              <Row
                key={d.department}
                name={d.department}
                value={`${d.lateCount} تأخير • ${d.absenceCount} يوم غياب • متوسط ${d.avgLateMinutes} دقيقة`}
              />
            ))}
          </Section>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
            {late.length > 0 && (
              <Section title="الموظفون الأكثر تأخيراً">
                {late.map((e) => (
                  <Row
                    key={e.id}
                    name={e.name}
                    detail={e.department}
                    value={`${e.lateCount} مرة • ${e.totalMinutes} دقيقة`}
                  />
                ))}
              </Section>
            )}
            {absent.length > 0 && (
              <Section title="الموظفون الأكثر غياباً">
                {absent.map((e) => (
                  <Row key={e.id} name={e.name} detail={e.department} value={`${e.absenceCount} يوم`} />
                ))}
              </Section>
            )}
          </div>

          <Section title="التوزيع حسب أيام الأسبوع">
            {r.byDayOfWeek.map((d) => (
              <Row
                key={d.day}
                name={d.day}
                value={`${d.lateCount} تأخير • ${d.absenceCount} غياب`}
                percent={percentOf(d.lateCount + d.absenceCount, busiest)}
              />
            ))}
          </Section>
        </>
      );
    }}
  </MonthlyReport>
);

export default LateAbsenceReport;
