import i18n from "../../../i18n";
import { companyApi } from "../../../services/companyApi";
import { queryClient } from "../../../config/queryClient";
import type { MyCompany } from "../../../hooks/useMyCompanies";
import type {
  ActiveCarrierOption,
  AffiliateFilterOption,
  MerchantFilterOption,
  OrderStatusDefinition,
} from "../hooks/useOrdersLookupData.types";
import { getErrorStatus } from "./companyOrdersFetch";

type RawStatus = Partial<OrderStatusDefinition> & { statusType?: string };

export async function fetchMultiCompanyStatuses({
  companies,
  defaultOrderStatuses,
  defaultPaymentStatuses,
  normalizeStatusCode,
}: {
  companies: MyCompany[];
  defaultOrderStatuses: OrderStatusDefinition[];
  defaultPaymentStatuses: OrderStatusDefinition[];
  normalizeStatusCode: (value: string | null | undefined) => string;
}) {
  const byCompany = new Map<string, OrderStatusDefinition[]>();
  const orderMapByCompany = new Map<string, Map<string, OrderStatusDefinition>>();
  const paymentMapByCompany = new Map<string, Map<string, OrderStatusDefinition>>();
  const unionOrder = new Map<string, OrderStatusDefinition>();
  const unionPayment = new Map<string, OrderStatusDefinition>();

  await Promise.all(
    companies.map(async (company) => {
      const cacheKey = ["order-statuses", company.id];
      let fetched = queryClient.getQueryData<RawStatus[]>(cacheKey);

      if (!fetched || fetched.length === 0) {
        try {
          const response = await companyApi(company.id).get("/order-status", {
            _skipErrorToast: true,
          });
          if (response.data?.success && Array.isArray(response.data.data)) {
            fetched = response.data.data as RawStatus[];
            if (fetched.length > 0) queryClient.setQueryData(cacheKey, fetched);
          }
        } catch {
          fetched = undefined;
        }
      }

      const useDefaults = !fetched || fetched.length === 0;
      const companyOrderMap = new Map<string, OrderStatusDefinition>(
        useDefaults ? defaultOrderStatuses.map((s) => [normalizeStatusCode(s.code), s]) : [],
      );
      const companyPaymentMap = new Map<string, OrderStatusDefinition>(
        useDefaults ? defaultPaymentStatuses.map((s) => [normalizeStatusCode(s.code), s]) : [],
      );

      (fetched ?? []).forEach((status) => {
        const normalizedCode = normalizeStatusCode(status?.code);
        if (!normalizedCode) return;
        const def: OrderStatusDefinition = {
          ...status,
          code: normalizedCode,
          name: typeof status.name === "string" ? status.name : normalizedCode,
        };
        if (status.statusType === "payment") {
          companyPaymentMap.set(normalizedCode, def);
        } else {
          companyOrderMap.set(normalizedCode, def);
        }
      });

      const companyOrderList = Array.from(companyOrderMap.values());
      byCompany.set(company.id, companyOrderList);
      orderMapByCompany.set(company.id, companyOrderMap);
      paymentMapByCompany.set(company.id, companyPaymentMap);

      companyOrderMap.forEach((def, code) => {
        if (!unionOrder.has(code)) unionOrder.set(code, def);
      });
      companyPaymentMap.forEach((def, code) => {
        if (!unionPayment.has(code)) unionPayment.set(code, def);
      });
    }),
  );

  return {
    orderStatuses: Array.from(unionOrder.values()),
    paymentStatuses: Array.from(unionPayment.values()),
    orderStatusesByCompany: byCompany,
    orderStatusMapByCompany: orderMapByCompany,
    paymentStatusMapByCompany: paymentMapByCompany,
  };
}

export async function fetchMultiCompanyMerchants(
  companies: MyCompany[],
): Promise<MerchantFilterOption[]> {
  const merged: MerchantFilterOption[] = [];
  await Promise.all(
    companies.map(async (company) => {
      const cacheKey = ["merchant-filter-options", company.id];
      let list = queryClient.getQueryData<MerchantFilterOption[]>(cacheKey);
      if (!list) {
        try {
          const res = await companyApi(company.id).get<{
            success: boolean;
            data?: MerchantFilterOption[];
          }>("/merchants", { _skipErrorToast: true });
          list =
            res.data?.success && Array.isArray(res.data.data) ? res.data.data : [];
          if (res.data?.success) queryClient.setQueryData(cacheKey, list);
        } catch {
          list = [];
        }
      }
      list.forEach((m) =>
        merged.push({ ...m, companyId: company.id, companyName: company.name }),
      );
    }),
  );
  return merged;
}

export async function fetchMultiCompanyAffiliates(
  companies: MyCompany[],
): Promise<{ options: AffiliateFilterOption[]; error: string }> {
  const merged: AffiliateFilterOption[] = [];
  let succeeded = 0;
  let forbidden = 0;
  let failed = 0;

  await Promise.all(
    companies.map(async (company) => {
      try {
        const res = await companyApi(company.id).get<{
          success: boolean;
          data?: AffiliateFilterOption[];
          message?: string;
        }>("/affiliates/order-filter-options", { _skipErrorToast: true });
        if (!res.data?.success || !Array.isArray(res.data.data)) {
          throw new Error(res.data?.message || "Invalid affiliate filter payload");
        }
        succeeded += 1;
        res.data.data.forEach((a) =>
          merged.push({ ...a, companyId: company.id, companyName: company.name }),
        );
      } catch (error) {
        if (getErrorStatus(error) === 403) {
          forbidden += 1;
          return;
        }
        failed += 1;
      }
    }),
  );

  const error =
    succeeded === 0 && forbidden === 0 && failed > 0
      ? String(
          i18n.t("orders.affiliatesLoadError", {
            defaultValue: "تعذّر تحميل المسوقين - إعادة المحاولة",
          }),
        )
      : "";

  return { options: merged, error };
}

export async function fetchMultiCompanyCarriers(
  companies: MyCompany[],
): Promise<{
  byCompany: Map<string, ActiveCarrierOption[]>;
  all: ActiveCarrierOption[];
}> {
  const byCompany = new Map<string, ActiveCarrierOption[]>();
  const all: ActiveCarrierOption[] = [];

  await Promise.all(
    companies.map(async (company) => {
      const cacheKey = ["active-carriers", company.id];
      const api = companyApi(company.id);
      let activeList: ActiveCarrierOption[] = [];
      try {
        const res = await api.get<{ success: boolean; data?: ActiveCarrierOption[] }>(
          "/shipping-companies/active-carriers",
          { _skipErrorToast: true },
        );
        if (res.data?.success && Array.isArray(res.data.data)) {
          activeList = res.data.data;
        }
      } catch {
        try {
          const fallback = await api.get<{ success: boolean; data?: ActiveCarrierOption[] }>(
            "/shipping-companies?status=active&all=true",
            { _skipErrorToast: true },
          );
          if (fallback.data?.success && Array.isArray(fallback.data.data)) {
            activeList = fallback.data.data.filter((c) => c.isActive);
          }
        } catch {
          activeList = queryClient.getQueryData<ActiveCarrierOption[]>(cacheKey) ?? [];
        }
      }
      queryClient.setQueryData(cacheKey, activeList);
      byCompany.set(company.id, activeList);
      all.push(...activeList);
    }),
  );

  return { byCompany, all };
}
