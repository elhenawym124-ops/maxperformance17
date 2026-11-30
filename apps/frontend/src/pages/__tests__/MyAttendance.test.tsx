// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import MyAttendance from "../employee/MyAttendance";
import api from "../../services/api";

vi.mock("../../services/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock("../../hooks/useAuthSimple", () => ({
  useAuth: () => ({
    user: {
      id: "u1",
      firstName: "أحمد",
      lastName: "سمير",
      timezone: "Africa/Cairo",
    },
  }),
}));

describe("MyAttendance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (api.get as any).mockImplementation((url: string) => {
      if (url.includes("/my-today")) {
        return Promise.resolve({
          data: {
            attendance: {
              id: "att-1",
              date: "2026-10-26",
              checkIn: null,
              checkOut: null,
              checkInLocation: null,
              checkOutLocation: null,
              status: "PRESENT",
              workHours: null,
              lateMinutes: 0,
              earlyLeaveMinutes: 0,
            },
          },
        });
      }
      if (url.includes("/my-stats")) {
        return Promise.resolve({
          data: {
            stats: {
              totalDays: 20,
              presentDays: 18,
              lateDays: 2,
              absentDays: 0,
              totalWorkHours: 145.5,
              totalOvertimeHours: 4.5,
              attendanceRate: 90,
            },
          },
        });
      }
      if (url.includes("/goals/today")) {
        return Promise.resolve({
          data: {
            goals: [
              {
                id: "g1",
                title: "مراجعة الطلبات اليومية",
                targetValue: 50,
                currentValue: 25,
                progress: 50,
                unit: "طلب",
              },
            ],
          },
        });
      }
      return Promise.resolve({
        data: {
          attendance: [],
          pagination: { hasMore: false },
        },
      });
    });
  });

  it("renders clock, check-in button, daily goals, and stats", async () => {
    render(<MyAttendance />);

    await waitFor(() => {
      expect(
        screen.getByTestId("attendance-checkin-button"),
      ).toBeInTheDocument();
      expect(screen.getByText("مراجعة الطلبات اليومية")).toBeInTheDocument();
      expect(screen.getByText("90.0%")).toBeInTheDocument();
    });
  });
});
