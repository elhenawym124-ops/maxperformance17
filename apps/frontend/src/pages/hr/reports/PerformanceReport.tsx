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

interface PerformanceReportData {
  totalReviews: number;
  averageScore: number;
  excellentCount: number;
  goodCount: number;
  acceptableCount: number;
  needsImprovementCount: number;
  byDepartment: { department: string; avgScore: number; reviews: number }[];
  topPerformers: { name: string; score: number; department: string }[];
  goalsAchievement: {
    total: number;
    completed: number;
    inProgress: number;
    notStarted: number;
  };
}

const levels = (r: PerformanceReportData): Array<[string, number]> => [
  ["ممتاز", r.excellentCount],
  ["جيد", r.goodCount],
  ["مقبول", r.acceptableCount],
  ["يحتاج تحسين", r.needsImprovementCount],
];

const goals = ({ goalsAchievement: g }: PerformanceReportData): Array<[string, number]> => [
  ["مكتملة", g.completed],
  ["قيد التنفيذ", g.inProgress],
  ["لم تبدأ", g.notStarted],
];

const toCsv = (r: PerformanceReportData): CsvRows => [
  ["التقييم", "العدد"],
  ...levels(r),
  ["متوسط الأداء من 5", r.totalReviews > 0 ? r.averageScore.toFixed(1) : "—"],
  [],
  ["الأهداف", "العدد"],
  ...goals(r),
  ["الإجمالي", r.goalsAchievement.total],
  [],
  ["القسم", "عدد التقييمات", "المتوسط من 5"],
  ...r.byDepartment.map((d) => [d.department, d.reviews, d.avgScore.toFixed(1)]),
  [],
  ["أفضل الموظفين", "القسم", "المتوسط من 5"],
  ...r.topPerformers.map((p) => [p.name, p.department, p.score.toFixed(1)]),
];

const PerformanceReport: React.FC = () => (
  <MonthlyReport<PerformanceReportData>
    name="performance"
    emptyText="لا توجد تقييمات أو أهداف في هذا الشهر"
    isEmpty={(r) => r.totalReviews === 0 && r.goalsAchievement.total === 0}
    toCsv={toCsv}
  >
    {(r) => (
      <>
        {r.totalReviews > 0 && (
          <>
            <StatGrid>
              <Stat label="متوسط الأداء" value={`${r.averageScore.toFixed(1)} من 5`} tone="primary" />
              <Stat label="عدد التقييمات" value={r.totalReviews} />
            </StatGrid>
            <Section title="مستويات التقييم">
              {levels(r).map(([label, count]) => (
                <Row key={label} name={label} value={count} percent={percentOf(count, r.totalReviews)} />
              ))}
            </Section>
          </>
        )}

        {r.goalsAchievement.total > 0 && (
          <Section title="إنجاز الأهداف">
            {goals(r).map(([label, count]) => (
              <Row
                key={label}
                name={label}
                value={`${count} من ${r.goalsAchievement.total}`}
                percent={percentOf(count, r.goalsAchievement.total)}
              />
            ))}
          </Section>
        )}

        {r.totalReviews > 0 && (
          <>
            <Section title="الأداء حسب القسم">
              {r.byDepartment.map((d) => (
                <Row
                  key={d.department}
                  name={d.department}
                  value={`${d.reviews} تقييم • ${d.avgScore.toFixed(1)} من 5`}
                  percent={percentOf(d.avgScore, 5)}
                />
              ))}
            </Section>
            <Section title="أفضل الموظفين أداءً">
              {r.topPerformers.map((p, index) => (
                <Row
                  key={index}
                  name={p.name}
                  detail={p.department}
                  value={<strong className="text-success">{p.score.toFixed(1)} من 5</strong>}
                />
              ))}
            </Section>
          </>
        )}
      </>
    )}
  </MonthlyReport>
);

export default PerformanceReport;
