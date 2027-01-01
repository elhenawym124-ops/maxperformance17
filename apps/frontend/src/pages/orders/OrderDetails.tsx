import React from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { OrderDetailsHeaderWrapper } from "./components/OrderDetailsHeaderWrapper";
import OrderDetailsMainContent from "./components/OrderDetailsMainContent";
import OrderDetailsSidebar from "./components/OrderDetailsSidebar";
import OrderReturnCard from "./components/OrderReturnCard";
import { InOrderCompany } from "../../components/orders/InOrderCompany";
import OrderCallTimeline from "../../components/orders/OrderCallTimeline";
import { OrderDetailsModalsHost } from "./components/OrderDetailsModalsHost";
import OrderPreparationRequestBanner from "./components/OrderPreparationRequestBanner";
import OrderTicketsStrip from "./tickets/OrderTicketsStrip";
import { useOrderPrepRequests } from "./preparation/requests/useOrderPrepRequests";
import { OrderDetailsNotFound } from "./components/OrderDetailsNotFound";
import { useOrderDetailsController } from "./hooks/useOrderDetailsController";
import { AreaCarrierProvider } from "../../components/ui/areaCarrier";
import {
  isCancellationStatus,
  getLatestCancellationReason,
} from "./hooks/useOrderStatusOperations";

export { isCancellationStatus, getLatestCancellationReason };

