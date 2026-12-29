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
