import { useMemo } from "react";
import { useAuth } from "../../../hooks/useAuthSimple";
import type { MyCompany } from "../../../hooks/useMyCompanies";
import { useWorkScope } from "../../../hooks/useWorkCompanies";
import { companyHeaders } from "../../../services/companyApi";

const EMPTY_COMPANIES: MyCompany[] = [];
const SINGLE_COMPANY_ROLES = new Set(["MERCHANT", "AFFILIATE"]);
const MANAGER_ROLES = new Set(["SUPER_ADMIN", "COMPANY_ADMIN", "OWNER", "MANAGER"]);

interface UserWithCompanies {
  role?: string | null;
  companyId?: string | null;
  companies?: Array<{ id: string; role?: string | null }> | null;
}

/** Same as useWorkScope, except MERCHANT and AFFILIATE stay single-company. */
export function useBoardWorkCompanies(): ReturnType<typeof useWorkScope> {
  const work = useWorkScope();
  const { user } = useAuth();
  const role = (user?.role || "").toUpperCase();
  const forcedSingle = SINGLE_COMPANY_ROLES.has(role);

  return useMemo(() => {
    if (!forcedSingle) return work;
    return {
      ...work,
      mine: EMPTY_COMPANIES,
      shown: EMPTY_COMPANIES,
      scope: "",
    };
  }, [forcedSingle, work]);
}

/** Role held in a specific company; never mixes rights across companies. */
export function roleInCompany(user: UserWithCompanies | null | undefined, companyId?: string | null): string {
  if (!user) return "";
  if (!companyId || companyId === user.companyId) return user.role || "";
  return user.companies?.find((company) => company.id === companyId)?.role || "";
}

export function isManagerInCompany(user: UserWithCompanies | null | undefined, companyId?: string | null): boolean {
  return MANAGER_ROLES.has(roleInCompany(user, companyId));
}

export type CompanyFetchOutcome<T> =
  | { status: "ok"; company: MyCompany; data: T }
  | { status: "forbidden"; company: MyCompany }
  | { status: "failed"; company: MyCompany; error?: string; network?: boolean };

interface ApiEnvelope<T> {
  success?: boolean;
  data?: T;
  error?: string;
  message?: string;
}

/** Fetches one endpoint in one company, separating 403 (silent) from other failures. */
export async function fetchFromCompany<T>(
  url: string,
  token: string | null,
  company: MyCompany,
): Promise<CompanyFetchOutcome<T>> {
  try {
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        ...companyHeaders(company.id),
      },
    });
    if (response.status === 403) {
      return { status: "forbidden", company };
    }
    if (response.ok === false || (typeof response.status === "number" && response.status >= 400)) {
      const body = (await response.json().catch(() => null)) as ApiEnvelope<unknown> | null;
      return { status: "failed", company, error: body?.error || body?.message };
    }
    const body = (await response.json()) as ApiEnvelope<T>;
    if (body?.success) {
      return { status: "ok", company, data: body.data as T };
    }
    return { status: "failed", company, error: body?.error || body?.message };
  } catch {
    return { status: "failed", company, network: true };
  }
}

const timeOf = (value?: string): number => {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
};

/** Joins Kanban columns across companies, newest first inside each column when multiple are shown. */
export function mergeKanbanColumns<T extends { createdAt?: string; companyId?: string; companyName?: string }>(
  columnIds: readonly string[],
  entries: Array<{ company: MyCompany; data: Record<string, T[]> }>,
): Record<string, T[]> {
  const keys = new Set<string>(columnIds);
  entries.forEach(({ data }) => {
    Object.keys(data || {}).forEach((key) => keys.add(key));
  });

  const merged: Record<string, T[]> = {};
  const shouldSort = entries.length > 1;
  keys.forEach((key) => {
    const items: T[] = [];
    entries.forEach(({ company, data }) => {
      const rows = data?.[key];
      if (!Array.isArray(rows)) return;
      rows.forEach((row) => {
        items.push({ ...row, companyId: company.id, companyName: company.name });
      });
    });
    if (shouldSort) {
      items.sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt));
    }
    merged[key] = items;
  });

  return merged;
}

/** Someone in one company: the server's own companyId is left out, so links and requests stay as they were. */
export const withoutCompany = <T extends { companyId?: string }>(columns: Record<string, T[]>): Record<string, T[]> =>
  Object.fromEntries(Object.entries(columns || {}).map(([key, rows]) => [key, rows.map((row) => ({ ...row, companyId: undefined }))]));
