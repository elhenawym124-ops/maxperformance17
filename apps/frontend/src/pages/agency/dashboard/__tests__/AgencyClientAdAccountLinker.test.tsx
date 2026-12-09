import React from "react";
import { render, screen, waitFor } from "@testing-library/react";

const mockGetSavedAdAccounts = jest.fn();

jest.mock("../../../../services/facebookAdsService", () => ({
  facebookAdsService: {
    getSavedAdAccounts: (...args: unknown[]) =>
      mockGetSavedAdAccounts(...args),
  },
}));

import { AgencyClientAdAccountLinker } from "../AgencyClientAdAccountLinker";

const savedAccount = {
  id: "fa_1",
  companyId: "c1",
  accountId: "999888777666",
  name: "حساب تجربة",
  currency: "EGP",
  timezone: "Africa/Cairo",
  isActive: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("AgencyClientAdAccountLinker", () => {
  beforeEach(() => {
    mockGetSavedAdAccounts.mockReset();
  });

  it("يفتح على الإدخال اليدوي لما مفيش حسابات محفوظة", async () => {
    mockGetSavedAdAccounts.mockResolvedValue([]);
    render(<AgencyClientAdAccountLinker value="" onChange={jest.fn()} />);

    await waitFor(() =>
      expect(mockGetSavedAdAccounts).toHaveBeenCalledTimes(1),
    );
    expect(screen.getByPlaceholderText("act_123456789")).toBeTruthy();
    expect(screen.queryByText("من الحسابات المتصلة")).toBeNull();
  });

  it("يعرض الحساب المحفوظ كاختيار لما الـ ID يكون موجود", async () => {
    mockGetSavedAdAccounts.mockResolvedValue([savedAccount]);
    render(
      <AgencyClientAdAccountLinker
        value="act_999888777666"
        onChange={jest.fn()}
      />,
    );

    await waitFor(() =>
      expect(screen.getByText(/حساب تجربة/)).toBeTruthy(),
    );
    expect(screen.queryByPlaceholderText("act_123456789")).toBeNull();
  });

  it("يظهر خطأ الصيغة ويمنع الاعتماد على قيمة غير صالحة", async () => {
    mockGetSavedAdAccounts.mockResolvedValue([]);
    render(<AgencyClientAdAccountLinker value="abc" onChange={jest.fn()} />);

    await waitFor(() =>
      expect(screen.getByText(/صيغة غير صحيحة/)).toBeTruthy(),
    );
    const input = screen.getByPlaceholderText("act_123456789");
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });
});
