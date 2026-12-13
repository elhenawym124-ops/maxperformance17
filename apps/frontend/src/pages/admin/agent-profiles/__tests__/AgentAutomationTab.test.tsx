// @vitest-environment jsdom
/**
 * Regression guard for the agent-profile "التشغيل التلقائي" tab:
 * 1. Every API path handed to tryApiFetch must be relative to /api/v1
 *    (buildApiUrl already prefixes it) — a `/api/v1/...` path becomes
 *    /api/v1/api/v1/... and dies with 404, which the tab swallowed silently.
 * 2. The run engine is template-scoped: agents without a shipping/stock
 *    template must not render "تشغيل الآن" or call the alerts endpoint.
 */

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockT = (key: string, fallback?: string | object) =>
  typeof fallback === "string" ? fallback : key;

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT }),
}));

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock("../types", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, tryApiFetch: apiMock };
});

import { AgentAutomationTab } from "../AgentAutomationTab";

const calls = () => apiMock.mock.calls.map((c) => String(c[0]));

afterEach(() => {
  cleanup();
  apiMock.mockReset();
});

describe("AgentAutomationTab API paths", () => {
  test("never double-prefixes /api/v1 and hides run engine for other templates", async () => {
    apiMock.mockResolvedValue(null);

    render(
      <AgentAutomationTab
        agent={{ id: "agent_1", name: "نور", role: "EDUCATION_CENTER", templateSlug: "codetreps-front-desk-agent" }}
      />,
    );

    await waitFor(() => expect(apiMock).toHaveBeenCalled());

    const paths = calls();
    expect(paths).toContain("/agent-manager/runtime");
    expect(paths.some((p) => p.includes("/api/v1"))).toBe(false);
    expect(paths.some((p) => p.includes("/alerts"))).toBe(false);
    expect(screen.queryByText("تشغيل الآن")).toBeNull();
    expect(screen.getByText("قسم التشغيل التلقائي لهذا الوكيل")).toBeTruthy();
  });

  test("runs the shipping engine through the relative run endpoint", async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path.startsWith("/agent-manager/runtime")) {
        return { success: true, running: 0, queued: 0, agents: [] };
      }
      if (path.startsWith("/agent-automation/followups")) {
        return { success: true, data: { items: [], counts: {}, total: 0 } };
      }
      if (path.startsWith("/agent-automation/shipping/delayed")) {
        return { success: true, items: [] };
      }
      if (path.startsWith("/agent-automation/shipping-agent/run")) {
        return { success: true, summary: { scanned: 2, alerts: 1, tickets: 0, errors: [] } };
      }
      if (path.startsWith("/agent-automation/shipping-agent/alerts")) {
        return { success: true, alerts: [] };
      }
      if (path.startsWith("/agent-automation/shipping-agent")) {
        return {
          success: true,
          settings: {
            enabled: false,
            minDays: 2,
            statuses: ["SHIPPED"],
            notifyAdmin: true,
            notifyCustomer: false,
            autoTicket: false,
            alertPhone: null,
            maxPerRun: 25,
            dryRun: false,
          },
        };
      }
      return null;
    });

    render(
      <AgentAutomationTab
        agent={{ id: "agent_2", name: "وكيل الشحن", role: "SHIPPING", templateSlug: "shipping-agent" }}
      />,
    );

    const runBtn = await screen.findByText("تشغيل الآن");
    fireEvent.click(runBtn);

    await waitFor(() => {
      expect(calls()).toContain("/agent-automation/shipping-agent/run");
    });

    const paths = calls();
    expect(paths).toContain("/agent-automation/shipping-agent/alerts?limit=20");
    expect(paths.some((p) => p.includes("/api/v1"))).toBe(false);
  });
});
