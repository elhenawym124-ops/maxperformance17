import { useCallback } from "react";
import type { TFunction } from "i18next";
import { apiClient } from "../../../services/apiClient";

export interface UseOrdersBulkShipmentsParams {
  selectedOrders: string[];
  setSelectedOrders: (orders: string[]) => void;
  fetchOrders: () => Promise<void>;
  setBulkProcessing: (processing: boolean) => void;
  getApiErrorMessage: (error: unknown, fallbackMessage: string) => string;
  t: TFunction;
}

export interface UseOrdersBulkShipmentsReturn {
  handleBulkCreateTurboShipments: () => Promise<void>;
  handleBulkResolveTurboAreas: () => Promise<void>;
  handleBulkCreateQpExpressShipments: () => Promise<void>;
  handleBulkCreateBostaShipments: () => Promise<void>;
  handleBulkCreateMegaShipments: () => Promise<void>;
}

const providerFamily = (value: unknown) =>
  String(value || "").trim().toUpperCase().replace(/_DEMO$/, "");

export const useOrdersBulkShipments = ({
  selectedOrders,
  setSelectedOrders,
  fetchOrders,
  setBulkProcessing,
  getApiErrorMessage,
  t,
}: UseOrdersBulkShipmentsParams): UseOrdersBulkShipmentsReturn => {
  const dispatchSelectedOrders = useCallback(
    async (providerKey: string, carrierLabel: string, confirmMessage: string) => {
      if (!window.confirm(confirmMessage)) return;

      try {
        setBulkProcessing(true);
        const carriersResponse: any = await apiClient.get(
          "/shipping-companies/active-carriers",
          { params: { includeAllAccounts: "true" } },
        );
        const carriers: any[] = Array.isArray(carriersResponse?.data?.data)
          ? carriersResponse.data.data
          : [];
        const targetCarrier = carriers.find(
          (carrier) => providerFamily(carrier?.providerKey) === providerKey,
        );
        if (!targetCarrier) {
          alert(`شركة ${carrierLabel} غير مفعّلة حاليًا`);
          return;
        }

        const response: any = await apiClient.post("/shipments/bulk-dispatch", {
          orderIds: selectedOrders,
          shippingCompanyId: targetCarrier.id,
        }, { timeout: 300000 }); // up to 100 orders one by one; same limit as nginx

        if (!response?.data?.success) {
          alert(response?.data?.error || `تعذر إرسال الطلبات إلى ${carrierLabel}`);
          return;
        }

        const data = response.data.data || {};
        const successCount = Number(data.success || 0);
        const failedCount = Number(data.failed || 0);
        const skippedCount = Number(data.skipped || 0);
        const failedList: any[] = Array.isArray(data.results?.failed) ? data.results.failed : [];
        const skippedList: any[] = Array.isArray(data.results?.skipped) ? data.results.skipped : [];

        let message = t("orders.shipmentsCreated", {
          success: successCount,
          defaultValue: `تم إنشاء ${successCount} شحنة بنجاح`,
        });
        if (failedCount > 0) {
          message += `\n${t("orders.shipmentsFailed", { failed: failedCount, defaultValue: `فشل: ${failedCount}` })}`;
        }
        if (skippedCount > 0) {
          message += `\n${t("orders.shipmentsSkipped", { skipped: skippedCount, defaultValue: `تم تخطيها: ${skippedCount}` })}`;
        }
        const problemLines = [
          ...failedList.map((item) => `• ${item?.orderNumber || ""}: ${item?.error || item?.reason || "تعذر الإرسال"}`),
          ...skippedList.map((item) => `• ${item?.orderNumber || ""}: ${item?.reason || "تم التخطي"}`),
        ].slice(0, 6);
        if (problemLines.length > 0) message += `\n${problemLines.join("\n")}`;
        alert(message);

        setSelectedOrders([]);
        await fetchOrders();
      } catch (error: unknown) {
        console.error("Error bulk creating shipments:", error);
        alert(getApiErrorMessage(error, `فشل إرسال الطلبات إلى ${carrierLabel}`));
      } finally {
        setBulkProcessing(false);
      }
    },
    [selectedOrders, fetchOrders, setSelectedOrders, setBulkProcessing, getApiErrorMessage, t],
  );

  const handleBulkCreateTurboShipments = useCallback(async () => {
    await dispatchSelectedOrders(
      "TURBO",
      "تيربو (Turbo)",
      t("orders.confirmTurboShipments", {
        count: selectedOrders.length,
        defaultValue: `هل تريد إرسال ${selectedOrders.length} طلب إلى تيربو؟`,
      }),
    );
  }, [dispatchSelectedOrders, selectedOrders.length, t]);

  const handleBulkCreateQpExpressShipments = useCallback(async () => {
    await dispatchSelectedOrders(
      "QP_EXPRESS",
      "QP Express",
      `هل تريد تأكيد إرسال ${selectedOrders.length} طلب إلى شركة كيو بي إكسبريس (QP Express) وتوليد البوالص آلياً؟`,
    );
  }, [dispatchSelectedOrders, selectedOrders.length]);

  const handleBulkCreateBostaShipments = useCallback(async () => {
    await dispatchSelectedOrders(
      "BOSTA",
      "بوسطة (Bosta)",
      `هل تريد تأكيد إرسال ${selectedOrders.length} طلب إلى شركة بوسطة (Bosta) وتوليد البوالص آلياً؟`,
    );
  }, [dispatchSelectedOrders, selectedOrders.length]);

  const handleBulkCreateMegaShipments = useCallback(async () => {
    await dispatchSelectedOrders(
      "MEGA",
      "ميجا (Mega)",
      `هل تريد تأكيد إرسال ${selectedOrders.length} طلب إلى شركة ميجا (Mega) وتوليد البوالص آلياً؟`,
    );
  }, [dispatchSelectedOrders, selectedOrders.length]);

  const handleBulkResolveTurboAreas = useCallback(async () => {
    if (selectedOrders.length === 0) return;
    try {
      setBulkProcessing(true);
      const response: any = await apiClient.post("/turbo/bulk/resolve-areas", {
        orderIds: selectedOrders.slice(0, 25),
      });
      if (response?.data?.success) {
        const { resolved, needsDetails, skipped } = response.data.data || {};
        alert(
          `تم تحديد ${resolved ?? 0} طلب بالذكاء الاصطناعي\nيحتاج تفاصيل أكثر: ${needsDetails ?? 0}\nتم التخطي: ${skipped ?? 0}`,
        );
        setSelectedOrders([]);
        await fetchOrders();
      }
    } catch (error: unknown) {
      console.error("Error bulk resolving Turbo areas:", error);
      alert(getApiErrorMessage(error, "فشل تحديد المناطق بالذكاء الاصطناعي"));
    } finally {
      setBulkProcessing(false);
    }
  }, [selectedOrders, fetchOrders, setSelectedOrders, setBulkProcessing, getApiErrorMessage]);

  return {
    handleBulkCreateTurboShipments,
    handleBulkResolveTurboAreas,
    handleBulkCreateQpExpressShipments,
    handleBulkCreateBostaShipments,
    handleBulkCreateMegaShipments,
  };
};
