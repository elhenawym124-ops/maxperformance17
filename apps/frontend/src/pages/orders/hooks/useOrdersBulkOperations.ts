import React, { useState, useCallback, useRef } from "react";
import type { NavigateFunction } from "react-router-dom";
import type { TFunction } from "i18next";
import { companyApi } from "../../../services/companyApi";
import { orderKey, orderNumbersByCompany } from "../utils/orderCompany";
import { formatBulkFailureLine } from "../utils/bulkCompanyHelpers";
import { useOrdersBulkInvoices, type GeneratedInvoice } from "./useOrdersBulkInvoices";
import { useOrdersBulkShipments } from "./useOrdersBulkShipments";
import type { ManualConfirmationSource } from "../confirmationSource";

export type { GeneratedInvoice };

export interface UseOrdersBulkOperationsParams {
  selectedOrders: string[];
  setSelectedOrders: React.Dispatch<React.SetStateAction<string[]>>;
  companyNames?: Map<string, string>;
  isTrashView: boolean;
  fetchOrders: () => Promise<void>;
  user: any;
  navigate: NavigateFunction;
  t: TFunction;
  getStatusDisplay: (status: string) => { label: string };
  normalizeStatusCode: (value: string | null | undefined) => string;
  isCancellationStatus: (value: string | null | undefined) => boolean;
  getApiErrorMessage: (error: unknown, fallbackMessage: string) => string;
}

export interface UseOrdersBulkOperationsReturn {
  bulkProcessing: boolean;
  printingInvoices: boolean;
  selectedInvoice: GeneratedInvoice | null;
  setSelectedInvoice: React.Dispatch<React.SetStateAction<GeneratedInvoice | null>>;
  handleBulkStatusUpdate: (newStatus: string) => Promise<void>;
  pendingConfirmBulkCount: number | null;
  confirmPendingBulkStatus: (source: ManualConfirmationSource) => Promise<void>;
  cancelPendingBulkStatus: () => void;
  handleBulkDelete: () => Promise<void>;
  handleBulkPrintInvoices: () => Promise<void>;
  handleBulkCreateTurboShipments: () => Promise<void>;
  handleBulkResolveTurboAreas?: () => Promise<void>;
  handleBulkCreateQpExpressShipments: () => Promise<void>;
  handleBulkCreateBostaShipments: () => Promise<void>;
  handleBulkCreateMegaShipments: () => Promise<void>;
}

interface FailedBulkItem {
  key: string;
  orderNumber: string;
  companyName?: string;
  error: string;
}

