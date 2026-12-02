/**
 * ملفات تعريف التقارير لكل حاسبة.
 *
 * المؤشرات الفعلية المتاحة من النظام (طلبات مسلّمة) هي: AOV، طلبات/يوم، نسبة التسليم،
 * نسبة عدم التسليم (RTO)، وتكلفة البضاعة/أوردر. كل حاسبة بتختار منها المؤثرات اللي
 * بتفرق فعلاً في قرارها — مفيش مؤشر مُختلق.
 */

import type { MarketingPlan } from "@/services/marketingPlanService";
import {
  readNumber,
  type ActualSnapshot,
  type PlanDirection,
  type PlanLever,
  type PlanTargetRow,
  type PlanUnit,
} from "./planMath";

export interface PlanProfile {
  leverIds: PlanLeverId[];
  label: string;
}

export type PlanLeverId = "aov" | "ordersPerDay" | "delivery" | "rto" | "cogs" | "returns";

const FULL: PlanLeverId[] = ["aov", "ordersPerDay", "delivery", "rto", "cogs"];

const PROFILES: Record<string, PlanProfile> = {
  "break-even": { leverIds: FULL, label: "نقطة التعادل" },
  "product-break-even": { leverIds: ["aov", "cogs", "delivery", "rto", "ordersPerDay"], label: "نقطة تعادل المنتج" },
  "pricing-strategy": { leverIds: ["aov", "cogs"], label: "التسعير" },
  "discount-impact": { leverIds: ["aov", "cogs", "ordersPerDay"], label: "أثر الخصم" },
  "monthly-pnl": { leverIds: ["aov", "ordersPerDay", "cogs", "delivery"], label: "الأرباح والخسائر" },
  "refund-rate": { leverIds: ["returns", "ordersPerDay"], label: "المرتجعات" },
  "ad-budget-planner": { leverIds: ["aov", "ordersPerDay", "cogs"], label: "الميزانية الإعلانية" },
  "clv-calculator": { leverIds: ["aov", "ordersPerDay"], label: "القيمة الدائمة" },
  "upsell-planner": { leverIds: ["aov", "ordersPerDay"], label: "البيع الإضافي" },
  "shipping-optimizer": { leverIds: ["aov", "ordersPerDay"], label: "الشحن" },
  "campaign-calculator": { leverIds: ["aov", "ordersPerDay", "cogs"], label: "الحملات" },
  "profitability-engine": { leverIds: FULL, label: "محرك الربحية" },
};

export function profileFor(calculatorKey: string): PlanProfile {
  return PROFILES[calculatorKey] || { leverIds: FULL, label: "خطة" };
}

function pickNumber(source: unknown, key: string): number | null {
  const value = readNumber(source, key, Number.NaN);
  return Number.isFinite(value) ? value : null;
}

function plannedValue(plan: MarketingPlan, keys: string[]): number {
  for (const key of keys) {
    const fromInputs = pickNumber(plan.inputs, key);
    if (fromInputs !== null) return fromInputs;
    const fromResults = pickNumber(plan.results, key);
    if (fromResults !== null) return fromResults;
  }
  return 0;
}

const PLANNED_KEYS: Record<PlanLeverId, string[]> = {
  aov: ["aov", "averageSellingPrice", "sellingPrice", "recommendedPrice", "averageOrderValue", "avgOrderValue"],
  ordersPerDay: ["deliveredPerDay", "ordersPerDay", "dailyOrders", "orderTarget"],
  delivery: ["effectiveDr", "deliveryRate"],
  rto: ["effectiveDr", "deliveryRate"],
  cogs: ["cogs", "variableCostPerUnit", "cogsPerItem", "unitCost"],
  returns: ["refundRate", "returnRate"],
};

const LEVER_META: Record<PlanLeverId, { label: string; unit: PlanUnit; direction: PlanDirection; weight: number }> = {
  aov: { label: "متوسط قيمة الطلب (AOV)", unit: "currency", direction: "higher", weight: 0.3 },
  ordersPerDay: { label: "طلبات مُسلّمة / يوم", unit: "number", direction: "higher", weight: 0.25 },
  delivery: { label: "نسبة التسليم", unit: "percent", direction: "higher", weight: 0.2 },
  rto: { label: "نسبة عدم التسليم (RTO)", unit: "percent", direction: "lower", weight: 0.1 },
  cogs: { label: "تكلفة البضاعة / أوردر", unit: "currency", direction: "lower", weight: 0.15 },
  returns: { label: "نسبة المرتجعات", unit: "percent", direction: "lower", weight: 0.2 },
};

