import React from "react";
import {
  AgencyApprovalDialog,
  AgencyApprovalsTab,
  AgencyClientDialog,
  AgencyClientsTab,
  AgencyDashboardHeader,
  AgencyFinancePolicyDialog,
  AgencyInvoicesTab,
  AgencyOverviewTab,
  useAgencyDashboardController,
} from "./dashboard/index";

/**
 * تابات ومودالات الوكالة بتتحمّل عند الحاجة فقط:
 * قبل كده كل التابات (عروض، هوية بصرية، أدوات) + 3 ديالوجات كانت في نفس
 * الـchunk، فكانت بتتقري وتتنفذ مع أول رسم لتاب العملاء.
 */
const AgencyPerformanceModal = React.lazy(() =>
  import("./AgencyPerformanceModal").then((m) => ({ default: m.AgencyPerformanceModal })),
);
const AgencyProposalsTab = React.lazy(() =>
  import("./proposals/AgencyProposalsTab").then((m) => ({ default: m.AgencyProposalsTab })),
);
const AgencyVisualIdentityTab = React.lazy(() =>
  import("./visual-identity/AgencyVisualIdentityTab").then((m) => ({ default: m.AgencyVisualIdentityTab })),
);
const AgencySuiteTab = React.lazy(() =>
  import("./dashboard/AgencySuiteTab").then((m) => ({ default: m.AgencySuiteTab })),
);
const AgencyActivityTab = React.lazy(() =>
  import("./activity/AgencyActivityTab").then((m) => ({ default: m.AgencyActivityTab })),
);
const AgencyArchiveTab = React.lazy(() =>
  import("./archive/AgencyArchiveTab").then((m) => ({ default: m.AgencyArchiveTab })),
);
const AgencySettingsTab = React.lazy(() =>
  import("./dashboard/AgencySettingsTab").then((m) => ({ default: m.AgencySettingsTab })),
);
const AgencyPlaybooksTab = React.lazy(() =>
  import("./dashboard/AgencyPlaybooksTab").then((m) => ({ default: m.AgencyPlaybooksTab })),
);
const AgencyExtraServiceDialog = React.lazy(() =>
  import("./dashboard/AgencyExtraServiceDialog").then((m) => ({ default: m.AgencyExtraServiceDialog })),
);
const AgencyInvoiceDialog = React.lazy(() =>
  import("./dashboard/AgencyInvoiceDialog").then((m) => ({ default: m.AgencyInvoiceDialog })),
);

const LazyFallback = () => (
  <div className="flex items-center justify-center py-10">
    <div className="size-6 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
  </div>
);

export type { PricingModel, HybridType } from "./dashboard/types";

