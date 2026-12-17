/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";
import { TruckIcon } from "@heroicons/react/24/outline";
import { UnifiedShippingCardProps } from "./shipping-card/shippingCardTypes";
import { useShippingCardData } from "./shipping-card/useShippingCardData";
import { ShippingErrorBanner } from "./shipping-card/ShippingErrorBanner";
import { ShippingTrackingView } from "./shipping-card/ShippingTrackingView";
import { ShippingCarrierSelector } from "./shipping-card/ShippingCarrierSelector";
import { ShippingCancelModal } from "./shipping-card/ShippingCancelModal";

export type { UnifiedShippingCardProps };

const UnifiedShippingCard: React.FC<UnifiedShippingCardProps> = ({
  order,
  onOrderUpdated,
  canManageShipments = true,
  onOpenTicket,
}) => {
  const {
    companies,
    loadingCompanies,
    selectedCompanyId,
    setSelectedCompanyId,
    courierMode,
    setCourierMode,
    setIsManualCourier,
    manualTracking,
    setManualTracking,
    manualNotes,
    setManualNotes,
    qpNotes,
    setQpNotes,
    loading,
    syncing,
    cancelling,
    resending,
    showCancelModal,
    setShowCancelModal,
    cancelReason,
    setCancelReason,
    shipment,
    existingTracking,
    shipmentMeta,
    liveStatus,
    shippingAutoError,
    isQpExpress,
    isBosta,
    isTurbo,
    isMega,
    existingCarrierName,
    qpCompany,
    bostaCompany,
    turboCompany,
    megaCompany,
    customCompanies,
    qpSettings,
    shipmentStatus,
    copyTracking,
    handleTurboDirectShipment,
    handleMegaDirectShipment,
    handleQpExpressDirectShipment,
    handleBostaDirectShipment,
    handlePrintBostaAWB,
    handlePrintQpWaybill,
    handleCreateShipment,
    handleSyncStatus,
    handleCancelShipment,
    handleResendShipment,
  } = useShippingCardData({
    order,
    onOrderUpdated,
    canManageShipments,
  });

  return (
    <div className="bg-card text-card-foreground rounded-xl border border-border/70 shadow-xs p-3.5 sm:p-5 space-y-3 sm:space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5 sm:pb-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 sm:p-2 rounded-lg bg-primary/10 text-primary shrink-0">
            <TruckIcon className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-foreground">
              إدارة الشحن والتوصيل
            </h3>
            <p className="sr-only">
              ربط ومتابعة شحنة الطلب مع أي شركة شحن أو مندوب
            </p>
          </div>
        </div>

        {existingTracking && (
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
              String(shipmentStatus).toLowerCase().includes("return") ||
              String(shipmentStatus).includes("مرتجع") ||
              String(shipmentStatus).includes("ارتجاع") ||
              order?.turboShipmentStatus === "returned_to_company" ||
              order?.turboShipmentStatus === "5"
                ? "bg-destructive/10 text-destructive border-destructive dark:bg-destructive/40 dark:text-destructive dark:border-destructive"
                : String(shipmentStatus).toLowerCase().includes("deliver") ||
                  String(shipmentStatus).includes("تسليم")
                ? "bg-success/10 text-success border-success dark:bg-success/40 dark:text-success dark:border-success"
                : "bg-primary/10 text-primary border-primary dark:bg-primary/40 dark:text-primary dark:border-primary"
            }`}
          >
            {shipmentStatus}
          </span>
        )}
      </div>

      {/* Case 1: Order already has a shipment */}
      {existingTracking ? (
        <ShippingTrackingView
          order={order}
          shipment={shipment}
          existingTracking={existingTracking}
          existingCarrierName={existingCarrierName}
          isQpExpress={isQpExpress}
          isBosta={isBosta}
          isTurbo={isTurbo}
          isMega={isMega}
          shipmentMeta={shipmentMeta}
          liveStatus={liveStatus}
          resending={resending}
          syncing={syncing}
          onResendShipment={handleResendShipment}
          onSyncStatus={handleSyncStatus}
          onOpenTicket={onOpenTicket}
          onPrintBostaAWB={handlePrintBostaAWB}
          onPrintQpWaybill={handlePrintQpWaybill}
          onShowCancelModal={() => setShowCancelModal(true)}
          onCopyTracking={copyTracking}
        />
      ) : (
        /* Case 2: Order NOT shipped yet - Select courier and dispatch */
        <div className="space-y-4">
          <ShippingErrorBanner
            shippingAutoError={shippingAutoError}
            companiesCount={companies.length}
            loadingCompanies={loadingCompanies}
          />

          <ShippingCarrierSelector
            order={order}
            courierMode={courierMode}
            setCourierMode={setCourierMode}
            setIsManualCourier={setIsManualCourier}
            turboCompany={turboCompany}
            megaCompany={megaCompany}
            qpCompany={qpCompany}
            bostaCompany={bostaCompany}
            customCompanies={customCompanies}
            companies={companies}
            qpSettings={qpSettings}
            qpNotes={qpNotes}
            setQpNotes={setQpNotes}
            manualTracking={manualTracking}
            setManualTracking={setManualTracking}
            manualNotes={manualNotes}
            setManualNotes={setManualNotes}
            selectedCompanyId={selectedCompanyId}
            setSelectedCompanyId={setSelectedCompanyId}
            loading={loading}
            onTurboDirectShipment={handleTurboDirectShipment}
            onMegaDirectShipment={handleMegaDirectShipment}
            onQpExpressDirectShipment={handleQpExpressDirectShipment}
            onBostaDirectShipment={handleBostaDirectShipment}
            onCreateShipment={handleCreateShipment}
          />
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      <ShippingCancelModal
        showCancelModal={showCancelModal}
        onClose={() => setShowCancelModal(false)}
        cancelReason={cancelReason}
        setCancelReason={setCancelReason}
        cancelling={cancelling}
        onConfirmCancel={handleCancelShipment}
      />
    </div>
  );
};

export default UnifiedShippingCard;
