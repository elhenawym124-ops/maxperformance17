// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useReportCurrency } from "../useReportCurrency";

let user: { canViewFinancials?: boolean } | null = null;
vi.mock("../useAuthSimple", () => ({ useAuth: () => ({ user }) }));
vi.mock("../useCurrency", () => ({ useCurrency: () => ({ currency: "EGP", formatPrice: (value: number) => `${value} EGP` }) }));

const price = (value: number) => renderHook(() => useReportCurrency()).result.current.formatPrice(value);

describe("useReportCurrency", () => {
  beforeEach(() => { user = null; });

  it("shows a dash, never a zero, when the server hides the money", () => {
    user = { canViewFinancials: false };
    expect(price(0)).toBe("—");
  });

  it("formats normally for those allowed and for sessions saved before the flag", () => {
    user = { canViewFinancials: true };
    expect(price(50)).toBe("50 EGP");
    user = {};
    expect(price(50)).toBe("50 EGP");
  });
});
