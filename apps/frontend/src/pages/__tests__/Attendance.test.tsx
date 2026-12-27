/* @vitest-environment jsdom */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Attendance from "../hr/Attendance";
import api from "../../services/api";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      language: "ar",
      changeLanguage: () => Promise.resolve(),
    },
  }),
}));

vi.mock("@/hooks/useAuthSimple", () => ({
  useAuth: () => ({ user: { id: "manager-1", role: "OWNER" } }),
}));

vi.mock("../../services/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("../../utils/i18n-toast", () => ({
  tToast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("Attendance Page Component", () => {
  const mockTodayStats = {
    totalEmployees: 10,
    present: 8,
    late: 1,
    absent: 1,
    timezone: "Africa/Cairo",
  };

  const mockEmployees = [
    {
      id: "emp-1",
      firstName: "أحمد",
      lastName: "علي",
      employeeNumber: "EMP-001",
    },
  ];

  const mockRecords = [
    {
      id: "rec-1",
      date: "2026-10-25T09:00:00.000Z",
      checkIn: "2026-10-25T09:05:00.000Z",
      checkOut: null,
      checkInLocation: null,
      checkOutLocation: null,
      checkInMethod: "manual",
      checkOutMethod: null,
      status: "PRESENT",
      workHours: 0,
      overtimeHours: 0,
      lateMinutes: 5,
      earlyLeaveMinutes: 0,
      notes: "ملاحظة حضور تجريبية",
      workMode: "OFFICE",
      employee: {
        id: "emp-1",
        firstName: "أحمد",
        lastName: "علي",
        employeeNumber: "EMP-001",
        avatar: "",
        department: { name: "تقنية المعلومات" },
      },
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();

    (api.get as any).mockImplementation((url: string) => {
      if (url.includes("/hr/attendance/today")) {
        return Promise.resolve({ data: mockTodayStats });
      }
      if (url.includes("/hr/employees")) {
        return Promise.resolve({ data: { employees: mockEmployees } });
      }
      if (url.includes("/hr/attendance")) {
        return Promise.resolve({
          data: {
            records: mockRecords,
            pagination: { total: 1, totalPages: 1, page: 1, limit: 20 },
            autoCloseSummary: { total: 0, pending: 0, reviewed: 0, adjusted: 0, dismissed: 0 },
            timezone: "Africa/Cairo",
          },
        });
      }
      return Promise.resolve({ data: {} });
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders page header and stats cards correctly", async () => {
    render(
      <MemoryRouter>
        <Attendance />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { level: 1, name: "الحضور والانصراف" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "الإحصائيات" }));

    await waitFor(() => {
      expect(screen.getByText("إجمالي الموظفين")).toBeDefined();
      expect(screen.getByText("10")).toBeDefined();
      expect(screen.getByText("8")).toBeDefined();
    });
  });

  it("loads and renders attendance table records", async () => {
    render(
      <MemoryRouter>
        <Attendance />
      </MemoryRouter>,
    );

    await waitFor(() => {
      const empMatches = screen.getAllByText("أحمد علي");
      expect(empMatches.length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("EMP-001").length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText("تقنية المعلومات")).toBeDefined();
      const presentMatches = screen.getAllByText("حاضر");
      expect(presentMatches.length).toBeGreaterThanOrEqual(1);
    });
  });

  it("opens manual attendance dialog on click", async () => {
    render(
      <MemoryRouter>
        <Attendance />
      </MemoryRouter>,
    );

    const manualBtn = screen.getByRole("button", { name: /تسجيل يدوي/i });
    fireEvent.click(manualBtn);

    await waitFor(() => {
      expect(screen.getByText("تسجيل حضور يدوي")).toBeDefined();
      expect(screen.getByText("اختر موظف")).toBeDefined();
    });
  });

  it("opens delete confirmation modal when delete button is clicked", async () => {
    render(
      <MemoryRouter>
        <Attendance />
      </MemoryRouter>,
    );

    await waitFor(() => {
      const empMatches = screen.getAllByText("أحمد علي");
      expect(empMatches.length).toBeGreaterThanOrEqual(1);
    });

    const deleteBtn = screen.getByTitle("حذف");
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(screen.getByText("حذف سجل حضور")).toBeDefined();
      expect(screen.getByText(/هل أنت متأكد من حذف هذا السجل بشكل نهائي؟/i)).toBeDefined();
    });
  });

  const listUrls = () =>
    (api.get as any).mock.calls
      .map((call: any[]) => call[0] as string)
      .filter((url: string) => url.startsWith("/hr/attendance?"));
  const lastListParams = () => new URLSearchParams(listUrls().at(-1)!.split("?")[1]);

  const renderPage = async (record: Record<string, unknown> = {}, path = "/hr/attendance") => {
    const base = (api.get as any).getMockImplementation();
    (api.get as any).mockImplementation((url: string) =>
      url.startsWith("/hr/attendance?")
        ? Promise.resolve({
            data: {
              records: [{ ...mockRecords[0], ...record }],
              pagination: { total: 45, totalPages: 3 },
            },
          })
        : base(url),
    );
    render(
      <MemoryRouter initialEntries={[path]}>
        <Attendance />
      </MemoryRouter>,
    );
    await screen.findAllByText("EMP-001");
  };

  const goToPage2 = async () => {
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    await waitFor(() => expect(lastListParams().get("page")).toBe("2"));
    await screen.findAllByText("EMP-001");
  };

  it("highlights the 'all' tab on open", async () => {
    await renderPage();
    expect(screen.getByRole("button", { name: "الكل" }).className).toContain("font-semibold");
  });

  it("never sends the 'all' tab as a status and returns to page 1", async () => {
    await renderPage();
    await goToPage2();

    fireEvent.click(screen.getByRole("button", { name: "إغلاق تلقائي" }));
    await waitFor(() => expect(lastListParams().get("autoClosedOnly")).toBe("true"));
    expect(lastListParams().has("status")).toBe(false);
    expect(lastListParams().get("page")).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: "الكل" }));
    await waitFor(() => expect(lastListParams().has("autoClosedOnly")).toBe(false));
    expect(lastListParams().has("status")).toBe(false);
  });

  it("clears the auto-close review filter when leaving it through a tab", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "السجلات المنتظرة" }));
    await waitFor(() => expect(lastListParams().get("autoCloseReviewStatus")).toBe("PENDING"));

    fireEvent.click(screen.getByRole("button", { name: "الكل" }));
    await waitFor(() => expect(lastListParams().has("autoCloseReviewStatus")).toBe(false));
  });

  it.each(["/hr/attendance", "/hr/attendance?layout=legacy"])(
    "returns to page 1 when a filter changes (%s)",
    async (path) => {
      await renderPage({}, path);
      await goToPage2();

      const employeeSelect = screen
        .getAllByRole("combobox")
        .find((el) => el.querySelector('option[value="emp-1"]'))!;
      fireEvent.change(employeeSelect, { target: { value: "emp-1" } });
      await waitFor(() => expect(lastListParams().get("employeeId")).toBe("emp-1"));
      expect(lastListParams().get("page")).toBe("1");
    },
  );

  it("sends the employee id from the mobile check-in and check-out buttons", async () => {
    (api.post as any).mockResolvedValue({ data: {} });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "تسجيل انصراف" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/hr/attendance/check-out", {
        employeeId: "emp-1",
        method: "manual",
      }),
    );
    cleanup();

    await renderPage({ id: "temp-emp-1", checkIn: null, status: "ABSENT" });
    fireEvent.click(screen.getByRole("button", { name: "تسجيل حضور" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/hr/attendance/check-in", {
        employeeId: "emp-1",
        method: "manual",
      }),
    );
  });

  it("opens the mobile map at the recorded location", async () => {
    await renderPage({ checkInLocation: JSON.stringify({ latitude: 30.05, longitude: 31.23 }) });
    fireEvent.click(screen.getByRole("button", { name: "الموقع" }));
    const map = await screen.findByTitle("Google Maps Location");
    expect(map.getAttribute("src")).toContain("q=30.05,31.23");
  });
});
