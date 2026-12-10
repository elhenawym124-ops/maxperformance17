import { cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { AgentChannelsTab } from "../AgentChannelsTab";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback: string, options?: Record<string, unknown>) =>
      String(fallback).replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(options?.[name] ?? "")),
    i18n: { language: "ar" },
  }),
}));

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));

jest.mock("../../../../utils/tokenManager", () => ({
  __esModule: true,
  default: { createAuthHeaders: () => ({ Authorization: "Bearer test-token" }) },
}));

jest.mock("../../../../utils/urlHelper", () => ({
  __esModule: true,
  buildApiUrl: (path: string) => `http://localhost:3000/api/v1${path}`,
}));

const channels = [
  { key: "whatsapp", label: "واتساب" },
  { key: "telegram", label: "تيليجرام" },
];

const accounts = [
  { channel: "whatsapp", accountId: "session-1", label: "الرقم الأساسي", status: "CONNECTED" },
  { channel: "telegram", accountId: "bot-1", label: "بوت الدعم", status: "CONNECTED" },
];

const agents = [
  { id: "agent-1", name: "ياسمين", status: "ACTIVE" },
  { id: "agent-2", name: "سارة", status: "ARCHIVED" },
];

let fetchOptions: { warning?: string | null; fail?: boolean } = {};

function mockFetch() {
  global.fetch = jest.fn().mockImplementation(async (url: string) => {
    const options = fetchOptions;
    const target = String(url);
    if (options.fail && target.includes("channel-bindings")) {
      return {
        ok: false,
        status: 500,
        json: async () => ({ success: false, error: "ai-service down" }),
      };
    }
    if (target.includes("/agent-manager/channel-bindings")) {
      return {
        ok: true,
        json: async () => ({
          success: true,
          channels,
          accounts,
          bindings: [
            { channel: "whatsapp", account_id: "*", agent_id: "agent-1", is_active: true },
          ],
          warning: options.warning ?? null,
        }),
      };
    }
    if (target.includes("/agent-manager/agents")) {
      return { ok: true, json: async () => ({ success: true, agents }) };
    }
    return { ok: true, json: async () => ({ success: true }) };
  }) as unknown as typeof fetch;
}

describe("AgentChannelsTab", () => {
  beforeEach(() => {
    fetchOptions = {};
    mockFetch();
  });

  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it("renders a default row for every channel and a row per connected account", async () => {
    render(<AgentChannelsTab agentId="agent-1" />);

    await waitFor(() => expect(screen.getByText("كل حسابات واتساب")).toBeInTheDocument());

    expect(screen.getByText("كل حسابات تيليجرام")).toBeInTheDocument();
    expect(screen.getByText("الرقم الأساسي")).toBeInTheDocument();
    expect(screen.getByText("بوت الدعم")).toBeInTheDocument();
  });

  it("keeps Save and Discard disabled until something changes", async () => {
    render(<AgentChannelsTab agentId="agent-1" />);

    await waitFor(() => expect(screen.getByText("كل حسابات واتساب")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /حفظ/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /تراجع/ })).toBeDisabled();
  });

  it("counts only active agents as assignable", async () => {
    render(<AgentChannelsTab agentId="agent-1" />);

    await waitFor(() => expect(screen.getByText("1 وكيل متاح")).toBeInTheDocument());
  });

  it("surfaces an ai-service warning without hiding the channel rows", async () => {
    fetchOptions = { warning: "ai-service down" };
    render(<AgentChannelsTab agentId="agent-1" />);

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("ai-service down"));
    await waitFor(() => expect(screen.getByText("كل حسابات واتساب")).toBeInTheDocument());
  });

  it("shows a load error instead of crashing when the endpoint fails", async () => {
    fetchOptions = { fail: true };
    render(<AgentChannelsTab agentId="agent-1" />);

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("ai-service down"));
  });
});
