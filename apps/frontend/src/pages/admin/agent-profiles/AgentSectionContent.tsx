import React from "react";
import type { AgentProfileResponse } from "../ai-agent-sandbox/services/sandboxApi";
import AgentOverviewTab from "./AgentOverviewTab";
import AgentSettingsTab from "./AgentSettingsTab";
import AgentChannelsTab from "./AgentChannelsTab";
import AgentSkillsTab from "./AgentSkillsTab";
import AgentToolsTab from "./AgentToolsTab";
import AgentGuardrailsTab from "./AgentGuardrailsTab";
import { AgentAutomationTab } from "./AgentAutomationTab";
import AgentHistoryTab from "./AgentHistoryTab";
import type { AgentItem, AgentProfilesTab } from "./types";

interface AgentSectionContentProps {
  section: AgentProfilesTab;
  profile: AgentProfileResponse;
  selectedAgent: AgentItem;
  companyId: string;
  editing: boolean;
  setEditing: (value: boolean) => void;
  draftName: string;
  setDraftName: (value: string) => void;
  draftDescription: string;
  setDraftDescription: (value: string) => void;
  draftConfig: Record<string, any>;
  setDraftConfig: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  draftFiles: Record<string, string>;
  setDraftFiles: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  approvalMode?: string;
  onSetApprovalMode: (mode: "required" | "open") => void;
  approvalSaving: boolean;
  onNavigate: (section: AgentProfilesTab) => void;
  /** Reloads the profile after a save so the header and strip follow. */
  onProfileSaved: () => void;
  /** Reloads the team after a skill or tool change. */
  onTeamChanged: () => void;
  onOpenChat: () => void;
  profileSaving: boolean;
  hasUnsavedChanges: boolean;
  onSave: () => void;
  onDiscard: () => void;
}

/** One section of the open agent, drawn inside the settings sheet. */
export const AgentSectionContent: React.FC<AgentSectionContentProps> = ({
  section,
  profile,
  selectedAgent,
  companyId,
  editing,
  setEditing,
  draftName,
  setDraftName,
  draftDescription,
  setDraftDescription,
  draftConfig,
  setDraftConfig,
  draftFiles,
  setDraftFiles,
  approvalMode,
  onSetApprovalMode,
  approvalSaving,
  onNavigate,
  onProfileSaved,
  onTeamChanged,
  onOpenChat,
  profileSaving,
  hasUnsavedChanges,
  onSave,
  onDiscard,
}) => {
  switch (section) {
    case "overview":
      return (
        <AgentOverviewTab
          profile={profile}
          onNavigate={onNavigate}
          onEdit={() => {
            onNavigate("settings");
            setEditing(true);
          }}
        />
      );
    case "settings":
      return (
        <AgentSettingsTab
          editing={editing}
          draftName={draftName}
          setDraftName={setDraftName}
          draftDescription={draftDescription}
          setDraftDescription={setDraftDescription}
          draftConfig={draftConfig}
          setDraftConfig={setDraftConfig}
          modelPolicy={profile.modelPolicy || undefined}
          draftFiles={draftFiles}
          setDraftFiles={setDraftFiles}
          personaIsCustom={Boolean(profile.personaIsCustom)}
          onEdit={() => setEditing(true)}
          profileSaving={profileSaving}
          hasUnsavedChanges={hasUnsavedChanges}
          onSave={onSave}
          onDiscard={onDiscard}
        />
      );
    case "channels":
      return (
        <AgentChannelsTab
          profile={profile}
          agentId={selectedAgent.id}
          companyId={companyId}
          onSaved={onProfileSaved}
        />
      );
    case "skills":
      return (
        <AgentSkillsTab
          skills={profile.skills || []}
          agentId={selectedAgent.id}
          agentName={selectedAgent.name}
          onRefresh={onTeamChanged}
        />
      );
    case "tools":
      return (
        <AgentToolsTab
          allowedTools={profile.runtimeTools?.length ? profile.runtimeTools : (profile.allowedTools || [])}
          agentId={selectedAgent.id}
          agentName={selectedAgent.name}
          companyId={companyId}
          onRefresh={onTeamChanged}
          approvalMode={approvalMode}
          onSetApprovalMode={onSetApprovalMode}
          approvalSaving={approvalSaving}
        />
      );
    case "guardrails":
      return (
        <AgentGuardrailsTab
          agentId={selectedAgent.id}
          companyId={companyId}
          agentModel={profile.agent.model || "gemini-2.5-flash"}
          agentProvider="GOOGLE"
        />
      );
    case "automation":
      return <AgentAutomationTab agent={selectedAgent} />;
    case "history":
      return <AgentHistoryTab agentId={selectedAgent.id} onOpenChat={onOpenChat} />;
    default:
      return null;
  }
};
