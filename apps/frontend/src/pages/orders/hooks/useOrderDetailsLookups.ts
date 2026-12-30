import { useState, useEffect, useCallback } from "react";
import { useCompanyApi } from "../../../services/companyApi";
import { OrderDetailsType, Government, Area } from "../types";
import orderWorkflowService from "../../../services/orderWorkflowService";

export interface UseOrderDetailsLookupsParams {
  order: OrderDetailsType | null;
  isEditing: boolean;
  authLoading: boolean;
  isAuthenticated: boolean;
  onGovernmentSelect?: (governmentName: string) => void;
}

export const useOrderDetailsLookups = ({
  order,
  isEditing,
  authLoading,
  isAuthenticated,
  onGovernmentSelect,
}: UseOrderDetailsLookupsParams) => {
  const apiClient = useCompanyApi();
  // Workflow State
  const [allowedTransitions, setAllowedTransitions] = useState<string[]>([]);
  const [workflowStatusDefs, setWorkflowStatusDefs] = useState<
    Array<{ code: string; name: string; color?: string; requiresOverride?: boolean }>
  >([]);

  // Lookups State
  const [orderStatuses, setOrderStatuses] = useState<
    Array<{ code: string; name: string; nameEn?: string }>
  >([]);
  const [paymentStatuses, setPaymentStatuses] = useState<
    Array<{ code: string; name: string; nameEn?: string }>
  >([]);
  const [governments, setGovernments] = useState<Government[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [loadingGovernments, setLoadingGovernments] = useState(false);
  const [loadingAreas, setLoadingAreas] = useState(false);
  const [selectedGovernmentId, setSelectedGovernmentId] = useState<number | null>(null);

  const fetchOrderStatuses = useCallback(async () => {
    const fallbackStatuses = [
      { code: "PENDING", name: "قيد الانتظار", color: "var(--color-warning)" },
      { code: "DRAFT", name: "مسودة", color: "var(--color-muted-foreground)" },
      { code: "CONFIRMED", name: "مؤكد", color: "var(--color-info)" },
      { code: "ON_HOLD", name: "معلق", color: "var(--color-warning)" },
      { code: "PROCESSING", name: "قيد التجهيز", color: "var(--color-primary)" },
      { code: "SHIPPED", name: "تم الشحن", color: "var(--color-info)" },
      { code: "DELIVERED", name: "تم التسليم", color: "var(--color-success)" },
      { code: "CANCELLED", name: "ملغي", color: "var(--color-destructive)" },
      { code: "DUPLICATE_ORDER", name: "طلب مكرر", color: "var(--color-warning)" },
      { code: "REFUNDED", name: "مسترد", color: "var(--color-muted-foreground)" },
      { code: "PARTIALLY_REFUNDED", name: "مسترد جزئياً", color: "var(--color-muted-foreground)" },
      { code: "RETURNED", name: "مرتجع", color: "var(--color-destructive)" },
      { code: "PARTIALLY_RETURNED", name: "مرتجع جزئي", color: "var(--color-destructive)" },
      { code: "PARTIALLY_DELIVERED", name: "تسليم جزئي", color: "var(--color-warning)" },
      { code: "EXCHANGED", name: "استبدال", color: "var(--color-primary)" },
      { code: "STOCK_SHORTAGE", name: "عجز مخزون", color: "var(--color-destructive)" },
      { code: "SHORTAGE_FAILED", name: "عجز نهائي", color: "var(--color-primary)" },
      { code: "turbo_saved", name: "تربو: محفوظة قبل الشحن (كود 1)", color: "var(--color-primary)" },
      { code: "turbo_sent", name: "تربو: مرسلة لشركة تربو (كود 2)", color: "var(--color-info)" },
      { code: "processing", name: "تربو: قيد التنفيذ بالفرع (كود 3)", color: "var(--color-primary)" },
      { code: "out_for_delivery", name: "تربو: مسلمة للمندوب (كود 4)", color: "var(--color-info)" },
      { code: "returned_to_company", name: "تربو: مرتجعات بالشركة (كود 5)", color: "var(--color-destructive)" },
      { code: "cancelled", name: "تربو: ملغي من الشحن (كود 6)", color: "var(--color-destructive)" },
      { code: "delivered", name: "تربو: تم التسليم (كود 7)", color: "var(--color-success)" },
      { code: "remitted", name: "تربو: تم التوريد وتحصيل المبلغ (كود 8)", color: "var(--color-success)" },
      { code: "archived", name: "تربو: شحنة محذوفة (كود 9)", color: "var(--color-muted-foreground)" },
      { code: "returned_resent", name: "تربو: معاد إرسالها (كود 10)", color: "var(--color-info)" },
      { code: "returned_missing", name: "تربو: مرتجع مفقود (كود 11)", color: "var(--color-destructive)" },
      { code: "returned_destroyed", name: "تربو: مرتجع معدوم (كود 12)", color: "var(--color-destructive)" },
      { code: "delayed", name: "تربو: مؤجلة مع المندوب (كود 13)", color: "var(--color-warning)" },
    ];

    try {
      const response = await apiClient.get("/order-status");
      if (response.data.success) {
        const apiStatuses = response.data.data || [];
        setOrderStatuses(apiStatuses.length > 0 ? apiStatuses : fallbackStatuses);
      }
    } catch {
      setOrderStatuses(fallbackStatuses);
    }
  }, [apiClient]);

  const fetchPaymentStatuses = useCallback(async () => {
    try {
      const response = await apiClient.get("/order-status?statusType=payment");
      if (response.data.success) {
        setPaymentStatuses(response.data.data || []);
      }
    } catch {
      setPaymentStatuses([
        { code: "PENDING", name: "في انتظار الدفع" },
        { code: "COMPLETED", name: "مدفوع" },
        { code: "FAILED", name: "فشل الدفع" },
      ]);
    }
  }, [apiClient]);

  const fetchAllowedTransitions = useCallback(async (currentStatusCode: string) => {
    try {
      const response = await orderWorkflowService.getAllowedTransitions(currentStatusCode, apiClient);
      const responseData = response as any;
      if (responseData.success && Array.isArray(responseData.data)) {
        setWorkflowStatusDefs(responseData.data);
        setAllowedTransitions(responseData.data.map((s: any) => s.code));
      } else {
        setWorkflowStatusDefs([]);
        setAllowedTransitions([]);
      }
    } catch {
      setWorkflowStatusDefs([]);
      setAllowedTransitions([]);
    }
  }, []);

  const fetchGovernments = useCallback(async () => {
    try {
      setLoadingGovernments(true);
      const response = await apiClient.get("/turbo/governments");
      if (response.data.success && response.data.data?.governments) {
        setGovernments(response.data.data.governments);
      }
    } catch {
      // Ignored
    } finally {
      setLoadingGovernments(false);
    }
  }, [apiClient]);

  const fetchAreas = useCallback(async (governmentId: number) => {
    if (!governmentId) {
      setAreas([]);
      return;
    }
    try {
      setLoadingAreas(true);
      const response = await apiClient.get(`/turbo/areas/${governmentId}`);
      if (response.data.success && response.data.data.areas) {
        setAreas(response.data.data.areas);
      } else {
        setAreas([]);
      }
    } catch {
      setAreas([]);
    } finally {
      setLoadingAreas(false);
    }
  }, [apiClient]);

  useEffect(() => {
    if (
      !isEditing ||
      authLoading ||
      !isAuthenticated ||
      loadingGovernments ||
      governments.length > 0
    ) {
      return;
    }
    fetchGovernments();
  }, [isEditing, authLoading, isAuthenticated, loadingGovernments, governments.length, fetchGovernments]);

  useEffect(() => {
    if (order && governments.length > 0 && !selectedGovernmentId) {
      const shippingAddr =
        typeof order.shippingAddress === "string"
          ? (() => {
              try {
                return JSON.parse(order.shippingAddress);
              } catch {
                return {};
              }
            })()
          : order.shippingAddress || {};
      const initialGovernorate =
        order.governorate || shippingAddr.governorate || order.city || "";
      const foundGov = governments.find(
        (g) =>
          g.name === initialGovernorate ||
          g.id === parseInt(initialGovernorate) ||
          g.name === String(initialGovernorate).replace(/^\d+:/, "").trim(),
      );
      if (foundGov) {
        setSelectedGovernmentId(foundGov.id);
        fetchAreas(foundGov.id);
      }
    }
  }, [governments, order, selectedGovernmentId, fetchAreas]);

  const handleGovernmentChange = useCallback((governmentId: number, governmentName: string) => {
    setSelectedGovernmentId(governmentId);
    if (onGovernmentSelect) {
      onGovernmentSelect(governmentName);
    }
    fetchAreas(governmentId);
  }, [onGovernmentSelect, fetchAreas]);

  return {
    allowedTransitions,
    workflowStatusDefs,
    orderStatuses,
    paymentStatuses,
    governments,
    areas,
    loadingGovernments,
    loadingAreas,
    selectedGovernmentId,
    setSelectedGovernmentId,
    fetchOrderStatuses,
    fetchPaymentStatuses,
    fetchAllowedTransitions,
    fetchGovernments,
    fetchAreas,
    handleGovernmentChange,
  };
};
