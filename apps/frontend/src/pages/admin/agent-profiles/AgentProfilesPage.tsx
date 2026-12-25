import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AlertCircle, Menu, Store } from "lucide-react";
import "../../../styles/polaris-track.css";
import "./agent-profiles.css";
import { apiClient } from "../../../services/apiClient";
import AgentProfileHeader from "./AgentProfileHeader";
import { AgentUpdateBanner } from "./AgentUpdateBanner";
import CopyAgentDialog from "./CopyAgentDialog";
import CreateAgentDialog from "./CreateAgentDialog";
import { useMyCompanies } from "@/hooks/useMyCompanies";
import { UnifiedAgentChat } from "@/components/unified-agent-chat/UnifiedAgentChat";
import type { AgentChatNav } from "@/components/unified-agent-chat/types";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useAgentProfilesState } from "./useAgentProfilesState";
import { AgentProfilesSidebar } from "./AgentProfilesSidebar";
import { CopyChatLinkButton } from "./CopyChatLinkButton";
import { AgentArchivedCard } from "./AgentArchivedCard";
import { AgentActionConfirmModals } from "./AgentActionConfirmModals";
import { AgentProfilesEmptyState } from "./AgentProfilesEmptyState";
import { AgentSwitcher } from "./AgentSwitcher";
import { AgentCapabilityStrip } from "./AgentCapabilityStrip";
import { AgentSettingsPanel } from "./AgentSettingsPanel";
import { AgentGeneralSettings } from "./AgentGeneralSettings";
import { AgentSectionContent } from "./AgentSectionContent";

export interface AgentSubscriptionInfo {
  id: string;
  agentId: string;
  templateSlug?: string | null;
  monthlyPrice: number;
  currency?: string;
  status: string;
  nextBillingAt?: string;
}

