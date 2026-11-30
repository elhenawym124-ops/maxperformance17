// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MyDashboard from "../employee/MyDashboard";
import api from "../../services/api";

vi.mock("../../services/api", () => ({
  default: {
    get: vi.fn(),
  },
}));

vi.mock("../../hooks/useAuthSimple", () => ({
  useAuth: () => ({
    user: {
      id: "u1",
      firstName: "مريم",
      lastName: "نبيل",
      company: {
        activeApps: ["hr-pro"],
      },
    },
  }),
}));

describe("MyDashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (api.get as any).mockImplementation((url: string) => {
      if (url.includes("/employees/me")) {
        return Promise.resolve({
          data: {
            employee: {
              id: "emp-1",
              firstName: "مريم",
              lastName: "نبيل",
              email: "mariam@example.com",
              avatar: "",
              employeeNumber: "EMP-777",
              department: { name: "التسويق", color: "#3b82f6" },
              position: { title: "مدير تسويق" },
              hireDate: "2024-01-01",
              annualLeaveBalance: 21,
              sickLeaveBalance: 14,
            },
          },
        });
      }
      return Promise.resolve({ data: {} });
    });
  });

  it("renders employee profile summary and leave balance", async () => {
    render(
      <MemoryRouter>
        <MyDashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("EMP-777")).toBeInTheDocument();
      expect(screen.getByText("مدير تسويق")).toBeInTheDocument();
      expect(screen.getByText("21")).toBeInTheDocument();
    });
  });
});
