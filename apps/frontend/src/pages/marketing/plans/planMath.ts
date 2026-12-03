/**
 * Plan vs Actual math — المعادلات الصرفة لتقرير الخطة.
 *
 * مفيش أي حالة React هنا. المؤشرات الفعلية كلها من الطلبات المسجّلة — مفيش رقم مخزّن ولا مُقدّر.
 * بناء المؤثرات لكل حاسبة موجود في planProfiles.ts.
 */

import type { MarketingPlan } from "@/services/marketingPlanService";

export type PlanDirection = "higher" | "lower";
export type PlanUnit = "currency" | "percent" | "number";
export type PlanStatus = "achieved" | "on_track" | "at_risk" | "off_track" | "unknown";

export interface PlanLever {
  key: string;
  label: string;
  planned: number;
  actual: number;
  unit: PlanUnit;
  direction: PlanDirection;
  weight: number;
}

export interface PlanTargetRow {
  key: string;
  label: string;
  target: number;
  actual: number;
  unit: PlanUnit;
  direction: PlanDirection;
}

export interface ActualSnapshot {
  deliveredOrders: number;
  revenue: number;
  cogs: number;
  aov: number;
  cogsPerOrder: number;
  deliveryRate: number;
  returnRate: number;
  ordersPerDay: number;
  daysElapsed: number;
  daysInPeriod: number;
}

export function readNumber(source: unknown, key: string, fallback = 0): number {
  if (!source || typeof source !== "object") return fallback;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function daysBetween(startISO: string, endISO: string): number {
  const start = new Date(startISO).getTime();
  const end = new Date(endISO).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
}

export function elapsedDays(plan: MarketingPlan, now = new Date()): number {
  const start = new Date(plan.periodStart).getTime();
  if (!Number.isFinite(start)) return 0;
  const diff = Math.floor((now.getTime() - start) / 86_400_000) + 1;
  const total = daysBetween(plan.periodStart, plan.periodEnd);
  return Math.min(Math.max(diff, 0), total);
}

/** الانحراف الموقّع: موجب = أحسن من الخطة، سالب = أوحش (بعد عكس المؤشرات اللي "أقل أفضل"). */
export function leverDeviation(lever: PlanLever): number {
  if (!Number.isFinite(lever.planned) || lever.planned === 0) return 0;
  const raw = (lever.actual - lever.planned) / Math.abs(lever.planned);
  return lever.direction === "higher" ? raw : -raw;
}

/** درجة التطابق 0–100: كل مؤشر بينقص حسب انحرافه × وزنه. */
export function matchScore(levers: PlanLever[], hasActualData = true): number {
  if (levers.length === 0 || !hasActualData) return 0;
  const totalWeight = levers.reduce((sum, lever) => sum + lever.weight, 0) || 1;
  const penalty = levers.reduce((sum, lever) => {
    const deviation = Math.min(Math.abs(leverDeviation(lever)), 1);
    return sum + (lever.weight / totalWeight) * deviation;
  }, 0);
  return Math.max(0, Math.min(100, (1 - penalty) * 100));
}

/** نسبة الوصول 0–150: للمؤشرات اللي "أعلى أفضل" = فعلي/هدف، وللـ"أقل أفضل" = هدف/فعلي. */
export function attainment(row: PlanTargetRow): number {
  if (!Number.isFinite(row.target) || row.target === 0) return 0;
  // مفيش بيانات فعلية → مش إنجاز. (كانت بتطلع 100% للمؤشرات "أقل أفضل" لما الفعلي = صفر)
  if (!Number.isFinite(row.actual) || row.actual <= 0) return 0;
  const ratio =
    row.direction === "higher" ? row.actual / row.target : row.target / Math.max(row.actual, 0.0001);
  return Math.max(0, Math.min(150, ratio * 100));
}

export function statusFor(score: number): PlanStatus {
  if (!Number.isFinite(score) || score <= 0) return "unknown";
  if (score >= 100) return "achieved";
  if (score >= 90) return "on_track";
  if (score >= 75) return "at_risk";
  return "off_track";
}

export function statusLabel(status: PlanStatus): string {
  switch (status) {
    case "achieved":
      return "متحقق";
    case "on_track":
      return "في المسار";
    case "at_risk":
      return "مهدد";
    case "off_track":
      return "خارج المسار";
    default:
      return "بيانات غير كافية";
  }
}

/** المعدل اليومي المتوقع لنهاية الفترة — لو المشروع ماشي بنفس الوتيرة. */
export function projectedOrders(actuals: ActualSnapshot): number {
  if (actuals.daysElapsed <= 0) return 0;
  const remaining = Math.max(actuals.daysInPeriod - actuals.daysElapsed, 0);
  return Math.round(actuals.ordersPerDay * (actuals.daysElapsed + remaining));
}
