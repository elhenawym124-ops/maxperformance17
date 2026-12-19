import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AutoDistributionRules from "../AutoDistributionRules";
import { apiClient } from "../../../services/apiClient";

afterEach(() => cleanup());

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

jest.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

const activeCarrier = {
  id: "carrier-mega",
  name: "Mega (ميجا)",
  providerKey: "MEGA",
  integrationMode: "LIVE",
  isActive: true,
  settings: "{}",
};

const inactiveCarrier = {
  id: "carrier-bosta",
  name: "بوستا (Bosta)",
  providerKey: "BOSTA",
  integrationMode: "LIVE",
  isActive: false,
  settings: "{}",
};

const groupWithInactiveMember = {
  id: "group-1",
  name: "مجموعة تجريبية",
  isActive: true,
  priority: 100,
  strategy: "PRIORITY",
  resetPeriod: "NONE",
  onExhausted: "NEXT_MEMBER",
  allowCarrierFallback: true,
  scope: {},
  fallbackCarrierIds: [inactiveCarrier.id],
  members: [
    {
      id: "member-1",
      shippingCompanyId: inactiveCarrier.id,
      carrierName: inactiveCarrier.name,
      carrierActive: false,
      isActive: true,
      priority: 100,
      weight: 1,
      quota: null,
      batchOrder: 0,
      usedCount: 0,
    },
  ],
};

let groups: any[] = [];

const mockGet = (url: string) => {
  if (url === "/shipping-companies") {
    return Promise.resolve({ data: { success: true, data: [activeCarrier, inactiveCarrier] } });
  }
  if (url === "/shipping-companies/distribution/groups") {
    return Promise.resolve({
      data: { success: true, data: groups, carriers: [activeCarrier, inactiveCarrier] },
    });
  }
  if (url === "/shipping-companies/distribution/decisions") {
    return Promise.resolve({ data: { success: true, data: [] } });
  }
  return Promise.resolve({ data: { success: true, data: [] } });
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <AutoDistributionRules />
    </MemoryRouter>,
  );

describe("AutoDistributionRules carrier visibility", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    groups = [];
    (apiClient.get as jest.Mock).mockImplementation(mockGet);
  });

  it("shows only active shipping companies and requests the active list", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: /أهلية الشركات/ }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Mega (ميجا)" })).toBeInTheDocument();
    });
    expect(screen.getByTestId(`carrier-rule-${activeCarrier.id}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`carrier-rule-${inactiveCarrier.id}`)).not.toBeInTheDocument();
    expect(screen.queryByText(/بوستا/)).not.toBeInTheDocument();
    expect(apiClient.get).toHaveBeenCalledWith("/shipping-companies", {
      params: { all: "true", includeAllAccounts: "true", status: "active" },
    });
  });

  it("limits new group carrier and fallback pickers to active companies", async () => {
    renderPage();

    const newGroupButton = await screen.findByTestId("new-distribution-group");
    await waitFor(() => expect(newGroupButton).toBeEnabled());
    fireEvent.click(newGroupButton);

    const memberSelect = screen.getByTestId("member-carrier-0") as HTMLSelectElement;
    expect(Array.from(memberSelect.options).map((option) => option.value)).toEqual([
      activeCarrier.id,
    ]);
    expect(screen.getByTestId("group-allow-fallback")).not.toBeChecked();
    expect(screen.queryByTestId(`fallback-carrier-${activeCarrier.id}`)).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("group-allow-fallback"));
    expect(screen.queryByTestId(`fallback-carrier-${inactiveCarrier.id}`)).not.toBeInTheDocument();
    expect(screen.getByTestId(`fallback-carrier-${activeCarrier.id}`)).toBeInTheDocument();
  });

  it("allows selecting multiple governorates and saves fallback disabled by default", async () => {
    (apiClient.post as jest.Mock).mockResolvedValue({
      data: { success: true, data: { id: "new-group" } },
    });
    renderPage();

    const newGroupButton = await screen.findByTestId("new-distribution-group");
    await waitFor(() => expect(newGroupButton).toBeEnabled());
    fireEvent.click(newGroupButton);
    fireEvent.change(screen.getByTestId("group-name"), {
      target: { value: "توزيع القاهرة والجيزة" },
    });

    fireEvent.click(screen.getByTestId("group-governorates-toggle"));
    fireEvent.click(screen.getByTestId("group-governorates-option-cairo"));
    fireEvent.click(screen.getByTestId("group-governorates-option-giza"));
    expect(screen.getByTestId("group-governorates-chips")).toHaveTextContent("القاهرة");
    expect(screen.getByTestId("group-governorates-chips")).toHaveTextContent("الجيزة");

    fireEvent.click(screen.getByTestId("save-group"));
    await waitFor(() => expect(apiClient.post).toHaveBeenCalled());
    const [url, payload] = (apiClient.post as jest.Mock).mock.calls[0];
    expect(url).toBe("/shipping-companies/distribution/groups");
    expect(payload.scope.governorates).toEqual(["القاهرة", "الجيزة"]);
    expect(payload.allowCarrierFallback).toBe(false);
    expect(payload.fallbackCarrierIds).toEqual([]);
  });

  it("keeps a saved inactive member editable and labelled as inactive", async () => {
    groups = [groupWithInactiveMember];
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("distribution-group-مجموعة تجريبية")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /تعديل/ }));

    const memberSelect = screen.getByTestId("member-carrier-0") as HTMLSelectElement;
    expect(Array.from(memberSelect.options).map((option) => option.value)).toEqual([
      activeCarrier.id,
      inactiveCarrier.id,
    ]);
    expect(memberSelect.value).toBe(inactiveCarrier.id);
    expect(screen.getByTestId(`fallback-carrier-${inactiveCarrier.id}`)).toBeChecked();
  });
});
