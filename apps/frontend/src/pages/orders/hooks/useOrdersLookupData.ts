import { useState, useEffect, useMemo } from "react";
import i18n from "../../../i18n";
import { apiClient } from "../../../services/apiClient";
import { companyApi } from "../../../services/companyApi";
import { queryClient } from "../../../config/queryClient";
import { computeActiveCarrierFlags } from "../utils/orderCompanyAccess";
import {
  fetchMultiCompanyAffiliates,
  fetchMultiCompanyCarriers,
  fetchMultiCompanyMerchants,
  fetchMultiCompanyStatuses,
} from "../utils/companyOrdersLookups";

import type {
  OrderStatusDefinition,
  MerchantFilterOption,
  AffiliateFilterOption,
  AffiliateStoreOption,
  ActiveCarrierOption,
  UseOrdersLookupDataParams,
  UseOrdersLookupDataReturn,
} from "./useOrdersLookupData.types";

export type {
  OrderStatusDefinition,
  MerchantFilterOption,
  AffiliateFilterOption,
  AffiliateStoreOption,
  ActiveCarrierOption,
  UseOrdersLookupDataParams,
  UseOrdersLookupDataReturn,
};

export const useOrdersLookupData = ({
  companyId,
  shownCompanies,
  adminCompanies,
  selectableCompanies,
  isAdmin,
  isMerchant,
  canSelectOrders,
  merchantFilterId,
  merchantFilterLength,
  affiliateFilterId,
  defaultOrderStatuses,
  defaultPaymentStatuses,
  normalizeStatusCode,
  getApiErrorMessage,
}: UseOrdersLookupDataParams): UseOrdersLookupDataReturn => {
  const [orderStatuses, setOrderStatuses] = useState<OrderStatusDefinition[]>(defaultOrderStatuses);
  const [paymentStatuses, setPaymentStatuses] = useState<OrderStatusDefinition[]>(defaultPaymentStatuses);
  const [orderStatusesByCompany, setOrderStatusesByCompany] = useState<Map<string, OrderStatusDefinition[]>>(() => new Map());
  const [orderStatusMapByCompany, setOrderStatusMapByCompany] = useState<Map<string, Map<string, OrderStatusDefinition>>>(() => new Map());
  const [paymentStatusMapByCompany, setPaymentStatusMapByCompany] = useState<Map<string, Map<string, OrderStatusDefinition>>>(() => new Map());
  const [merchantOptions, setMerchantOptions] = useState<MerchantFilterOption[]>([]);
  const [affiliateOptions, setAffiliateOptions] = useState<AffiliateFilterOption[]>([]);
  const [storeOptions, setStoreOptions] = useState<AffiliateStoreOption[]>([]);
  const [affiliateOptionsError, setAffiliateOptionsError] = useState("");
  const [affiliateOptionsLoading, setAffiliateOptionsLoading] = useState(false);
  const [affiliateRetryToken, setAffiliateRetryToken] = useState(0);
  const [merchantSettlementSummary, setMerchantSettlementSummary] = useState<any | null>(null);
  const [merchantSettlementLoading, setMerchantSettlementLoading] = useState(false);
  const [merchantSettlementError, setMerchantSettlementError] = useState("");
  const [activeCarriers, setActiveCarriers] = useState<ActiveCarrierOption[]>([]);
  const [activeCarriersByCompany, setActiveCarriersByCompany] = useState<Map<string, ActiveCarrierOption[]>>(() => new Map());

  const hasMulti = Boolean(shownCompanies && shownCompanies.length > 0);
  const shownKey = shownCompanies?.map((c) => c.id).join(",") || "";
  const adminKey = adminCompanies?.map((c) => c.id).join(",") || "";
  const selectableKey = selectableCompanies?.map((c) => c.id).join(",") || "";

  // 1. Order & payment statuses
  useEffect(() => {
    let isMounted = true;
    const run = async () => {
      if (hasMulti && shownCompanies) {
        const res = await fetchMultiCompanyStatuses({
          companies: shownCompanies,
          defaultOrderStatuses,
          defaultPaymentStatuses,
          normalizeStatusCode,
        });
        if (!isMounted) return;
        setOrderStatuses(res.orderStatuses);
        setPaymentStatuses(res.paymentStatuses);
        setOrderStatusesByCompany(res.orderStatusesByCompany);
        setOrderStatusMapByCompany(res.orderStatusMapByCompany);
        setPaymentStatusMapByCompany(res.paymentStatusMapByCompany);
        return;
      }

      try {
        const cacheKey = ["order-statuses", companyId];
        let fetchedStatuses = queryClient.getQueryData<
          Array<Partial<OrderStatusDefinition> & { statusType?: string }>
        >(cacheKey);

        if (!fetchedStatuses || fetchedStatuses.length === 0) {
          const response = await apiClient.get<any>("/order-status", { _skipErrorToast: true });
          if (!response.data?.success) return;
          fetchedStatuses = Array.isArray(response.data.data)
            ? (response.data.data as Array<Partial<OrderStatusDefinition> & { statusType?: string }>)
            : [];
          if (fetchedStatuses.length > 0) queryClient.setQueryData(cacheKey, fetchedStatuses);
        }

        const useDefaults = fetchedStatuses.length === 0;
        const mergedOrder = new Map(useDefaults ? defaultOrderStatuses.map((s) => [s.code, s]) : []);
        const mergedPayment = new Map(useDefaults ? defaultPaymentStatuses.map((s) => [s.code, s]) : []);

        fetchedStatuses.forEach((status) => {
          const code = normalizeStatusCode(status?.code);
          if (!code) return;
          const def: OrderStatusDefinition = {
            ...status,
            code,
            name: typeof status.name === "string" ? status.name : code,
          };
          if (status.statusType === "payment") mergedPayment.set(code, def);
          else mergedOrder.set(code, def);
        });

        if (isMounted) {
          setOrderStatuses(Array.from(mergedOrder.values()));
          setPaymentStatuses(Array.from(mergedPayment.values()));
        }
      } catch (error) {
        console.error("Failed to fetch order and payment statuses for list view:", error);
      }
    };
    void run();
    return () => { isMounted = false; };
  }, [companyId, hasMulti, shownKey, defaultOrderStatuses, defaultPaymentStatuses, normalizeStatusCode]);

  // 2. Merchant & Affiliate filter options
  useEffect(() => {
    const targetAdmins = hasMulti ? (adminCompanies ?? []) : [];
    const allowed = hasMulti ? targetAdmins.length > 0 : isAdmin && !isMerchant;
    if (!allowed) {
      setMerchantOptions([]);
      setAffiliateOptions([]);
      setStoreOptions([]);
      setAffiliateOptionsError("");
      setAffiliateOptionsLoading(false);
      return;
    }

    let isMounted = true;
    const run = async () => {
      if (hasMulti) {
        setAffiliateOptionsLoading(true);
        const [merchants, affResult] = await Promise.all([
          fetchMultiCompanyMerchants(targetAdmins),
          fetchMultiCompanyAffiliates(targetAdmins),
        ]);
        if (!isMounted) return;
        setMerchantOptions(merchants);
        setAffiliateOptions(affResult.options);
        setAffiliateOptionsError(affResult.error);
        setAffiliateOptionsLoading(false);
        return;
      }

      const fetchMerchants = async () => {
        const cacheKey = ["merchant-filter-options", companyId];
        const cached = queryClient.getQueryData<MerchantFilterOption[]>(cacheKey);
        if (cached) { if (isMounted) setMerchantOptions(cached); return; }
        try {
          const response = await apiClient.get<{ success: boolean; data?: MerchantFilterOption[] }>(
            "/merchants",
            { _skipErrorToast: true },
          );
          if (!isMounted) return;
          const list = response.data?.success && Array.isArray(response.data.data) ? response.data.data : [];
          if (response.data?.success) queryClient.setQueryData(cacheKey, list);
          setMerchantOptions(list);
        } catch (error) {
          if (!isMounted) return;
          setMerchantOptions([]);
          console.warn("Failed to load merchant filter options:", error);
        }
      };

      const fetchAffiliates = async () => {
        setAffiliateOptionsLoading(true);
        setAffiliateOptionsError("");
        try {
          const response = await apiClient.get<{
            success: boolean;
            data?: AffiliateFilterOption[];
            message?: string;
          }>("/affiliates/order-filter-options", { _skipErrorToast: true });
          if (!isMounted) return;
          if (!response.data?.success || !Array.isArray(response.data.data)) {
            throw new Error(response.data?.message || "Invalid affiliate filter payload");
          }
          setAffiliateOptions(response.data.data);
          setAffiliateOptionsError("");
        } catch (error) {
          if (!isMounted) return;
          console.warn("Failed to load affiliate filter options:", error);
          setAffiliateOptions([]);
          setAffiliateOptionsError(
            String(
              i18n.t("orders.affiliatesLoadError", {
                defaultValue: "تعذّر تحميل المسوقين - إعادة المحاولة",
              }),
            ),
          );
        } finally {
          if (isMounted) setAffiliateOptionsLoading(false);
        }
      };

      void fetchMerchants();
      void fetchAffiliates();
    };
    void run();
    return () => { isMounted = false; };
  }, [isAdmin, isMerchant, companyId, hasMulti, adminKey, affiliateRetryToken]);

  // 2b. Affiliate Store Filter Options
  useEffect(() => {
    let isMounted = true;
    const run = async () => {
      if (hasMulti) {
        setStoreOptions([]);
        return;
      }
      try {
        const params: Record<string, string> = {};
        if (affiliateFilterId && String(affiliateFilterId).trim()) {
          params["affiliateId"] = String(affiliateFilterId).trim();
        }
        const response = await apiClient.get<{ success: boolean; data?: AffiliateStoreOption[] }>(
          "/affiliates/stores",
          { params, _skipErrorToast: true },
        );
        if (!isMounted) return;
        setStoreOptions(response.data?.success && Array.isArray(response.data.data) ? response.data.data : []);
      } catch (error) {
        if (!isMounted) return;
        setStoreOptions([]);
        console.warn("Failed to load affiliate store filter options:", error);
      }
    };
    void run();
    return () => { isMounted = false; };
  }, [companyId, hasMulti, affiliateFilterId]);

  // 3. Active Carriers
  useEffect(() => {
    const targets = hasMulti ? (selectableCompanies ?? []) : [];
    const allowed = hasMulti ? targets.length > 0 : canSelectOrders;
    if (!allowed) {
      if (hasMulti) {
        setActiveCarriers([]);
        setActiveCarriersByCompany(new Map());
      }
      return;
    }
    let isMounted = true;
    const run = async () => {
      if (hasMulti) {
        const res = await fetchMultiCompanyCarriers(targets);
        if (!isMounted) return;
        setActiveCarriersByCompany(res.byCompany);
        setActiveCarriers(res.all);
        return;
      }
      const cacheKey = ["active-carriers", companyId];
      const cached = queryClient.getQueryData<ActiveCarrierOption[]>(cacheKey);
      if (cached && cached.length > 0 && isMounted) setActiveCarriers(cached);
      try {
        let activeList: ActiveCarrierOption[] = [];
        try {
          const res = await apiClient.get<{ success: boolean; data?: ActiveCarrierOption[] }>(
            "/shipping-companies/active-carriers",
            { _skipErrorToast: true },
          );
          if (res.data?.success && Array.isArray(res.data.data)) activeList = res.data.data;
        } catch {
          const fallbackRes = await apiClient.get<{ success: boolean; data?: ActiveCarrierOption[] }>(
            "/shipping-companies?status=active&all=true",
            { _skipErrorToast: true },
          );
          if (fallbackRes.data?.success && Array.isArray(fallbackRes.data.data)) {
            activeList = fallbackRes.data.data.filter((c) => c.isActive);
          }
        }
        if (!isMounted) return;
        queryClient.setQueryData(cacheKey, activeList);
        setActiveCarriers(activeList);
      } catch {
        // Silently ignore
      }
    };
    void run();
    return () => { isMounted = false; };
  }, [canSelectOrders, companyId, hasMulti, selectableKey]);

  // 4. Merchant Settlement Summary (single selected merchant, in that merchant's company)
  useEffect(() => {
    if (!isAdmin || isMerchant || merchantFilterLength !== 1 || !merchantFilterId) {
      setMerchantSettlementSummary(null);
      setMerchantSettlementError("");
      setMerchantSettlementLoading(false);
      return;
    }
    let isMounted = true;
    const selectedMerchant = merchantOptions.find((m) => m.id === merchantFilterId);
    const client = hasMulti ? companyApi(selectedMerchant?.companyId) : apiClient;
    const run = async () => {
      try {
        setMerchantSettlementLoading(true);
        setMerchantSettlementError("");
        const response = await client.get<{ success?: boolean; data?: any; message?: string }>(
          `/merchants/${merchantFilterId}/settlement-summary`,
          { _skipErrorToast: true },
        );
        if (!isMounted) return;
        if (response.data?.success && response.data.data) {
          setMerchantSettlementSummary(response.data.data);
        } else {
          setMerchantSettlementSummary(null);
          setMerchantSettlementError(response.data?.message || String(i18n.t("orders.merchantLoadError")));
        }
      } catch (error: unknown) {
        if (!isMounted) return;
        console.warn("Failed to load merchant settlement summary:", error);
        setMerchantSettlementSummary(null);
        setMerchantSettlementError(getApiErrorMessage(error, i18n.t("orders.merchantLoadError")));
      } finally {
        if (isMounted) setMerchantSettlementLoading(false);
      }
    };
    void run();
    return () => { isMounted = false; };
  }, [merchantFilterId, merchantFilterLength, merchantOptions, hasMulti, isAdmin, isMerchant, getApiErrorMessage]);

  const orderStatusMap = useMemo(
    () => new Map(orderStatuses.map((s) => [normalizeStatusCode(s.code), { ...s, code: normalizeStatusCode(s.code) }])),
    [orderStatuses, normalizeStatusCode],
  );
  const paymentStatusMap = useMemo(
    () => new Map(paymentStatuses.map((s) => [normalizeStatusCode(s.code), { ...s, code: normalizeStatusCode(s.code) }])),
    [paymentStatuses, normalizeStatusCode],
  );
  const carrierFlags = useMemo(() => computeActiveCarrierFlags(activeCarriers), [activeCarriers]);

  return {
    orderStatuses,
    paymentStatuses,
    orderStatusMap,
    paymentStatusMap,
    orderStatusesByCompany,
    orderStatusMapByCompany,
    paymentStatusMapByCompany,
    merchantOptions,
    affiliateOptions,
    storeOptions,
    affiliateOptionsError,
    affiliateOptionsLoading,
    retryAffiliateOptions: () => setAffiliateRetryToken((token) => token + 1),
    merchantSettlementSummary,
    merchantSettlementLoading,
    merchantSettlementError,
    activeCarriers,
    activeCarriersByCompany,
    ...carrierFlags,
  };
};

export default useOrdersLookupData;
