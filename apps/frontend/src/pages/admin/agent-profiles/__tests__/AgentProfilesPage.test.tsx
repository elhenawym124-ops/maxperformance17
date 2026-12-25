// Jest flavour (npm test): this checkout's vitest 4 cannot start against vite 5.
import React from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { cleanup, configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AgentProfilesPage from "../AgentProfilesPage";
import { sandboxApi } from "../../ai-agent-sandbox/services/sandboxApi";

jest.setTimeout(20000);

// One stable `t`: the loaders memoise on it, and a fresh function per render refetches forever.
const mockT = (key: string, fallback?: string) => fallback || key;
jest.mock("@/hooks/useMyCompanies", () => ({ useMyCompanies: () => ({ companies: [], openId: null }) }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT }),
}));

jest.mock("../../ai-agent-sandbox/services/sandboxApi", () => ({
  sandboxApi: { getAgents: jest.fn(), getAgentProfile: jest.fn() },
}));

// The real client reads import.meta.env, which Jest cannot parse.
jest.mock("../../../../services/apiClient", () => ({
  apiClient: { get: jest.fn().mockResolvedValue({ data: { success: true, subscriptions: [] } }) },
}));

jest.mock("@/components/unified-agent-chat/UnifiedAgentChat", () => ({
  UnifiedAgentChat: ({ agentId, agentSwitcher }: { agentId: string; agentSwitcher?: React.ReactNode }) => (
    <div>
      <div data-testid="agent-chat">Chat with {agentId}</div>
      <div data-testid="composer-agent-switcher">{agentSwitcher}</div>
    </div>
  ),
}));

jest.mock("../AgentOverviewTab", () => ({
  __esModule: true,
  default: ({ profile }: { profile: { agent: { name?: string } } }) => (
    <div data-testid="agent-overview-tab">Overview for {profile?.agent?.name}</div>
  ),
}));

jest.mock("../AgentSettingsTab", () => ({
  __esModule: true,
  default: ({ draftName }: { draftName: string }) => (
    <div data-testid="agent-settings-tab">Settings for {draftName}</div>
  ),
}));

jest.mock("../AgentSkillsTab", () => ({
  __esModule: true,
  default: () => <div data-testid="agent-skills-tab">Skills</div>,
}));

jest.mock("../AgentToolsTab", () => ({
  __esModule: true,
  default: () => <div data-testid="agent-tools-tab">Tools</div>,
}));

jest.mock("../AgentGuardrailsTab", () => ({
  __esModule: true,
  default: () => <div data-testid="agent-guardrails-tab">Guardrails</div>,
}));

jest.mock("../CreateAgentDialog", () => ({
  __esModule: true,
  default: () => null,
}));

const SARAH = { id: "agent_active_1", name: "سارة — خدمة العملاء", role: "CUSTOMER_SUPPORT", status: "ACTIVE" };
const KARIM = { id: "agent_active_2", name: "كريم — مدير المتجر", role: "STORE_MANAGER", status: "ACTIVE" };
const MONA = {
  id: "agent_BUNRcG0ZXFY4dj2tH0GheQ",
  name: "منى — منسقة تأكيد الطلبات",
  role: "ORDER_CONFIRMATION",
  status: "ARCHIVED",
};

const jsonResponse = (body: unknown, status = 200): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as unknown as Response;

const profileOf = (agent: typeof SARAH) => ({
  success: true,
  agent: { ...agent, icon: "🤖", description: "Test description", model: "gemini-2.5-flash", templateSlug: null },
  files: { "SOUL.md": "", "AGENTS.md": "", "TOOLS.md": "", "PERSONA.md": "" },
  allowedTools: agent.id === SARAH.id ? ["order_lookup"] : [],
  skills:
    agent.id === SARAH.id
      ? [{ id: "s1", displayName: "متابعة الطلبات", description: "", instructions: "", allowedTools: [], enabled: true }]
      : [],
  skillIds: [],
  modelPolicy: null,
});

const LocationProbe = () => <output data-testid="location">{useLocation().search}</output>;

