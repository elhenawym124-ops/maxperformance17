import React, { useContext, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AuthContext, useAuth, useOptionalAuth } from "../hooks/useAuthSimple";
import { apiClient } from "../services/apiClient";
import { RecordCompanyContext } from "../services/companyApi";
import { CompanyContext } from "./CompanyContext";

export { companyApi, useCompanyApi, useRecordCompanyId, type CompanyApi } from "../services/companyApi";

/**
 * Lets a page work on a record (a chat, an order) of another company than the open one.
 * Everything inside the provider sees that company: its apps, and the role and permissions the
 * person holds there. Requests reach it through `useCompanyApi`.
 */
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

/**
 * A page opened for a record of another of the person's companies (`?co=`) works in that company.
 * Nothing is asked before it is known: the open company may have an order with the same number.
 */
export const RecordCompanyFromAddress: React.FC<{ children: React.ReactNode; notFound?: React.ReactNode }> = ({ children, notFound = null }) => {
  const [searchParams] = useSearchParams();
  const { user, isLoading } = useAuth();
  const companyId = searchParams.get("co");
  if (!companyId || companyId === user?.companyId) return <>{children}</>;
  if (user?.companies?.some(({ id }) => id === companyId)) {
    return <RecordCompanyProvider key={companyId} companyId={companyId}>{children}</RecordCompanyProvider>;
  }
  return <>{isLoading ? null : notFound}</>;
};
