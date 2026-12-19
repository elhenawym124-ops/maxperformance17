import { useState, useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import { getApiErrorMessage } from "./helpers";
import type { ActiveCarrier } from "./components/DispatchCarrierModal";
import type { PreparationOrder } from "./types";

export interface UsePreparationCarrierDispatchParams {
  selectedOrders: string[];
  activeStage: string;
  getOrderByNumber: (orderNumber: string) => PreparationOrder | null;
  fetchAll: () => Promise<void> | void;
  clearBulkControls: () => void;
}

export function usePreparationCarrierDispatch({
  selectedOrders,
  activeStage,
  getOrderByNumber,
  fetchAll,
  clearBulkControls,
}: UsePreparationCarrierDispatchParams) {
  const { t } = useTranslation();
  const [activeCarriers, setActiveCarriers] = useState<ActiveCarrier[]>([]);
  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [sendingToTurbo, setSendingToTurbo] = useState(false);

  const fetchActiveCarriers = useCallback(async () => {
    try {
      const res = await apiClient.get("/shipping-companies/active-carriers", {
        params: { includeAllAccounts: "true" },
      });
      if (res.data?.success) {
        const carriers = Array.isArray(res.data.data) ? res.data.data : [];
        setActiveCarriers(
          carriers.length > 0
            ? [
                ...carriers,
                {
                  id: "AUTO",
                  name: "توزيع تلقائي حسب القواعد",
                  providerKey: "AUTO",
                  integrationMode: "AUTO",
                  isActive: true,
                },
              ]
            : [],
        );
      }
    } catch (e) {
      console.warn("Failed to fetch active shipping carriers:", e);
    }
  }, []);

  useEffect(() => {
    void fetchActiveCarriers();
  }, [fetchActiveCarriers]);

  const handleOpenDispatchModal = useCallback(() => {
    if (selectedOrders.length === 0) {
      toast.error(t("preparation.page.selectOrderFirst"));
      return;
    }

    setShowDispatchModal(true);
    void fetchActiveCarriers();
  }, [fetchActiveCarriers, selectedOrders, t]);

  const handleDispatchToCarrier = useCallback(
    async (carrier: ActiveCarrier) => {
      if (selectedOrders.length === 0) {
        toast.error(t("preparation.page.selectOrderFirst"));
        return;
      }

      try {
        setSendingToTurbo(true);
        const response: {
          data?: {
            success?: boolean;
            data?: {
              success?: number;
              failed?: number;
              skipped?: number;
              results?: {
                success?: Array<{ orderNumber: string; trackingNumber?: string | null }>;
                failed?: Array<{ orderNumber: string; error?: string; reason?: string }>;
                skipped?: Array<{ orderNumber: string; reason?: string }>;
              };
            };
            error?: string;
          };
        } = await apiClient.post("/shipments/bulk-dispatch", {
          orderIds: selectedOrders,
          shippingCompanyId: carrier.id,
        });

        if (response.data?.success) {
          const data = response.data.data || {};
          const successCount = Number(data.success ?? 0);
          const failedCount = Number(data.failed ?? 0);
          const skippedCount = Number(data.skipped ?? 0);
          const failedList: Array<{ orderNumber: string; error?: string; reason?: string }> =
            data.results?.failed || [];
          const skippedList: Array<{ orderNumber: string; reason?: string }> =
            data.results?.skipped || [];

          if (successCount > 0) {
            toast.success(
              `تم بنجاح إرسال ${successCount} طلب إلى ${carrier.name}` +
                (failedCount > 0 ? ` (فشل ${failedCount})` : "") +
                (skippedCount > 0 ? ` (تم تخطي ${skippedCount})` : ""),
            );
          } else if (failedCount === 0 && skippedCount > 0) {
            toast.warning(`لم يُرسل أي طلب جديد إلى ${carrier.name}`);
          }

          if (failedList.length > 0) {
            const preview = failedList
              .slice(0, 5)
              .map((item) => `• طلب #${item.orderNumber}: ${item.error || item.reason || "تعذر الإنشاء"}`)
              .join("\n");
            const remainder = failedList.length > 5 ? `\n... و ${failedList.length - 5} طلبات أخرى` : "";
            toast.error(
              `تعذر إرسال ${failedList.length} طلب إلى ${carrier.name}:\n${preview}${remainder}`,
              { duration: 12000 },
            );
          }

          if (skippedList.length > 0) {
            const preview = skippedList
              .slice(0, 5)
              .map((item) => `• طلب #${item.orderNumber}: ${item.reason || "تم تخطيه"}`)
              .join("\n");
            const remainder = skippedList.length > 5 ? `\n... و ${skippedList.length - 5} طلبات أخرى` : "";
            toast.warning(
              `تم تخطي ${skippedList.length} طلب:\n${preview}${remainder}`,
              { duration: 10000 },
            );
          }

          if (failedCount === 0) {
            setShowDispatchModal(false);
            clearBulkControls();
          }
          void fetchAll();
        } else {
          toast.error(response.data?.error || `فشل إرسال الشحنات إلى ${carrier.name}`);
        }
      } catch (error: unknown) {
        console.error("Failed to dispatch shipments:", error);
        toast.error(getApiErrorMessage(error) || `فشل إرسال الشحنات إلى ${carrier.name}`);
      } finally {
        setSendingToTurbo(false);
      }
    },
    [clearBulkControls, fetchAll, selectedOrders, t],
  );

  return {
    activeCarriers,
    showDispatchModal,
    setShowDispatchModal,
    sendingToTurbo,
    handleOpenDispatchModal,
    handleDispatchToCarrier,
  };
}
