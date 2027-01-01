/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useEffect } from "react";
import { SparklesIcon, TruckIcon } from "@heroicons/react/24/outline";
import { UnifiedShippingCardProps } from "./shipping-card/shippingCardTypes";
import { useShippingCardData } from "./shipping-card/useShippingCardData";
import { ShippingErrorBanner } from "./shipping-card/ShippingErrorBanner";
import { ShippingTrackingView } from "./shipping-card/ShippingTrackingView";
import { ShippingCarrierSelector } from "./shipping-card/ShippingCarrierSelector";
import { ShippingCancelModal } from "./shipping-card/ShippingCancelModal";
import { ManualShipmentSummary } from "./shipping-card/ManualShipmentSummary";
import { isDeliveredShipmentStatus, localizeShipmentStatus } from "./shipping-card/shippingStatusLabels";
import { useSetAreaCarrier } from "../../../components/ui/areaCarrier";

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
    isManual,
    isManualWithoutNumber,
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
  const setAreaCarrier = useSetAreaCarrier();
  useEffect(() => {
    if (!existingTracking && loadingCompanies) return;
    const usesMega = existingTracking ? isMega : courierMode === "mega";
    setAreaCarrier(usesMega ? "MEGA" : "TURBO");
  }, [courierMode, existingTracking, isMega, loadingCompanies, setAreaCarrier]);
  const displayedStatus = localizeShipmentStatus(shipmentStatus);
  const statusText = `${String(shipmentStatus || "")} ${displayedStatus}`;
  const isReturnStatus =
    statusText.toLowerCase().includes("return") ||
    displayedStatus.includes("مرتجع") ||
    displayedStatus.includes("ارتجاع") ||
    shipmentStatus === "returned_to_company" ||
    shipmentStatus === "5";
  const isDeliveredStatus = isDeliveredShipmentStatus(shipmentStatus);
  const hasShipment = Boolean(existingTracking) || isManualWithoutNumber;
  const suggestedCarrierName = !existingTracking ? order?.suggestedCarrierName || null : null;

  return (
    <div
      id="shipping-management"
      data-testid="unified-shipping-card"
      className="space-y-3 rounded-xl border border-border/70 bg-card p-3.5 text-card-foreground shadow-xs sm:space-y-4 sm:p-5"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-border/70 pb-2.5 sm:pb-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:size-9">
            <TruckIcon className="size-4 sm:size-[18px]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-foreground sm:text-base">
              إدارة الشحن والتوصيل
            </h3>
            <p className="sr-only">
              ربط ومتابعة شحنة الطلب مع أي شركة شحن أو مندوب
            </p>
          </div>
        </div>

        {hasShipment && (
          <span
            data-testid="shipment-status-badge"
            className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
              isReturnStatus
                ? "border-destructive/20 bg-destructive/10 text-destructive"
                : isDeliveredStatus
                  ? "border-success/20 bg-success/10 text-success"
                  : "border-primary/20 bg-primary/10 text-primary"
            }`}
          >
            {displayedStatus}
          </span>
        )}
      </div>

      {/* Case 1: Order already has a shipment */}
      {existingTracking && isManual && shipmentMeta?.notes ? (
        <p className="break-words text-sm text-foreground">{shipmentMeta.notes}</p>
      ) : null}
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
      ) : isManualWithoutNumber ? (
        <ManualShipmentSummary
          carrierName={shipment?.shippingCompany?.name}
          notes={shipmentMeta?.notes}
          onCancel={() => setShowCancelModal(true)}
        />
      ) : (
        /* Case 2: Order NOT shipped yet - Select courier and dispatch */
        <div className="space-y-3">
          <ShippingErrorBanner
            shippingAutoError={shippingAutoError}
            companiesCount={companies.length}
            loadingCompanies={loadingCompanies}
          />

          {suggestedCarrierName ? (
            <div
              data-testid="shipping-suggested-carrier"
              className="flex items-start gap-1.5 rounded-lg border border-primary/15 bg-primary/5 px-3 py-2 text-xs leading-5 text-primary"
            >
              <SparklesIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                <span className="font-medium">الشركة المقترحة تلقائيًا:</span>{" "}
                <span className="font-bold">{suggestedCarrierName}</span>
              </span>
            </div>
          ) : null}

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
