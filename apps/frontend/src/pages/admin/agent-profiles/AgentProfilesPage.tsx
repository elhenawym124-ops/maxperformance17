import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AlertCircle, Menu, PanelLeft, Store } from "lucide-react";
import "../../../styles/polaris-track.css";
import "./agent-profiles.css";
import { apiClient } from "../../../services/apiClient";
import AgentProfileHeader from "./AgentProfileHeader";
import AgentSettingsTab from "./AgentSettingsTab";
import AgentChannelsTab from "./AgentChannelsTab";
import AgentOverviewTab from "./AgentOverviewTab";
import { AgentUpdateBanner } from "./AgentUpdateBanner";
import AgentSkillsTab from "./AgentSkillsTab";
import AgentToolsTab from "./AgentToolsTab";
import CreateAgentDialog from "./CreateAgentDialog";
import AgentGuardrailsTab from "./AgentGuardrailsTab";
import { AgentAutomationTab } from "./AgentAutomationTab";
import AgentHistoryTab from "./AgentHistoryTab";
import { UnifiedAgentChat } from "@/components/unified-agent-chat/UnifiedAgentChat";
import type { AgentChatNav } from "@/components/unified-agent-chat/types";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useAgentProfilesState } from "./useAgentProfilesState";
import { AgentProfilesSidebar } from "./AgentProfilesSidebar";
import { CopyChatLinkButton } from "./CopyChatLinkButton";
import { findAgentSection } from "./agentSections";
import { AgentArchivedCard } from "./AgentArchivedCard";
import { AgentActionConfirmModals } from "./AgentActionConfirmModals";
import { AgentProfilesEmptyState } from "./AgentProfilesEmptyState";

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
  const [chatNav, setChatNav] = useState<AgentChatNav | null>(null);
  const [subscriptions, setSubscriptions] = useState<AgentSubscriptionInfo[]>([]);
  const [splitChatOpen, setSplitChatOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem("agentProfiles.splitChatOpen") === "1";
    } catch {
      return false;
    }
  });
  const toggleSplitChat = () => {
    setSplitChatOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("agentProfiles.splitChatOpen", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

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
    searchQuery,
    setSearchQuery,
    agentsListTab,
    setAgentsListTab,
    tab,
    setTab,
    profile,
    setProfile,
    profileLoading,
    profileError,
    setProfileError,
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
    filteredAgents,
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

  const handleSelectAgent = (id: string) => {
    setSelectedId(id);
    setSearchParams({ agent: id }, { replace: true });
    setMobileDrawerOpen(false);
  };

  const selectedSubscription = selectedAgent
    ? subscriptions.find(
        (s) =>
          s.agentId === selectedAgent.id ||
          (selectedAgent.templateSlug && s.templateSlug === selectedAgent.templateSlug),
      ) || null
    : null;

  const openProfile = selectedAgent && profile ? profile : null;
  const isArchived = profile?.agent.status?.toUpperCase() === "ARCHIVED";
  const section = findAgentSection(tab);
  // The chat outlives tab switches so the sidebar can always list its conversations.
  const chatDocked = tab !== "chat" && splitChatOpen;
  const sidebarProps = {
    agents,
    filteredAgents,
    agentsLoading,
    selectedId,
    onSelectAgent: handleSelectAgent,
    searchQuery,
    onSearchChange: setSearchQuery,
    agentsListTab,
    onTabChange: setAgentsListTab,
    onOpenCreate: () => setCreateOpen(true),
    profile: openProfile,
    activeTab: tab,
    setTab,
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
      <main className="flex-1 flex flex-col overflow-hidden min-h-0 min-w-0">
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
                <span>سوق الوكلاء</span>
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
                  aria-label="سوق الوكلاء"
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
              approvalMode={
                (profile.agent as { config?: Record<string, string> }).config?.[
                  "approval_mode"
                ]
              }
              canEdit={tab === "settings"}
              channels={channels}
              subscription={selectedSubscription}
              editing={editing}
              setEditing={setEditing}
              draftName={draftName}
              hasUnsavedChanges={hasUnsavedChanges}
              statusSaving={statusSaving}
              profileSaving={profileSaving}
              onToggleStatus={toggleStatus}
              onSave={saveProfile}
              onDiscard={discardChanges}
              onArchive={() => setActionConfirm("archive")}
              onDelete={() => setActionConfirm("delete")}
              onRefresh={loadAgents}
              refreshLoading={agentsLoading}
              onOpenDrawer={isMobile ? () => setMobileDrawerOpen(true) : undefined}
              onCreateAgent={() => setCreateOpen(true)}
              sectionLabel={t(section.labelKey, section.fallback)}
            >
              {tab === "chat" && !isArchived && (
                <CopyChatLinkButton agentId={selectedAgent.id} chatId={chatNav?.activeId ?? null} />
              )}
              {tab !== "chat" && !isArchived && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-pressed={splitChatOpen}
                  onClick={toggleSplitChat}
                  className={`hidden h-8 gap-1.5 px-2 text-xs xl:inline-flex ${
                    splitChatOpen ? "text-primary" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <PanelLeft className="size-3.5" />
                  {t("agentProfiles.header.sideChat", "محادثة جانبية")}
                </Button>
              )}
            </AgentProfileHeader>

            {/* Template drift banner */}
            {profile.update?.available && !isArchived && (
                <AgentUpdateBanner
                  agentId={selectedAgent.id}
                  update={profile.update}
                  onUpdated={() => loadProfileData(selectedAgent.id)}
                />
              )}

            {profileError && (
              <div
                role="alert"
                className="flex items-start gap-3 p-4 bg-destructive/10 border border-destructive/20 rounded-xl max-w-2xl m-3 mb-0 shrink-0 text-destructive text-xs"
              >
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span className="flex-1">{profileError}</span>
                <button
                  onClick={() => setProfileError(null)}
                  className="font-bold"
                >
                  &times;
                </button>
              </div>
            )}

            <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden">
            {(tab !== "chat" || isArchived) && (
            <div className="ap-body flex-1 overflow-y-auto overflow-x-hidden p-3 pb-24 sm:p-4 sm:pb-6 lg:p-5 min-h-0 min-w-0">
              {isArchived ? (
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
              ) : (
                <>
                  {tab === "overview" && (
                    <AgentOverviewTab
                      profile={profile}
                      onNavigate={setTab}
                      onEdit={() => {
                        setTab("settings");
                        setEditing(true);
                      }}
                    />
                  )}

                  {tab === "history" && (
                    <AgentHistoryTab
                      agentId={selectedAgent.id}
                      onOpenChat={() => setTab("chat")}
                    />
                  )}

                  {tab === "settings" && (
                    <AgentSettingsTab
                      editing={editing}
                      draftName={draftName}
                      setDraftName={setDraftName}
                      draftDescription={draftDescription}
                      setDraftDescription={setDraftDescription}
                      draftConfig={draftConfig}
                      setDraftConfig={setDraftConfig}
                      draftFiles={draftFiles}
                      setDraftFiles={setDraftFiles}
                      personaIsCustom={Boolean(profile.personaIsCustom)}
                    />
                  )}

                  {tab === "channels" && (
                    <AgentChannelsTab
                      profile={profile}
                      agentId={selectedAgent.id}
                      companyId={companyId}
                      onSaved={() => refreshProfileData(selectedAgent.id)}
                    />
                  )}

                  {tab === "skills" && (
                    <AgentSkillsTab
                      skills={profile.skills || []}
                      agentId={selectedAgent.id}
                      agentName={selectedAgent.name}
                      onRefresh={loadAgents}
                    />
                  )}

                  {tab === "tools" && (
                    <AgentToolsTab
                      allowedTools={profile.allowedTools || []}
                      agentId={selectedAgent.id}
                      agentName={selectedAgent.name}
                      companyId={companyId}
                      onRefresh={loadAgents}
                      approvalMode={
                        (profile.agent as { config?: Record<string, string> })
                          .config?.["approval_mode"]
                      }
                      onSetApprovalMode={setApprovalMode}
                      approvalSaving={approvalSaving}
                    />
                  )}

                  {tab === "guardrails" && (
                    <AgentGuardrailsTab
                      agentId={selectedAgent.id}
                      companyId={companyId}
                      agentModel={profile.agent.model || "gemini-2.5-flash"}
                      agentProvider="GOOGLE"
                    />
                  )}

                  {tab === "automation" && (
                    <AgentAutomationTab agent={selectedAgent} />
                  )}
                </>
              )}
            </div>
            )}

            {/* One chat per agent: full page on its own tab, docked beside the others on xl+. */}
            {!isArchived && (!profile.agent.id || profile.agent.id === selectedAgent.id) && (
              <aside
                className={
                  chatDocked
                    ? "hidden xl:flex w-[410px] 2xl:w-[460px] shrink-0 flex-col border-s border-border/70 bg-card min-h-0 overflow-hidden"
                    : tab === "chat"
                      ? "flex flex-1 min-h-0 min-w-0"
                      : "hidden"
                }
              >
                <UnifiedAgentChat
                  key={selectedAgent.id}
                  agentId={selectedAgent.id}
                  agentName={selectedAgent.name}
                  agentRole={selectedAgent.role}
                  compact={tab !== "chat"}
                  hidden={tab !== "chat" && !splitChatOpen}
                  onNavChange={setChatNav}
                  currentInstructions={{
                    SOUL: draftFiles["SOUL.md"] || draftFiles.SOUL || draftFiles.soul || "",
                    AGENTS: draftFiles["AGENTS.md"] || draftFiles.AGENTS || draftFiles.agents || "",
                    TOOLS: draftFiles["TOOLS.md"] || draftFiles.TOOLS || draftFiles.tools || "",
                    PERSONA: draftFiles["PERSONA.md"] || draftFiles.PERSONA || draftFiles.persona || "",
                  }}
                  onRefresh={() => refreshProfileData(selectedAgent.id)}
                  onClosePane={toggleSplitChat}
                />
              </aside>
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
