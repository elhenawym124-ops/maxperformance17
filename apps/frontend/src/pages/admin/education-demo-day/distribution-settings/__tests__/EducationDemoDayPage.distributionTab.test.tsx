import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import EducationDemoDayPage from "../../EducationDemoDayPage";
import EducationConfirmationPage from "../../../education-confirmation/EducationConfirmationPage";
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

jest.mock("../../confirmation/ConfirmationView", () => ({
  __esModule: true,
  default: () => <div data-testid="confirmation-view">ConfirmationView</div>,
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

jest.mock("../../../education-management/useEducationTabLabel", () => ({
  useEducationTabLabel: (tab: string) => (tab === "confirmation" ? "التأكيد والمتابعة" : "الفعالية"),
}));
jest.mock("../../DemoDayEventsList", () => ({ DemoDayEventsList: () => null }));
jest.mock("../../DemoDayAttendeesTable", () => ({ DemoDayAttendeesTable: () => null }));
jest.mock("../../DemoDayModal", () => ({ DemoDayModal: () => null }));
jest.mock("../../DemoDayReportModal", () => ({ DemoDayReportModal: () => null }));
jest.mock("../../AddAttendeeModal", () => ({ AddAttendeeModal: () => null }));
jest.mock("../../EditAttendeeModal", () => ({ EditAttendeeModal: () => null }));
jest.mock("../../ConvertLeadModal", () => ({ ConvertLeadModal: () => null }));

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location-probe">{`${loc.pathname}${loc.search}`}</div>;
}

describe("EducationConfirmationPage standalone & legacy demo-day redirects", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("does not show distribution settings tab or load settings for an employee without permission", async () => {
    (checkDistributionManageAccess as jest.Mock).mockResolvedValue(false);

    render(
      <MemoryRouter initialEntries={["/admin/education/confirmation?tab=settings"]}>
        <EducationConfirmationPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(checkDistributionManageAccess).toHaveBeenCalled());
    expect(screen.getByRole("heading", { name: "التأكيد والمتابعة" })).toBeTruthy();
    expect(screen.getByTestId("confirmation-view")).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /إعدادات التوزيع/ })).toBeNull();
    expect(fetchDistributionSettings).not.toHaveBeenCalled();
  });

  it("shows the distribution settings tab for a supervisor without loading settings before it is opened", async () => {
    (checkDistributionManageAccess as jest.Mock).mockResolvedValue(true);

    render(
      <MemoryRouter initialEntries={["/admin/education/confirmation"]}>
        <EducationConfirmationPage />
      </MemoryRouter>
    );

    expect(await screen.findByRole("tab", { name: /إعدادات التوزيع/ })).toBeTruthy();
    expect(fetchDistributionSettings).not.toHaveBeenCalled();
  });

  it("redirects legacy /admin/education/demo-day?tab=confirmation to /admin/education/confirmation preserving filters", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/education/demo-day?tab=confirmation&bucket=NEW"]}>
        <Routes>
          <Route path="/admin/education/demo-day" element={<EducationDemoDayPage />} />
          <Route path="/admin/education/confirmation" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByTestId("location-probe")).toHaveTextContent(
      "/admin/education/confirmation?bucket=NEW"
    );
  });

  it("redirects legacy /admin/education/demo-day?tab=distribution-settings to /admin/education/confirmation?tab=settings", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/education/demo-day?tab=distribution-settings"]}>
        <Routes>
          <Route path="/admin/education/demo-day" element={<EducationDemoDayPage />} />
          <Route path="/admin/education/confirmation" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByTestId("location-probe")).toHaveTextContent(
      "/admin/education/confirmation?tab=settings"
    );
  });
});