export default function AgentProfilesPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [chatNav, setChatNav] = useState<AgentChatNav | null>(null);
  const [subscriptions, setSubscriptions] = useState<AgentSubscriptionInfo[]>([]);
  const [switchingToId, setSwitchingToId] = useState<string | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const { companies, openId } = useMyCompanies();
  const otherCompanies = companies.filter((company) => company.id !== openId);

  useEffect(() => {
    let active = true;
    apiClient
      ?.get?.("/agent-manager/subscriptions")
      ?.then((res: any) => {
        if (active && res?.data?.success && Array.isArray(res.data.subscriptions)) {
          setSubscriptions(res.data.subscriptions);
        }
      })
      ?.catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const {
    t,
    isMobile,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    sidebarCollapsed,
    toggleSidebarCollapsed,
    companyId,
    agents,
    agentsLoading,
    selectedId,
    setSelectedId,
    agentsListTab,
    setAgentsListTab,
    tab,
    setTab,
    profile,
    setProfile,
    profileLoading,
    profileError,
    setProfileError,
    agentNotice,
    setAgentNotice,
    statusSaving,
    actionConfirm,
    setActionConfirm,
    deleting,
    editing,
    setEditing,
    draftName,
    setDraftName,
    draftIcon,
    draftDescription,
    setDraftDescription,
    draftFiles,
    setDraftFiles,
    draftConfig,
    setDraftConfig,
    profileSaving,
    approvalSaving,
    setApprovalMode,
    createOpen,
    setCreateOpen,
    templates,
    templatesLoading,
    hasUnsavedChanges,
    selectedAgent,
    channels,
    loadAgents,
    loadProfileData,
    refreshProfileData,
    toggleStatus,
    saveProfile,
    discardChanges,
    handleArchiveAgent,
    handleDeleteAgent,
    setSearchParams,
  } = useAgentProfilesState();

  /* The previous agent's ?chat= must leave the URL before the next chat mounts. */
  useEffect(() => {
    if (
      switchingToId &&
      selectedId === switchingToId &&
      searchParams.get("agent") === switchingToId &&
      !searchParams.has("chat")
    ) {
      setSwitchingToId(null);
    }
  }, [switchingToId, selectedId, searchParams]);

  const handleSelectAgent = (id: string) => {
    setMobileDrawerOpen(false);
    if (id === selectedId) return;
    setAgentNotice(null);
    setSwitchingToId(id);
    setSelectedId(id);
    setSearchParams({ agent: id }, { replace: true });
  };

  const alertMessage = profileError ?? agentNotice;

  const selectedSubscription = selectedAgent
    ? subscriptions.find(
        (s) =>
          s.agentId === selectedAgent.id ||
          (selectedAgent.templateSlug && s.templateSlug === selectedAgent.templateSlug),
      ) || null
    : null;

  const openProfile = selectedAgent && profile ? profile : null;
  const isArchived = profile?.agent.status?.toUpperCase() === "ARCHIVED";
  // Every company has its own manager of agents.
  const canCopy = otherCompanies.length > 0 && !isArchived && selectedAgent?.role !== "CEO";
  const approvalMode = (profile?.agent as { config?: Record<string, string> } | undefined)?.config?.[
    "approval_mode"
  ];

  /* The chat is the page; every other tab is the settings sheet, open on that section. */
  const settingsSection = tab === "chat" ? null : tab;
  const closeSettings = useCallback(() => setTab("chat"), [setTab]);
  const toggleSettings = () => setTab(settingsSection ? "chat" : "overview");

  // The chat outlives section switches so the sidebar can always list its conversations.
  const sidebarProps = {
    profile: openProfile,
    onOpenChat: closeSettings,
    chatNav,
  };

  return (
    <div className="ap-chrome polaris-track business-shell-main flex h-full w-full overflow-hidden">
      {/* ── Mobile Drawer ── */}
      {isMobile && (
        <Sheet open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
          <SheetContent
            side="right"
            className="ap-drawer w-[85vw] max-w-[340px] p-0 flex flex-col h-full bg-card"
          >
            <AgentProfilesSidebar
              {...sidebarProps}
              isDrawer
              onCloseDrawer={() => setMobileDrawerOpen(false)}
            />
          </SheetContent>
        </Sheet>
      )}

      {/* ── Desktop Static Sidebar ── */}
      {!isMobile && (
        <AgentProfilesSidebar
          {...sidebarProps}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={toggleSidebarCollapsed}
        />
      )}

      {/* ── Main Panel ── */}
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Page chrome only exists when no agent is open — an agent header already
            carries identity, so repeating "فريق الايجنت" above it wastes a band. */}
        {!(selectedAgent && profile) && (
          <>
            <div className="hidden lg:flex items-center justify-between gap-3 px-5 py-3 border-b border-border/70 bg-card">
              <h1 className="text-lg font-bold tracking-tight text-foreground">
                {t("agentProfiles.page.title", "فريق الايجنت")}
              </h1>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => navigate("/marketplace/agents")}
                className="gap-1.5 h-8 text-xs shrink-0"
              >
                <Store className="size-3.5 text-primary stroke-[1.5]" />
                <span>{t("agentProfiles.page.marketplace", "سوق الوكلاء")}</span>
              </Button>
            </div>

            {isMobile && (
              <div className="flex items-center justify-between gap-2 p-2.5 border-b border-border/50 lg:hidden bg-card">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setMobileDrawerOpen(true)}
                  className="gap-2 text-xs h-8"
                >
                  <Menu className="size-4" />
                  <span>{t("agentProfiles.page.title", "فريق الايجنت")}</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate("/marketplace/agents")}
                  className="gap-1.5 text-xs h-8 px-2"
                  aria-label={t("agentProfiles.page.marketplace", "سوق الوكلاء")}
                >
                  <Store className="size-3.5 text-primary stroke-[1.5]" />
                </Button>
              </div>
            )}
          </>
        )}

        {selectedAgent && profile ? (
          <>
            {/* Header */}
            <AgentProfileHeader
              agentRole={selectedAgent.role}
              agentCategory={selectedAgent.category || profile.agent.category}
              agentStatus={profile.agent.status}
              approvalMode={approvalMode}
              channels={channels}
              subscription={selectedSubscription}
              editing={editing}
              hasUnsavedChanges={hasUnsavedChanges}
              statusSaving={statusSaving}
              profileSaving={profileSaving}
              onToggleStatus={toggleStatus}
              onSave={saveProfile}
              onDiscard={discardChanges}
              onArchive={() => setActionConfirm("archive")}
              onDelete={() => setActionConfirm("delete")}
              onCopy={canCopy ? () => setCopyOpen(true) : undefined}
              onRefresh={loadAgents}
              refreshLoading={agentsLoading}
              onOpenDrawer={isMobile ? () => setMobileDrawerOpen(true) : undefined}
              onCreateAgent={() => setCreateOpen(true)}
              switcher={
                <AgentSwitcher
                  agents={agents}
                  selectedId={selectedAgent.id}
                  name={draftName}
                  onSelect={handleSelectAgent}
                  onCreate={() => setCreateOpen(true)}
                />
              }
              name={draftName}
              settingsOpen={Boolean(settingsSection)}
              onToggleSettings={toggleSettings}
              updateAvailable={Boolean(profile.update?.available)}
            >
              {!isArchived && (
                <CopyChatLinkButton agentId={selectedAgent.id} chatId={chatNav?.activeId ?? null} />
              )}
            </AgentProfileHeader>

            {alertMessage && (
              <div
                role="alert"
                className="flex items-start gap-3 p-4 bg-destructive/10 border border-destructive/20 rounded-xl max-w-2xl m-3 mb-0 shrink-0 text-destructive text-xs"
              >
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span className="flex-1">{alertMessage}</span>
                <button
                  onClick={() => {
                    setProfileError(null);
                    setAgentNotice(null);
                  }}
                  className="font-bold"
                >
                  &times;
                </button>
              </div>
            )}

            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              {isArchived ? (
                <div className="ap-body flex-1 overflow-y-auto overflow-x-hidden p-3 pb-24 sm:p-4 sm:pb-6 lg:p-5 min-h-0 min-w-0">
                  <AgentArchivedCard
                    agentId={selectedAgent.id}
                    draftIcon={draftIcon}
                    draftName={draftName}
                    role={profile.agent.role}
                    setProfile={setProfile}
                    onRestoreSuccess={() => {
                      if (agentsListTab === "active") {
                        loadAgents();
                      } else {
                        setAgentsListTab("active");
                      }
                    }}
                    onOpenDeleteConfirm={() => setActionConfirm("delete")}
                  />
                </div>
              ) : (
                <>
                  <AgentCapabilityStrip profile={profile} onOpen={setTab} />

                  {/* One chat per agent. It stays mounted under the settings sheet. */}
                  {switchingToId === selectedAgent.id ? (
                    <div className="min-h-0 flex-1" aria-hidden="true" />
                  ) : (
                    <UnifiedAgentChat
                      key={selectedAgent.id}
                      agentId={selectedAgent.id}
                      agentName={selectedAgent.name}
                      agentRole={selectedAgent.role}
                      agentSwitcher={
                        <AgentSwitcher
                          agents={agents}
                          selectedId={selectedAgent.id}
                          name={draftName}
                          onSelect={handleSelectAgent}
                          onCreate={() => setCreateOpen(true)}
                          variant="inline"
                        />
                      }
                      onNavChange={setChatNav}
                      currentInstructions={{
                        SOUL: draftFiles["SOUL.md"] || draftFiles["SOUL"] || draftFiles["soul"] || "",
                        AGENTS: draftFiles["AGENTS.md"] || draftFiles["AGENTS"] || draftFiles["agents"] || "",
                        TOOLS: draftFiles["TOOLS.md"] || draftFiles["TOOLS"] || draftFiles["tools"] || "",
                        PERSONA: draftFiles["PERSONA.md"] || draftFiles["PERSONA"] || draftFiles["persona"] || "",
                      }}
                      onRefresh={() => refreshProfileData(selectedAgent.id)}
                    />
                  )}

                  {settingsSection && (
                    <AgentSettingsPanel
                      agentName={selectedAgent.name}
                      profile={profile}
                      section={settingsSection}
                      onSectionChange={setTab}
                      onClose={closeSettings}
                    >
                      {settingsSection === "general" ? (
                        <AgentGeneralSettings agents={agents} onCreateAgent={() => setCreateOpen(true)} />
                      ) : (
                        <>
                          {settingsSection === "overview" && profile.update?.available && (
                            <div className="mx-auto mb-3 w-full max-w-4xl overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs">
                              <AgentUpdateBanner
                                agentId={selectedAgent.id}
                                update={profile.update}
                                onUpdated={() => loadProfileData(selectedAgent.id)}
                              />
                            </div>
                          )}
                          <AgentSectionContent
                            section={settingsSection}
                            profile={profile}
                            selectedAgent={selectedAgent}
                            companyId={companyId}
                            editing={editing}
                            setEditing={setEditing}
                            draftName={draftName}
                            setDraftName={setDraftName}
                            draftDescription={draftDescription}
                            setDraftDescription={setDraftDescription}
                            draftConfig={draftConfig}
                            setDraftConfig={setDraftConfig}
                            draftFiles={draftFiles}
                            setDraftFiles={setDraftFiles}
                            approvalMode={approvalMode}
                            onSetApprovalMode={setApprovalMode}
                            approvalSaving={approvalSaving}
                            onNavigate={setTab}
                            onProfileSaved={() => refreshProfileData(selectedAgent.id)}
                            onTeamChanged={loadAgents}
                            onOpenChat={closeSettings}
                            profileSaving={profileSaving}
                            hasUnsavedChanges={hasUnsavedChanges}
                            onSave={saveProfile}
                            onDiscard={discardChanges}
                          />
                        </>
                      )}
                    </AgentSettingsPanel>
                  )}
                </>
              )}
            </div>
          </>
        ) : (
          <AgentProfilesEmptyState
            loading={profileLoading || Boolean(agentsLoading && selectedId && !profile)}
            error={!profile ? profileError : null}
            selectedId={selectedId}
            onRetry={() => {
              if (selectedId) loadProfileData(selectedId);
            }}
            onOpenCreate={() => setCreateOpen(true)}
          />
        )}
      </main>

      {/* ── Create Agent Dialog ── */}
      <CreateAgentDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        templates={templates}
        templatesLoading={templatesLoading}
        onCreated={(newId) => {
          toast.success(
            t("agentProfiles.toast.createSuccess", "تم إنشاء الوكيل بنجاح"),
          );
          loadAgents().then(() => {
            setSelectedId(newId);
          });
        }}
      />

      {copyOpen && canCopy && selectedAgent && (
        <CopyAgentDialog
          key={selectedAgent.id}
          agentId={selectedAgent.id}
          companies={otherCompanies}
          onClose={() => setCopyOpen(false)}
        />
      )}

      {/* ── Archive & Delete Confirmation Dialogs ── */}
      <AgentActionConfirmModals
        actionConfirm={actionConfirm}
        onClose={() => {
          if (!deleting) setActionConfirm(null);
        }}
        deleting={deleting}
        agentName={selectedAgent?.name || draftName}
        onArchive={handleArchiveAgent}
        onDelete={handleDeleteAgent}
      />
    </div>
  );
}
