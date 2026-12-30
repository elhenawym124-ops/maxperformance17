import React from "react";
import { render, screen } from "@testing-library/react";
import { CustomerProfileHeader } from "../customer-profile/CustomerProfileHeader";
import type { InboxConversation } from "../../../../types/inbox.types";

jest.mock("../../../../services/apiClient", () => ({ apiClient: {} }));
jest.mock("../../../../hooks/useAuthSimple", () => ({ AuthContext: jest.requireActual("react").createContext(undefined), useAuth: () => ({}), useOptionalAuth: () => undefined }));
jest.mock("../../StatusDropdown/StatusDropdown", () => ({ __esModule: true, default: () => null }));
jest.mock("../../AssignmentDropdown/AssignmentDropdown", () => ({ __esModule: true, default: () => null }));
jest.mock("../../../../utils/imageUrl", () => ({
  __esModule: true,
  getInboxCustomerAvatarUrl: () => null,
  getInboxExternalImageUrl: (value: string) => value,
}));

const conversation = {
  id: "conv-1",
  companyId: "comp-1",
  platform: "facebook",
  customerId: "cust-1",
  customerName: "مالك أشرف",
  customerPhone: "01000000000",
  status: "open",
  lastMessage: "مرحبا",
  lastMessageTime: new Date().toISOString(),
  unreadCount: 0,
  isPriority: false,
  assignedTo: null,
  assignedToName: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
} as unknown as InboxConversation;

const educationCapabilities = {
  vertical: "education",
  specialtyLabel: "أكاديمية وتعليم",
  primaryAction: { id: "appointment", label: "حجز ديمو داي / تسجيل Lead" },
  recordsTabLabel: "المواعيد",
  kpiLabels: { countLabel: "المواعيد", valueLabel: "المدفوعات" },
};

const commerceCapabilities = {
  vertical: "commerce",
  specialtyLabel: "متجر إلكتروني",
  primaryAction: { id: "order", label: "إنشاء طلب سريع" },
  recordsTabLabel: "الطلبات",
  kpiLabels: { countLabel: "الطلبات", valueLabel: "إجمالي القيمة" },
};

describe("CustomerProfileHeader education KPI split", () => {
  it("shows demo-day bookings next to appointments and payments", () => {
    render(
      <CustomerProfileHeader
        conversation={conversation}
        ordersCount={0}
        ltv={0}
        effectiveStatus="open"
        verticalCapabilities={educationCapabilities as any}
        verticalContext={
          {
            vertical: "education",
            summary: { primaryCount: 0, secondaryValue: 0, demoDayCount: 2, items: [] },
          } as any
        }
      />,
    );

    expect(screen.getByText("ديمو داي")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("المواعيد")).toBeTruthy();
    expect(screen.getByText("المدفوعات")).toBeTruthy();
  });

  it("keeps the two-cell KPI for commerce tenants", () => {
    render(
      <CustomerProfileHeader
        conversation={conversation}
        ordersCount={3}
        ltv={1500}
        effectiveStatus="open"
        verticalCapabilities={commerceCapabilities as any}
        verticalContext={
          {
            vertical: "commerce",
            summary: { primaryCount: 3, secondaryValue: 1500, demoDayCount: 5, items: [] },
          } as any
        }
      />,
    );

    expect(screen.queryByText("ديمو داي")).toBeNull();
    expect(screen.getByText("الطلبات")).toBeTruthy();
    expect(screen.getByText("إجمالي القيمة")).toBeTruthy();
  });
});