const renderPage = (entry: string) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/admin/agent-profiles"
          element={
            <>
              <AgentProfilesPage />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

const settingsButton = () => {
  // Both header rows render (CSS hides one); either toggles the same sheet.
  return screen.getAllByRole("button", { name: "الإعدادات" })[1];
};
const sheetNav = () => screen.getByRole("navigation", { name: "أقسام الإعدادات" });

describe("AgentProfilesPage", () => {
  beforeAll(() => {
    // Cold modules make the first queries slow on a shared box.
    configure({ asyncUtilTimeout: 6000 });
    Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
  });

  beforeEach(() => {
    localStorage.setItem("user", JSON.stringify({ companyId: "comp_1" }));

    (sandboxApi.getAgents as jest.Mock).mockResolvedValue({ success: true, agents: [SARAH, KARIM] });
    (sandboxApi.getAgentProfile as jest.Mock).mockImplementation(async (id: string) =>
      profileOf([SARAH, KARIM, MONA].find((agent) => agent.id === id) ?? SARAH),
    );

    jest.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/agent/agents?status=ARCHIVED")) {
        return jsonResponse({ success: true, agents: [MONA] });
      }
      if (url.includes("/status") && init?.method === "PATCH") {
        return jsonResponse({ success: true, agent: { status: "ACTIVE" } });
      }
      return jsonResponse({ success: true });
    });
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  test("opens on the chat, with the agent's tools and skills listed above it", async () => {
    const user = userEvent.setup();
    renderPage("/admin/agent-profiles?agent=agent_active_1");

    expect(await screen.findByTestId("agent-chat")).toHaveTextContent("Chat with agent_active_1");
    expect(screen.queryByTestId("agent-overview-tab")).not.toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("?agent=agent_active_1");

    expect(screen.getByRole("button", { name: /الأدوات/ })).toHaveTextContent("1");
    const skillsButton = screen.getByRole("button", { name: /^المهارات/ });
    expect(skillsButton).toHaveTextContent("1");
    await user.click(skillsButton);
    expect(await screen.findByText("متابعة الطلبات")).toBeInTheDocument();
  });

  test("the settings button opens the sheet on the overview and its chips switch sections", async () => {
    const user = userEvent.setup();
    renderPage("/admin/agent-profiles?agent=agent_active_1");
    const chat = await screen.findByTestId("agent-chat");

    await user.click(settingsButton());
    expect(await screen.findByTestId("agent-overview-tab")).toHaveTextContent("Overview for سارة — خدمة العملاء");
    expect(screen.getByTestId("location")).toHaveTextContent("tab=overview");

    await user.click(within(sheetNav()).getByRole("button", { name: /الهوية والعقل/ }));
    expect(await screen.findByTestId("agent-settings-tab")).toHaveTextContent("Settings for سارة — خدمة العملاء");

    await user.click(within(sheetNav()).getByRole("button", { name: /المهارات/ }));
    expect(await screen.findByTestId("agent-skills-tab")).toBeInTheDocument();

    await user.click(within(sheetNav()).getByRole("button", { name: "الأدوات 1" }));
    expect(await screen.findByTestId("agent-tools-tab")).toBeInTheDocument();

    await user.click(within(sheetNav()).getByRole("button", { name: /قواعد الرد/ }));
    expect(await screen.findByTestId("agent-guardrails-tab")).toBeInTheDocument();

    // The chat never unmounts behind the sheet.
    expect(screen.getByTestId("agent-chat")).toBe(chat);
  });

  test("the general section gathers the platform links and every agent's updates", async () => {
    const user = userEvent.setup();
    renderPage("/admin/agent-profiles?agent=agent_active_1");
    await screen.findByTestId("agent-chat");

    await user.click(settingsButton());
    await user.click(within(sheetNav()).getByRole("button", { name: "عام" }));

    expect(await screen.findByText("كل الوكلاء على آخر نسخة من قوالبهم")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "صلاحيات الأدوات" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "سوق الوكلاء" })).toBeInTheDocument();
  });

  test("closing the sheet returns to the chat and clears the URL section", async () => {
    const user = userEvent.setup();
    renderPage("/admin/agent-profiles?agent=agent_active_1&tab=tools");
    expect(await screen.findByTestId("agent-tools-tab")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "إغلاق الإعدادات" }));

    await waitFor(() => expect(screen.queryByTestId("agent-tools-tab")).not.toBeInTheDocument());
    expect(screen.getByTestId("agent-chat")).toHaveTextContent("Chat with agent_active_1");
    expect(screen.getByTestId("location")).toHaveTextContent("?agent=agent_active_1");
  });

  test("the agent switcher lists the team and changes the open agent", async () => {
    const user = userEvent.setup();
    renderPage("/admin/agent-profiles?agent=agent_active_1");
    await screen.findByTestId("agent-chat");

    await user.click(screen.getAllByTitle("تبديل الوكيل")[0]);
    await user.type(await screen.findByPlaceholderText("ابحث عن وكيل..."), "كريم");
    await user.click(screen.getByRole("button", { name: /كريم — مدير المتجر/ }));

    await waitFor(() => expect(screen.getByTestId("agent-chat")).toHaveTextContent("Chat with agent_active_2"));
    expect(screen.getByTestId("location")).toHaveTextContent("agent=agent_active_2");
    await waitFor(() => expect(screen.getByRole("button", { name: /^المهارات/ })).toHaveTextContent("0"));
  });

  test("the composer agent picker switches the agent and its capabilities", async () => {
    const user = userEvent.setup();
    renderPage("/admin/agent-profiles?agent=agent_active_1");
    await screen.findByTestId("agent-chat");

    await user.click(within(screen.getByTestId("composer-agent-switcher")).getByTitle("تبديل الوكيل"));
    await user.type(await screen.findByPlaceholderText("ابحث عن وكيل..."), "كريم");
    await user.click(screen.getByRole("button", { name: /كريم — مدير المتجر/ }));

    await waitFor(() => expect(screen.getByTestId("agent-chat")).toHaveTextContent("Chat with agent_active_2"));
    expect(screen.getByTestId("location")).toHaveTextContent("agent=agent_active_2");
    await waitFor(() => expect(screen.getByRole("button", { name: /^المهارات/ })).toHaveTextContent("0"));
    expect(screen.getByRole("button", { name: /الأدوات/ })).toHaveTextContent("0");
    await waitFor(() =>
      expect(
        within(screen.getByTestId("composer-agent-switcher")).getByTitle("تبديل الوكيل"),
      ).toHaveTextContent("كريم — مدير المتجر"),
    );
  });

  test("a ?chat= link wins over a stale ?tab= and keeps the conversation param", async () => {
    renderPage("/admin/agent-profiles?agent=agent_active_1&tab=general&chat=agentchat_old");

    expect(await screen.findByTestId("agent-chat")).toHaveTextContent("Chat with agent_active_1");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("?agent=agent_active_1&chat=agentchat_old"),
    );
  });

  test("opening the settings sheet keeps the active conversation link", async () => {
    const user = userEvent.setup();
    renderPage("/admin/agent-profiles?agent=agent_active_1&chat=agentchat_old");
    await screen.findByTestId("agent-chat");

    await user.click(settingsButton());
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("tab=overview"));
    expect(screen.getByTestId("location")).toHaveTextContent("chat=agentchat_old");
  });

  test("says when the linked agent is unavailable instead of hiding it behind the fallback", async () => {
    renderPage("/admin/agent-profiles?agent=agent_missing");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "الوكيل المطلوب في الرابط غير موجود — تم فتح أول وكيل متاح",
    );
    expect(await screen.findByTestId("agent-chat")).toHaveTextContent("Chat with agent_active_1");
  });

  test("switching agent drops the previous agent's conversation from the URL", async () => {
    const user = userEvent.setup();
    renderPage("/admin/agent-profiles?agent=agent_active_1&chat=agentchat_old");
    await screen.findByTestId("agent-chat");

    await user.click(screen.getAllByTitle("تبديل الوكيل")[0]);
    await user.click(await screen.findByRole("button", { name: /كريم — مدير المتجر/ }));

    await waitFor(() =>
      expect(screen.getByTestId("agent-chat")).toHaveTextContent("Chat with agent_active_2"),
    );
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("?agent=agent_active_2"),
    );
    expect(screen.getByTestId("location")).not.toHaveTextContent("chat=");
  });

  test("opens an archived agent on its restore card", async () => {
    renderPage("/admin/agent-profiles?agent=agent_BUNRcG0ZXFY4dj2tH0GheQ");

    expect(await screen.findByText("استعادة الوكيل")).toBeInTheDocument();
    expect(screen.queryByTestId("agent-chat")).not.toBeInTheDocument();
  });

  test("shows the page heading and the empty state when there are no agents", async () => {
    (sandboxApi.getAgents as jest.Mock).mockResolvedValue({ success: true, agents: [] });
    renderPage("/admin/agent-profiles");

    expect(await screen.findByText("اختر وكيلاً لعرض التفاصيل")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("فريق الايجنت");
  });

  test("keeps a fixed-width sidebar beside the main panel", async () => {
    renderPage("/admin/agent-profiles?agent=agent_active_1");
    await screen.findByTestId("agent-chat");

    const aside = document.querySelector("aside");
    expect(aside?.className).toContain("w-64");
    expect(aside?.className).not.toContain("w-full");
    expect(document.querySelector("main")?.className).toContain("flex-1");
  });

  test("the sidebar holds only the new chat action and the current agent conversations", async () => {
    renderPage("/admin/agent-profiles?agent=agent_active_1");
    await screen.findByTestId("agent-chat");

    const aside = document.querySelector("aside") as HTMLElement;
    expect(within(aside).queryByText("فريق الايجنت")).not.toBeInTheDocument();
    expect(within(aside).queryByPlaceholderText("بحث...")).not.toBeInTheDocument();
    expect(within(aside).getByText("محادثة جديدة")).toBeInTheDocument();
    expect(within(aside).getByText("المحادثات")).toBeInTheDocument();
  });
});
