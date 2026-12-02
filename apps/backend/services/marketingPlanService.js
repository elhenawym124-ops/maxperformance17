/**
 * Marketing Plans — خطط الحاسبات (snapshot مجمّد) + الأهداف
 *
 * القاعدة: الخطة بتتخزن زي ما المستخدم شافها على الشاشة بالظبط (inputs + results + targets).
 * مفيش أي إعادة حساب على السيرفر — الفعلي بيتحسب لحظيًا في التقرير من بيانات الطلبات.
 */

const { getSharedPrismaClient } = require("./sharedDatabase");

const CALCULATOR_KEYS = new Set([
  "break-even",
  "product-break-even",
  "pricing-strategy",
  "campaign-calculator",
  "ad-budget-planner",
  "discount-impact",
  "shipping-optimizer",
  "monthly-pnl",
  "clv-calculator",
  "upsell-planner",
  "refund-rate",
  "profitability-engine",
]);

const TARGET_KEYS = [
  "netProfit",
  "grossMarginPct",
  "aov",
  "deliveryRate",
  "returnRate",
  "ordersPerDay",
  "breakEvenOrders",
  "contributionPerOrder",
  "targetCpa",
  "targetRoas",
];

const MAX_PLANS_PER_COMPANY = 120;

class PlanError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function db() {
  return getSharedPrismaClient();
}

function asObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new PlanError(`${label} غير صالح`);
  }
  return value;
}

function asTrimmedString(value, label, maxLength) {
  const text = String(value ?? "").trim();
  if (!text) throw new PlanError(`${label} مطلوب`);
  if (text.length > maxLength) throw new PlanError(`${label} أطول من المسموح`);
  return text;
}

function asDate(value, label) {
  const date = new Date(String(value ?? ""));
  if (Number.isNaN(date.getTime())) throw new PlanError(`${label} غير صالح`);
  return date;
}

function asFiniteNumber(value, label, { min = -Infinity } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < min) throw new PlanError(`${label} غير صالح`);
  return num;
}

function normalizeTargets(targets) {
  if (targets === undefined || targets === null) return null;
  const source = asObject(targets, "الأهداف");
  const clean = {};
  for (const key of TARGET_KEYS) {
    const value = source[key];
    if (value === undefined || value === null || value === "") continue;
    const num = Number(value);
    if (Number.isFinite(num) && num >= 0) clean[key] = num;
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

function toDateOnly(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function serializePlan(row) {
  if (!row) return null;
  return {
    id: row.id,
    companyId: row.companyId,
    calculatorKey: row.calculatorKey,
    name: row.name,
    currency: row.currency,
    fxRate: Number(row.fxRate) || 1,
    periodStart: toDateOnly(row.periodStart),
    periodEnd: toDateOnly(row.periodEnd),
    inputs: row.inputs || {},
    results: row.results || {},
    targets: row.targets || null,
    createdById: row.createdById || null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function assertCalculatorKey(value) {
  const key = String(value ?? "").trim();
  if (!CALCULATOR_KEYS.has(key)) {
    throw new PlanError("الحاسبة غير معروفة");
  }
  return key;
}

async function createPlan(companyId, userId, payload) {
  if (!companyId) throw new PlanError("غير مصرح", 403);

  const body = asObject(payload, "البيانات");
  const calculatorKey = assertCalculatorKey(body.calculatorKey);
  const name = asTrimmedString(body.name, "اسم الخطة", 120);
  const inputs = asObject(body.inputs, "مدخلات الحاسبة");
  const results = asObject(body.results, "نتائج الحاسبة");
  const currency = String(body.currency || "EGP").trim().toUpperCase().slice(0, 8) || "EGP";
  const fxRate = body.fxRate === undefined ? 1 : asFiniteNumber(body.fxRate, "سعر الصرف", { min: 0 });
  const periodStart = asDate(body.periodStart, "بداية الفترة");
  const periodEnd = asDate(body.periodEnd, "نهاية الفترة");
  if (periodEnd < periodStart) throw new PlanError("نهاية الفترة قبل بدايتها");
  const targets = normalizeTargets(body.targets);

  const existing = await db().marketingPlan.count({ where: { companyId } });
  if (existing >= MAX_PLANS_PER_COMPANY) {
    throw new PlanError("وصلت للحد الأقصى لعدد الخطط — احذف خطة قديمة الأول", 409);
  }

  const row = await db().marketingPlan.create({
    data: {
      companyId,
      calculatorKey,
      name,
      currency,
      fxRate,
      periodStart,
      periodEnd,
      inputs,
      results,
      targets,
      createdById: userId || null,
    },
  });

  return serializePlan(row);
}

async function listPlans(companyId, { calculatorKey, limit } = {}) {
  if (!companyId) throw new PlanError("غير مصرح", 403);

  const where = { companyId };
  if (calculatorKey) where.calculatorKey = assertCalculatorKey(calculatorKey);

  const take = Math.min(Math.max(Number(limit) || 50, 1), 120);
  const rows = await db().marketingPlan.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take,
  });

  return rows.map(serializePlan);
}

async function getPlan(companyId, planId) {
  if (!companyId) throw new PlanError("غير مصرح", 403);
  const row = await db().marketingPlan.findFirst({
    where: { id: String(planId || ""), companyId },
  });
  if (!row) throw new PlanError("الخطة غير موجودة", 404);
  return serializePlan(row);
}

async function updatePlan(companyId, planId, payload) {
  if (!companyId) throw new PlanError("غير مصرح", 403);

  const body = asObject(payload, "البيانات");
  const data = {};

  if (body.name !== undefined) data.name = asTrimmedString(body.name, "اسم الخطة", 120);
  if (body.targets !== undefined) data.targets = normalizeTargets(body.targets);
  if (body.periodStart !== undefined) data.periodStart = asDate(body.periodStart, "بداية الفترة");
  if (body.periodEnd !== undefined) data.periodEnd = asDate(body.periodEnd, "نهاية الفترة");

  if (Object.keys(data).length === 0) throw new PlanError("مفيش بيانات للتحديث");

  const result = await db().marketingPlan.updateMany({
    where: { id: String(planId || ""), companyId },
    data,
  });
  if (result.count === 0) throw new PlanError("الخطة غير موجودة", 404);

  return getPlan(companyId, planId);
}

async function deletePlan(companyId, planId) {
  if (!companyId) throw new PlanError("غير مصرح", 403);

  const result = await db().marketingPlan.deleteMany({
    where: { id: String(planId || ""), companyId },
  });
  if (result.count === 0) throw new PlanError("الخطة غير موجودة", 404);

  return { id: String(planId), deleted: true };
}

module.exports = {
  PlanError,
  CALCULATOR_KEYS,
  TARGET_KEYS,
  createPlan,
  listPlans,
  getPlan,
  updatePlan,
  deletePlan,
};
