import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { AgentChannelsTab } from "../AgentChannelsTab";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback: string, options?: Record<string, unknown>) =>
      String(fallback).replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(options?.[name] ?? "")),
    i18n: { language: "ar" },
  }),
}));

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() },
}));

const mockToast = require("sonner").toast as {
  success: jest.Mock;
  error: jest.Mock;
  warning: jest.Mock;
};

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
  { key: "dashboard", label: "المساعد التنفيذي" },
];

const accounts = [
  { channel: "whatsapp", accountId: "session-1", label: "0501234567", status: "CONNECTED" },
  { channel: "whatsapp", accountId: "session-2", label: "0559876543", status: "DISCONNECTED" },
  { channel: "telegram", accountId: "bot-1", label: "@support_bot", status: "CONNECTED" },
];

const agents = [
  { id: "agent-1", name: "ياسمين", status: "ACTIVE" },
  { id: "agent-2", name: "سارة", status: "ACTIVE" },
];

let bindings = [
  { channel: "whatsapp", account_id: "session-1", agent_id: "agent-1", is_active: true },
  { channel: "telegram", account_id: "bot-1", agent_id: "agent-2", is_active: true },
];

let putBodies: { bindings: { channel: string; account_id: string; agent_id: string; is_active: boolean }[] }[] = [];
let posts: { url: string; body: string }[] = [];

function mockFetch(options: { failPut?: boolean; warning?: string | null } = {}) {
  global.fetch = jest.fn().mockImplementation(async (url: string, init: RequestInit = {}) => {
    const target = String(url);
    if (init.method === "POST" && target.includes("/channel-accounts/")) {
      posts.push({ url: target, body: String(init.body || "{}") });
      if (target.includes("/whatsapp")) {
        return {
          ok: true,
          json: async () => ({ success: true, connectUrl: "/whatsapp?session=session-9" }),
        };
      }
      return { ok: true, json: async () => ({ success: true, account: { accountId: "bot-9" } }) };
    }
    if (init.method === "PUT") {
      if (options.failPut) {
        return { ok: false, status: 500, json: async () => ({ success: false, error: "save failed" }) };
      }
      putBodies.push(JSON.parse(String(init.body)));
      return { ok: true, json: async () => ({ success: true, bindings }) };
    }
    if (target.includes("/agent-manager/channel-bindings")) {
      return {
        ok: true,
        json: async () => ({
          success: true,
          channels,
          accounts,
          bindings,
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
    bindings = [
      { channel: "whatsapp", account_id: "session-1", agent_id: "agent-1", is_active: true },
      { channel: "telegram", account_id: "bot-1", agent_id: "agent-2", is_active: true },
    ];
    putBodies = [];
    posts = [];
    mockFetch();
  });

  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it("shows only this agent's channels plus what is still free", async () => {
    render(<AgentChannelsTab agentId="agent-1" agentName="ياسمين" />);

    await waitFor(() => expect(screen.getByText("0501234567")).toBeInTheDocument());

    expect(screen.getByText("قنوات ياسمين")).toBeInTheDocument();
    expect(screen.getByText("0559876543")).toBeInTheDocument();
    expect(screen.getByText("المساعد التنفيذي")).toBeInTheDocument();
    // Telegram belongs to سارة, so it is listed as taken, not as available.
    expect(screen.getByText("مربوط بـ سارة")).toBeInTheDocument();
  });

  it("attaches a free channel to this agent and keeps other agents' bindings", async () => {
    render(<AgentChannelsTab agentId="agent-1" agentName="ياسمين" />);

    await waitFor(() => expect(screen.getByText("0559876543")).toBeInTheDocument());

    const attachButtons = screen.getAllByRole("button", { name: /ربط/ });
    fireEvent.click(attachButtons[0]);

    await waitFor(() => expect(putBodies).toHaveLength(1));

    const payload = putBodies[0].bindings;
    expect(payload).toEqual(
      expect.arrayContaining([
        { channel: "telegram", account_id: "bot-1", agent_id: "agent-2", is_active: true },
        { channel: "whatsapp", account_id: "session-1", agent_id: "agent-1", is_active: true },
      ]),
    );
    expect(payload).toHaveLength(3);
  });

  it("detaches a channel from this agent without touching the others", async () => {
    render(<AgentChannelsTab agentId="agent-1" agentName="ياسمين" />);

    await waitFor(() => expect(screen.getByRole("button", { name: /فصل/ })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /فصل/ }));

    await waitFor(() => expect(putBodies).toHaveLength(1));

    expect(putBodies[0].bindings).toEqual([
      { channel: "telegram", account_id: "bot-1", agent_id: "agent-2", is_active: true },
    ]);
  });

  it("surfaces a save failure and keeps the screen usable", async () => {
    mockFetch({ failPut: true });
    render(<AgentChannelsTab agentId="agent-1" agentName="ياسمين" />);

    await waitFor(() => expect(screen.getByText("0559876543")).toBeInTheDocument());
    fireEvent.click(screen.getAllByRole("button", { name: /ربط/ })[0]);

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("save failed"));
    expect(mockToast.error).toHaveBeenCalled();
  });

  it("connects a Telegram bot straight to this agent", async () => {
    render(<AgentChannelsTab agentId="agent-1" agentName="ياسمين" />);

    await waitFor(() => expect(screen.getByText("0501234567")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /إضافة قناة/ }));
    fireEvent.change(screen.getByPlaceholderText("123456789:AA…"), {
      target: { value: "123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ربط القناة/ }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].url).toContain("/channel-accounts/telegram");
    expect(JSON.parse(posts[0].body)).toMatchObject({ agentId: "agent-1" });
  });

  it("creates a WhatsApp number and offers the QR step", async () => {
    render(<AgentChannelsTab agentId="agent-1" agentName="ياسمين" />);

    await waitFor(() => expect(screen.getByText("0501234567")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /إضافة قناة/ }));
    fireEvent.click(screen.getByRole("button", { name: "واتساب" }));
    fireEvent.click(screen.getByRole("button", { name: /ربط القناة/ }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].url).toContain("/channel-accounts/whatsapp");
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /إكمال مسح QR/ })).toHaveAttribute(
        "href",
        "/whatsapp?session=session-9",
      ),
    );
  });

  it("keeps the channel list visible when the ai-service lookup warns", async () => {
    mockFetch({ warning: "ai-service down" });
    render(<AgentChannelsTab agentId="agent-1" agentName="ياسمين" />);

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("ai-service down"));
    expect(screen.getByText("0501234567")).toBeInTheDocument();
  });
});
