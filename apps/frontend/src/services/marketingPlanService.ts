import { apiClient } from "./apiClient";

export type PlanTargetKey =
  | "netProfit"
  | "grossMarginPct"
  | "aov"
  | "deliveryRate"
  | "returnRate"
  | "ordersPerDay"
  | "breakEvenOrders"
  | "contributionPerOrder"
  | "targetCpa"
  | "targetRoas";

export type PlanTargets = Partial<Record<PlanTargetKey, number>>;

export interface MarketingPlan {
  id: string;
  calculatorKey: string;
  name: string;
  currency: string;
  fxRate: number;
  periodStart: string;
  periodEnd: string;
  inputs: Record<string, unknown>;
  results: Record<string, unknown>;
  targets: PlanTargets | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePlanPayload {
  calculatorKey: string;
  name: string;
  currency: string;
  fxRate: number;
  periodStart: string;
  periodEnd: string;
  inputs: Record<string, unknown>;
  results: Record<string, unknown>;
  targets?: PlanTargets | null;
}

interface ApiEnvelope<T> {
  success?: boolean;
  data?: T;
  error?: string;
  message?: string;
}

function unwrap<T>(payload: ApiEnvelope<T>, fallback: string): T {
  const data = payload?.data;
  if (data === undefined || data === null) throw new Error(payload?.error || fallback);
  return data;
}

export async function listPlans(params?: {
  calculatorKey?: string;
  limit?: number;
}): Promise<MarketingPlan[]> {
  const response = await apiClient.get<ApiEnvelope<MarketingPlan[]>>(
    "/marketing-plans",
    { params },
  );
  return unwrap(response.data, "تعذر تحميل الخطط") || [];
}

export async function createPlan(payload: CreatePlanPayload): Promise<MarketingPlan> {
  const response = await apiClient.post<ApiEnvelope<MarketingPlan>>(
    "/marketing-plans",
    payload,
  );
  return unwrap(response.data, "تعذر حفظ الخطة");
}

export async function updatePlan(
  id: string,
  payload: { name?: string; targets?: PlanTargets | null; periodStart?: string; periodEnd?: string },
): Promise<MarketingPlan> {
  const response = await apiClient.patch<ApiEnvelope<MarketingPlan>>(
    `/marketing-plans/${id}`,
    payload,
  );
  return unwrap(response.data, "تعذر تحديث الخطة");
}

export async function deletePlan(id: string): Promise<void> {
  await apiClient.delete(`/marketing-plans/${id}`);
}

export const CALCULATOR_LABELS: Record<string, string> = {
  "break-even": "المشاريع — نقطة التعادل",
  "product-break-even": "المنتج — CAC و ROAS",
  "pricing-strategy": "استراتيجية التسعير",
  "campaign-calculator": "حاسبة الحملات",
  "ad-budget-planner": "الميزانية الإعلانية",
  "discount-impact": "أثر الخصم",
  "shipping-optimizer": "محسن الشحن",
  "monthly-pnl": "القوائم المالية الشهرية",
  "clv-calculator": "القيمة الدائمة (CLV)",
  "upsell-planner": "البيع الإضافي والتكميلي",
  "refund-rate": "معدل المرتجعات",
  "profitability-engine": "محرك الربحية",
};

export function calculatorLabel(key: string): string {
  return CALCULATOR_LABELS[key] || key;
}
