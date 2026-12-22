import React from "react";
import { useTranslation } from "react-i18next";
import { MessageSquare, PanelRightClose, PanelRightOpen, Plus, SquarePen } from "lucide-react";
import { cn } from "@/lib/utils";
import { getAgentRoleLabel } from "@/lib/agentCategories";
import type { AgentChatNav, UnifiedChatSession } from "@/components/unified-agent-chat/types";
import type { AgentProfileResponse } from "../ai-agent-sandbox/services/sandboxApi";
import type { AgentProfilesTab } from "./types";
import { AGENT_SECTIONS, IDENTITY_SECTION, type AgentSection } from "./agentSections";
import { AgentConversationList } from "./AgentConversationList";
import { AgentSidebarRow } from "./AgentSidebarRow";
import { AgentTeamList, groupByCategory, initialsOf, type AgentTeamListProps } from "./AgentTeamList";

interface AgentProfilesSidebarProps extends AgentTeamListProps {
  isDrawer?: boolean;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** Open agent, or null while none is loaded: its sections and conversations are hidden. */
  profile: AgentProfileResponse | null;
  activeTab: AgentProfilesTab;
  setTab: (tab: AgentProfilesTab) => void;
  chatNav: AgentChatNav | null;
  onCloseDrawer?: () => void;
}

/** One column for the whole page: new chat, the agent's sections, the team, the conversations. */
export const AgentProfilesSidebar: React.FC<AgentProfilesSidebarProps> = ({
  isDrawer = false,
  collapsed = false,
  onToggleCollapsed,
  profile,
  activeTab,
  setTab,
  chatNav,
  onCloseDrawer,
  ...team
}) => {
  const { t } = useTranslation();
  const rail = collapsed && !isDrawer;
  const archived = profile?.agent.status?.toUpperCase() === "ARCHIVED";

  const goTo = (tab: AgentProfilesTab) => {
    setTab(tab);
    onCloseDrawer?.();
  };
  const openChat = (session: UnifiedChatSession | null) => {
    chatNav?.open(session);
    goTo("chat");
  };

  const sectionRow = (section: AgentSection) => (
    <AgentSidebarRow
      key={section.key}
      icon={section.icon}
      label={t(section.labelKey, section.fallback)}
      count={profile ? section.count?.(profile) : undefined}
      active={activeTab === section.key}
      collapsed={rail}
      onClick={() => goTo(section.key)}
    />
  );

  const newChat = (
    <AgentSidebarRow
      icon={SquarePen}
      label={t("agentProfiles.sidebar.newChat", "محادثة جديدة")}
      collapsed={rail}
      active={activeTab === "chat" && Boolean(chatNav?.ready) && !chatNav?.activeId}
      disabled={!chatNav || archived}
      onClick={() => openChat(null)}
      className={cn(!rail && "min-w-0 flex-1 border border-border/70")}
    />
  );

  const collapseLabel = rail
    ? t("agentProfiles.sidebar.expand", "توسيع القائمة")
    : t("agentProfiles.sidebar.collapse", "طي القائمة");
  const collapseButton = !isDrawer && onToggleCollapsed && (
    <button
      type="button"
      onClick={onToggleCollapsed}
      aria-label={collapseLabel}
      title={collapseLabel}
      className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
    >
      {rail ? <PanelRightOpen className="size-4" /> : <PanelRightClose className="size-4" />}
    </button>
  );

  if (rail) {
    return (
      <aside className="flex h-full w-14 shrink-0 flex-col items-center overflow-hidden border-e border-border/70 bg-card py-2">
        <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-0.5 overflow-y-auto scrollbar-none">
          {collapseButton}
          {profile && newChat}
          {profile && AGENT_SECTIONS.map(sectionRow)}
          {profile && !archived && (
            <AgentSidebarRow
              icon={MessageSquare}
              label={t("agentProfiles.sidebar.chats", "المحادثات")}
              collapsed
              active={activeTab === "chat" && Boolean(chatNav?.activeId)}
              onClick={onToggleCollapsed}
            />
          )}
          <span className="my-1.5 h-px w-6 shrink-0 bg-border" aria-hidden="true" />
          <AgentSidebarRow
            icon={Plus}
            label={t("agentProfiles.sidebar.addTitle", "إضافة وكيل ذكي")}
            collapsed
            onClick={team.onOpenCreate}
          />
          {groupByCategory(team.filteredAgents).flatMap(([, agents]) =>
            agents.map((agent) => (
              <button
                key={agent.id}
                type="button"
                onClick={() => team.onSelectAgent(agent.id)}
                title={`${agent.name} · ${getAgentRoleLabel(agent.role)}`}
                aria-label={agent.name}
                className={cn(
                  "grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-xs font-bold transition-colors active:scale-95",
                  agent.id === team.selectedId
                    ? "bg-muted text-primary"
                    : "text-foreground/70 hover:bg-muted/60",
                )}
              >
                {initialsOf(agent.name)}
              </button>
            )),
          )}
        </div>
        {profile && sectionRow(IDENTITY_SECTION)}
      </aside>
    );
  }

  return (
    <aside
      className={cn(
        "flex h-full flex-col overflow-hidden bg-card",
        isDrawer ? "w-full" : "w-64 shrink-0 border-e border-border/70",
      )}
    >
      {/* The drawer's own close button sits in this corner. */}
      <div className={cn("flex shrink-0 items-center gap-1 p-2", isDrawer && "ps-12")}>
        {profile ? newChat : <span className="flex-1" />}
        {collapseButton}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-2 pb-3">
        {profile && <nav className="space-y-0.5">{AGENT_SECTIONS.map(sectionRow)}</nav>}
        <AgentTeamList
          {...team}
          onSelectAgent={(id) => {
            team.onSelectAgent(id);
            goTo("overview");
          }}
        />
        {profile && !archived && (
          <AgentConversationList
            nav={chatNav}
            chatOpen={activeTab === "chat"}
            onOpen={openChat}
            touch={isDrawer}
          />
        )}
      </div>

      {profile && (
        <div className="shrink-0 border-t border-border/70 p-2">{sectionRow(IDENTITY_SECTION)}</div>
      )}
    </aside>
  );
};
