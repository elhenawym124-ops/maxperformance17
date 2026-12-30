import { createContext, useContext } from "react";
import { apiClient, type ApiRequestConfig } from "./apiClient";

const inCompany = (companyId: string, config?: ApiRequestConfig): ApiRequestConfig => ({ _companyId: companyId, ...config });

const bind = (companyId: string) => ({
  get: <T = any,>(url: string, config?: ApiRequestConfig) => apiClient.get<T>(url, inCompany(companyId, config)),
  post: <T = any,>(url: string, data?: any, config?: ApiRequestConfig) => apiClient.post<T>(url, data, inCompany(companyId, config)),
  put: <T = any,>(url: string, data?: any, config?: ApiRequestConfig) => apiClient.put<T>(url, data, inCompany(companyId, config)),
  patch: <T = any,>(url: string, data?: any, config?: ApiRequestConfig) => apiClient.patch<T>(url, data, inCompany(companyId, config)),
  delete: <T = any,>(url: string, config?: ApiRequestConfig) => apiClient.delete<T>(url, inCompany(companyId, config)),
});

export type CompanyApi = ReturnType<typeof bind>;

const bound = new Map<string, CompanyApi>();

/**
 * The API client of one company; without one, of the open company.
 * What it starts stays in that company, also when the person opens another record meanwhile.
 */
export const companyApi = (companyId?: string | null): CompanyApi => {
  if (!companyId) return apiClient as unknown as CompanyApi;
  let api = bound.get(companyId);
  if (!api) {
    api = bind(companyId);
    bound.set(companyId, api);
  }
  return api;
};

/** Filled by RecordCompanyProvider. Here, not there: the sign-in code itself reads it. */
export const RecordCompanyContext = createContext<string | null>(null);

/** The company of the record being worked on, or null for the open one. */
export const useRecordCompanyId = () => useContext(RecordCompanyContext);

/** The API client for the record being worked on. */
export const useCompanyApi = (): CompanyApi => companyApi(useRecordCompanyId());

/** For requests made with fetch: names the company; nothing for the open one. */
export const companyHeaders = (companyId?: string | null): Record<string, string> =>
  companyId ? { "X-Company-Id": companyId } : {};

/** Adds the record's company to an address; the page there is wrapped in RecordCompanyFromAddress. */
export const inRecordCompany = (path: string, companyId?: string | null): string =>
  companyId ? `${path}${path.includes("?") ? "&" : "?"}co=${encodeURIComponent(companyId)}` : path;
