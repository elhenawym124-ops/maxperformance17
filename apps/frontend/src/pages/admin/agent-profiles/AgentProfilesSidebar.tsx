import React from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { GitBranch, PanelRightClose, PanelRightOpen, SquarePen } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgentChatNav, UnifiedChatSession } from "@/components/unified-agent-chat/types";
import type { AgentProfileResponse } from "../ai-agent-sandbox/services/sandboxApi";
import { AgentSidebarRow } from "./AgentSidebarRow";
import { AgentConversationList } from "./AgentConversationList";

interface AgentProfilesSidebarProps {
  isDrawer?: boolean;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** Open agent, or null while none is loaded: its conversations are hidden. */
  profile: AgentProfileResponse | null;
  /** Brings the chat back in front of the settings sheet. */
  onOpenChat: () => void;
  chatNav: AgentChatNav | null;
  onCloseDrawer?: () => void;
}

/** The agent is chosen from its picker, so the sidebar only holds this agent's conversations. */
export const AgentProfilesSidebar: React.FC<AgentProfilesSidebarProps> = ({
  isDrawer = false,
  collapsed = false,
  onToggleCollapsed,
  profile,
  onOpenChat,
  chatNav,
  onCloseDrawer,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const rail = collapsed && !isDrawer;
  const archived = profile?.agent.status?.toUpperCase() === "ARCHIVED";

  const openChat = (session: UnifiedChatSession | null) => {
    chatNav?.open(session);
    onOpenChat();
    onCloseDrawer?.();
  };

  const newChat = (
    <AgentSidebarRow
      icon={SquarePen}
      label={t("agentProfiles.sidebar.newChat", "محادثة جديدة")}
      collapsed={rail}
      active={Boolean(chatNav?.ready) && !chatNav?.activeId}
      disabled={!chatNav || archived}
      onClick={() => openChat(null)}
      className={cn(!rail && "min-w-0 flex-1 border border-border/70")}
    />
  );

  const teamRoomLink = (
    <AgentSidebarRow
      icon={GitBranch}
      label={t("agentProfiles.sidebar.teamRoom", "غرفة الفريق")}
      collapsed={rail}
      active={false}
      onClick={() => {
        onCloseDrawer?.();
        navigate("/admin/team-room");
      }}
      className={cn(!rail && "w-full border border-border/60 bg-muted/30")}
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
          {teamRoomLink}
        </div>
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
      <div className="shrink-0 px-2 pb-2">
        {teamRoomLink}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-3">
        {profile && !archived && (
          <AgentConversationList nav={chatNav} chatOpen onOpen={openChat} touch={isDrawer} />
        )}
      </div>
    </aside>
  );
};