export const OrderDetails: React.FC = () => {
  const { t } = useTranslation();
  const {
    order,
    setOrder,
    loading,
    updating,
    isEditing,
    setIsEditing,
    editForm,
    setEditForm,
    saveChanges,
    handlePrintInvoice,
    handlePrintPreparationSlip,
    whatsappChatUrl,
    showTicketModal,
    setShowTicketModal,
    isMerchant,
    merchantOrderScope,
    canEditOrderDetails,
    canUpdateOrderStatus,
    canManageTurboShipping,
    showPartnerOperationsCard,
    showOrderSourceCard,
    showOrderAttributionCard,
    showConfirmationDistributionCard,
    showLateCancellationButton,
    currentStatusConfig,
    filteredStatusOptions,
    handleQuickStatusSelect,
    canUpdatePaymentStatus,
    showPaymentModal,
    setShowPaymentModal,
    updateStatus,
    returnDetails,
    statusOperations,
    calculatedTotals,
    handleDiscountApproval,
    handleItemChange,
    handleRemoveItem,
    showAddProductModal,
    setShowAddProductModal,
    handleProductSelect,
    governments,
    areas,
    loadingGovernments,
    loadingAreas,
    selectedGovernmentId,
    setSelectedGovernmentId,
    handleGovernmentChange,
    invoiceSettings,
    fetchOrderDetails,
    verifyWalletProof,
    effectiveStatus,
    latestCancellationReason,
    formatOptionalDate,
    orderNotes,
    addNote,
    updateNote,
    deleteNote,
    updatingNote,
    deletingNote,
    user,
    statusNameMap,
    paymentOperations,
    fulfillmentActions,
    shippingActions,
    workflowStatusDefs,
    hasWorkflowRestrictions,
    paymentStatuses,
    cancelShipment,
    unlinkShipment,
    turboLoading,
  } = useOrderDetailsController();
  const prepRequests = useOrderPrepRequests(order?.orderNumber, {
    skip: isMerchant,
    refreshKey: order,
  });

  const held = prepRequests.pending;
  const canEdit = canEditOrderDetails && !held;
  const unlessHeld = (print: () => void) => () => {
    if (!held) return print();
    toast.error(t(held.type === "CANCEL" ? "preparation.requests.heldCancel" : "preparation.requests.heldEdit"));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50dvh]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!order) {
    return <OrderDetailsNotFound />;
  }

  return (
    <div className="w-full px-0 sm:px-6 lg:px-8 py-2 sm:py-6 pb-8">
      <OrderPreparationRequestBanner
        pending={prepRequests.pending}
        rejected={prepRequests.rejected}
        onChanged={async () => {
          await fetchOrderDetails();
          await prepRequests.refetch();
        }}
      />
      {!isMerchant && <OrderTicketsStrip orderNumber={order.orderNumber} />}
      {/* Header */}
      <OrderDetailsHeaderWrapper
        order={order}
        canEditOrderDetails={canEdit}
        isEditing={canEdit && isEditing}
        setIsEditing={setIsEditing}
        updating={updating}
        editForm={editForm}
        setEditForm={setEditForm}
        saveChanges={saveChanges}
        handlePrintInvoice={unlessHeld(handlePrintInvoice)}
        handlePrintPreparationSlip={unlessHeld(handlePrintPreparationSlip)}
        isMerchant={isMerchant}
        canUpdateOrderStatus={canUpdateOrderStatus}
        currentStatusConfig={currentStatusConfig}
        filteredStatusOptions={filteredStatusOptions}
        handleQuickStatusSelect={handleQuickStatusSelect}
        whatsappChatUrl={whatsappChatUrl}
        canUpdatePaymentStatus={canUpdatePaymentStatus}
        setShowPaymentModal={setShowPaymentModal}
        setShowPostponeModal={fulfillmentActions.setShowPostponeModal}
        setShowPartialDeliveryModal={fulfillmentActions.setShowPartialDeliveryModal}
        showLateCancellationButton={showLateCancellationButton}
        updateStatus={updateStatus}
        totalAmount={calculatedTotals?.total ?? order.total}
      />

      {/* Return Alert Banner & Details Card */}
      {returnDetails && returnDetails.isReturned && (
        <div className="mt-6">
          <OrderReturnCard
            returnDetails={returnDetails}
            onEditReason={
              canUpdateOrderStatus
                ? () => {
                    statusOperations.setNewStatus(order.status || "RETURNED");
                    statusOperations.setStatusNotes(returnDetails.reason || "");
                    statusOperations.setReturnReason(returnDetails.reason || "");
                    statusOperations.setShowStatusModal(true);
                  }
                : undefined
            }
            canEdit={canUpdateOrderStatus}
          />
        </div>
      )}

      {/* AI Voice Call Timeline */}
      <div className="mt-6">
        <OrderCallTimeline orderId={order.id} />
      </div>

      <div className="mt-4 sm:mt-8 grid grid-cols-1 gap-4 sm:gap-6 lg:grid-flow-col-dense lg:grid-cols-3">
        {/* RIGHT COLUMN (Main Info) */}
        <OrderDetailsMainContent
          order={order}
          canEditOrderDetails={canEdit}
          isEditing={isEditing}
          editForm={editForm}
          setEditForm={setEditForm}
          calculatedTotals={calculatedTotals}
          updating={updating}
          handleDiscountApproval={handleDiscountApproval}
          handleItemChange={handleItemChange}
          handleRemoveItem={handleRemoveItem}
          setShowAddProductModal={setShowAddProductModal}
          showPartnerOperationsCard={showPartnerOperationsCard}
          merchantOrderScope={merchantOrderScope}
          fetchOrderDetails={fetchOrderDetails}
          canManageTurboShipping={canManageTurboShipping}
          setShowTicketModal={setShowTicketModal}
        />

        {/* LEFT COLUMN (Sidebar) */}
        <OrderDetailsSidebar
          order={order}
          canEditOrderDetails={canEdit}
          isEditing={isEditing}
          editForm={editForm}
          setEditForm={setEditForm}
          governments={governments}
          areas={areas}
          loadingGovernments={loadingGovernments}
          loadingAreas={loadingAreas}
          selectedGovernmentId={selectedGovernmentId}
          setSelectedGovernmentId={setSelectedGovernmentId}
          handleGovernmentChange={handleGovernmentChange}
          invoiceSettings={invoiceSettings}
          fetchOrderDetails={fetchOrderDetails}
          setOrder={setOrder}
          canUpdatePaymentStatus={canUpdatePaymentStatus}
          setShowPaymentModal={setShowPaymentModal}
          showOrderSourceCard={showOrderSourceCard}
          showOrderAttributionCard={showOrderAttributionCard}
          verifyWalletProof={verifyWalletProof}
          effectiveStatus={effectiveStatus}
          latestCancellationReason={latestCancellationReason}
          returnDetails={returnDetails}
          showConfirmationDistributionCard={showConfirmationDistributionCard}
          formatOptionalDate={formatOptionalDate}
          orderNotes={orderNotes}
          addNote={addNote}
          updateNote={updateNote}
          deleteNote={deleteNote}
          updatingNote={updatingNote}
          deletingNote={deletingNote}
          isMerchant={isMerchant}
          currentUserId={user?.id}
          statusNameMap={statusNameMap}
          isCancellationStatus={isCancellationStatus}
        />
      </div>

      {/* Action & Shipment Modals */}
      <OrderDetailsModalsHost
        order={order}
        canEditOrderDetails={canEdit}
        canUpdateOrderStatus={canUpdateOrderStatus}
        canUpdatePaymentStatus={canUpdatePaymentStatus}
        showAddProductModal={showAddProductModal}
        setShowAddProductModal={setShowAddProductModal}
        handleProductSelect={handleProductSelect}
        statusOperations={{ ...statusOperations, updating }}
        paymentOperations={paymentOperations}
        fulfillmentActions={fulfillmentActions}
        shippingActions={shippingActions}
        filteredStatusOptions={filteredStatusOptions}
        workflowStatusDefs={workflowStatusDefs}
        hasWorkflowRestrictions={hasWorkflowRestrictions}
        paymentStatuses={paymentStatuses}
        showPaymentModal={showPaymentModal}
        setShowPaymentModal={setShowPaymentModal}
        showTicketModal={showTicketModal}
        setShowTicketModal={setShowTicketModal}
        fetchOrderDetails={fetchOrderDetails}
        cancelShipment={cancelShipment}
        unlinkShipment={unlinkShipment}
        turboLoading={turboLoading}
      />
    </div>
  );
};

const OrderDetailsPage: React.FC = () => (
  <InOrderCompany notFound={<OrderDetailsNotFound />}>
    <AreaCarrierProvider>
      <OrderDetails />
    </AreaCarrierProvider>
  </InOrderCompany>
);

export default OrderDetailsPage;
