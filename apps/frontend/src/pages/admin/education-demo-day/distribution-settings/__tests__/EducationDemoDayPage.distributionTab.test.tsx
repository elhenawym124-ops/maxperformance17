import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import EducationDemoDayPage from "../../EducationDemoDayPage";
import { checkDistributionManageAccess, fetchDistributionSettings } from "../api";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "ar" } }),
}));

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

jest.mock("../api", () => ({
  checkDistributionManageAccess: jest.fn(),
  fetchDistributionSettings: jest.fn(),
  saveDistributionSettings: jest.fn(),
  simulateDistribution: jest.fn(),
  apiErrorMessage: (error: any, fallback: string) => error?.message || fallback,
}));

jest.mock("../../api", () => ({
  fetchDemoDays: jest.fn().mockResolvedValue([]),
  fetchDemoDayDetail: jest.fn().mockResolvedValue(null),
  saveDemoDay: jest.fn().mockResolvedValue({}),
  deleteDemoDay: jest.fn().mockResolvedValue(undefined),
  registerAttendee: jest.fn().mockResolvedValue({}),
  updateAttendeeStatus: jest.fn().mockResolvedValue(undefined),
  updateAttendeeDetails: jest.fn().mockResolvedValue(undefined),
  convertAttendeeToStudent: jest.fn().mockResolvedValue({}),
  deleteAttendee: jest.fn().mockResolvedValue(undefined),
  fetchEducationLookup: jest.fn().mockResolvedValue({ subjects: [], teachers: [], packages: [], groups: [], branches: [] }),
  broadcastDemoDayReminder: jest.fn().mockResolvedValue({ sent: 0, total: 0 }),
  broadcastDemoDayLocationLink: jest.fn().mockResolvedValue({ sent: 0, total: 0 }),
  exportDemoDayAttendeesCsv: jest.fn().mockResolvedValue(new Blob()),
  moveAttendeeToDemoDay: jest.fn().mockResolvedValue({}),
  fetchDemoDayWhatsappStatus: jest.fn().mockResolvedValue(null),
  sendDemoDayTestMessage: jest.fn().mockResolvedValue({}),
  exportDemoDayExcel: jest.fn().mockResolvedValue(new Blob()),
  fetchUnifiedRegistrations: jest.fn().mockResolvedValue({
    items: [],
    totalFiltered: 0,
    counts: {
      total: 0,
      allRecords: 0,
      demoRequests: 0,
      demoBookings: 0,
      enrollments: 0,
      byStatus: { NEW: 0, PHONE_CONFIRMED: 0, ATTENDED: 0, NO_SHOW: 0, CANCELLED: 0 },
      upcomingDemoDaysCount: 0,
      assignedRequestsCount: 0,
    },
    programs: [],
  }),
  createDemoDayRequest: jest.fn().mockResolvedValue({}),
  updateRegistrationFollowUp: jest.fn().mockResolvedValue(undefined),
  assignDemoDayRequests: jest.fn().mockResolvedValue({ assignedCount: 0, skippedCount: 0 }),
  deleteDemoDayRequest: jest.fn().mockResolvedValue(undefined),
  fetchDemoLeadDistributionSettings: jest.fn().mockResolvedValue(null),
  assignRegistrationAssignee: jest.fn().mockResolvedValue({}),
}));

// The menu name comes from the settings context, which pulls in Vite-only modules.
jest.mock("../../../education-management/useEducationTabLabel", () => ({ useEducationTabLabel: () => "الديمو داي" }));
jest.mock("../../DemoDayEventsList", () => ({ DemoDayEventsList: () => null }));
jest.mock("../../DemoDayAttendeesTable", () => ({ DemoDayAttendeesTable: () => null }));
jest.mock("../../DemoDayModal", () => ({ DemoDayModal: () => null }));
jest.mock("../../DemoDayReportModal", () => ({ DemoDayReportModal: () => null }));
jest.mock("../../AddAttendeeModal", () => ({ AddAttendeeModal: () => null }));
jest.mock("../../EditAttendeeModal", () => ({ EditAttendeeModal: () => null }));
jest.mock("../../ConvertLeadModal", () => ({ ConvertLeadModal: () => null }));

describe("EducationDemoDayPage distribution settings tab", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("does not show the tab or load settings for an employee without permission", async () => {
    (checkDistributionManageAccess as jest.Mock).mockResolvedValue(false);

    render(
      <MemoryRouter initialEntries={["/admin/education/demo-day?tab=distribution-settings"]}>
        <EducationDemoDayPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(checkDistributionManageAccess).toHaveBeenCalled());
    expect(screen.queryByRole("tab", { name: /إعدادات التوزيع/ })).toBeNull();
    expect(fetchDistributionSettings).not.toHaveBeenCalled();
  });

  it("shows the tab for a supervisor without loading settings before it is opened", async () => {
    (checkDistributionManageAccess as jest.Mock).mockResolvedValue(true);

    render(
      <MemoryRouter initialEntries={["/admin/education/demo-day"]}>
        <EducationDemoDayPage />
      </MemoryRouter>
    );

    expect(await screen.findByRole("tab", { name: /إعدادات التوزيع/ })).toBeTruthy();
    expect(fetchDistributionSettings).not.toHaveBeenCalled();
  });
});
