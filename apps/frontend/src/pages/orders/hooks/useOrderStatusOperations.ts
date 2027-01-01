import { useEffect, useRef, useState } from "react";
import { isReturnStatusCode } from "../utils/returnHelper";
import { cancellationService } from "../../../services/cancellationService";
import type { CancellationReason } from "../../../services/cancellationService";
import { useCompanyApi } from "../../../services/companyApi";
import { needsConfirmationChoice, type ManualConfirmationSource } from "../confirmationSource";
import type { OrderDetailsType } from "../types";

export const isCancellationStatus = (status?: string | null): boolean => {
  const normalizedStatus = String(status || "").trim().toUpperCase();
  return normalizedStatus === "CANCELLED" || normalizedStatus === "CANCELED";
};

export const getLatestCancellationReason = (
  order?: OrderDetailsType | null,
): string => {
  if (!order) return "";
  const directReason =
    typeof order.cancellationReason === "string"
      ? order.cancellationReason.trim()
      : "";
  if (directReason) return directReason;

  const historyReason =
    Array.isArray(order.statusHistory) &&
    order.statusHistory
      .slice()
      .reverse()
      .find(
        (entry) =>
          isCancellationStatus(entry.status) &&
          typeof entry.reason === "string" &&
          entry.reason.trim(),
      )
      ?.reason?.trim() || "";

  if (historyReason) return historyReason;

  if (isCancellationStatus((order as any).effectiveStatus || order.status) && typeof order.notes === "string") {
    return order.notes.trim();
  }

  return "";
};

export interface PendingConfirmStatus {
  status: string;
  notes: string;
  isOverride: boolean;
}

export interface UseOrderStatusOperationsParams {
  order: OrderDetailsType | null;
  canUpdateOrderStatus: boolean;
  updateStatus: (
    newStatus: string,
    notes?: string,
    isOverride?: boolean,
    confirmationSource?: ManualConfirmationSource,
  ) => Promise<boolean>;
}

export interface UseOrderStatusOperationsReturn {
  showStatusModal: boolean;
  setShowStatusModal: (show: boolean) => void;
  newStatus: string;
  setNewStatus: (status: string) => void;
  statusNotes: string;
  setStatusNotes: (notes: string) => void;
  returnReason: string;
  setReturnReason: (reason: string) => void;
  returnAdditionalNotes: string;
  setReturnAdditionalNotes: (notes: string) => void;
  isOverride: boolean;
  setIsOverride: (override: boolean) => void;
  cancellationReasonOptions: CancellationReason[];
  cancellationReasonOptionsLoading: boolean;
  cancellationAdditionalNotes: string;
  setCancellationAdditionalNotes: (notes: string) => void;
  isModalCancellationStatus: boolean;
  isModalReturnStatus: boolean;
  pendingConfirmStatus: PendingConfirmStatus | null;
  confirmPendingStatus: (source: ManualConfirmationSource) => Promise<void>;
  cancelPendingStatus: () => void;
  onUpdateStatus: () => Promise<void>;
  handleQuickStatusSelect: (statusCode: string) => Promise<void>;
}

