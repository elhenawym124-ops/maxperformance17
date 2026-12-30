/** @vitest-environment jsdom */

import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import AgencyPartnershipPage from "../AgencyPartnershipPage";

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockApiPatch = vi.fn();
const mockRefreshUser = vi.fn().mockResolvedValue(undefined);

vi.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
    patch: (...args: unknown[]) => mockApiPatch(...args),
  },
}));

vi.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({
    user: { id: "u_owner", role: "OWNER", companyId: "client_1" },
    refreshUser: mockRefreshUser,
  }),
}));

describe("esc_f641d1001cf6: AgencyPartnershipPage & SPA routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows missing-token guidance on /agency-partnership without token and renders incoming PENDING + EXPIRED requests", async () => {
    mockApiGet.mockImplementation((url: string) => {
      if (url === "/agency-partnership/incoming") {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              managedByAgency: null,
              partnerships: [
                {
                  id: "part_pending_1",
                  agencyCompanyId: "agency_1",
                  agencyName: "وكالة H2m",
                  status: "PENDING",
                  requestedModules: {
                    ads: "MANAGE",
                    orders_inventory: "REPORT_ONLY",
                    inbox: "NONE",
                    hr: "NONE",
                  },
                  createdAt: "2026-12-29T10:00:00.000Z",
                  expiresAt: "2027-01-12T10:00:00.000Z",
                },
                {
                  id: "part_expired_1",
                  agencyCompanyId: "agency_2",
                  agencyName: "وكالة قديمة",
                  status: "EXPIRED",
                  isExpired: true,
                  requestedModules: {
                    ads: "REPORT_ONLY",
                    orders_inventory: "NONE",
                    inbox: "NONE",
                    hr: "NONE",
                  },
                  createdAt: "2026-12-01T10:00:00.000Z",
                  expiresAt: "2026-12-15T10:00:00.000Z",
                },
              ],
            },
          },
        });
      }
      return Promise.resolve({ data: { success: true, data: [] } });
    });
    mockApiPost.mockResolvedValue({ data: { success: true } });

    render(
      <MemoryRouter initialEntries={["/agency-partnership"]}>
        <Routes>
          <Route path="/agency-partnership" element={<AgencyPartnershipPage />} />
          <Route path="/settings/agency-partnership" element={<AgencyPartnershipPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText("رابط الدعوة لا يحتوي على رمز الدعوة (Token)"),
    ).toBeInTheDocument();
    expect(screen.getByText("طلبات الشراكة الواردة")).toBeInTheDocument();
    expect(screen.getByText("وكالة H2m")).toBeInTheDocument();
    expect(screen.getByText("بانتظار موافقتك")).toBeInTheDocument();
    expect(screen.getByText("وكالة قديمة")).toBeInTheDocument();
    expect(screen.getByText("منتهية الصلاحية")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "موافقة وتفعيل" }));
    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith(
        "/agency-partnership/part_pending_1/approve",
        expect.objectContaining({
          agencyCompanyId: "agency_1",
          approvedModules: expect.objectContaining({ ads: "MANAGE" }),
        }),
      );
    });
  });

  it("still renders incoming requests list when invite token lookup fails", async () => {
    mockApiGet.mockImplementation((url: string) => {
      if (url.startsWith("/agency-partnership/invite/")) {
        return Promise.reject({
          response: { data: { message: "انتهت صلاحية رابط دعوة الشراكة" } },
        });
      }
      if (url === "/agency-partnership/incoming") {
        return Promise.resolve({
          data: {
            success: true,
            data: { managedByAgency: null, partnerships: [] },
          },
        });
      }
      return Promise.resolve({ data: { success: true, data: [] } });
    });

    render(
      <MemoryRouter initialEntries={["/agency-partnership?token=expired_tok"]}>
        <Routes>
          <Route path="/agency-partnership" element={<AgencyPartnershipPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("تعذر فتح رابط دعوة الشراكة")).toBeInTheDocument();
    expect(screen.getByText("انتهت صلاحية رابط دعوة الشراكة")).toBeInTheDocument();
    expect(screen.getByText("طلبات الشراكة الواردة")).toBeInTheDocument();
    expect(
      screen.getByText("لا توجد طلبات شراكة واردة لهذه الشركة حتى الآن."),
    ).toBeInTheDocument();
  });

  it("allows /agency-partnership in nginx $spa_allowed map so apex URL never returns 404", () => {
    const repoRoot = path.resolve(__dirname, "../../../../../..");
    const conf = fs.readFileSync(path.join(repoRoot, "nginx_configs/maxp.online.conf"), "utf8");
    const mapMatch = conf.match(/map \$uri \$spa_allowed \{([\s\S]*?)\n\}/);
    expect(mapMatch).not.toBeNull();
    expect(mapMatch?.[1] || "").toContain("|agency-partnership|");
  });
});
