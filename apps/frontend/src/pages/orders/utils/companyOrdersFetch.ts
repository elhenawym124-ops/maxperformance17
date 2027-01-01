import i18n from "../../../i18n";
import { companyApi } from "../../../services/companyApi";
import type { MyCompany } from "../../../hooks/useMyCompanies";
import type { OrdersFilters } from "../ordersFilterTypes";
import { transformOrder, isRecord, type Order, type RawOrder } from "./orderTransformer";
import { getOrdersLoadErrorMessage } from "./ordersTableHelpers";
import { getCompanyMeta, type UserAccessLike } from "./orderCompanyAccess";

const MAX_PAGE_LIMIT = 1000;

export const isAbortError = (error: unknown): boolean => {
  const errName = isRecord(error) && typeof error["name"] === "string" ? error["name"] : "";
  const errCode = isRecord(error) && typeof error["code"] === "string" ? error["code"] : "";
  return errName === "CanceledError" || errName === "AbortError" || errCode === "ERR_CANCELED";
};

export const getErrorStatus = (error: unknown): number | undefined => {
  if (isRecord(error) && isRecord(error["response"]) && typeof error["response"]["status"] === "number") {
    return error["response"]["status"];
  }
  return undefined;
};

export function buildOrdersQueryParams({
  filters,
  effectiveFilters,
  page,
  limit,
  useEnhanced,
}: {
  filters: OrdersFilters;
  effectiveFilters: OrdersFilters;
  page: number;
  limit: number;
  useEnhanced: boolean;
}): Record<string, string> {
  if (useEnhanced) {
    return {
      page: page.toString(),
      limit: limit.toString(),
      ...(filters.status.length > 0 && {
        status: filters.status.map((s) => s.toUpperCase()).join(","),
      }),
      ...(filters.paymentStatus.length > 0 && {
        paymentStatus: filters.paymentStatus.map((s) => s.toUpperCase()).join(","),
      }),
      ...(filters.sourceType.length > 0 && {
        sourceType: filters.sourceType.join(","),
      }),
      ...(Array.isArray(filters.confirmationSource) &&
        filters.confirmationSource.length > 0 && {
          confirmationSource: filters.confirmationSource.join(","),
        }),
      ...(effectiveFilters.search && { search: effectiveFilters.search }),
      ...(filters.extractionMethod && { extractionMethod: filters.extractionMethod }),
      ...(filters.minConfidence && { minConfidence: filters.minConfidence }),
      ...(filters.startDate && { dateFrom: filters.startDate }),
      ...(filters.endDate && { dateTo: filters.endDate }),
      ...(filters.onlyUnseen && { onlyUnseen: "true" }),
      ...(filters.onlyPostPurchaseOffer && { onlyPostPurchaseOffer: "true" }),
      ...(filters.needsAddressDetails && { needsAddressDetails: "true" }),
    };
  }

  const queryParams: Record<string, string> = {
    page: page.toString(),
    limit: limit.toString(),
  };

  if (filters.status.length > 0) queryParams["status"] = filters.status.join(",");
  if (filters.paymentStatus.length > 0) queryParams["paymentStatus"] = filters.paymentStatus.join(",");
  if (filters.sourceType.length > 0) queryParams["sourceType"] = filters.sourceType.join(",");
  if (Array.isArray(filters.confirmationSource) && filters.confirmationSource.length > 0)
    queryParams["confirmationSource"] = filters.confirmationSource.join(",");
  if (filters.merchantId.length > 0) queryParams["merchantId"] = filters.merchantId.join(",");
  if (filters.affiliateId.length > 0) queryParams["affiliateId"] = filters.affiliateId.join(",");
  if (filters.fulfillmentSource.length > 0) queryParams["fulfillmentSource"] = filters.fulfillmentSource.join(",");
  if (filters.merchantOperationStatus.length > 0) queryParams["merchantOperationStatus"] = filters.merchantOperationStatus.join(",");
  if (filters.merchantSettlementStatus.length > 0) queryParams["merchantSettlementStatus"] = filters.merchantSettlementStatus.join(",");
  if (effectiveFilters.search) queryParams["search"] = effectiveFilters.search;
  if (filters.startDate) queryParams["startDate"] = filters.startDate;
  if (filters.endDate) queryParams["endDate"] = filters.endDate;
  if (filters.onlyUnseen) queryParams["onlyUnseen"] = "true";
  if (filters.onlyPostPurchaseOffer) queryParams["onlyPostPurchaseOffer"] = "true";
  if (filters.needsAddressDetails) queryParams["needsAddressDetails"] = "true";
  return queryParams;
}

