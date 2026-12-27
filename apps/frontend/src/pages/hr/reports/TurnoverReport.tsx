import React from "react";
import {
  CsvRows,
  MonthlyReport,
  Row,
  Section,
  Stat,
  StatGrid,
} from "./MonthlyReport";

interface TurnoverReportData {
  totalEmployees: number;
  newHires: number;
  resignations: number;
  terminations: number;
  turnoverRate: number;
  retentionRate: number | null;
  averageTenure: number | null;
  leftWithoutDate: number;
  byDepartment: {
    department: string;
    employees: number;
    newHires: number;
    exits: number;
    turnoverRate: number;
  }[];
  exitReasons: { reason: string; count: number; percentage: number }[];
}

const orDash = (value: number | null, unit: string) => (value === null ? "—" : `${value}${unit}`);

const toCsv = (r: TurnoverReportData): CsvRows => [
  ["البند", "القيمة"],
  ["معدل الدوران %", r.turnoverRate],
  ["معدل الاحتفاظ %", r.retentionRate ?? "—"],
  ["إجمالي الموظفين", r.totalEmployees],
  ["موظفون جدد", r.newHires],
  ["استقالات", r.resignations],
  ["إنهاء خدمة", r.terminations],
  ["متوسط مدة الخدمة (سنة)", r.averageTenure ?? "—"],
  ["غير نشطين بدون تاريخ ترك", r.leftWithoutDate],
  [],
  ["القسم", "الموظفون", "جدد", "مغادرون", "معدل الدوران %"],
  ...r.byDepartment.map((d) => [d.department, d.employees, d.newHires, d.exits, d.turnoverRate]),
  [],
  ["سبب المغادرة", "العدد", "النسبة %"],
  ...r.exitReasons.map((e) => [e.reason, e.count, e.percentage]),
];

const TurnoverReport: React.FC = () => (
  <MonthlyReport<TurnoverReportData>
    name="turnover"
    emptyText="لا يوجد موظفون في هذا الشهر"
    isEmpty={(r) => r.byDepartment.length === 0}
    toCsv={toCsv}
  >
    {(r) => (
      <>
        <StatGrid>
          <Stat label="معدل الدوران" value={`${r.turnoverRate}%`} tone="primary" />
          <Stat label="موظفون جدد" value={r.newHires} tone="success" />
          <Stat label="استقالات" value={r.resignations} tone="warning" />
          <Stat label="إنهاء خدمة" value={r.terminations} tone="destructive" />
          <Stat
            label="إجمالي الموظفين"
            value={r.totalEmployees}
            note={r.leftWithoutDate > 0 && `بخلاف ${r.leftWithoutDate} غير نشط بدون تاريخ ترك`}
          />
          <Stat label="معدل الاحتفاظ" value={orDash(r.retentionRate, "%")} />
          <Stat label="متوسط مدة الخدمة" value={orDash(r.averageTenure, " سنة")} />
        </StatGrid>

        <Section title="معدل الدوران حسب القسم">
          {r.byDepartment.map((d) => (
            <Row
              key={d.department}
              name={d.department}
              value={`${d.employees} موظف • ${d.newHires} جديد • ${d.exits} مغادر • ${d.turnoverRate}%`}
              percent={d.turnoverRate}
            />
          ))}
        </Section>

        {r.exitReasons.length > 0 && (
          <Section title="أسباب المغادرة">
            {r.exitReasons.map((e) => (
              <Row
                key={e.reason}
                name={e.reason}
                value={`${e.count} حالة • ${e.percentage}%`}
                percent={e.percentage}
              />
            ))}
          </Section>
        )}
      </>
    )}
  </MonthlyReport>
);

export default TurnoverReport;
