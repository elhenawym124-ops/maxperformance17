import React, { useMemo } from "react";
import { AgencyPerformanceModal } from "./AgencyPerformanceModal";
import { AgencyProposalsTab } from "./proposals/AgencyProposalsTab";
import { AgencyVisualIdentityTab } from "./visual-identity/AgencyVisualIdentityTab";
import { buildActivityFeed } from "./dashboard/activityFeed";
import {
  AgencyActivityTab,
  AgencyApprovalDialog,
  AgencyApprovalsTab,
  AgencyClientDialog,
  AgencyClientsTab,
  AgencyDashboardHeader,
  AgencyExtraServiceDialog,
  AgencyInvoiceDialog,
  AgencyInvoicesTab,
  AgencyOverviewTab,
  AgencySuiteTab,
  useAgencyDashboardController,
} from "./dashboard/index";

export type { PricingModel, HybridType } from "./dashboard/types";

const Panel: React.FC<{ id: string; children: React.ReactNode }> = ({ id, children }) => (
  <div id={`agency-panel-${id}`} role="tabpanel">
    {children}
  </div>
);

export default function AgencyDashboard() {
  const c = useAgencyDashboardController();

  const activityEvents = useMemo(
    () =>
      buildActivityFeed({
        clients: c.clients,
        approvals: c.approvals,
        proposals: c.proposals,
        statements: c.invoicesData?.statements,
      }),
    [c.clients, c.approvals, c.proposals, c.invoicesData?.statements],
  );

  return (
    <div className="px-3 py-3 sm:px-6 sm:py-5 space-y-3 sm:space-y-4 max-w-7xl mx-auto" dir="rtl">
      <AgencyDashboardHeader
        appInactiveNotice={c.appInactiveNotice}
        loading={c.loading}
        activeTab={c.activeTab}
        monthLabel={c.monthLabel}
        clientsCount={c.clients.length}
        proposalsCount={c.proposals.length}
        approvalsCount={c.approvals.length}
        unpaidInvoicesCount={c.overview.unpaidInvoicesCount}
        activityCount={activityEvents.length}
        onRefresh={c.refreshAll}
        onOpenNewClient={c.handleOpenNewClient}
        onTabChange={c.handleTabChange}
        onNavigateToMarketplace={() =>
          c.navigate("/marketplace?search=marketing-agency-pro")
        }
      />

      {c.activeTab === "overview" && (
        <Panel id="overview">
          <AgencyOverviewTab
            overview={c.overview}
            clients={c.clients}
            currency={c.currency}
            onNavigate={c.handleTabChange}
            onOpenNewClient={c.handleOpenNewClient}
          />
        </Panel>
      )}

      {c.activeTab === "proposals" && (
        <Panel id="proposals">
          <AgencyProposalsTab
            proposals={c.proposals}
            loading={c.proposalsLoading}
            agencyInfo={c.agencyInfo}
            onRefresh={c.fetchProposals}
          />
        </Panel>
      )}

      {c.activeTab === "clients" && (
        <Panel id="clients">
          <AgencyClientsTab
            searchTerm={c.searchTerm}
            onSearchChange={c.setSearchTerm}
            statusFilter={c.clientStatusFilter}
            onStatusFilterChange={c.setClientStatusFilter}
            onOpenNewClient={c.handleOpenNewClient}
            filteredClients={c.filteredClients}
            paginatedClients={c.paginatedClients}
            clientPage={c.clientPage}
            totalClientPages={c.totalClientPages}
            onPageChange={c.setClientPage}
            currency={c.currency}
            selectedMonth={c.selectedMonth}
            onOpenPerfModal={c.handleOpenPerfModal}
            onOpenExtraModal={c.handleOpenExtraModal}
            onOpenFormalInvoiceFromClient={c.handleOpenFormalInvoiceFromClient}
            onOpenEditClient={c.handleOpenEditClient}
            onDeleteClient={c.handleDeleteClient}
            onMetaSynced={c.fetchData}
            onNavigateToMetaAds={(adAccountId) =>
              c.navigate(
                `/advertising/facebook-ads?adAccountId=${encodeURIComponent(adAccountId)}`,
              )
            }
          />
        </Panel>
      )}

      {c.activeTab === "invoices" && (
        <Panel id="invoices">
          <AgencyInvoicesTab
            selectedMonth={c.selectedMonth}
            onMonthChange={c.setSelectedMonth}
            invoicesLoading={c.invoicesLoading}
            onRefreshInvoices={c.fetchInvoices}
            invoicesData={c.invoicesData}
            clients={c.clients}
            currency={c.currency}
            getArabicMonthName={c.getArabicMonthName}
            onToggleInvoicePaid={c.handleToggleInvoicePaid}
            onRecordPayment={c.handleRecordPayment}
            onOpenFormalInvoice={c.handleOpenFormalInvoice}
            onShareInvoiceWhatsApp={c.handleShareInvoiceWhatsApp}
            onOpenPerfModal={c.handleOpenPerfModal}
            onOpenExtraModal={c.handleOpenExtraModal}
            onDeleteExtraService={c.handleDeleteExtraService}
            onNavigateToClients={() => c.handleTabChange("clients")}
          />
        </Panel>
      )}

      {c.activeTab === "approvals" && (
        <Panel id="approvals">
          <AgencyApprovalsTab
            approvals={c.approvals}
            clients={c.clients}
            onOpenNewApproval={c.handleOpenNewApproval}
            onCopyApprovalLink={c.copyApprovalLink}
            onShareApprovalWhatsApp={c.shareApprovalWhatsApp}
            onDeleteApproval={c.handleDeleteApproval}
            onUpdateStatus={c.handleUpdateApprovalStatus}
          />
        </Panel>
      )}

      {c.activeTab === "activity" && (
        <Panel id="activity">
          <AgencyActivityTab
            events={activityEvents}
            currency={c.currency}
            onNavigate={c.handleTabChange}
          />
        </Panel>
      )}

      {c.activeTab === "suite" && (
        <Panel id="suite">
          <AgencySuiteTab
            suiteStatus={c.suiteStatus}
            onNavigate={c.navigate}
            onNavigateToMarketplace={(search) =>
              c.navigate(`/marketplace?search=${encodeURIComponent(search)}`)
            }
          />
        </Panel>
      )}

      {c.activeTab === "visual-identity" && (
        <Panel id="visual-identity">
          <AgencyVisualIdentityTab />
        </Panel>
      )}

      <AgencyClientDialog
        open={c.clientModalOpen}
        onOpenChange={c.setClientModalOpen}
        editingClient={c.editingClient}
        clientForm={c.clientForm}
        onFormChange={c.setClientForm}
        onSave={c.handleSaveClient}
        currency={c.currency}
      />

      <AgencyPerformanceModal
        open={c.perfModalOpen}
        onOpenChange={c.setPerfModalOpen}
        client={c.selectedClientForPerf}
        selectedMonth={c.selectedMonth}
        currency={c.currency}
        onSuccess={() => {
          c.fetchData();
          c.fetchInvoices(c.selectedMonth);
        }}
      />

      <AgencyExtraServiceDialog
        open={c.extraModalOpen}
        onOpenChange={c.setExtraModalOpen}
        selectedClient={c.selectedClientForExtra}
        extraForm={c.extraForm}
        onFormChange={c.setExtraForm}
        onSelectPresetCategory={c.handleSelectPresetCategory}
        onSave={c.handleSaveExtraService}
        currency={c.currency}
      />

      <AgencyApprovalDialog
        open={c.approvalModalOpen}
        onOpenChange={c.setApprovalModalOpen}
        clients={c.clients}
        approvalForm={c.approvalForm}
        onFormChange={c.setApprovalForm}
        fileInputRef={c.fileInputRef}
        isUploadingMedia={c.isUploadingMedia}
        isSaving={c.isSavingApproval}
        onUploadMediaFile={c.handleUploadMediaFile}
        onSave={c.handleSaveApproval}
      />

      <AgencyInvoiceDialog
        open={c.invoiceModalOpen}
        onOpenChange={c.setInvoiceModalOpen}
        selectedInvoice={c.selectedInvoice}
        invoicesData={c.invoicesData}
        currency={c.currency}
        onShareWhatsApp={c.handleShareInvoiceWhatsApp}
      />
    </div>
  );
}