/** Matches backend `/orders-new/simple` merge & sort ordering. */
export function sortMergedOrders(orders: Order[], search: string): Order[] {
  const s = search.trim().toLowerCase();
  const getRank = (order: Order) => {
    const num = String(order.orderNumber || "").trim().toLowerCase();
    if (num === s) return 0;
    if (num.startsWith(s)) return 1;
    return 2;
  };
  return [...orders].sort((a, b) => {
    if (s) {
      const rankDiff = getRank(a) - getRank(b);
      if (rankDiff !== 0) return rankDiff;
    }
    const timeDiff = (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
    if (timeDiff !== 0) return timeDiff;
    return String(b.id || "").localeCompare(String(a.id || ""));
  });
}

const tagOrder = (raw: RawOrder, company: MyCompany, defaultCurrency: string): Order => {
  const order = transformOrder(raw);
  const rawRecord = raw as unknown as Record<string, unknown>;
  const rawCurrency = typeof rawRecord["currency"] === "string" ? rawRecord["currency"] : undefined;
  return {
    ...order,
    companyId: company.id,
    companyName: company.name,
    currency: rawCurrency || defaultCurrency,
  };
};

async function fetchCompanyTopOrders({
  company,
  endpoint,
  baseParams,
  needed,
  signal,
  currency,
}: {
  company: MyCompany;
  endpoint: string;
  baseParams: Record<string, string>;
  needed: number;
  signal: AbortSignal;
  currency: string;
}): Promise<{ rows: Order[]; total: number; showIncompleteCartsInOrders?: boolean }> {
  const api = companyApi(company.id);
  const collected: Order[] = [];
  let total = 0;
  let showIncompleteCartsInOrders: boolean | undefined;

  if (needed <= MAX_PAGE_LIMIT) {
    const response = await api.get(endpoint, {
      params: { ...baseParams, page: "1", limit: String(needed) },
      signal,
      _skipErrorToast: true,
    });
    const data = response.data;
    if (!data?.success) {
      throw new Error(data?.message || i18n.t("orders.failedToLoadOrdersShort"));
    }
    const list = Array.isArray(data.data) ? (data.data as RawOrder[]) : [];
    const rows = list.map((raw) => tagOrder(raw, company, currency));
    total = Number(data.pagination?.total) || rows.length;
    const metaFlag = (data as { meta?: { showIncompleteCartsInOrders?: boolean } })?.meta;
    if (metaFlag && typeof metaFlag.showIncompleteCartsInOrders === "boolean") {
      showIncompleteCartsInOrders = metaFlag.showIncompleteCartsInOrders;
    }
    return { rows, total, showIncompleteCartsInOrders };
  }

  let chunkPage = 1;
  while (collected.length < needed && !signal.aborted) {
    const response = await api.get(endpoint, {
      params: { ...baseParams, page: String(chunkPage), limit: String(MAX_PAGE_LIMIT) },
      signal,
      _skipErrorToast: true,
    });
    const data = response.data;
    if (!data?.success) {
      throw new Error(data?.message || i18n.t("orders.failedToLoadOrdersShort"));
    }
    const list = Array.isArray(data.data) ? (data.data as RawOrder[]) : [];
    const chunk = list.map((raw) => tagOrder(raw, company, currency));
    collected.push(...chunk);
    total = Number(data.pagination?.total) || collected.length;
    const metaFlag = (data as { meta?: { showIncompleteCartsInOrders?: boolean } })?.meta;
    if (metaFlag && typeof metaFlag.showIncompleteCartsInOrders === "boolean") {
      showIncompleteCartsInOrders = metaFlag.showIncompleteCartsInOrders;
    }
    const companyPages = Number(data.pagination?.pages) || 0;
    if (chunk.length < MAX_PAGE_LIMIT || (companyPages > 0 && chunkPage >= companyPages)) {
      break;
    }
    chunkPage += 1;
  }

  return { rows: collected, total, showIncompleteCartsInOrders };
}

export interface MultiCompanyOrdersResult {
  orders: Order[];
  totalOrders: number;
  totalPages: number;
  failedCompanies: string[];
  showIncompleteCartsInOrders?: boolean;
  allFailed: boolean;
  error?: string;
}

export async function fetchOrdersAcrossCompanies({
  companies,
  page,
  limit,
  filters,
  effectiveFilters,
  useEnhanced,
  signal,
  user,
}: {
  companies: MyCompany[];
  page: number;
  limit: number;
  filters: OrdersFilters;
  effectiveFilters: OrdersFilters;
  useEnhanced: boolean;
  signal: AbortSignal;
  user?: UserAccessLike | null;
}): Promise<MultiCompanyOrdersResult> {
  const endpoint = useEnhanced ? "/orders-enhanced" : "/orders-new/simple";

  if (companies.length === 1) {
    const company = companies[0]!;
    const params = buildOrdersQueryParams({ filters, effectiveFilters, page, limit, useEnhanced });
    const currency = getCompanyMeta(user, company.id).currency;
    try {
      const response = await companyApi(company.id).get(endpoint, {
        params,
        signal,
        _skipErrorToast: true,
      });
      const data = response.data;
      if (!data?.success) {
        return {
          orders: [],
          totalOrders: 0,
          totalPages: 0,
          failedCompanies: [],
          allFailed: true,
          error: String(i18n.t("orders.failedToLoadOrdersShort")),
        };
      }
      const list = Array.isArray(data.data) ? (data.data as RawOrder[]) : [];
      const orders = list.map((raw) => tagOrder(raw, company, currency));
      const totalPages = Math.max(Number(data.pagination?.pages) || 0, orders.length > 0 ? 1 : 0);
      const totalOrders = Number(data.pagination?.total) || orders.length;
      const metaFlag = (data as { meta?: { showIncompleteCartsInOrders?: boolean } })?.meta;
      return {
        orders,
        totalOrders,
        totalPages,
        failedCompanies: [],
        showIncompleteCartsInOrders:
          metaFlag && typeof metaFlag.showIncompleteCartsInOrders === "boolean"
            ? metaFlag.showIncompleteCartsInOrders
            : undefined,
        allFailed: false,
      };
    } catch (error: unknown) {
      if (signal.aborted || isAbortError(error)) throw error;
      if (getErrorStatus(error) === 403) {
        return { orders: [], totalOrders: 0, totalPages: 0, failedCompanies: [], allFailed: false };
      }
      return {
        orders: [],
        totalOrders: 0,
        totalPages: 0,
        failedCompanies: [],
        allFailed: true,
        error: String(getOrdersLoadErrorMessage(error)),
      };
    }
  }

  const baseParams = buildOrdersQueryParams({ filters, effectiveFilters, page: 1, limit, useEnhanced });
  const needed = page * limit;
  const failedCompanies: string[] = [];
  let succeededCount = 0;
  let forbiddenCount = 0;
  let firstError = "";
  let totalOrders = 0;
  let anyShowIncomplete: boolean | undefined;
  const allRows: Order[] = [];

  await Promise.all(
    companies.map(async (company) => {
      try {
        const currency = getCompanyMeta(user, company.id).currency;
        const result = await fetchCompanyTopOrders({
          company,
          endpoint,
          baseParams,
          needed,
          signal,
          currency,
        });
        succeededCount += 1;
        allRows.push(...result.rows);
        totalOrders += result.total;
        if (result.showIncompleteCartsInOrders === true) {
          anyShowIncomplete = true;
        } else if (anyShowIncomplete === undefined && result.showIncompleteCartsInOrders === false) {
          anyShowIncomplete = false;
        }
      } catch (error: unknown) {
        if (signal.aborted || isAbortError(error)) throw error;
        if (getErrorStatus(error) === 403) {
          forbiddenCount += 1;
          return;
        }
        failedCompanies.push(company.name || company.id);
        if (!firstError) firstError = String(getOrdersLoadErrorMessage(error));
      }
    }),
  );

  if (signal.aborted) {
    throw Object.assign(new Error("canceled"), { name: "AbortError" });
  }

  if (succeededCount === 0 && forbiddenCount === 0 && failedCompanies.length > 0) {
    return {
      orders: [],
      totalOrders: 0,
      totalPages: 0,
      failedCompanies: [],
      allFailed: true,
      error: firstError || String(i18n.t("orders.failedToLoadOrdersShort")),
    };
  }

  const merged = sortMergedOrders(allRows, effectiveFilters.search);
  const start = (page - 1) * limit;
  const sliced = merged.slice(start, start + limit);
  const totalPages = totalOrders > 0 ? Math.ceil(totalOrders / limit) : 0;

  return {
    orders: sliced,
    totalOrders,
    totalPages,
    failedCompanies,
    showIncompleteCartsInOrders: anyShowIncomplete,
    allFailed: false,
  };
}