export const useOrdersBulkOperations = ({
  selectedOrders,
  setSelectedOrders,
  companyNames,
  isTrashView,
  fetchOrders,
  user,
  navigate,
  t,
  getStatusDisplay,
  normalizeStatusCode,
  isCancellationStatus,
  getApiErrorMessage,
}: UseOrdersBulkOperationsParams): UseOrdersBulkOperationsReturn => {
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [pendingConfirmBulkCount, setPendingConfirmBulkCount] = useState<number | null>(null);
  const inFlightRef = useRef(false);

  const { printingInvoices, selectedInvoice, setSelectedInvoice, handleBulkPrintInvoices } =
    useOrdersBulkInvoices({ selectedOrders, setSelectedOrders, companyNames, user, navigate, t });

  const {
    handleBulkCreateTurboShipments,
    handleBulkResolveTurboAreas,
    handleBulkCreateQpExpressShipments,
    handleBulkCreateBostaShipments,
    handleBulkCreateMegaShipments,
  } = useOrdersBulkShipments({
    selectedOrders,
    setSelectedOrders,
    companyNames,
    fetchOrders,
    setBulkProcessing,
    getApiErrorMessage,
    t,
  });

  const runPerCompanyBulk = useCallback(
    async ({
      endpoint,
      buildBody,
      successMsg,
      failedMsg,
      errorMsg,
      summaryKey,
      summaryFallback,
      failedLabelFallback,
    }: {
      endpoint: string;
      buildBody: (orderIds: string[]) => Record<string, unknown>;
      successMsg: string;
      failedMsg: string;
      errorMsg: string;
      summaryKey: string;
      summaryFallback: (s: number, total: number) => string;
      failedLabelFallback: string;
    }) => {
      const uniqueSelected = Array.from(new Set(selectedOrders));
      const groups = orderNumbersByCompany(uniqueSelected);
      let totalSuccess = 0;
      let totalRequested = 0;
      const failedItems: FailedBulkItem[] = [];
      let fallbackMessage = "";

      for (const [cid, orderIds] of groups) {
        const companyName = cid ? companyNames?.get(cid) : undefined;
        const api = companyApi(cid || undefined);
        totalRequested += orderIds.length;
        try {
          const response = await api.post(endpoint, buildBody(orderIds));
          const data = response.data;
          const results: Array<{ id?: string | number; success?: boolean; error?: string }> =
            data.data?.results ?? [];
          const failedResults = results.filter((r) => !r.success);
          totalSuccess += Number(data.data?.successCount ?? 0);
          if (!data.data?.totalRequested && data.message && !fallbackMessage) {
            fallbackMessage = data.message;
          }
          failedResults.forEach((r) => {
            const num = String(r.id ?? "");
            failedItems.push({
              key: orderKey({ companyId: cid || undefined, orderNumber: num }),
              orderNumber: num,
              companyName,
              error: String(r.error || t("orders.unknownError", { defaultValue: "خطأ غير معروف" })),
            });
          });
          if (!data.success && failedResults.length === 0) {
            const err = String(data.message || failedMsg);
            orderIds.forEach((num) =>
              failedItems.push({ key: orderKey({ companyId: cid || undefined, orderNumber: num }), orderNumber: num, companyName, error: err }),
            );
          }
        } catch (error: unknown) {
          console.error(`Error in bulk request ${endpoint}:`, error);
          const err = getApiErrorMessage(error, errorMsg);
          orderIds.forEach((num) =>
            failedItems.push({ key: orderKey({ companyId: cid || undefined, orderNumber: num }), orderNumber: num, companyName, error: err }),
          );
        }
      }

      if (totalSuccess > 0) {
        if (failedItems.length === 0) {
          alert(successMsg);
        } else {
          const orderLabel = t("orders.orderLabel", { defaultValue: "طلب" });
          const unknownError = t("orders.unknownError", { defaultValue: "خطأ غير معروف" });
          const summary = failedItems
            .slice(0, 5)
            .map((f) => formatBulkFailureLine({ orderNumber: f.orderNumber, companyName: f.companyName, error: f.error, orderLabel, unknownError }))
            .join("\n");
          const more =
            failedItems.length > 5
              ? `\n${t("orders.moreErrors", { count: failedItems.length - 5, defaultValue: `و ${failedItems.length - 5} أخطاء أخرى` })}`
              : "";
          alert(
            `${t(summaryKey, { success: totalSuccess, total: totalRequested, defaultValue: summaryFallback(totalSuccess, totalRequested) })}\n\n${t("orders.failedOrdersLabel", { defaultValue: failedLabelFallback })}:\n${summary}${more}`,
          );
        }
        await fetchOrders();
        setSelectedOrders(failedItems.length > 0 ? failedItems.map((f) => f.key) : []);
      } else {
        const orderLabel = t("orders.orderLabel", { defaultValue: "طلب" });
        const unknownError = t("orders.unknownError", { defaultValue: "خطأ غير معروف" });
        const lines = failedItems.map((f) =>
          f.companyName
            ? formatBulkFailureLine({ orderNumber: f.orderNumber, companyName: f.companyName, error: f.error, orderLabel, unknownError })
            : f.error,
        );
        alert(lines.length > 0 ? lines.join("\n") : fallbackMessage || failedMsg);
        if (failedItems.length > 0) setSelectedOrders(failedItems.map((f) => f.key));
      }
    },
    [selectedOrders, companyNames, fetchOrders, setSelectedOrders, getApiErrorMessage, t],
  );

  const executeBulkStatusUpdate = useCallback(
    async (
      normalizedStatus: string,
      notes: string,
      confirmationSource?: ManualConfirmationSource,
    ) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setBulkProcessing(true);
      try {
        const isUnconfirmed =
          normalizedStatus === "CONFIRMED" && confirmationSource === "UNCONFIRMED";
        await runPerCompanyBulk({
          endpoint: "/orders-new/bulk/status",
          buildBody: (orderIds) => ({
            orderIds,
            status: normalizedStatus,
            notes,
            ...(normalizedStatus === "CONFIRMED" && confirmationSource
              ? { confirmationSource }
              : {}),
          }),
          successMsg: isUnconfirmed
            ? t("orders.ordersPassedWithoutConfirmation", {
                defaultValue: "تم تمرير الطلبات المحددة بدون تأكيد",
              })
            : t("orders.ordersUpdated", { defaultValue: "تم تحديث الطلبات بنجاح" }),
          failedMsg: t("orders.updateFailed", { defaultValue: "فشل التحديث" }),
          errorMsg: t("orders.bulkUpdateError", { defaultValue: "خطأ أثناء التحديث الجماعي" }),
          summaryKey: "orders.updatedOrdersSummary",
          summaryFallback: (s, total) => `تم تحديث ${s} من أصل ${total} بنجاح`,
          failedLabelFallback: "الطلبات المتعثرة:",
        });
      } finally {
        inFlightRef.current = false;
        setBulkProcessing(false);
      }
    },
    [t, runPerCompanyBulk],
  );

  const handleBulkStatusUpdate = useCallback(
    async (newStatus: string) => {
      if (!newStatus || inFlightRef.current) return;
      const normalizedStatus = normalizeStatusCode(newStatus);
      let notes = "";

      if (normalizedStatus === "CONFIRMED") {
        setPendingConfirmBulkCount(new Set(selectedOrders).size);
        return;
      }

      if (isCancellationStatus(normalizedStatus)) {
        const cancellationReason = window.prompt(
          String(t("orders.cancellationReasonPrompt", { defaultValue: "سبب الإلغاء:" })),
        );
        if (cancellationReason === null) return;
        notes = cancellationReason.trim();
        if (!notes) {
          alert(t("orders.cancellationReasonRequired", { defaultValue: "سبب الإلغاء مطلوب" }));
          return;
        }
      }

      const uniqueCount = new Set(selectedOrders).size;
      if (
        !window.confirm(
          String(
            t("orders.confirmBulkUpdate", {
              count: uniqueCount,
              status: getStatusDisplay(normalizedStatus).label,
              defaultValue: `هل أنت متأكد من تحديث ${uniqueCount} طلب إلى الحالة المختارة؟`,
            }),
          ),
        )
      ) {
        return;
      }

      await executeBulkStatusUpdate(normalizedStatus, notes);
    },
    [normalizeStatusCode, isCancellationStatus, selectedOrders, getStatusDisplay, t, executeBulkStatusUpdate],
  );

  const confirmPendingBulkStatus = useCallback(
    async (source: ManualConfirmationSource) => {
      if (inFlightRef.current || pendingConfirmBulkCount === null) return;
      setPendingConfirmBulkCount(null);
      await executeBulkStatusUpdate("CONFIRMED", "", source);
    },
    [pendingConfirmBulkCount, executeBulkStatusUpdate],
  );

  const cancelPendingBulkStatus = useCallback(() => {
    if (!inFlightRef.current) {
      setPendingConfirmBulkCount(null);
    }
  }, []);

  const handleBulkDelete = useCallback(async () => {
    if (inFlightRef.current) return;
    const uniqueCount = new Set(selectedOrders).size;
    const confirmKey = isTrashView ? "orders.confirmBulkPermanentDelete" : "orders.confirmBulkDelete";
    if (
      !window.confirm(
        String(
          t(confirmKey, {
            count: uniqueCount,
            defaultValue: `هل أنت متأكد من حذف ${uniqueCount} طلب؟`,
          }),
        ),
      )
    ) {
      return;
    }

    inFlightRef.current = true;
    setBulkProcessing(true);
    try {
      await runPerCompanyBulk({
        endpoint: "/orders-new/bulk/delete",
        buildBody: (orderIds) => ({ orderIds, permanent: isTrashView }),
        successMsg: t(isTrashView ? "orders.ordersPermanentlyDeleted" : "orders.ordersDeleted", {
          defaultValue: "تم الحذف بنجاح",
        }),
        failedMsg: t(isTrashView ? "orders.permanentDeleteFailed" : "orders.deleteFailed", {
          defaultValue: "تعذر الحذف",
        }),
        errorMsg: t(isTrashView ? "orders.bulkPermanentDeleteError" : "orders.bulkDeleteError", {
          defaultValue: "خطأ أثناء الحذف",
        }),
        summaryKey: isTrashView ? "orders.permanentDeletedOrdersSummary" : "orders.deletedOrdersSummary",
        summaryFallback: (s, total) => `تمت معالجة ${s} من ${total} بنجاح`,
        failedLabelFallback: "الطلبات التي تعذر حذفها:",
      });
    } finally {
      inFlightRef.current = false;
      setBulkProcessing(false);
    }
  }, [isTrashView, selectedOrders, t, runPerCompanyBulk]);

  return {
    bulkProcessing,
    printingInvoices,
    selectedInvoice,
    setSelectedInvoice,
    handleBulkStatusUpdate,
    pendingConfirmBulkCount,
    confirmPendingBulkStatus,
    cancelPendingBulkStatus,
    handleBulkDelete,
    handleBulkPrintInvoices,
    handleBulkCreateTurboShipments,
    handleBulkResolveTurboAreas,
    handleBulkCreateQpExpressShipments,
    handleBulkCreateBostaShipments,
    handleBulkCreateMegaShipments,
  };
};

export default useOrdersBulkOperations;
