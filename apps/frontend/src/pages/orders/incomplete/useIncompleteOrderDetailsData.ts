import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useCurrency } from "../../../hooks/useCurrency";
import { useAuth } from "../../../hooks/useAuthSimple";
import { useCompany } from "../../../contexts/CompanyContext";
import { useCompanyApi, useRecordCompanyId } from "../../../services/companyApi";
import { inOrderCompany } from "../utils/orderCompany";
import {
  ORDER_CAMPAIGN_ATTRIBUTION_APP_SLUGS,
  getCurrentCompanyActiveApps,
  hasAnyCompanyAppSlug,
  normalizeCompanyAppSlug,
} from "../../../utils/companyApps";
import {
  IncompleteConvertResponse,
  IncompleteDetailsResponse,
  IncompleteOrderDetailsData,
  buildWhatsAppRecoveryUrl,
  getCustomerContact,
  getCustomerName,
  getExpiryStatus,
} from "../incompleteUtils";
import { CHECKOUT_HIDDEN_KEYS } from "./IncompleteReasonCard";
import {
  EMPTY_CUSTOMER_OVERRIDES,
  type CustomerOverrides,
  type EditOverridesMode,
} from "./IncompleteCustomerEditModal";

export function useIncompleteOrderDetailsData(decodedCartId: string) {
  const apiClient = useCompanyApi();
  const recordCompanyId = useRecordCompanyId();
  const { t, i18n } = useTranslation();
  const { formatPrice } = useCurrency();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { company } = useCompany();

  const [order, setOrder] = useState<IncompleteOrderDetailsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [contactMethod, setContactMethod] = useState("call");
  const [contactResult, setContactResult] = useState("");
  const [contactNote, setContactNote] = useState("");
  const [savingContact, setSavingContact] = useState(false);
  const [editOverridesMode, setEditOverridesMode] =
    useState<EditOverridesMode | null>(null);
  const [customerOverrides, setCustomerOverrides] = useState<CustomerOverrides>(
    EMPTY_CUSTOMER_OVERRIDES
  );
  const [retryKey, setRetryKey] = useState(0);

  const lang = i18n.language;

  const isMerchant = user?.role === "MERCHANT";
  const activeCompanyAppSlugSet = useMemo(
    () =>
      new Set(
        getCurrentCompanyActiveApps(user, company)
          .map(normalizeCompanyAppSlug)
          .filter(Boolean)
      ),
    [company, user]
  );
  const hasCampaignAttributionApp = hasAnyCompanyAppSlug(
    activeCompanyAppSlugSet,
    ORDER_CAMPAIGN_ATTRIBUTION_APP_SLUGS
  );
  const canShowAttribution = !isMerchant && hasCampaignAttributionApp;

  useEffect(() => {
    const fetchDetails = async () => {
      if (!decodedCartId) return;
      try {
        setLoading(true);
        setError(null);
        const response = await apiClient.get<IncompleteDetailsResponse>(
          `/orders-new/incomplete/${decodedCartId}`
        );
        const data = response.data;
        if (data?.success && data?.data) {
          setOrder(data.data);
        } else {
          setOrder(null);
          setError(t("orders.incompleteNoDetails") || "No details found");
        }
      } catch (err: any) {
        setError(
          err?.response?.data?.message ||
            t("orders.incompleteNoDetails") ||
            "Failed to load"
        );
        setOrder(null);
      } finally {
        setLoading(false);
      }
    };

    fetchDetails();
  }, [decodedCartId, t, retryKey, apiClient]);

  const customerInfo = useMemo(() => {
    const contact = getCustomerContact(order?.checkoutData);
    return {
      name:
        customerOverrides.customerName.trim() ||
        getCustomerName(order?.checkoutData) ||
        t("orders.notSpecified") ||
        "غير محدد",
      phone: customerOverrides.customerPhone.trim() || contact.phone,
      email: customerOverrides.customerEmail.trim() || contact.email,
    };
  }, [order?.checkoutData, t, customerOverrides]);

  const shippingInfo = useMemo(
    () => ({
      governorate:
        customerOverrides.governorate.trim() ||
        String(order?.checkoutData?.governorate || ""),
      city: customerOverrides.city.trim() || String(order?.checkoutData?.city || ""),
      address:
        customerOverrides.address.trim() || String(order?.checkoutData?.address || ""),
    }),
    [order?.checkoutData, customerOverrides]
  );

  const checkoutMetadata = useMemo(() => {
    if (!order?.checkoutData) return [] as Array<[string, unknown]>;
    const overrideByField: Record<string, string> = {
      governorate: customerOverrides.governorate.trim(),
      city: customerOverrides.city.trim(),
      address: customerOverrides.address.trim(),
      notes: customerOverrides.notes.trim(),
    };
    return Object.entries(order.checkoutData)
      .filter(([key]) => !CHECKOUT_HIDDEN_KEYS.has(key))
      .map(([key, value]) => {
        const override = overrideByField[key];
        return [key, override ? override : value] as [string, unknown];
      });
  }, [order?.checkoutData, customerOverrides]);

  const lastActivity =
    order?.checkoutUpdatedAt ||
    order?.updatedAt ||
    order?.checkoutStartedAt ||
    "";

  const expiry = order ? getExpiryStatus(order, t) : null;

  const buildWhatsAppUrl = (phone: string) => {
    const msg = t("orders.incompleteWhatsAppMessage", {
      name: customerInfo.name,
      total: formatPrice(order?.total || 0),
    });
    return buildWhatsAppRecoveryUrl(phone, msg);
  };

  const whatsappUrl = customerInfo.phone
    ? buildWhatsAppUrl(customerInfo.phone)
    : null;

  const handleSendStoreWhatsApp = async () => {
    if (!decodedCartId) return;
    setSendingWhatsApp(true);
    try {
      const response = await apiClient.post<{ success: boolean; message?: string }>(
        `/orders-new/incomplete/${encodeURIComponent(decodedCartId)}/send-whatsapp`
      );
      if (response.data?.success) {
        toast.success(response.data.message || "تم إرسال رسالة الواتساب عبر جلسة المتجر");
        setRetryKey((prev) => prev + 1);
      } else {
        toast.error(response.data?.message || "تعذر إرسال رسالة الواتساب");
      }
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          "تعذر إرسال رسالة الواتساب عبر الجلسة"
      );
    } finally {
      setSendingWhatsApp(false);
    }
  };

  const buildOverridePayload = () => {
    const payload: Record<string, string> = {};
    (Object.keys(customerOverrides) as Array<keyof CustomerOverrides>).forEach(
      (key) => {
        const value = customerOverrides[key].trim();
        if (value) payload[key] = value;
      }
    );
    return payload;
  };

  const openEdit = (mode: EditOverridesMode) => {
    setCustomerOverrides({
      customerName: String(
        getCustomerName(order?.checkoutData) || customerOverrides.customerName || ""
      ),
      customerPhone: customerInfo.phone || "",
      customerEmail: customerInfo.email || "",
      governorate: String(order?.checkoutData?.governorate || ""),
      city: String(order?.checkoutData?.city || ""),
      address: String(order?.checkoutData?.address || ""),
      notes: String(order?.checkoutData?.notes || ""),
    });
    setEditOverridesMode(mode);
  };

  const handleConvertToOrder = async (
    extraOverrides?: Record<string, unknown>
  ) => {
    if (!decodedCartId) return;
    const cartId = encodeURIComponent(decodedCartId);
    const overrides = {
      ...(buildOverridePayload() as Record<string, unknown>),
      ...(extraOverrides || {}),
    };
    const overrideBody = Object.keys(overrides).length > 0 ? overrides : undefined;
    setConverting(true);
    try {
      const response = await apiClient.post<IncompleteConvertResponse>(
        `/orders-new/incomplete/${cartId}/convert`,
        overrideBody
      );
      const data = response.data;
      if (data?.success) {
        if (data?.conversionLogFailed) {
          toast.warning(
            t("orders.incompleteConvertLogFailed") || "تم إنشاء الطلب لكن تسجيل تقرير التحويل فشل",
            { duration: 8000 }
          );
        } else {
          toast.success(
            t("orders.incompleteConvertSuccess") || "Converted successfully"
          );
        }
        const orderNumber = data.data?.orderNumber || data.data?.id;
        if (orderNumber) {
          navigate(inOrderCompany(`/orders/${encodeURIComponent(String(orderNumber))}`, recordCompanyId));
        } else {
          navigate("/orders/incomplete");
        }
        return;
      }
      toast.error(
        data?.message ||
          t("orders.incompleteConvertFailed") ||
          "Conversion failed"
      );
    } catch (err: any) {
      const respData = err?.response?.data;
      // عميل عنده طلب سابق: الباك إند بيرفض الافتراضي، والموظف يقرر إنشاء طلب إضافي
      if (respData?.code === "EXISTING_CUSTOMER_ORDER") {
        const proceed = window.confirm(
          `${respData.message || ""}\n\nهل تريد بالتأكيد إنشاء طلب إضافي لهذا العميل؟`
        );
        if (proceed) {
          try {
            const forced = await apiClient.post<IncompleteConvertResponse>(
              `/orders-new/incomplete/${cartId}/convert`,
              { ...(overrideBody || {}), force: true }
            );
            if (forced.data?.success) {
              toast.success(
                t("orders.incompleteConvertSuccess") || "Converted successfully"
              );
              const orderNumber =
                forced.data.data?.orderNumber || forced.data.data?.id;
              if (orderNumber) {
                navigate(inOrderCompany(`/orders/${encodeURIComponent(String(orderNumber))}`, recordCompanyId));
              } else {
                navigate("/orders/incomplete");
              }
              return;
            }
            toast.error(
              forced.data?.message ||
                t("orders.incompleteConvertFailed") ||
                "Conversion failed"
            );
          } catch (forceErr: any) {
            toast.error(
              forceErr?.response?.data?.message ||
                forceErr?.message ||
                t("orders.incompleteConvertFailed") ||
                "Conversion failed"
            );
          }
          return;
        }
        return;
      }
      toast.error(
        respData?.message ||
          err?.message ||
          t("orders.incompleteConvertFailed") ||
          "Conversion failed"
      );
    } finally {
      setConverting(false);
      setShowConfirm(false);
    }
  };

  const handleLogContact = async () => {
    if (!decodedCartId) return;
    setSavingContact(true);
    try {
      const response = await apiClient.post<{ success: boolean; message?: string }>(
        `/orders-new/incomplete/${encodeURIComponent(decodedCartId)}/contact`,
        { method: contactMethod, result: contactResult, note: contactNote }
      );
      if (response.data?.success) {
        toast.success(
          t("orders.incompleteContactLogged") || "تم تسجيل محاولة التواصل"
        );
        setContactModalOpen(false);
        setContactResult("");
        setContactNote("");
        setRetryKey((prev) => prev + 1);
      } else {
        toast.error(
          response.data?.message ||
            t("orders.incompleteContactFailed") ||
            "تعذر تسجيل محاولة التواصل"
        );
      }
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          t("orders.incompleteContactFailed") ||
          "تعذر تسجيل محاولة التواصل"
      );
    } finally {
      setSavingContact(false);
    }
  };

  const retry = () => setRetryKey((prev) => prev + 1);

  return {
    order,
    loading,
    error,
    converting,
    sendingWhatsApp,
    showConfirm,
    setShowConfirm,
    cancelModalOpen,
    setCancelModalOpen,
    contactModalOpen,
    setContactModalOpen,
    contactMethod,
    setContactMethod,
    contactResult,
    setContactResult,
    contactNote,
    setContactNote,
    savingContact,
    handleLogContact,
    editOverridesMode,
    setEditOverridesMode,
    customerOverrides,
    setCustomerOverrides,
    openEdit,
    hasEffectivePhone: Boolean(customerInfo.phone),
    canShowAttribution,
    customerInfo,
    shippingInfo,
    checkoutMetadata,
    lastActivity,
    expiry,
    whatsappUrl,
    handleConvertToOrder,
    handleSendStoreWhatsApp,
    retry,
    lang,
  };
}

export default useIncompleteOrderDetailsData;
