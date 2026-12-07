import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AlertCircle, Plus, Menu, Store } from "lucide-react";
import "../../../styles/polaris-track.css";
import { apiClient } from "../../../services/apiClient";
import AgentProfileHeader from "./AgentProfileHeader";
import AgentSettingsTab from "./AgentSettingsTab";
import AgentOverviewTab from "./AgentOverviewTab";
import { AgentUpdateBanner } from "./AgentUpdateBanner";
import AgentSkillsTab from "./AgentSkillsTab";
import AgentToolsTab from "./AgentToolsTab";
import CreateAgentDialog from "./CreateAgentDialog";
import AgentGuardrailsTab from "./AgentGuardrailsTab";
import { AgentAutomationTab } from "./AgentAutomationTab";
import AgentChatTab from "./AgentChatTab";
import AgentHistoryTab from "./AgentHistoryTab";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useAgentProfilesState } from "./useAgentProfilesState";
import { AgentProfilesSidebar } from "./AgentProfilesSidebar";
import { AgentProfilesTabsBar } from "./AgentProfilesTabsBar";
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
  const [subscriptions, setSubscriptions] = useState<AgentSubscriptionInfo[]>([]);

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

  return (
    <div className="polaris-track business-shell-main flex h-full w-full overflow-hidden">
      {/* ── Mobile Drawer ── */}
      {isMobile && (
        <Sheet open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
          <SheetContent
            side="right"
            className="w-[85vw] max-w-[340px] p-0 flex flex-col h-full bg-card"
          >
            <AgentProfilesSidebar
              isDrawer
              agents={agents}
              filteredAgents={filteredAgents}
              agentsLoading={agentsLoading}
              selectedId={selectedId}
              onSelectAgent={handleSelectAgent}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              agentsListTab={agentsListTab}
              onTabChange={setAgentsListTab}
              onOpenCreate={() => setCreateOpen(true)}
              setTab={setTab}
              onCloseDrawer={() => setMobileDrawerOpen(false)}
            />
          </SheetContent>
        </Sheet>
      )}

      {/* ── Desktop Static Sidebar ── */}
      {!isMobile && (
        <AgentProfilesSidebar
          agents={agents}
          filteredAgents={filteredAgents}
          agentsLoading={agentsLoading}
          selectedId={selectedId}
          onSelectAgent={handleSelectAgent}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          agentsListTab={agentsListTab}
          onTabChange={setAgentsListTab}
          onOpenCreate={() => setCreateOpen(true)}
          setTab={setTab}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={toggleSidebarCollapsed}
        />
      )}

      {/* ── Main Panel ── */}
      <main className="flex-1 flex flex-col overflow-hidden min-h-0 min-w-0">
        <div className="px-3 sm:px-5 pt-3 pb-2.5 flex items-center justify-between gap-3 border-b border-border/70 bg-card">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
              {t("agentProfiles.page.title", "فريق الايجنت")}
            </h1>
          </div>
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

        {/* Mobile Fallback Bar (Only when no agent profile is loaded) */}
        {isMobile && !(selectedAgent && profile) && (
          <div className="flex items-center justify-between gap-2 p-2.5 border-b border-border/50 lg:hidden bg-card/60">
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
              size="sm"
              onClick={() => setCreateOpen(true)}
              className="gap-1.5 text-xs h-8"
            >
              <Plus className="size-4" />
              <span>{t("agentProfiles.sidebar.addTitle", "إضافة")}</span>
            </Button>
          </div>
        )}

        {selectedAgent && profile ? (
          <>
            {/* Header */}
            <AgentProfileHeader
              agentId={selectedAgent.id}
              agentRole={selectedAgent.role}
              agentCategory={selectedAgent.category || profile.agent.category}
              agentStatus={profile.agent.status}
              canEdit={tab === "settings"}
              channels={channels}
              subscription={selectedSubscription}
              editing={editing}
              setEditing={setEditing}
              draftName={draftName}
              setDraftName={setDraftName}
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
              onOpenDrawer={() => setMobileDrawerOpen(true)}
              onCreateAgent={() => setCreateOpen(true)}
            />

            {/* Template drift banner */}
            {profile.update?.available &&
              profile.agent.status?.toUpperCase() !== "ARCHIVED" && (
                <AgentUpdateBanner
                  agentId={selectedAgent.id}
                  update={profile.update}
                  onUpdated={() => loadProfileData(selectedAgent.id)}
                />
              )}

            {/* Tabs Bar */}
            <AgentProfilesTabsBar
              activeTab={tab}
              onSelectTab={setTab}
              profile={profile}
            />

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-6 pb-24 sm:pb-8 min-h-0 min-w-0">
              {profileError && (
                <div
                  role="alert"
                  className="flex items-start gap-3 p-4 bg-destructive/10 border border-destructive/20 rounded-xl max-w-2xl mb-5 text-destructive text-xs"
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

              {profile.agent.status?.toUpperCase() === "ARCHIVED" ? (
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

                  {tab === "chat" && (
                    <AgentChatTab
                      agentId={selectedAgent.id}
                      agentName={selectedAgent.name}
                      agentRole={selectedAgent.role}
                    />
                  )}

                  {tab === "history" && <AgentHistoryTab agentId={selectedAgent.id} />}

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
