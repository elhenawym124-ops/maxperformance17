// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useEnrollmentsTab } from "../enrollments/useEnrollmentsTab";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (_key: string, fallback: string) => fallback, i18n: { language: "ar" } }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("loads the list again after a renewal and suggests the term price without the carried debt", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: {}, meta: {} }) })));
  const onRefresh = vi.fn();
  const enrollment: any = {
    id: "e1",
    finalAmount: 900,
    amountPaid: 200,
    package: { name: "باقة", price: 600 },
    installments: [
      { installmentNumber: 2, amount: 300, carried: true, status: "PENDING" },
      { installmentNumber: 3, amount: 600, status: "PENDING" },
    ],
  };
  const { result } = renderHook(() => useEnrollmentsTab({ enrollments: [enrollment], onRefresh }));

  act(() => result.current.openRenew(enrollment));
  expect(result.current.renewAmount).toBe(600);
  await act(() => result.current.handleRenewEnrollment());
  expect(onRefresh).toHaveBeenCalledTimes(1);

  await act(() => result.current.handlePayInstallment("e1", 2));
  expect(onRefresh).toHaveBeenCalledTimes(2);
});
