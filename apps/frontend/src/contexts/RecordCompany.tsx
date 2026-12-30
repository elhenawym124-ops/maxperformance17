import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { AuthContext, useOptionalAuth } from "../hooks/useAuthSimple";
import { apiClient, type ApiRequestConfig } from "../services/apiClient";
import { CompanyContext } from "./CompanyContext";

/**
 * Lets a page work on a record (a chat, an order) of another company than the open one.
 * Everything inside the provider sees that company: its apps, and the role and permissions the
 * person holds there. Requests reach it through `useCompanyApi`.
 */
const RecordCompanyContext = createContext<string | null>(null);

/** The company of the record being worked on, or null for the open one. */
export const useRecordCompanyId = () => useContext(RecordCompanyContext);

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

/** The API client for the record being worked on. */
export const useCompanyApi = (): CompanyApi => companyApi(useRecordCompanyId());

const FINANCIAL_ROLES = ["OWNER", "COMPANY_ADMIN", "MANAGER", "SUPER_ADMIN"];

/** Asked once per session and person: company id -> the permissions held there. */
let permissionsOf: { userId: string; answer: Promise<Record<string, string[]>> } | null = null;
const loadPermissions = (userId: string) => {
  if (permissionsOf?.userId !== userId) {
    const answer = apiClient
      .get<{ data: Array<{ id: string; permissions: string[] }> }>("/my-work/companies", { _skipErrorToast: true })
      .then(({ data }) => Object.fromEntries(data.data.map(({ id, permissions }) => [id, permissions])));
    permissionsOf = { userId, answer };
    // A failure is asked again with the next record.
    answer.catch(() => { permissionsOf = null; });
  }
  return permissionsOf!.answer;
};

export const RecordCompanyProvider: React.FC<{ companyId?: string | null; children: React.ReactNode }> = ({ companyId, children }) => {
  const auth = useOptionalAuth();
  const openCompany = useContext(CompanyContext);
  const user = auth?.user;
  const userId = user?.id;
  const target = companyId && companyId !== user?.companyId ? companyId : null;
  const [permissions, setPermissions] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!target || !userId) return undefined;
    let current = true;
    loadPermissions(userId).then(
      (all) => { if (current) setPermissions(all); },
      () => undefined,
    );
    return () => { current = false; };
  }, [target, userId]);

  const scoped = useMemo(() => {
    const company = target ? user?.companies?.find(({ id }) => id === target) : undefined;
    if (!auth || !user || !company) return null;
    const role = (company as { role?: string }).role ?? "AGENT";
    // Until they arrive the person can do less, never more.
    const held = permissions[company.id] ?? [];
    return {
      auth: {
        ...auth,
        user: {
          ...user,
          companyId: company.id,
          company,
          role,
          permissions: held,
          canViewFinancials: FINANCIAL_ROLES.includes(role) || held.includes("analytics.financial.view") || held.includes("accounting.reports.view"),
        },
      },
      company: openCompany && {
        ...openCompany,
        company: company as unknown as typeof openCompany.company,
        companyId: company.id,
        isOwnCompany: (id: string) => id === company.id,
        canAccessCompany: (id: string) => id === company.id,
        getCompanyFilter: () => ({ companyId: company.id }),
      },
    };
  }, [auth, openCompany, permissions, target, user]);

  // The same tree with and without another company, so changing it never rebuilds the page.
  return (
    <AuthContext.Provider value={scoped?.auth ?? auth}>
      <CompanyContext.Provider value={scoped?.company ?? openCompany}>
        <RecordCompanyContext.Provider value={scoped ? target : null}>{children}</RecordCompanyContext.Provider>
      </CompanyContext.Provider>
    </AuthContext.Provider>
  );
};
