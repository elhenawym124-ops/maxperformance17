// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import EducationPartnerPortalPage from "../EducationPartnerPortalPage";

const mockPortalResponse = {
  companyName: "أكاديمية النور",
  partner: {
    name: "أحمد المسوق",
    kind: "MARKETER" as const,
    code: "MKT10",
    commissionType: "PERCENTAGE" as const,
    commissionValue: 10,
    contractStatus: "ACTIVE" as const,
    contractEnd: null,
    isActive: true,
    couponCode: "NOOR10",
  },
  balance: {
    due: 1250,
    pending: 300,
    earned: 2000,
    paid: 450,
    students: 4,
  },
  students: [
    { firstName: "يوسف", linkedAt: "2026-05-01T10:00:00.000Z", channel: "LINK" as const, isActive: true },
  ],
  commissions: [
    {
      id: "c-1",
      entryType: "EARNING" as const,
      amount: 250,
      status: "OPEN" as const,
      availableAt: "2026-05-05T10:00:00.000Z",
      paidAt: null,
      createdAt: "2026-05-01T10:00:00.000Z",
      studentFirstName: "يوسف",
    },
  ],
  payouts: [],
  demoDays: [
    {
      id: "dd-1",
      title: "يوم تجريبي برمجة",
      scheduledAt: "2026-06-15T15:00:00.000Z",
    },
  ],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const renderPortal = (token = "valid-token-1234567890") =>
  render(
    <MemoryRouter initialEntries={[`/education/partner/${token}`]}>
      <Routes>
        <Route path="/education/partner/:token" element={<EducationPartnerPortalPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe("EducationPartnerPortalPage", () => {
  it("renders partner name, due balance, and booking link with ref code", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: mockPortalResponse }),
    }) as unknown as typeof fetch;

    renderPortal();

    expect(await screen.findByText("أحمد المسوق")).toBeInTheDocument();
    expect(screen.getByText("1,250")).toBeInTheDocument();
    const bookingText = screen.getByText(/\/education\/demo\/dd-1\?ref=MKT10/);
    expect(bookingText).toBeInTheDocument();
  });

  it("shows invalid or expired message on 404", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ success: false, error: "الرابط غير صالح" }),
    }) as unknown as typeof fetch;

    renderPortal("invalid-token-1234567890");

    expect(await screen.findByText("الرابط غير صالح أو انتهى")).toBeInTheDocument();
  });
});
