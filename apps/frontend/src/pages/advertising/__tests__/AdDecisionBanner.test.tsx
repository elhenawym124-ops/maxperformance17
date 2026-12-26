/** @vitest-environment jsdom */
import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AdDecisionBanner } from "../ad-details/AdDecisionBanner";

afterEach(cleanup);

const show = (metrics: object, attribution: object = {}, economics: object = {}) =>
  render(
    <AdDecisionBanner
      isEn={false}
      formatCurrency={(value) => `${value} ج.م`}
      formatNumber={(value) => String(value)}
      formatDecimal={(value) => String(value)}
      decision={{ label: "راقب", tone: "amber", confidence: { score: 50 }, metrics, attribution, economics: { costSource: "PRODUCT", unitCost: 200, ...economics } } as any}
    />,
  );
const cell = (label: string) => screen.getByText(label).parentElement?.textContent ?? "";

test("the profit is that of the delivered orders, with what is expected of those on their way", () => {
  show({ deliveredProfit: -100, estimatedProfit: 1100, deliveryRate: 0.6 }, { exactOrders: 10, exactDeliveredOrders: 2, exactInTransitOrders: 8 });
  expect(cell("ربح الأوردرات المتسلّمة")).toContain("-100 ج.م");
  expect(cell("ربح الأوردرات المتسلّمة")).toContain("المتوقع 1100 ج.م");
  expect(cell("اتسلّم من أوردرات الإعلان")).toContain("2 من 10");
  expect(cell("اتسلّم من أوردرات الإعلان")).toContain("في الطريق 8");
});

test("without a delivery rate, what is on its way is only counted as if it all arrives", () => {
  show({ deliveredProfit: -100, estimatedProfit: 1900, deliveryRate: null }, { exactOrders: 10, exactDeliveredOrders: 2, exactInTransitOrders: 8 });
  expect(cell("ربح الأوردرات المتسلّمة")).toContain("لو كلها اتسلّمت 1900 ج.م");
});

test("nothing more is expected once all the orders have ended", () => {
  show({ deliveredProfit: 150, estimatedProfit: 150 }, { exactOrders: 10, exactDeliveredOrders: 3, exactInTransitOrders: 0 });
  expect(cell("ربح الأوردرات المتسلّمة")).not.toContain("المتوقع");
});

test("an estimate says so, and whether delivery is taken into it", () => {
  show({ deliveredProfit: null, estimatedProfit: 650, deliveryRate: 0.5 });
  expect(cell("ربح تقديري")).toContain("نسبة التسليم 50%");
  cleanup();
  show({ deliveredProfit: null, estimatedProfit: 2400, deliveryRate: null });
  expect(cell("ربح تقديري")).toContain("من غير حساب المرتجع");
});

test("names where the cost comes from in words", () => {
  show({ estimatedProfit: 1 }, {}, { costSource: "ESTIMATED_60_PERCENT", unitCost: 300 });
  expect(cell("تكلفة المنتج")).toContain("300 ج.م");
  expect(cell("تكلفة المنتج")).toContain("تقديرية: 60% من السعر");
});
