import React from "react";
import {
  CsvRows,
  MonthlyReport,
  Row,
  Section,
  Stat,
  StatGrid,
  formatCurrency,
  percentOf,
} from "./MonthlyReport";

interface OvertimeReportData {
  totalOvertimeHours: number;
  totalOvertimeCost: number;
  unpricedEmployees: number;
  employeesWithOvertime: number;
  averageOvertimePerEmployee: number;
  byDepartment: { department: string; hours: number; cost: number; employees: number }[];
  /** cost is null until payroll has calculated it */
  employees: { id: string; name: string; department: string; hours: number; cost: number | null }[];
  byWeek: { week: string; hours: number }[];
}

const TOP = 10;

const toCsv = (r: OvertimeReportData): CsvRows => [
  ["الموظف", "القسم", "الساعات", "التكلفة"],
  ...r.employees.map((e) => [e.name, e.department, e.hours, e.cost?.toFixed(2) ?? "لم تُحسب"]),
  ["الإجمالي", "", r.totalOvertimeHours, r.totalOvertimeCost.toFixed(2)],
  [],
  ["أيام الشهر", "الساعات"],
  ...r.byWeek.map((w) => [w.week, w.hours]),
];

const OvertimeReport: React.FC = () => (
  <MonthlyReport<OvertimeReportData>
    name="overtime"
    emptyText="لا يوجد عمل إضافي في هذا الشهر"
    isEmpty={(r) => r.employees.length === 0}
    toCsv={toCsv}
  >
    {(r) => (
      <>
        <StatGrid>
          <Stat label="إجمالي الساعات" value={r.totalOvertimeHours} tone="warning" />
          <Stat
            label="التكلفة الإجمالية"
            value={formatCurrency(r.totalOvertimeCost)}
            tone="success"
            note={r.unpricedEmployees > 0 && `${r.unpricedEmployees} موظف لم تُحسب تكلفته في الرواتب`}
          />
          <Stat label="عدد الموظفين" value={r.employeesWithOvertime} />
          <Stat label="متوسط الساعات للموظف" value={r.averageOvertimePerEmployee} />
        </StatGrid>

        <Section title="العمل الإضافي حسب القسم">
          {r.byDepartment.map((d) => (
            <Row
              key={d.department}
              name={d.department}
              value={`${d.employees} موظف • ${d.hours} ساعة • ${formatCurrency(d.cost)}`}
              percent={percentOf(d.hours, r.totalOvertimeHours)}
            />
          ))}
        </Section>

        <Section title="الموظفون الأكثر عملاً إضافياً">
          {r.employees.slice(0, TOP).map((e) => (
            <Row
              key={e.id}
              name={e.name}
              detail={e.department}
              value={`${e.hours} ساعة • ${e.cost === null ? "لم تُحسب" : formatCurrency(e.cost)}`}
            />
          ))}
        </Section>

        <Section title="توزيع الساعات على الشهر">
          {r.byWeek.map((w) => (
            <Row
              key={w.week}
              name={w.week}
              value={`${w.hours} ساعة`}
              percent={percentOf(w.hours, r.totalOvertimeHours)}
            />
          ))}
        </Section>
      </>
    )}
  </MonthlyReport>
);

export default OvertimeReport;
