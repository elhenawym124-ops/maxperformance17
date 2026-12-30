// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "ar" },
    t: (_key: string, fallback?: string) => fallback || _key,
  }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import PartnerDetailPage from "../PartnerDetailPage";
import type { PartnerDetail } from "../types";

const baseDetail: PartnerDetail = {
  partner: {
    id: "p-1",
    kind: "MARKETER",
    name: "أحمد المسوق",
    phone: "01000000001",
    email: null,
    contactName: null,
    schoolType: null,
    area: null,
    code: "MKT10",
    commissionType: "PERCENTAGE",
    commissionValue: 10,
    contractStatus: "ACTIVE",
    contractStart: "2026-01-01",
    contractEnd: null,
    contractFileUrl: null,
    isActive: true,
    notes: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  balance: { due: 1250, pending: 0, earned: 1250, paid: 0, students: 3 },
  students: [],
  commissions: [],
  payouts: [],
  demoDays: [],
  login: null,
  payoutRequest: {
    id: "req-1",
    amount: 1250,
    method: "INSTAPAY",
    account: "ahmed@instapay",
    createdAt: "2026-06-12T10:00:00.000Z",
    accountChanged: true,
  },
};

type Call = { url: string; init?: RequestInit };
let calls: Call[];

const mockApi = (detail: PartnerDetail) => {
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: detail }),
    } as Response;
  }) as unknown as typeof fetch;
};

const renderDetail = () =>
  render(
    <MemoryRouter initialEntries={["/admin/education/partners/p-1"]}>
      <Routes>
        <Route path="/admin/education/partners/:id" element={<PartnerDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  calls = [];
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PartnerRequestBar", () => {
  it("shows changed account warning when accountChanged is true and hides it when false", async () => {
    mockApi(baseDetail);
    renderDetail();

    const warning = await screen.findByText("الحساب ده مختلف عن آخر مرة");
    expect(warning).toBeInTheDocument();
    expect(warning.closest("p")).toHaveClass("text-warning");

    cleanup();
    mockApi({
      ...baseDetail,
      payoutRequest: { ...baseDetail.payoutRequest!, accountChanged: false },
    });
    renderDetail();
    expect(await screen.findByText("ahmed@instapay")).toBeInTheDocument();
    expect(screen.queryByText("الحساب ده مختلف عن آخر مرة")).not.toBeInTheDocument();
  });

  it("requires a reason before calling the reject endpoint", async () => {
    mockApi(baseDetail);
    renderDetail();

    fireEvent.click(await screen.findByRole("button", { name: "رفض" }));
    fireEvent.click(screen.getByRole("button", { name: "تأكيد الرفض" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("اكتب سبب الرفض");
    expect(calls.some((c) => c.url.includes("payout-request/reject"))).toBe(false);

    fireEvent.change(screen.getByLabelText("سبب الرفض"), { target: { value: "الحساب غير واضح" } });
    fireEvent.click(screen.getByRole("button", { name: "تأكيد الرفض" }));

    await waitFor(() =>
      expect(calls.some((c) => c.url.includes("partners/p-1/payout-request/reject"))).toBe(true),
    );
    const rejectCall = calls.find((c) => c.url.includes("payout-request/reject"));
    expect(rejectCall?.init?.method).toBe("POST");
    expect(JSON.parse(String(rejectCall?.init?.body))).toEqual({ reason: "الحساب غير واضح" });
  });

  it("preselects the request method and shows its account in PayoutModal, while header Pay stays CASH", async () => {
    mockApi(baseDetail);
    renderDetail();

    fireEvent.click(await screen.findByRole("button", { name: "صرف" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("طريقة الصرف")).toHaveValue("INSTAPAY");
    expect(screen.getByRole("dialog")).toHaveTextContent("ahmed@instapay");

    fireEvent.click(screen.getByRole("button", { name: "إلغاء" }));
    fireEvent.click(screen.getByRole("button", { name: "صرف المستحق" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("طريقة الصرف")).toHaveValue("CASH");
    expect(screen.getByRole("dialog")).not.toHaveTextContent("ahmed@instapay");
  });
});