export default function AgencyDashboard() {
  const c = useAgencyDashboardController();

  return (
    <div
      className="mx-auto w-full min-w-0 max-w-7xl space-y-4 p-3 sm:space-y-6 sm:p-6 2xl:max-w-[1440px]"
      dir="rtl"
    >
      <AgencyDashboardHeader
        appInactiveNotice={c.appInactiveNotice}
        loading={c.loading}
        activeTab={c.activeTab}
        clientsCount={c.clients.length}
        approvalsCount={c.approvals.length}
        unpaidInvoicesCount={c.overview.unpaidInvoicesCount}
        onRefresh={c.fetchData}
        onOpenNewClient={c.handleOpenNewClient}
        onTabChange={c.handleTabChange}
        onNavigateToMarketplace={() =>
          c.navigate("/marketplace?search=marketing-agency-pro")
        }
      />

      {c.activeTab === "overview" && (
        <AgencyOverviewTab
          overview={c.overview}
          clientRows={c.clientRows}
          clients={c.clients}
          currency={c.currency}
          budgetWarningPercent={c.settings.operations.budgetWarningPercent}
          budgetCriticalPercent={c.settings.operations.budgetCriticalPercent}
          onNavigateToClients={() => c.handleTabChange("clients")}
          onOpenNewClient={c.handleOpenNewClient}
        />
      )}

      {c.activeTab === "proposals" && (
        <React.Suspense fallback={<LazyFallback />}>
          <AgencyProposalsTab />
        </React.Suspense>
      )}

      {c.activeTab === "clients" && (
        <AgencyClientsTab
          searchTerm={c.searchTerm}
          onSearchChange={c.setSearchTerm}
          onOpenNewClient={c.handleOpenNewClient}
          filteredClients={c.filteredClients}
          paginatedClients={c.paginatedClients}
          clientPage={c.clientPage}
          totalClientPages={c.totalClientPages}
          onPageChange={c.setClientPage}
          currency={c.currency}
          feeByClient={c.feeByClient}
          selectedMonth={c.selectedMonth}
          onOpenPerfModal={c.handleOpenPerfModal}
          onOpenExtraModal={c.handleOpenExtraModal}
          onOpenFormalInvoiceFromClient={c.handleOpenFormalInvoiceFromClient}
          onOpenEditClient={c.handleOpenEditClient}
          onDeleteClient={c.handleDeleteClient}
          onMetaSynced={c.fetchData}
          onlyMine={c.onlyMine}
          onToggleOnlyMine={() => c.setOnlyMine((prev) => !prev)}
          budgetWarningPercent={c.settings.operations.budgetWarningPercent}
          budgetCriticalPercent={c.settings.operations.budgetCriticalPercent}
          onNavigateToMetaAds={(adAccountId) =>
            c.navigate(
              `/advertising/facebook-ads?adAccountId=${encodeURIComponent(adAccountId)}`,
            )
          }
        />
      )}

      {c.activeTab === "playbooks" && (
        <React.Suspense fallback={<LazyFallback />}>
          <AgencyPlaybooksTab
            clients={c.clients}
            onRefreshClients={c.fetchData}
          />
        </React.Suspense>
      )}

      {c.activeTab === "invoices" && (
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
          onOpenFormalInvoice={c.handleOpenFormalInvoice}
          onShareInvoiceWhatsApp={c.handleShareInvoiceWhatsApp}
          onOpenPerfModal={c.handleOpenPerfModal}
          onOpenExtraModal={c.handleOpenExtraModal}
          onDeleteExtraService={c.handleDeleteExtraService}
          onNavigateToClients={() => c.handleTabChange("clients")}
          onExportInvoices={c.handleExportInvoices}
          financePolicyState={c.financePolicyState}
          collections={c.collections}
          onOpenFinancePolicy={() => c.setFinancePolicyOpen(true)}
          onConfirmCollection={c.handleConfirmCollection}
          onRetryCollection={c.handleRetryCollection}
          onVoidCollection={c.handleVoidCollection}
        />
      )}

      {c.activeTab === "approvals" && (
        <AgencyApprovalsTab
          approvals={c.approvals}
          clients={c.clients}
          onOpenNewApproval={c.handleOpenNewApproval}
          onCopyApprovalLink={c.copyApprovalLink}
          onShareApprovalWhatsApp={c.shareApprovalWhatsApp}
          onSendToClient={c.handleSendApprovalToClient}
          onNewRound={c.handleNewApprovalRound}
          onDeleteApproval={c.handleDeleteApproval}
        />
      )}

      {c.activeTab === "activity" && (
        <React.Suspense fallback={<LazyFallback />}>
          <AgencyActivityTab clients={c.clients} />
        </React.Suspense>
      )}

      {c.activeTab === "archive" && (
        <React.Suspense fallback={<LazyFallback />}>
          <AgencyArchiveTab />
        </React.Suspense>
      )}

      {c.activeTab === "suite" && (
        <React.Suspense fallback={<LazyFallback />}>
          <AgencySuiteTab onNavigate={c.navigate} suiteStatus={c.suiteStatus} />
        </React.Suspense>
      )}

      {c.activeTab === "visual-identity" && (
        <React.Suspense fallback={<LazyFallback />}>
          <AgencyVisualIdentityTab />
        </React.Suspense>
      )}

      {c.activeTab === "settings" && (
        <React.Suspense fallback={<LazyFallback />}>
          <AgencySettingsTab
            settings={c.settings}
            saving={c.settingsSaving}
            onSave={c.handleSaveSettings}
            financePolicyState={c.financePolicyState}
            onOpenFinancePolicy={() => c.setFinancePolicyOpen(true)}
            clients={c.clients}
          />
        </React.Suspense>
      )}

      {/* MODALS */}
      <AgencyClientDialog
        open={c.clientModalOpen}
        onOpenChange={c.setClientModalOpen}
        editingClient={c.editingClient}
        clientForm={c.clientForm}
        onFormChange={c.setClientForm}
        onSave={c.handleSaveClient}
        currency={c.currency}
        selectedMonth={c.selectedMonth}
        teamMembers={c.teamMembers}
      />

      {c.perfModalOpen && (
        <React.Suspense fallback={null}>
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
        </React.Suspense>
      )}

      {c.extraModalOpen && (
        <React.Suspense fallback={null}>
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
        </React.Suspense>
      )}

      <AgencyApprovalDialog
        open={c.approvalModalOpen}
        onOpenChange={c.setApprovalModalOpen}
        clients={c.clients}
        approvalForm={c.approvalForm}
        onFormChange={c.setApprovalForm}
        fileInputRef={c.fileInputRef}
        isUploadingMedia={c.isUploadingMedia}
        onUploadMediaFile={c.handleUploadMediaFile}
        onSave={c.handleSaveApproval}
      />

      <AgencyFinancePolicyDialog
        open={c.financePolicyOpen}
        onOpenChange={c.setFinancePolicyOpen}
        policyState={c.financePolicyState}
        saving={c.financeSaving}
        onSave={c.handleSaveFinancePolicy}
      />

      {c.invoiceModalOpen && (
        <React.Suspense fallback={null}>
          <AgencyInvoiceDialog
            open={c.invoiceModalOpen}
            onOpenChange={c.setInvoiceModalOpen}
            selectedInvoice={c.selectedInvoice}
            invoicesData={c.invoicesData}
            currency={c.currency}
            onShareWhatsApp={c.handleShareInvoiceWhatsApp}
            onDownloadInvoice={c.handleDownloadInvoice}
            onCopyInvoiceLink={c.handleCopyInvoiceLink}
          />
        </React.Suspense>
      )}
    </div>
  );
}
