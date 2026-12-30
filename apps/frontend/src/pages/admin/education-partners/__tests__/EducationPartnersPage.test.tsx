// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "ar" },
    t: (_key: string, fallback?: string) => fallback || _key,
  }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import EducationPartnersPage from "../EducationPartnersPage";
import type { PartnerWithBalance } from "../types";

const mockPartners: PartnerWithBalance[] = [
  {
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
    balance: { due: 1250, pending: 300, earned: 2000, paid: 450, students: 5 },
  },
  {
    id: "p-2",
    kind: "SCHOOL",
    name: "مدرسة النور الخاصة",
    phone: "01000000002",
    email: null,
    contactName: "أ. سارة",
    schoolType: "PRIVATE",
    area: "المعادي",
    code: "NOOR20",
    commissionType: "FIXED",
    commissionValue: 50,
    contractStatus: "ACTIVE",
    contractStart: "2026-01-01",
    contractEnd: "2027-06-30",
    contractFileUrl: null,
    isActive: true,
    notes: null,
    createdAt: "2026-01-02T00:00:00.000Z",
    balance: { due: 400, pending: 0, earned: 400, paid: 0, students: 2 },
  },
];

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ success: true, data: mockPartners }),
  }) as unknown as typeof fetch;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EducationPartnersPage", () => {
  it("renders partner rows with their due amounts", async () => {
    render(
      <MemoryRouter>
        <EducationPartnersPage />
      </MemoryRouter>,
    );

    expect((await screen.findAllByText("أحمد المسوق")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("MKT10").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1,250").length).toBeGreaterThan(0);
    expect(screen.getAllByText("مدرسة النور الخاصة").length).toBeGreaterThan(0);
    expect(screen.getAllByText("400").length).toBeGreaterThan(0);
  });

  it("filters to schools only when selecting the schools segment", async () => {
    render(
      <MemoryRouter>
        <EducationPartnersPage />
      </MemoryRouter>,
    );

    await screen.findAllByText("أحمد المسوق");
    fireEvent.click(screen.getByRole("button", { name: /المدارس/ }));

    expect(screen.getAllByText("مدرسة النور الخاصة").length).toBeGreaterThan(0);
    expect(screen.queryByText("أحمد المسوق")).not.toBeInTheDocument();
  });
});

describe("partners report, settings and contract alerts", () => {
  const report = {
    from: "2027-01-01",
    to: "2027-01-31",
    rows: [
      { ...mockPartners[0], students: 5, newStudents: 2, payments: 3, collected: 4800, commission: 480, paidOut: 100, due: 1250, pending: 300 },
    ],
    totals: { students: 5, newStudents: 2, payments: 3, collected: 4800, commission: 480, paidOut: 100, due: 1250, pending: 300 },
  };
  const settings = { holdDays: 14, defaultMarketerRate: 10, defaultSchoolRate: 10, contractAlertDays: 30 };
  const calls: Array<{ url: string; init?: RequestInit }> = [];

  beforeEach(() => {
    calls.length = 0;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      const u = String(url);
      const data = u.includes("partners/report")
        ? report
        : u.includes("partners/settings")
          ? init?.method === "PUT" ? JSON.parse(String(init.body)) : settings
          : [{ ...mockPartners[1], contractDaysLeft: 12 }, mockPartners[0]];
      return { ok: true, status: 200, json: async () => ({ success: true, data }) };
    }) as unknown as typeof fetch;
  });

  it("warns when a running contract is close to its end", async () => {
    render(
      <MemoryRouter>
        <EducationPartnersPage />
      </MemoryRouter>,
    );
    expect((await screen.findAllByText("ينتهي خلال 12 يوم")).length).toBeGreaterThan(0);
  });

  it("shows the report for this month", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/education/partners?view=report"]}>
        <EducationPartnersPage />
      </MemoryRouter>,
    );
    expect((await screen.findAllByText("480")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("4,800").length).toBeGreaterThan(0);
    expect(calls.some((c) => /partners\/report\?from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}/.test(c.url))).toBe(true);
  });

  it("shows a badge beside the name when a partner has a pending payout request", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: [
          { ...mockPartners[0], pendingRequest: { amount: 1250, createdAt: "2026-06-12T10:00:00.000Z" } },
          { ...mockPartners[1], pendingRequest: null },
        ],
      }),
    }) as unknown as typeof fetch;

    render(
      <MemoryRouter>
        <EducationPartnersPage />
      </MemoryRouter>,
    );

    // One badge in desktop table and one in phone card for the single partner with a request.
    expect((await screen.findAllByText("طلب صرف")).length).toBe(2);
  });

  it("saves partner settings", async () => {
    render(
      <MemoryRouter>
        <EducationPartnersPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "إعدادات الشركاء" }));
    const hold = (await screen.findByLabelText("مدة تعليق العمولة")) as HTMLInputElement;
    await vi.waitFor(() => expect(hold.value).toBe("14"));
    fireEvent.change(hold, { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    await vi.waitFor(() => expect(calls.some((c) => c.init?.method === "PUT")).toBe(true));
    const put = calls.find((c) => c.init?.method === "PUT");
    expect(JSON.parse(String(put?.init?.body))).toEqual({
      ...settings,
      holdDays: 7,
      notifyPartners: false,
    });
  });

  it("toggles and sends the partner WhatsApp notifications switch", async () => {
    render(
      <MemoryRouter>
        <EducationPartnersPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "إعدادات الشركاء" }));
    const toggle = await screen.findByRole("switch", { name: "رسائل واتساب للشركاء" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    await vi.waitFor(() => expect(calls.some((c) => c.init?.method === "PUT")).toBe(true));
    const put = calls.find((c) => c.init?.method === "PUT");
    expect(JSON.parse(String(put?.init?.body))).toEqual({
      ...settings,
      notifyPartners: true,
    });
  });

  it("tells staff why messages to partners do not go out", async () => {
    global.fetch = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: String(url).includes("partners/settings")
          ? { holdDays: 14, defaultMarketerRate: 10, defaultSchoolRate: 10, contractAlertDays: 30, notifyPartners: true, messageProblem: "رقم الواتساب مش متصل" }
          : [],
      }),
    })) as unknown as typeof fetch;
    render(
      <MemoryRouter>
        <EducationPartnersPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "إعدادات الشركاء" }));
    expect(await screen.findByText("رقم الواتساب مش متصل")).toBeInTheDocument();
  });
});
