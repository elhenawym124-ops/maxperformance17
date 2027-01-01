import React from "react";
import PreparationQueueFiltersContainer from "./preparation/components/PreparationQueueFiltersContainer";
import PreparationQueueTableSection from "./preparation/components/PreparationQueueTableSection";
import MerchantOperationsSummary from "./preparation/components/MerchantOperationsSummary";
import PreparationAlertBanners from "./preparation/components/PreparationAlertBanners";
import PreparationQueueDialogsContainer from "./preparation/components/PreparationQueueDialogsContainer";
import { usePreparationQueueController } from "./preparation/usePreparationQueueController";
import PreparationCarrierFilterBar from "./preparation/components/PreparationCarrierFilterBar";
import PreparationHiddenNotice from "./preparation/components/PreparationHiddenNotice";
import { PreparationRequestsContext } from "./preparation/requests/context";
import { usePreparationRequests } from "./preparation/requests/usePreparationRequests";
import PreparationRequestDialog from "./preparation/requests/PreparationRequestDialog";
import PreparationRequestsPanel from "./preparation/requests/PreparationRequestsPanel";
import PreparationBatches from "./preparation/batches/PreparationBatches";

export const PreparationQueue: React.FC = () => {
  const {
    isMerchantUser,
    formatPrice,
    formatDate,
    alertBannersProps,
    filtersContainerProps,
    hiddenNoticeProps,
    carrierFilterProps,
    selectionBarProps,
    ordersContainerProps,
    dialogsProps,
  } = usePreparationQueueController();

  const requestsState = usePreparationRequests();

  return (
    <PreparationRequestsContext.Provider value={requestsState}>
    <div className="space-y-3">
      {isMerchantUser ? (
        <MerchantOperationsSummary
          formatPrice={formatPrice}
          formatDate={formatDate}
        />
      ) : null}

      <PreparationAlertBanners {...alertBannersProps} />
      <PreparationQueueFiltersContainer
        {...filtersContainerProps}
        carrierFilterSlot={<PreparationCarrierFilterBar {...carrierFilterProps} />}
      />
      <PreparationHiddenNotice {...hiddenNoticeProps} />
      <PreparationBatches />
      <PreparationRequestsPanel>
        <PreparationQueueTableSection
          selectionBarProps={selectionBarProps}
          ordersContainerProps={ordersContainerProps}
        />
      </PreparationRequestsPanel>
      <PreparationQueueDialogsContainer {...dialogsProps} />
      <PreparationRequestDialog />
    </div>
    </PreparationRequestsContext.Provider>
  );
};

export default PreparationQueue;
