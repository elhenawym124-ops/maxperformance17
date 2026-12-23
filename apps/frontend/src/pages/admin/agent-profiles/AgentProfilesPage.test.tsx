import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AgentProfilesPage from "./AgentProfilesPage";
import { useAgentProfilesState } from "./useAgentProfilesState";

const mockT = (key: string, fallback?: string) => fallback || key;
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: mockT }) }));
jest.mock("./useAgentProfilesState");
jest.mock("../../../services/apiClient", () => ({
  apiClient: { get: jest.fn().mockResolvedValue({ data: { success: true, subscriptions: [] } }) },
}));
jest.mock("./AgentSettingsTab", () => ({ __esModule: true, default: () => null }));
jest.mock("./CreateAgentDialog", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/unified-agent-chat/UnifiedAgentChat", () => ({
  UnifiedAgentChat: ({ agentId }: { agentId: string }) => (
    <div data-testid="agent-chat">Chat with {agentId}</div>
  ),
}));

describe("AgentProfilesPage", () => {
  const agent = { id: "agent_active_1", name: "Agent Active 1", role: "SUPPORT", status: "ACTIVE" };
  const mockState = {
    t: mockT,
    isMobile: false,
    mobileDrawerOpen: false,
    setMobileDrawerOpen: jest.fn(),
    sidebarCollapsed: false,
    toggleSidebarCollapsed: jest.fn(),
    companyId: "company_1",
    agents: [agent],
    agentsLoading: false,
    selectedId: "agent_active_1",
    setSelectedId: jest.fn(),
    searchQuery: "",
    setSearchQuery: jest.fn(),
    agentsListTab: "active" as const,
    setAgentsListTab: jest.fn(),
    tab: "chat" as const,
    setTab: jest.fn(),
    profile: {
      success: true,
      agent: {
        id: "agent_active_1",
        name: "Agent Active 1",
        role: "SUPPORT",
        status: "ACTIVE",
        icon: "🤖",
        description: "",
        model: "gemini-2.5-flash",
        templateSlug: null,
        config: {},
      },
      files: { "SOUL.md": "", "AGENTS.md": "", "TOOLS.md": "", "PERSONA.md": "" },
      allowedTools: [],
      skills: [],
      skillIds: [],
      modelPolicy: null,
    },
    setProfile: jest.fn(),
    profileLoading: false,
    profileError: null,
    setProfileError: jest.fn(),
    statusSaving: false,
    actionConfirm: null,
    setActionConfirm: jest.fn(),
    deleting: false,
    editing: false,
    setEditing: jest.fn(),
    draftName: "Agent Active 1",
    setDraftName: jest.fn(),
    draftIcon: "🤖",
    draftDescription: "",
    setDraftDescription: jest.fn(),
    draftFiles: {},
    setDraftFiles: jest.fn(),
    draftConfig: {},
    setDraftConfig: jest.fn(),
    profileSaving: false,
    approvalSaving: false,
    setApprovalMode: jest.fn(),
    createOpen: false,
    setCreateOpen: jest.fn(),
    templates: [],
    templatesLoading: false,
    hasUnsavedChanges: false,
    selectedAgent: agent,
    channels: [],
    filteredAgents: [agent],
    loadAgents: jest.fn(),
    loadProfileData: jest.fn(),
    refreshProfileData: jest.fn(),
    toggleStatus: jest.fn(),
    saveProfile: jest.fn(),
    discardChanges: jest.fn(),
    handleArchiveAgent: jest.fn(),
    handleDeleteAgent: jest.fn(),
    setSearchParams: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("opens on the chat with the agent name in the switcher", () => {
    (useAgentProfilesState as jest.Mock).mockReturnValue(mockState);

    render(
      <MemoryRouter initialEntries={["/admin/agent-profiles?agent=agent_active_1"]}>
        <AgentProfilesPage />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("agent-chat")).toHaveTextContent("Chat with agent_active_1");
    expect(screen.getByTitle("تبديل الوكيل")).toHaveTextContent("Agent Active 1");
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
  });

  it("shows the page heading when no agent is selected", () => {
    (useAgentProfilesState as jest.Mock).mockReturnValue({
      ...mockState,
      selectedId: null,
      selectedAgent: null,
      profile: null,
    });

    render(
      <MemoryRouter initialEntries={["/admin/agent-profiles"]}>
        <AgentProfilesPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("فريق الايجنت");
  });
});
