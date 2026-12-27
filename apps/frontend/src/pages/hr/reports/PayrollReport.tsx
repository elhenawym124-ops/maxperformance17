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

interface PayrollReportData {
  totalPayroll: number;
  totalBaseSalary: number;
  totalAllowances: number;
  totalOvertime: number;
  totalBonuses: number;
  totalDeductions: number;
  totalPenalties: number;
  totalUnearnedSalary: number;
  totalUncollectedDeductions: number;
  totalSocialInsurance: number;
  totalTax: number;
  totalEmployees: number;
  draftCount: number;
  averageSalary: number;
  byDepartment: { department: string; total: number; employees: number }[];
}

/** How the basic salaries become the net; lines that are zero are left out. */
const statement = (r: PayrollReportData): Array<[string, number]> =>
  (
    [
      ["الرواتب الأساسية", r.totalBaseSalary],
      ["البدلات", r.totalAllowances],
      ["العمل الإضافي", r.totalOvertime],
      ["المكافآت", r.totalBonuses],
      ["أيام غير مستحقة من الراتب", -r.totalUnearnedSalary],
      ["خصومات الغياب والتأخير وغيرها", -r.totalPenalties],
      ["التأمينات", -r.totalSocialInsurance],
      ["الضرائب", -r.totalTax],
      ["خصومات زادت عن الراتب ولم تُخصم", r.totalUncollectedDeductions],
    ] as Array<[string, number]>
  ).filter(([, amount]) => Math.abs(amount) >= 0.01);

const toCsv = (r: PayrollReportData): CsvRows => [
  ["البند", "المبلغ"],
  ...statement(r).map(([label, amount]) => [label, amount.toFixed(2)]),
  ["صافي الرواتب", r.totalPayroll.toFixed(2)],
  ["متوسط صافي الراتب", r.averageSalary.toFixed(2)],
  ["رواتب مسودة", r.draftCount],
  [],
  ["القسم", "عدد الموظفين", "صافي الرواتب"],
  ...r.byDepartment.map((d) => [d.department, d.employees, d.total.toFixed(2)]),
];

const PayrollReport: React.FC = () => (
  <MonthlyReport<PayrollReportData>
    name="payroll"
    emptyText="لا توجد رواتب في هذا الشهر"
    isEmpty={(r) => r.totalEmployees === 0}
    toCsv={toCsv}
  >
    {(r) => (
      <>
        <StatGrid>
          <Stat
            label="صافي الرواتب"
            value={formatCurrency(r.totalPayroll)}
            tone="success"
            note={r.draftCount > 0 && `${r.draftCount} من ${r.totalEmployees} مسودة`}
          />
          <Stat label="الرواتب الأساسية" value={formatCurrency(r.totalBaseSalary)} />
          <Stat label="الخصومات" value={formatCurrency(r.totalDeductions)} tone="destructive" />
          <Stat label="متوسط صافي الراتب" value={formatCurrency(r.averageSalary)} />
        </StatGrid>

        <Section title="من الأساسي إلى الصافي">
          {statement(r).map(([label, amount]) => (
            <Row
              key={label}
              name={label}
              value={
                <span className={amount < 0 ? "text-destructive" : "text-foreground"}>
                  {amount < 0 ? "−" : ""}
                  {formatCurrency(Math.abs(amount))}
                </span>
              }
            />
          ))}
          <Row
            name={<strong>صافي الرواتب</strong>}
            value={<strong className="text-success">{formatCurrency(r.totalPayroll)}</strong>}
          />
        </Section>

        <Section title="الرواتب حسب القسم">
          {r.byDepartment.map((d) => (
            <Row
              key={d.department}
              name={d.department}
              value={`${d.employees} موظف • ${formatCurrency(d.total)}`}
              percent={percentOf(d.total, r.totalPayroll)}
            />
          ))}
        </Section>
      </>
    )}
  </MonthlyReport>
);

export default PayrollReport;
