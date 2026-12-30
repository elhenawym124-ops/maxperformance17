import { useCallback, useRef } from "react";
import type { TFunction } from "i18next";
import { companyApi } from "../../../services/companyApi";
import { orderKey, orderNumbersByCompany } from "../utils/orderCompany";

export interface UseOrdersBulkShipmentsParams {
  selectedOrders: string[];
  setSelectedOrders: (orders: string[]) => void;
  companyNames?: Map<string, string>;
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
  companyNames,
  fetchOrders,
  setBulkProcessing,
  getApiErrorMessage,
  t,
}: UseOrdersBulkShipmentsParams): UseOrdersBulkShipmentsReturn => {
  const inFlightRef = useRef(false);

  const dispatchSelectedOrders = useCallback(
    async (providerKey: string, carrierLabel: string, confirmMessage: string) => {
      if (inFlightRef.current || selectedOrders.length === 0) return;
      if (!window.confirm(confirmMessage)) return;

      const uniqueSelected = Array.from(new Set(selectedOrders));
      const groups = orderNumbersByCompany(uniqueSelected);
      const isSingleOpen = groups.size === 1 && groups.has("");

      inFlightRef.current = true;
      setBulkProcessing(true);
      try {
        let successCount = 0;
        let failedCount = 0;
        let skippedCount = 0;
        const problemLines: string[] = [];
        const failedKeys: string[] = [];

        for (const [cid, orderIds] of groups) {
          const companyName = cid ? companyNames?.get(cid) : undefined;
          const prefix = companyName ? `[${companyName}] ` : "";
          const api = companyApi(cid || undefined);

          try {
            const carriersResponse: any = await api.get(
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
              if (isSingleOpen) {
                alert(`شركة ${carrierLabel} غير مفعّلة حاليًا`);
                return;
              }
              failedCount += orderIds.length;
              orderIds.forEach((num) => {
                failedKeys.push(orderKey({ companyId: cid || undefined, orderNumber: num }));
                problemLines.push(`• ${prefix}${num}: شركة ${carrierLabel} غير مفعّلة حاليًا`);
              });
              continue;
            }

            const response: any = await api.post(
              "/shipments/bulk-dispatch",
              { orderIds, shippingCompanyId: targetCarrier.id },
              { timeout: 300000 },
            );

            if (!response?.data?.success) {
              const reason = response?.data?.error || `تعذر إرسال الطلبات إلى ${carrierLabel}`;
              if (isSingleOpen) {
                alert(reason);
                return;
              }
              failedCount += orderIds.length;
              orderIds.forEach((num) => {
                failedKeys.push(orderKey({ companyId: cid || undefined, orderNumber: num }));
                problemLines.push(`• ${prefix}${num}: ${reason}`);
              });
              continue;
            }

            const data = response.data.data || {};
            successCount += Number(data.success || 0);
            failedCount += Number(data.failed || 0);
            skippedCount += Number(data.skipped || 0);
            const failedList: any[] = Array.isArray(data.results?.failed) ? data.results.failed : [];
            const skippedList: any[] = Array.isArray(data.results?.skipped) ? data.results.skipped : [];
            failedList.forEach((item) => {
              const num = String(item?.orderNumber || item?.id || "");
              if (num) failedKeys.push(orderKey({ companyId: cid || undefined, orderNumber: num }));
              problemLines.push(`• ${prefix}${num}: ${item?.error || item?.reason || "تعذر الإرسال"}`);
            });
            skippedList.forEach((item) => {
              problemLines.push(`• ${prefix}${item?.orderNumber || ""}: ${item?.reason || "تم التخطي"}`);
            });
          } catch (error: unknown) {
            console.error("Error bulk creating shipments:", error);
            const reason = getApiErrorMessage(error, `فشل إرسال الطلبات إلى ${carrierLabel}`);
            if (isSingleOpen) {
              alert(reason);
              return;
            }
            failedCount += orderIds.length;
            orderIds.forEach((num) => {
              failedKeys.push(orderKey({ companyId: cid || undefined, orderNumber: num }));
              problemLines.push(`• ${prefix}${num}: ${reason}`);
            });
          }
        }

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
        if (problemLines.length > 0) {
          message += `\n${problemLines.slice(0, 8).join("\n")}`;
        }
        alert(message);

        setSelectedOrders(isSingleOpen ? [] : failedKeys);
        if (successCount > 0 || isSingleOpen) await fetchOrders();
      } finally {
        inFlightRef.current = false;
        setBulkProcessing(false);
      }
    },
    [selectedOrders, companyNames, fetchOrders, setSelectedOrders, setBulkProcessing, getApiErrorMessage, t],
  );

  const uniqueCount = new Set(selectedOrders).size;

  const handleBulkCreateTurboShipments = useCallback(async () => {
    await dispatchSelectedOrders(
      "TURBO",
      "تيربو (Turbo)",
      t("orders.confirmTurboShipments", {
        count: uniqueCount,
        defaultValue: `هل تريد إرسال ${uniqueCount} طلب إلى تيربو؟`,
      }),
    );
  }, [dispatchSelectedOrders, uniqueCount, t]);

  const handleBulkCreateQpExpressShipments = useCallback(async () => {
    await dispatchSelectedOrders(
      "QP_EXPRESS",
      "QP Express",
      `هل تريد تأكيد إرسال ${uniqueCount} طلب إلى شركة كيو بي إكسبريس (QP Express) وتوليد البوالص آلياً؟`,
    );
  }, [dispatchSelectedOrders, uniqueCount]);

  const handleBulkCreateBostaShipments = useCallback(async () => {
    await dispatchSelectedOrders(
      "BOSTA",
      "بوسطة (Bosta)",
      `هل تريد تأكيد إرسال ${uniqueCount} طلب إلى شركة بوسطة (Bosta) وتوليد البوالص آلياً؟`,
    );
  }, [dispatchSelectedOrders, uniqueCount]);

  const handleBulkCreateMegaShipments = useCallback(async () => {
    await dispatchSelectedOrders(
      "MEGA",
      "ميجا (Mega)",
      `هل تريد تأكيد إرسال ${uniqueCount} طلب إلى شركة ميجا (Mega) وتوليد البوالص آلياً؟`,
    );
  }, [dispatchSelectedOrders, uniqueCount]);

  const handleBulkResolveTurboAreas = useCallback(async () => {
    if (inFlightRef.current || selectedOrders.length === 0) return;
    const uniqueSelected = Array.from(new Set(selectedOrders)).slice(0, 25);

    inFlightRef.current = true;
    setBulkProcessing(true);
    try {
      const groups = orderNumbersByCompany(uniqueSelected);
      let resolved = 0;
      let needsDetails = 0;
      let skipped = 0;
      const failedKeys: string[] = [];
      const failedLines: string[] = [];

      for (const [cid, orderIds] of groups) {
        const companyName = cid ? companyNames?.get(cid) : undefined;
        const prefix = companyName ? `[${companyName}] ` : "";
        const api = companyApi(cid || undefined);
        for (let i = 0; i < orderIds.length; i += 25) {
          const chunk = orderIds.slice(i, i + 25);
          try {
            const response: any = await api.post("/turbo/bulk/resolve-areas", { orderIds: chunk });
            if (response?.data?.success) {
              resolved += Number(response.data.data?.resolved ?? 0);
              needsDetails += Number(response.data.data?.needsDetails ?? 0);
              skipped += Number(response.data.data?.skipped ?? 0);
            } else {
              const reason = response?.data?.message || "فشل تحديد المناطق بالذكاء الاصطناعي";
              chunk.forEach((num) => failedKeys.push(orderKey({ companyId: cid || undefined, orderNumber: num })));
              failedLines.push(`• ${prefix}${reason}`);
            }
          } catch (error: unknown) {
            console.error("Error bulk resolving Turbo areas:", error);
            const reason = getApiErrorMessage(error, "فشل تحديد المناطق بالذكاء الاصطناعي");
            chunk.forEach((num) => failedKeys.push(orderKey({ companyId: cid || undefined, orderNumber: num })));
            failedLines.push(`• ${prefix}${reason}`);
          }
        }
      }

      let message = `تم تحديد ${resolved} طلب بالذكاء الاصطناعي\nيحتاج تفاصيل أكثر: ${needsDetails}\nتم التخطي: ${skipped}`;
      if (failedLines.length > 0) message += `\n${failedLines.join("\n")}`;
      alert(message);
      setSelectedOrders(failedKeys);
      if (resolved > 0 || failedKeys.length < uniqueSelected.length) await fetchOrders();
    } finally {
      inFlightRef.current = false;
      setBulkProcessing(false);
    }
  }, [selectedOrders, companyNames, fetchOrders, setSelectedOrders, setBulkProcessing, getApiErrorMessage]);

  return {
    handleBulkCreateTurboShipments,
    handleBulkResolveTurboAreas,
    handleBulkCreateQpExpressShipments,
    handleBulkCreateBostaShipments,
    handleBulkCreateMegaShipments,
  };
};