export function useOrderStatusOperations({
  order,
  canUpdateOrderStatus,
  updateStatus,
}: UseOrderStatusOperationsParams): UseOrderStatusOperationsReturn {
  const api = useCompanyApi();
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [newStatus, setNewStatus] = useState("");
  const [statusNotes, setStatusNotes] = useState("");
  const [returnReason, setReturnReason] = useState("");
  const [returnAdditionalNotes, setReturnAdditionalNotes] = useState("");
  const [isOverride, setIsOverride] = useState(false);
  const [cancellationReasonOptions, setCancellationReasonOptions] = useState<CancellationReason[]>([]);
  const [cancellationReasonOptionsLoading, setCancellationReasonOptionsLoading] = useState(false);
  const [cancellationAdditionalNotes, setCancellationAdditionalNotes] = useState("");
  const [pendingConfirmStatus, setPendingConfirmStatus] = useState<PendingConfirmStatus | null>(null);
  const confirmInFlightRef = useRef(false);

  const isModalCancellationStatus = isCancellationStatus(newStatus);
  const isModalReturnStatus = isReturnStatusCode(newStatus);

  useEffect(() => {
    if (!showStatusModal || !isModalCancellationStatus) {
      return;
    }

    let isMounted = true;
    setCancellationReasonOptionsLoading(true);

    void cancellationService
      .getReasons(api)
      .then((res) => {
        if (isMounted) {
          setCancellationReasonOptions(res.data);
        }
      })
      .catch((error) => {
        console.error("Failed to load cancellation reasons:", error);
        if (isMounted) {
          setCancellationReasonOptions([]);
        }
      })
      .finally(() => {
        if (isMounted) {
          setCancellationReasonOptionsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [showStatusModal, isModalCancellationStatus]);

  const onUpdateStatus = async () => {
    const normalizedNewStatus = String(newStatus || "").trim().toUpperCase();
    const trimmedReason = statusNotes.trim();
    if (isCancellationStatus(normalizedNewStatus) && !trimmedReason) return;
    if (isModalReturnStatus && !returnReason.trim() && !trimmedReason) return;

    if (normalizedNewStatus === "CONFIRMED" && needsConfirmationChoice(order?.confirmationSource)) {
      setShowStatusModal(false);
      setPendingConfirmStatus({
        status: "CONFIRMED",
        notes: trimmedReason,
        isOverride,
      });
      return;
    }

    let notesToSend = statusNotes.trim();
    if (isCancellationStatus(normalizedNewStatus)) {
      notesToSend = cancellationAdditionalNotes.trim()
        ? trimmedReason + "\n" + cancellationAdditionalNotes.trim()
        : trimmedReason;
    } else if (isModalReturnStatus) {
      const primary = returnReason.trim() && returnReason !== "other" ? returnReason.trim() : trimmedReason;
      notesToSend = returnAdditionalNotes.trim()
        ? primary + (primary ? "\n" : "") + returnAdditionalNotes.trim()
        : primary;
    }

    const success = await updateStatus(newStatus, notesToSend, isOverride);
    if (success) {
      setShowStatusModal(false);
      setNewStatus("");
      setStatusNotes("");
      setReturnReason("");
      setReturnAdditionalNotes("");
      setCancellationAdditionalNotes("");
      setIsOverride(false);
    }
  };

  const confirmPendingStatus = async (source: ManualConfirmationSource) => {
    if (confirmInFlightRef.current || !pendingConfirmStatus) return;
    const target = pendingConfirmStatus;
    confirmInFlightRef.current = true;
    setPendingConfirmStatus(null);
    try {
      const success = await updateStatus(
        target.status,
        target.notes,
        target.isOverride,
        source,
      );
      if (success) {
        setNewStatus("");
        setStatusNotes("");
        setReturnReason("");
        setReturnAdditionalNotes("");
        setCancellationAdditionalNotes("");
        setIsOverride(false);
      }
    } finally {
      confirmInFlightRef.current = false;
    }
  };

  const cancelPendingStatus = () => {
    if (!confirmInFlightRef.current) {
      setPendingConfirmStatus(null);
    }
  };

  const handleQuickStatusSelect = async (statusCode: string) => {
    if (!canUpdateOrderStatus) return;
    const normalizedStatusCode = statusCode.toUpperCase();
    if (
      !order ||
      !normalizedStatusCode ||
      normalizedStatusCode === (order.status || "").toUpperCase()
    )
      return;

    if (normalizedStatusCode === "CONFIRMED" && needsConfirmationChoice(order.confirmationSource)) {
      setPendingConfirmStatus({
        status: "CONFIRMED",
        notes: "",
        isOverride,
      });
      return;
    }

    if (isCancellationStatus(normalizedStatusCode) || isReturnStatusCode(normalizedStatusCode)) {
      setNewStatus(normalizedStatusCode);
      setStatusNotes("");
      setReturnReason("");
      setReturnAdditionalNotes("");
      setShowStatusModal(true);
      return;
    }

    const success = await updateStatus(normalizedStatusCode, "", isOverride);
    if (success) {
      setNewStatus("");
      setStatusNotes("");
      setReturnReason("");
      setReturnAdditionalNotes("");
    }
  };

  return {
    showStatusModal,
    setShowStatusModal,
    newStatus,
    setNewStatus,
    statusNotes,
    setStatusNotes,
    returnReason,
    setReturnReason,
    returnAdditionalNotes,
    setReturnAdditionalNotes,
    isOverride,
    setIsOverride,
    cancellationReasonOptions,
    cancellationReasonOptionsLoading,
    cancellationAdditionalNotes,
    setCancellationAdditionalNotes,
    isModalCancellationStatus,
    isModalReturnStatus,
    pendingConfirmStatus,
    confirmPendingStatus,
    cancelPendingStatus,
    onUpdateStatus,
    handleQuickStatusSelect,
  };
}