function plannedCogsPerOrder(plan: MarketingPlan): number {
  const cogs = plannedValue(plan, ["cogs", "variableCostPerUnit", "cogsPerItem", "unitCost"]);
  const packing = plannedValue(plan, ["packingFees"]);
  const pieces = plannedValue(plan, ["piecesPerOrder"]) || 1;
  return (cogs + packing) * pieces;
}

function actualFor(id: PlanLeverId, actuals: ActualSnapshot): number {
  switch (id) {
    case "aov":
      return actuals.aov;
    case "ordersPerDay":
      return actuals.ordersPerDay;
    case "delivery":
      return actuals.deliveryRate;
    case "rto":
      return Math.max(0, 100 - actuals.deliveryRate);
    case "cogs":
      return actuals.cogsPerOrder;
    case "returns":
      return actuals.returnRate;
    default:
      return 0;
  }
}

function plannedFor(id: PlanLeverId, plan: MarketingPlan, plannedDelivery: number): number {
  switch (id) {
    case "cogs":
      return plannedCogsPerOrder(plan);
    case "rto":
      return plannedDelivery > 0 ? Math.max(0, 100 - plannedDelivery) : 0;
    case "aov": {
      const direct = plannedValue(plan, PLANNED_KEYS.aov);
      if (direct > 0) return direct;
      const revenue = plannedValue(plan, ["revenue", "monthlyRevenue", "targetRevenue"]);
      const orders = plannedValue(plan, ["orders", "monthlyOrders"]);
      return orders > 0 && revenue > 0 ? revenue / orders : 0;
    }
    case "ordersPerDay": {
      const direct = plannedValue(plan, PLANNED_KEYS.ordersPerDay);
      if (direct > 0) return direct;
      const monthlyOrders = plannedValue(plan, ["orders", "monthlyOrders"]);
      return monthlyOrders > 0 ? monthlyOrders / 30 : 0;
    }
    default:
      return plannedValue(plan, PLANNED_KEYS[id]);
  }
}

export function buildPlanLevers(plan: MarketingPlan, actuals: ActualSnapshot): PlanLever[] {
  const profile = profileFor(plan.calculatorKey);
  const plannedDelivery = plannedValue(plan, PLANNED_KEYS.delivery);

  return profile.leverIds
    .map<PlanLever | null>((id) => {
      const meta = LEVER_META[id];
      const planned = plannedFor(id, plan, plannedDelivery);
      if (!Number.isFinite(planned) || planned <= 0) return null;

      return {
        key: id,
        label: meta.label,
        planned,
        actual: actualFor(id, actuals),
        unit: meta.unit,
        direction: meta.direction,
        weight: meta.weight,
      };
    })
    .filter((lever): lever is PlanLever => lever !== null);
}

export function buildPlanTargets(plan: MarketingPlan, actuals: ActualSnapshot): PlanTargetRow[] {
  const targets = plan.targets || {};
  const explicit = (key: string): number => readNumber(targets, key, 0);
  const plannedDelivery = plannedValue(plan, PLANNED_KEYS.delivery);
  const plannedAov = plannedValue(plan, PLANNED_KEYS.aov);
  const plannedOrdersPerDay = plannedValue(plan, PLANNED_KEYS.ordersPerDay);

  const rows: PlanTargetRow[] = [
    {
      key: "aov",
      label: "متوسط قيمة الطلب",
      target: explicit("aov") || plannedAov,
      actual: actuals.aov,
      unit: "currency",
      direction: "higher",
    },
    {
      key: "deliveryRate",
      label: "نسبة التسليم",
      target: explicit("deliveryRate") || plannedDelivery,
      actual: actuals.deliveryRate,
      unit: "percent",
      direction: "higher",
    },
    {
      key: "ordersPerDay",
      label: "طلبات مُسلّمة / يوم",
      target: explicit("ordersPerDay") || plannedOrdersPerDay,
      actual: actuals.ordersPerDay,
      unit: "number",
      direction: "higher",
    },
    {
      key: "breakEvenOrders",
      label: "طلبات التعادل (الفترة كاملة)",
      target: explicit("breakEvenOrders") || plannedValue(plan, ["breakEvenOrders"]),
      actual: actuals.deliveredOrders,
      unit: "number",
      direction: "higher",
    },
  ];

  // هدف المرتجعات: صريح أولاً، وإلا الافتراض المسجّل في حاسبة المرتجعات
  const returnTarget = explicit("returnRate") || plannedValue(plan, ["refundRate"]);
  if (returnTarget > 0) {
    rows.push({
      key: "returnRate",
      label: "نسبة المرتجعات",
      target: returnTarget,
      actual: actuals.returnRate,
      unit: "percent",
      direction: "lower",
    });
  }

  return rows.filter((row) => row.target > 0);
}
